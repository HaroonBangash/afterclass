/**
 * Self-provisioning fixtures for the browser tests.
 *
 * Every spec builds the people, organisations, requests and bookings it needs, with unique
 * addresses, so the suite never consumes seed data and never needs a database reset.
 *
 * Two shortcuts are taken ONLY for set-up that other tests already drive through the UI:
 *  - members are registered through the public API and verified with the token from the
 *    captured email (the registration and email-confirmation screens are covered in journeys.spec.ts);
 *  - "time passes" by moving a scheduled session's start into the past directly in the local
 *    database, because a session can only be recorded once it has started.
 * Everything under test is driven through the real forms.
 */
import { mkdirSync, existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { expect, request as playwrightRequest, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { PASSWORD, demo, staffSecret, totp, unique, type ApiSession } from "./helpers";

export const BASE_URL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://afterclass_owner:local_owner_password@127.0.0.1:54329/afterclass";

let ipCounter = 0;
// A fresh address block per run, so repeated local runs never share a per-address rate limit.
const ipBlock = `10.${100 + Math.floor(Math.random() * 100)}.${Math.floor(Math.random() * 250)}`;
const nextIp = () => `${ipBlock}.${1 + (++ipCounter % 250)}`;

/* ───────────── Local database (set-up helpers only) ───────────── */

let pool: pg.Pool | null = null;
export async function db<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  pool ??= new pg.Pool({ connectionString: DATABASE_URL, max: 2 });
  return (await pool.query<T>(sql, params)).rows;
}

/** The scheduled session's start time arrives (see the note at the top of this file). */
export async function sessionTimeArrives(bookingId: string): Promise<void> {
  const rows = await db(
    "UPDATE afterclass.booking_sessions SET starts_at = now() - interval '70 minutes', ends_at = now() - interval '10 minutes' WHERE booking_id = $1 AND status = 'scheduled' RETURNING id",
    [bookingId],
  );
  expect(rows.length, "a scheduled session to move").toBeGreaterThan(0);
}

/* ───────────── Members ───────────── */

export interface Member {
  email: string;
  name: string;
  api: APIRequestContext;
  headers: Record<string, string>;
}

/** A new, email-verified member with a bearer session (as the mobile app would hold). */
export async function newMember(name: string, intent: "student" | "talent" | "partner" = "student"): Promise<Member> {
  const email = unique(name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.+|\.+$/g, "").slice(0, 24).replace(/\.+$/, ""));
  const api = await playwrightRequest.newContext({ baseURL: BASE_URL });
  const ip = { "x-forwarded-for": nextIp() };
  const register = await api.post("/api/v1/auth/register", {
    headers: ip,
    data: { email, password: PASSWORD, displayName: name, dateOfBirth: "1998-04-12", roleIntent: intent, acceptPolicies: true },
  });
  expect(register.status(), `register ${email}: ${await register.text()}`).toBe(200);
  const [mail] = await db<{ body: string }>("SELECT body FROM afterclass.dev_mailbox WHERE to_email = $1 AND template = 'email_verify' ORDER BY id DESC LIMIT 1", [email]);
  const token = /token=([A-Za-z0-9_-]+)/.exec(mail?.body ?? "")?.[1];
  expect(token, `verification email for ${email}`).toBeTruthy();
  const verify = await api.post("/api/v1/auth/verify-email", { headers: ip, data: { token } });
  expect(verify.status(), "verify email").toBe(200);
  const login = await api.post("/api/v1/auth/login", { headers: ip, data: { email, password: PASSWORD, client: "mobile" } });
  expect(login.status(), `sign-in for ${email}`).toBe(200);
  return { email, name, api, headers: { authorization: `Bearer ${(await login.json()).data.token as string}` } };
}

/** A bearer session for an existing account (seeded demo people such as maya). */
export async function memberSession(email: string): Promise<Member> {
  const api = await playwrightRequest.newContext({ baseURL: BASE_URL });
  const login = await api.post("/api/v1/auth/login", { headers: { "x-forwarded-for": nextIp() }, data: { email, password: PASSWORD, client: "mobile" } });
  expect(login.status(), `sign-in for ${email}`).toBe(200);
  return { email, name: email.split("@")[0]!, api, headers: { authorization: `Bearer ${(await login.json()).data.token as string}` } };
}

export async function call<T = any>(who: { api: APIRequestContext; headers: Record<string, string> }, method: "get" | "post" | "put" | "patch" | "delete", url: string, data?: unknown, expectStatus = 200): Promise<T> {
  const response = await who.api[method](`/api/v1${url}`, { headers: who.headers, ...(data === undefined ? {} : { data }) });
  expect(response.status(), `${method.toUpperCase()} ${url}: ${(await response.text()).slice(0, 400)}`).toBe(expectStatus);
  const json = await response.json().catch(() => ({}));
  return (json.data ?? json) as T;
}

