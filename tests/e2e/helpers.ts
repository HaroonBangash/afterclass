/**
 * Helpers for the browser tests. Demo accounts come from `npm run db:seed`.
 * Staff sign-in uses the real two-step flow: the TOTP code is computed from the
 * secret the seed wrote to .data/dev-credentials.json, exactly as an authenticator app would.
 */
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, request as playwrightRequest, type APIRequestContext, type Page } from "@playwright/test";

export const PASSWORD = "afterclass-demo-2026";
export const demo = (name: string) => `${name}@afterclass.example`;

const credentialsFile = path.resolve(process.cwd(), ".data/dev-credentials.json");

function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of input.toUpperCase().replace(/[^A-Z2-7]/g, "")) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function totp(secret: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const digest = createHmac("sha1", base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary = ((digest[offset]! & 0x7f) << 24) | (digest[offset + 1]! << 16) | (digest[offset + 2]! << 8) | digest[offset + 3]!;
  return String(binary % 1_000_000).padStart(6, "0");
}

export function staffSecret(email: string): string {
  // Preferred: read from the database the app is using (see global-setup.ts).
  const fromDatabase = process.env.E2E_STAFF_SECRETS ? (JSON.parse(process.env.E2E_STAFF_SECRETS) as Record<string, string>)[email] : undefined;
  if (fromDatabase) return fromDatabase;
  const credentials = JSON.parse(readFileSync(credentialsFile, "utf8")) as { staff: Record<string, { totpSecret: string }> };
  const entry = credentials.staff[email];
  if (!entry) throw new Error(`No demo TOTP secret for ${email}. Run "npm run db:seed".`);
  return entry.totpSecret;
}

export async function signIn(page: Page, email: string, password = PASSWORD, options: { expectSuccess?: boolean } = {}): Promise<void> {
  // D-044: clients and experts sign in through separate doors. Try the client door first and switch
  // to the expert door if the page says this is an expert account (and the other way round).
  for (const door of ["client", "expert"] as const) {
    await page.goto(`/login?as=${door}`);
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: /^Sign in/ }).click();
    if (options.expectSuccess === false) return;
    // Both waits settle (the loser times out quietly), so neither leaves a stray rejection behind.
    const outcome = await Promise.race([
      page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 45_000 }).then(() => "in" as const, () => "timeout" as const),
      page.getByText(/This is an (expert|client) account/).waitFor({ timeout: 45_000 }).then(() => "wrong-door" as const, () => "timeout" as const),
    ]);
    if (outcome === "in") return;
  }
  throw new Error(`Could not sign in ${email} through either door`);
}

/**
 * Pages check access while streaming, so a refused page arrives as the not-found page
 * (marked noindex) rather than with a 404 status line. Assert on what the visitor sees.
 */
export async function expectNotFound(page: Page, route: string): Promise<void> {
  await page.goto(route);
  await expect(page.getByText("404 — not here")).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await page.context().clearCookies();
}

let ipCounter = 0;
/** Each API "device" gets its own address so the per-IP sign-in limiter treats them separately, as it would in real use. */
// A fresh address block per run, so repeated local runs never share a per-address rate limit.
const ipBlock = `10.${1 + Math.floor(Math.random() * 100)}.${Math.floor(Math.random() * 250)}`;
const nextIp = () => `${ipBlock}.${1 + (++ipCounter % 250)}`;

const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
/** Every simulated device gets its own cookie jar, so one person's session can never ride along on another's requests. */
const freshDevice = () => playwrightRequest.newContext({ baseURL: BASE_URL });

export interface ApiSession {
  api: APIRequestContext;
  headers: Record<string, string>;
}

/** A bearer session over the public API, as the mobile app would hold. */
export async function apiSession(email: string): Promise<ApiSession> {
  const api = await freshDevice();
  const response = await api.post("/api/v1/auth/login", {
    data: { email, password: PASSWORD, client: "mobile" },
    headers: { "x-forwarded-for": nextIp() },
  });
  expect(response.status(), `mobile sign-in for ${email}`).toBe(200);
  const token = (await response.json()).data.token as string;
  return { api, headers: { authorization: `Bearer ${token}` } };
}

/**
 * A staff session over the API: password, then the second factor. Staff cannot use the mobile
 * client, so this signs in as the web client (cookie session, same-origin requests).
 */
export async function staffApiSession(email: string): Promise<ApiSession> {
  const api = await freshDevice();
  const headers = { origin: BASE_URL };
  const login = await api.post("/api/v1/auth/login", {
    data: { email, password: PASSWORD, client: "web" },
    headers: { ...headers, "x-forwarded-for": nextIp() },
  });
  expect(login.status(), `staff sign-in for ${email}`).toBe(200);
  const secret = staffSecret(email);
  // A TOTP code can be used once; if this time step was already used, wait for the next one.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const verify = await api.post("/api/v1/auth/mfa/verify", { data: { code: totp(secret) }, headers });
    if (verify.status() === 200) return { api, headers };
    if (attempt === 2) throw new Error(`Second factor rejected for ${email}: ${await verify.text()}`);
    await new Promise((resolve) => setTimeout(resolve, 30_500 - (Date.now() % 30_000)));
  }
  return { api, headers };
}

/** The newest email captured by the local development mailbox for an address. */
export async function latestMailLink(page: Page, email: string, pathFragment: string): Promise<string> {
  await page.goto("/dev/mailbox");
  const message = page.locator("li", { hasText: email }).first();
  await expect(message).toBeVisible();
  const href = await message.locator(`a[href*="${pathFragment}"]`).first().getAttribute("href");
  if (!href) throw new Error(`No ${pathFragment} link in the email to ${email}`);
  const url = new URL(href);
  return `${url.pathname}${url.search}`;
}

export const unique = (prefix: string) => `${prefix}.${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}@e2e.afterclass.example`;

/** Fails if the page scrolls sideways: the commonest responsive bug. */
export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `horizontal overflow on ${page.url()}`).toBeLessThanOrEqual(1);
}

/** The form's error summary (excludes Next.js's own route announcer, which is also role=alert). */
export const formAlert = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)').first();
