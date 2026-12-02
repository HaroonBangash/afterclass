/**
 * Framework-neutral HTTP layer for the v1 API: standard `Request` in,
 * standard `Response` out. Next.js mounts it at /api/v1; tests call it
 * directly; the mobile app and browser code reach it over HTTP.
 *
 * Cross-cutting rules applied to every route:
 *   - authentication from `Authorization: Bearer` (mobile) or the HttpOnly session cookie (web);
 *   - CSRF defence for cookie-authenticated unsafe methods (same-origin check);
 *   - accounts with a second factor must complete it before any route but the MFA ones;
 *   - input is validated with the shared zod schemas;
 *   - errors are structured ({ error: { code, message, fields } }) and never leak internals;
 *   - responses are never cached.
 */
import { AppError, type ApiErrorBody } from "@afterclass/core";
import { z } from "zod";
import { loadConfig } from "../config";
import { requireAuthenticated, type Actor } from "../context";
import { authenticate, type RequestMeta } from "../modules/identity";
import { clientIp } from "./client-ip";

export type AuthMode = "public" | "session" | "partial";

export interface Ctx {
  req: Request;
  url: URL;
  params: Record<string, string>;
  query: URLSearchParams;
  meta: RequestMeta;
  /** The authenticated actor. Present for `session` and `partial` routes; may be null on `public` ones. */
  actor: Actor | null;
  /** How the caller authenticated; cookie sessions are subject to the CSRF check. */
  via: "bearer" | "cookie" | null;
  /** Parses and validates a JSON body. */
  body<T>(schema: z.ZodType<T>): Promise<T>;
  rawBody(): Promise<string>;
  /** The actor, asserted present. */
  user: Actor;
  page(): { limit: number; offset: number };
}

export type Handler = (ctx: Ctx) => Promise<unknown>;

interface Route {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
  auth: AuthMode;
}

const routes: Route[] = [];

function compile(path: string): { pattern: RegExp; keys: string[] } {
  const keys: string[] = [];
  const source = path
    .split("/")
    .map((segment) => {
      if (segment.startsWith(":")) {
        keys.push(segment.slice(1));
        return "([^/]+)";
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return { pattern: new RegExp(`^${source}/?$`), keys };
}

function register(method: string, path: string, handler: Handler, auth: AuthMode): void {
  const { pattern, keys } = compile(path);
  routes.push({ method, pattern, keys, handler, auth });
}

export const route = {
  get: (path: string, handler: Handler, auth: AuthMode = "session") => register("GET", path, handler, auth),
  post: (path: string, handler: Handler, auth: AuthMode = "session") => register("POST", path, handler, auth),
  put: (path: string, handler: Handler, auth: AuthMode = "session") => register("PUT", path, handler, auth),
  patch: (path: string, handler: Handler, auth: AuthMode = "session") => register("PATCH", path, handler, auth),
  delete: (path: string, handler: Handler, auth: AuthMode = "session") => register("DELETE", path, handler, auth),
};

export function listRoutes(): Array<{ method: string; path: string; auth: AuthMode }> {
  return routes.map((r) => ({ method: r.method, path: r.pattern.source, auth: r.auth }));
}

/** A handler can return this to control status, headers or send a non-JSON body. */
export class HttpReply {
  constructor(
    readonly body: ConstructorParameters<typeof Response>[0],
    readonly init: ResponseInit = {},
  ) {}
}

const BASE_HEADERS: Record<string, string> = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function json(status: number, payload: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...BASE_HEADERS, "content-type": "application/json; charset=utf-8", ...extra },
  });
}

function errorResponse(error: unknown): Response {
  if (error instanceof AppError) return json(error.status, error.toBody());
  if (error instanceof z.ZodError) {
    const fields: Record<string, string> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "_";
      fields[key] ??= issue.message;
    }
    const body: ApiErrorBody = { error: { code: "VALIDATION", message: "Please check the highlighted fields.", fields } };
    return json(422, body);
  }
  // Anything unexpected is logged server-side and reported without detail.
  console.error("[api] unhandled error", error);
  const body: ApiErrorBody = { error: { code: "INTERNAL", message: "Something went wrong on our side. Please try again." } };
  return json(500, body);
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    const name = part.slice(0, index).trim();
    if (name) out[name] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return out;
}

export function sessionCookie(token: string, expiresAt: string): string {
  const config = loadConfig();
  const secure = config.appUrl.startsWith("https://") ? "; Secure" : "";
  return `${config.session.cookieName}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax${secure}; Expires=${new Date(expiresAt).toUTCString()}`;
}

export function clearSessionCookie(): string {
  const config = loadConfig();
  const secure = config.appUrl.startsWith("https://") ? "; Secure" : "";
  return `${config.session.cookieName}=; Path=/; HttpOnly; SameSite=Lax${secure}; Max-Age=0`;
}

/**
 * CSRF: a browser attaches the session cookie to cross-site requests, so an
 * unsafe request authenticated by cookie must come from our own origin.
 * Bearer-token requests are not affected (the token is not ambient).
 */