/** Status only, for refusal checks. */
export async function statusOf(who: { api: APIRequestContext; headers: Record<string, string> }, method: "get" | "post" | "put" | "patch" | "delete", url: string, data?: unknown): Promise<number> {
  const response = await who.api[method](`/api/v1${url}`, { headers: who.headers, ...(data === undefined ? {} : { data }) });
  return response.status();
}

/**
 * Fills and submits the sign-in form. The development server reloads the page when source files
 * change underneath it, which can wipe a half-filled form, so the form is retried if nothing happened.
 */
export async function submitSignIn(page: Page, email: string, leftLogin: (url: URL) => boolean = (url) => !url.pathname.startsWith("/login")): Promise<void> {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      // D-044: alternate between the client and the expert door; the wrong one says so at once.
      await page.goto(attempt % 2 === 0 ? "/login?as=client" : "/login?as=expert");
      // An earlier attempt may have completed late: signed-in visitors are redirected away from /login.
      if (leftLogin(new URL(page.url()))) return;
      await page.getByLabel("Email address").fill(email, { timeout: 10_000 });
      await page.getByLabel("Password").fill(PASSWORD, { timeout: 10_000 });
      await page.getByRole("button", { name: /^Sign in/ }).click({ timeout: 10_000 });
      const outcome = await Promise.race([
        page.waitForURL(leftLogin, { timeout: 20_000 }).then(() => "in" as const, () => "timeout" as const),
        page.getByText(/This is an (expert|client) account/).waitFor({ timeout: 20_000 }).then(() => "wrong-door" as const, () => "timeout" as const),
      ]);
      if (outcome === "in") return;
      if (outcome === "timeout") throw new Error("sign-in did not finish");
      continue;
    } catch (error) {
      if (leftLogin(new URL(page.url()))) return;
      if (attempt === 3) throw error;
      // Typically a burst of dev-server reloads (another tool regenerating types); let it pass.
      await page.waitForTimeout(8000);
    }
  }
}

/** A browser page signed in as a member (through the real sign-in form). */
export async function memberPage(browser: Browser, email: string): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "x-forwarded-for": nextIp() } });
  const page = await context.newPage();
  await submitSignIn(page, email);
  return { context, page };
}

/* ───────────── Staff ───────────── */

export type StaffRole = "admin" | "moderator" | "support" | "finance" | "verifier";
// Outside the Playwright output folder, which is emptied at the start of every run.
const authDir = path.join(os.tmpdir(), "afterclass-e2e-auth");
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const untilNextTotpStep = () => 30_500 - (Date.now() % 30_000);

/**
 * A browser context signed in to the staff console with the real two-step flow.
 * The signed-in state is kept on disk for the run so each account uses as few one-time codes as possible
 * (a code is single-use, so two sign-ins inside one 30-second step would otherwise have to wait).
 */
export async function staffContext(browser: Browser, role: StaffRole): Promise<{ context: BrowserContext; page: Page }> {
  mkdirSync(authDir, { recursive: true });
  const stateFile = path.join(authDir, `${role}.json`);
  if (existsSync(stateFile)) {
    const context = await browser.newContext({ baseURL: BASE_URL, storageState: stateFile });
    const page = await context.newPage();
    await page.goto("/ops");
    await page.waitForLoadState("domcontentloaded");
    if (new URL(page.url()).pathname.startsWith("/ops") && (await page.getByRole("navigation", { name: "Operations" }).first().isVisible().catch(() => false))) {
      return { context, page };
    }
    await context.close();
  }
  const context = await browser.newContext({ baseURL: BASE_URL, extraHTTPHeaders: { "x-forwarded-for": nextIp() } });
  const page = await context.newPage();
  const email = demo(role);
  await submitSignIn(page, email, (url) => url.pathname.startsWith("/mfa"));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    await page.getByLabel("Verification code").fill(totp(staffSecret(email)));
    await page.getByRole("button", { name: "Continue" }).click();
    try {
      await page.waitForURL(/\/ops/, { timeout: 10_000 });
      break;
    } catch (error) {
      if (attempt === 2) throw error;
      await wait(untilNextTotpStep());
    }
  }
  await expect(page.getByRole("navigation", { name: "Operations" }).first()).toBeVisible();
  await context.storageState({ path: stateFile });
  return { context, page };
}

const staffApiCache = new Map<StaffRole, ApiSession>();
/** A staff session over the API (password + second factor), reused for the run. */
export async function staffApi(role: StaffRole): Promise<ApiSession> {
  const cached = staffApiCache.get(role);
  if (cached) return cached;
  const email = demo(role);
  const api = await playwrightRequest.newContext({ baseURL: BASE_URL });
  const headers = { origin: BASE_URL };
  const login = await api.post("/api/v1/auth/login", { data: { email, password: PASSWORD, client: "web" }, headers: { ...headers, "x-forwarded-for": nextIp() } });
  expect(login.status(), `staff sign-in for ${email}`).toBe(200);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const verify = await api.post("/api/v1/auth/mfa/verify", { data: { code: totp(staffSecret(email)) }, headers });
    if (verify.status() === 200) break;
    if (attempt === 2) throw new Error(`Second factor rejected for ${email}: ${await verify.text()}`);
    await wait(untilNextTotpStep());
  }
  const session = { api, headers };
  staffApiCache.set(role, session);
  return session;
}

