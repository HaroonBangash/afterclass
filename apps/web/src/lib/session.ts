/**
 * Server-side session access for pages and server actions.
 *
 * The session token lives in an HttpOnly cookie and is resolved to an `Actor`
 * by the same `identity.authenticate` the API uses. Every page and every
 * action re-resolves it: nothing about who the user is, or what they may do,
 * is ever taken from the client. Navigation visibility is a convenience only;
 * the domain services enforce permissions (PRD-001 §02).
 */
import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { staffCan, type StaffPermission } from "@afterclass/core";
import { clientIp, ensureServerInitialised, identity, loadConfig, type Actor } from "@afterclass/server";

ensureServerInitialised();

/** One lookup per request, shared by the layout, the page and any components. */
export const getActor = cache(async (): Promise<Actor | null> => {
  const token = (await cookies()).get(loadConfig().session.cookieName)?.value;
  return identity.authenticate(token);
});

/** Signed-in and past any second factor. Otherwise redirects to the right place. */
export async function requireActor(): Promise<Actor> {
  const actor = await getActor();
  if (!actor) redirect("/login");
  if (actor.mfaEnrolled && !actor.mfaVerified) redirect("/mfa");
  if (actor.kind === "staff" && !actor.mfaEnrolled) redirect("/mfa/setup");
  return actor;
}

/** A member (student, talent or partner staff). Staff identities are sent to the operations console. */
export async function requireMember(): Promise<Actor> {
  const actor = await requireActor();
  if (actor.kind !== "member") redirect("/ops");
  return actor;
}

/**
 * A staff member holding `permission`. Members get a 404: the console does
 * not acknowledge itself to them. Staff without the permission are sent to
 * the console home, which only lists what their role can reach.
 */
export async function requireStaff(permission: StaffPermission = "ops.overview.view"): Promise<Actor> {
  const actor = await requireActor();
  if (actor.kind !== "staff" || actor.staffRoles.length === 0) notFound();
  if (!staffCan(actor.staffRoles, permission)) redirect("/ops?denied=1");
  return actor;
}

export async function setSessionCookie(token: string, expiresAt: string): Promise<void> {
  const config = loadConfig();
  (await cookies()).set(config.session.cookieName, token, {
    httpOnly: true,
    secure: config.appUrl.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    expires: new Date(expiresAt),
  });
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(loadConfig().session.cookieName);
}

/** Client address and agent for rate limiting and the session list. */
export async function requestMeta(): Promise<{ ip: string | null; userAgent: string | null }> {
  const h = await headers();
  return {
    // Counted in from the right by TRUSTED_PROXY_HOPS, so a caller cannot choose their own address.
    ip: clientIp((name) => h.get(name)),
    userAgent: h.get("user-agent"),
  };
}

/** Only ever redirect to a path inside this site. */
export function safeNext(value: FormDataEntryValue | string | null | undefined, fallback = "/app"): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("\n")) return fallback;
  return value;
}

/** Where an account lands after signing in. */
export function homeFor(actor: Actor): string {
  return actor.kind === "staff" ? "/ops" : "/app";
}