export function assertSameOrigin(req: Request, url: URL, cookieAuthenticated: boolean): void {
  const allowed = new Set([url.origin, new URL(loadConfig().appUrl).origin]);
  const origin = req.headers.get("origin");
  if (origin) {
    if (!allowed.has(origin)) throw new AppError("FORBIDDEN", "Cross-site request blocked.");
    return;
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") throw new AppError("FORBIDDEN", "Cross-site request blocked.");
  if (!site && cookieAuthenticated) {
    // No Origin and no Fetch Metadata: not a modern browser form post from another site, but refuse anyway unless
    // the caller sent the explicit header our own clients always set. (Server-to-server callers such as the payment
    // provider's webhook carry no cookie and are authenticated by signature instead.)
    if (req.headers.get("x-afterclass-client") === null) throw new AppError("FORBIDDEN", "Cross-site request blocked.");
  }
}

const MAX_JSON_BYTES = 256 * 1024;

export async function handleApiRequest(req: Request, options: { basePath?: string } = {}): Promise<Response> {
  const url = new URL(req.url);
  const basePath = options.basePath ?? "/api/v1";
  if (!url.pathname.startsWith(basePath)) return json(404, { error: { code: "NOT_FOUND", message: "Not found." } });
  const path = url.pathname.slice(basePath.length) || "/";
  const method = req.method.toUpperCase();

  let matched: Route | null = null;
  let params: Record<string, string> = {};
  let pathKnown = false;
  for (const candidate of routes) {
    const hit = candidate.pattern.exec(path);
    if (!hit) continue;
    pathKnown = true;
    if (candidate.method !== method) continue;
    matched = candidate;
    params = Object.fromEntries(candidate.keys.map((key, index) => [key, decodeURIComponent(hit[index + 1] ?? "")]));
    break;
  }
  if (!matched) {
    return pathKnown
      ? json(405, { error: { code: "VALIDATION", message: "Method not allowed." } })
      : json(404, { error: { code: "NOT_FOUND", message: "Not found." } });
  }

  try {
    const config = loadConfig();
    const authorization = req.headers.get("authorization");
    const bearer = authorization?.startsWith("Bearer ") && !authorization.startsWith("Bearer ack_") ? authorization.slice(7).trim() : null;
    const cookieToken = parseCookies(req.headers.get("cookie"))[config.session.cookieName] ?? null;
    const via: Ctx["via"] = bearer ? "bearer" : cookieToken ? "cookie" : null;
    const actor = await authenticate(bearer ?? cookieToken);

    const unsafe = method !== "GET" && method !== "HEAD";
    if (unsafe && via === "cookie" && actor) assertSameOrigin(req, url, true);

    if (matched.auth !== "public") {
      requireAuthenticated(actor);
      if (matched.auth === "session") {
        if (actor.mfaEnrolled && !actor.mfaVerified) {
          throw new AppError("MFA_REQUIRED", "Enter your two-step verification code to continue.", { details: { enrol: false } });
        }
        if (actor.kind === "staff" && !actor.mfaEnrolled) {
          throw new AppError("MFA_REQUIRED", "Set up two-step verification before using the operations console.", { details: { enrol: true } });
        }
      }
    }

    let cachedBody: string | null = null;
    const rawBody = async (): Promise<string> => {
      if (cachedBody === null) {
        const buffer = await req.arrayBuffer();
        if (buffer.byteLength > MAX_JSON_BYTES) throw new AppError("VALIDATION", "Request body is too large.");
        cachedBody = Buffer.from(buffer).toString("utf8");
      }
      return cachedBody;
    };
    const idParams = ["id", "orgId", "accountId", "talentId", "sessionId", "caseId"];
    for (const key of idParams) {
      const value = params[key];
      if (value !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
        throw new AppError("NOT_FOUND", "We could not find that.");
      }
    }
    const ctx: Ctx = {
      req,
      url,
      params,
      query: url.searchParams,
      meta: {
        ip: clientIp((name) => req.headers.get(name)),
        userAgent: req.headers.get("user-agent"),
      },
      actor,
      via,
      rawBody,
      async body<T>(schema: z.ZodType<T>): Promise<T> {
        const text = await rawBody();
        let parsed: unknown;
        try {
          parsed = text.length > 0 ? JSON.parse(text) : {};
        } catch {
          throw new AppError("VALIDATION", "The request body is not valid JSON.");
        }
        return schema.parse(parsed);
      },
      get user(): Actor {
        requireAuthenticated(actor);
        return actor;
      },
      page() {
        const limit = Math.min(Math.max(Number(url.searchParams.get("limit") ?? 20) || 20, 1), 100);
        const offset = Math.min(Math.max(Number(url.searchParams.get("offset") ?? 0) || 0, 0), 100_000);
        return { limit, offset };
      },
    };

    const result = await matched.handler(ctx);
    if (result instanceof Response) return result;
    if (result instanceof HttpReply) {
      return new Response(result.body, { ...result.init, headers: { ...BASE_HEADERS, ...(result.init.headers as Record<string, string> | undefined) } });
    }
    return json(method === "POST" && result !== undefined && result !== null ? 200 : 200, { data: result ?? null });
  } catch (error) {
    return errorResponse(error);
  }
}

export { json as jsonResponse };