/* ───────────── Marketplace set-up ───────────── */

export const REQUEST_BODY = {
  subjectSlug: "statistics",
  learningGoal: "I can follow the steps to run a t-test but I do not understand when to use one or how to read the output. I want to practise on example data until I can explain it myself.",
  level: "undergraduate",
  institutionalRules: "Tutoring and explanation are allowed. I do my own coursework.",
  preferredTimes: "Weekday evenings",
  timezone: "Europe/London",
  budgetMinor: 5000,
  sessionCount: 1,
  integrityAck: true,
};

export const PROPOSAL_BODY = {
  learningPlan: "We will build the idea from a small practice dataset, run the test together once, then you will run and interpret two more yourself while I ask questions.",
  scope: "One 60-minute online session and a short recap of the concepts covered.",
  sessionCount: 1,
  sessionMinutes: 60,
  availabilityNote: "Tuesday or Thursday 18:30 UK time",
  baseMinor: 5000,
  expiresInDays: 7,
};

/** A submitted and approved request (open to specialists), created by the buyer through the API. */
export async function approvedRequest(buyer: Member, title: string, extra: Record<string, unknown> = {}): Promise<string> {
  const created = await call<{ id: string }>(buyer, "post", "/requests", { ...REQUEST_BODY, title, ...extra });
  await call(await staffApi("moderator"), "post", `/ops/requests/${created.id}/decision`, { decision: "approve", reason: "Eligible tutoring request (e2e set-up)." });
  return created.id;
}

/** An approved proposal from a specialist on an open request. */
export async function approvedProposal(talent: Member, requestId: string, extra: Record<string, unknown> = {}): Promise<string> {
  const proposal = await call<{ id: string }>(talent, "post", `/opportunities/${requestId}/proposals`, { ...PROPOSAL_BODY, ...extra });
  await call(await staffApi("moderator"), "post", `/ops/proposals/${proposal.id}/decision`, { decision: "approve", reason: "Teaching plan within policy (e2e set-up)." });
  return proposal.id;
}

/** Pays for a booking through the simulated provider's hosted page, from the buyer's booking page. */
export async function payThroughCheckout(page: Page, bookingPath: string): Promise<void> {
  await page.goto(bookingPath);
  await page.getByRole("button", { name: "Continue to payment" }).click();
  await expect(page).toHaveURL(/\/sandbox\/checkout\/cs_sim_/);
  await page.getByRole("button", { name: "Simulate successful payment" }).click();
  await expect(page.getByText("Payment confirmed — agree a session time")).toBeVisible();
}

export interface PaidBooking {
  buyer: Member;
  talent: Member;
  requestId: string;
  bookingId: string;
  title: string;
}

/**
 * A student booking with maya, chosen and paid. Selection goes through the API; payment goes
 * through the simulated provider's page in the buyer's browser.
 */
export async function paidStudentBooking(buyerPage: Page, buyer: Member, title: string, talentEmail = demo("maya")): Promise<PaidBooking> {
  const talent = await memberSession(talentEmail);
  const requestId = await approvedRequest(buyer, title);
  const proposalId = await approvedProposal(talent, requestId);
  const selected = await call<{ bookingId?: string; booking_id?: string; id?: string }>(buyer, "post", `/proposals/${proposalId}/select`);
  const bookingId = (selected.bookingId ?? selected.booking_id ?? selected.id)!;
  await payThroughCheckout(buyerPage, `/app/student/bookings/${bookingId}`);
  return { buyer, talent, requestId, bookingId, title };
}

/** Both sides agree a time through the API and the start time arrives. */
export async function scheduledAndStarted(booking: PaidBooking): Promise<void> {
  const startsAt = new Date(Date.now() + 3 * 86_400_000 + Math.floor(Math.random() * 600) * 60_000).toISOString();
  const proposed = await call<{ sessionId: string }>(booking.talent, "post", `/bookings/${booking.bookingId}/sessions`, {
    startsAt,
    durationMinutes: 60,
    timezone: "Europe/London",
    meetingUrl: "https://meet.example.org/e2e",
  });
  await call(booking.buyer, "post", `/sessions/${proposed.sessionId}/respond`, { accept: true });
  await sessionTimeArrives(booking.bookingId);
}

export const formAlertIn = (page: Page) => page.locator('[role="alert"]:not(#__next-route-announcer__)');

export interface AuditEntry {
  action: string;
  actor_name: string | null;
  actor_kind: string;
  reason: string | null;
  object_type: string;
}

/** The audit trail of one record, read by an administrator (other staff roles cannot open the audit log). */
export async function auditTrail(objectId: string): Promise<AuditEntry[]> {
  return call<AuditEntry[]>(await staffApi("admin"), "get", `/ops/audit?objectId=${objectId}`);
}
