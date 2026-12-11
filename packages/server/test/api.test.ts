/**
 * HTTP-level tests of the v1 API: the same entry point Next.js mounts and the
 * mobile app calls. Covers transport concerns the service tests cannot —
 * bearer vs cookie sessions, CSRF, MFA gating, webhooks over HTTP, automation
 * keys — and that web and mobile really do share one backend.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AUTOMATION_EVENT_ID_HEADER, AUTOMATION_SIGNATURE_HEADER } from "@afterclass/core";
import { loadConfig } from "../src/config";
import { signPayload, totpCode, verifySignedPayload } from "../src/crypto";
import { q } from "../src/db";
import { api } from "../src/index";
import * as admin from "../src/modules/admin";
import * as automation from "../src/modules/automation";
import * as requests from "../src/modules/requests";
import { SIMULATED_SIGNATURE_HEADER, completeSimulatedCheckout, takeUndeliveredSimulatedEvents } from "../src/providers/simulated";
import {
  PASSWORD,
  PROPOSAL_INPUT,
  REQUEST_INPUT,
  closeAll,
  completedBooking,
  createApprovedOrg,
  createApprovedTalent,
  createLearner,
  createMember,
  createStaff,
  createStaffTeam,
  expectAppError,
  latestMail,
  meta,
  ownerQuery,
  resetDatabase,
  tokenFrom,
  uniqueEmail,
  type Staff,
} from "./helpers";

const ORIGIN = "http://localhost:3000";
let staff: Staff;

beforeAll(async () => {
  await resetDatabase();
  staff = await createStaffTeam();
});
afterAll(closeAll);

interface CallOptions {
  method?: string;
  body?: unknown;
  token?: string;
  cookie?: string;
  headers?: Record<string, string>;
}

async function call(path: string, options: CallOptions = {}): Promise<{ status: number; body: any; headers: Headers }> {
  const headers: Record<string, string> = { "x-forwarded-for": meta().ip, ...(options.headers ?? {}) };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  if (options.cookie) headers.cookie = options.cookie;
  if (options.body !== undefined) headers["content-type"] = "application/json";
  const response = await api(
    new Request(`${ORIGIN}/api/v1${path}`, {
      method: options.method ?? (options.body !== undefined ? "POST" : "GET"),
      headers,
      body: options.body !== undefined ? (typeof options.body === "string" ? options.body : JSON.stringify(options.body)) : undefined,
    }),
  );
  const text = await response.text();
  let body: any = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: response.status, body, headers: response.headers };
}

function cookieFrom(headers: Headers): string {
  const raw = headers.get("set-cookie");
  if (!raw) throw new Error("No Set-Cookie header on the response");
  return raw.split(";")[0]!;
}

async function registerViaApi(roleIntent: "student" | "talent" | "partner" = "student") {
  const email = uniqueEmail("api");
  const registered = await call("/auth/register", {
    body: { email, password: PASSWORD, displayName: "Api Tester", dateOfBirth: "1997-03-09", roleIntent, acceptPolicies: true },
  });
  expect(registered.status).toBe(200);
  const verify = await call("/auth/verify-email", { body: { token: tokenFrom((await latestMail(email, "email_verify"))!.body) } });
  expect(verify.status).toBe(200);
  return email;
}

describe("mobile authentication (bearer tokens)", () => {
  it("registers, verifies, signs in and reads the session with a bearer token", async () => {
    const email = await registerViaApi();
    const login = await call("/auth/login", { body: { email, password: PASSWORD, client: "mobile", deviceLabel: "Pixel 9" } });
    expect(login.status).toBe(200);
    expect(login.body.data.token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    expect(login.headers.get("set-cookie")).toBeNull();
    const session = await call("/auth/session", { token: login.body.data.token });
    expect(session.body.data).toMatchObject({ email, emailVerified: true, isStudent: true, kind: "member", accountType: "client" });
    expect(session.body.data.workspaces).toEqual([{ workspace: { kind: "student" }, label: "Client", path: "/app/student", status: "active" }]);
    // The stored token is a hash, so a database read cannot be replayed as a login.
    expect(await q("SELECT 1 FROM auth_sessions WHERE token_hash = $1", [login.body.data.token])).toHaveLength(0);

    const logout = await call("/auth/logout", { method: "POST", token: login.body.data.token });
    expect(logout.status).toBe(200);
    expect((await call("/auth/session", { token: login.body.data.token })).status).toBe(401);
  });

  it("returns structured errors: 401 without a session, 422 with field messages for bad input", async () => {
    expect((await call("/me")).body).toEqual({ error: { code: "UNAUTHENTICATED", message: "Please sign in to continue." } });
    expect((await call("/me", { token: "not-a-real-token-but-long-enough-to-look-like-one" })).status).toBe(401);
    const bad = await call("/auth/register", { body: { email: "nope", password: "short", displayName: "", dateOfBirth: "2015-01-01", roleIntent: "student", acceptPolicies: false } });
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe("VALIDATION");
    expect(Object.keys(bad.body.error.fields).sort()).toEqual(["acceptPolicies", "dateOfBirth", "displayName", "email", "password"]);
    expect((await call("/does-not-exist")).status).toBe(404);
    expect((await call("/auth/login", { method: "GET" })).status).toBe(405);
    // Authentication is checked before anything about the path is revealed…
    expect((await call("/bookings/not-a-uuid", { token: "x".repeat(40) })).status).toBe(401);
    // …and a signed-in caller gets a plain 404 for a malformed identifier, never a database error.
    const member = await createMember();
    expect((await call("/bookings/not-a-uuid", { token: member.token })).status).toBe(404);
    expect((await call("/bookings/00000000-0000-4000-8000-000000000000", { token: member.token })).status).toBe(404);
  });

  it("never caches API responses", async () => {
    const response = await call("/catalog/subjects");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("web sessions (HttpOnly cookie) and CSRF", () => {
  it("web sign-in sets an HttpOnly, SameSite cookie and never returns the token to page scripts", async () => {
    const email = await registerViaApi();
    const login = await call("/auth/login", { body: { email, password: PASSWORD, client: "web" } });
    const setCookie = login.headers.get("set-cookie")!;
    expect(setCookie).toMatch(/^ac_session=/);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(login.body.data.token).toBeUndefined();
    expect((await call("/auth/session", { cookie: cookieFrom(login.headers) })).body.data.email).toBe(email);
  });

  it("blocks a cookie-authenticated write from another origin, and allows it from our own", async () => {
    const email = await registerViaApi();
    const login = await call("/auth/login", { body: { email, password: PASSWORD, client: "web" } });
    const cookie = cookieFrom(login.headers);
    const write = { displayName: "Changed By Attacker", interests: [] };
    const crossSite = await call("/me", { method: "PATCH", cookie, body: write, headers: { origin: "https://evil.example" } });
    expect(crossSite.status).toBe(403);
    expect(crossSite.body.error.message).toContain("Cross-site");
    const noOrigin = await call("/me", { method: "PATCH", cookie, body: write });
    expect(noOrigin.status).toBe(403);
    const fetchMetadata = await call("/me", { method: "PATCH", cookie, body: write, headers: { "sec-fetch-site": "cross-site" } });
    expect(fetchMetadata.status).toBe(403);
    expect((await call("/me", { cookie })).body.data.profile.display_name).toBe("Api Tester");

    const sameOrigin = await call("/me", { method: "PATCH", cookie, body: { displayName: "Renamed Properly", interests: [] }, headers: { origin: ORIGIN } });
    expect(sameOrigin.status).toBe(200);
    expect((await call("/me", { cookie })).body.data.profile.display_name).toBe("Renamed Properly");
  });
});

describe("web and mobile share one backend", () => {
  it("a request posted from the web is visible on mobile, and a change made on mobile is visible on the web", async () => {
    const email = await registerViaApi();
    const web = cookieFrom((await call("/auth/login", { body: { email, password: PASSWORD, client: "web" } })).headers);
    const mobile = (await call("/auth/login", { body: { email, password: PASSWORD, client: "mobile" } })).body.data.token as string;

    const created = await call("/requests", { cookie: web, body: REQUEST_INPUT, headers: { origin: ORIGIN } });
    expect(created.status).toBe(200);
    const requestId = created.body.data.id as string;
    const onMobile = await call("/requests", { token: mobile });
    expect(onMobile.body.data.map((r: { id: string }) => r.id)).toContain(requestId);
    expect(onMobile.body.data[0]).toMatchObject({ state: "submitted", title: REQUEST_INPUT.title });

    const cancelled = await call(`/requests/${requestId}/cancel`, { token: mobile, body: { reason: "Changed my mind about this request." } });
    expect(cancelled.status).toBe(200);
    expect((await call(`/requests/${requestId}`, { cookie: web })).body.data.state).toBe("cancelled");

    // Both devices appear in the session list, and one can sign the other out.
    const sessions = (await call("/auth/sessions", { cookie: web })).body.data as Array<{ id: string; client: string; current: boolean }>;
    expect(sessions.map((s) => s.client).sort()).toEqual(["mobile", "web"]);
    const phone = sessions.find((s) => s.client === "mobile")!;
    await call(`/auth/sessions/${phone.id}`, { method: "DELETE", cookie: web, headers: { origin: ORIGIN } });
    expect((await call("/requests", { token: mobile })).status).toBe(401);
  });

  it("runs the whole student journey over HTTP: request → proposals → select → pay → schedule → deliver → confirm → review", async () => {
    const studentEmail = await registerViaApi();
    const student = (await call("/auth/login", { body: { email: studentEmail, password: PASSWORD, client: "mobile" } })).body.data.token as string;
    const tutor = await createApprovedTalent(staff.verifier, { name: "Maya Rahman" });
    const requestId = (await call("/requests", { token: student, body: REQUEST_INPUT })).body.data.id as string;
    await requests.decideRequest(staff.moderator.actor, requestId, { decision: "approve", reason: "Eligible tutoring request." });

    const opportunities = await call("/opportunities", { token: tutor.token });
    expect(opportunities.body.data.map((o: { id: string }) => o.id)).toContain(requestId);
    const proposal = await call(`/opportunities/${requestId}/proposals`, { token: tutor.token, body: PROPOSAL_INPUT });
    expect(proposal.body.data.moderationState).toBe("pending");
    await requests.decideProposal(staff.moderator.actor, proposal.body.data.id, { decision: "approve", reason: "Within policy." });

    const proposals = await call(`/requests/${requestId}/proposals`, { token: student });
    expect(proposals.body.data).toHaveLength(1);
    expect(proposals.body.data[0].fees.totalMinor).toBe(5250);
    const bookingId = (await call(`/proposals/${proposal.body.data.id}/select`, { method: "POST", token: student })).body.data.bookingId as string;

    const checkout = await call(`/bookings/${bookingId}/checkout`, { method: "POST", token: student });
    expect(checkout.body.data).toMatchObject({ simulated: true, totalMinor: 5250 });
    await completeSimulatedCheckout(String(checkout.body.data.checkoutUrl).split("/").pop()!, "success");
    // The provider's webhook arrives at the real HTTP route.
    const [event] = await takeUndeliveredSimulatedEvents();
    const webhook = await call("/webhooks/payments/simulated", { body: event!.body, headers: { [SIMULATED_SIGNATURE_HEADER]: event!.signature } });
    expect(webhook.body.data).toMatchObject({ received: true, status: "processed", outcome: "confirmed" });
    await ownerQuery("UPDATE afterclass_sim.provider_events SET delivered_at = now() WHERE id = $1", [event!.id]);
    expect((await call(`/bookings/${bookingId}`, { token: student })).body.data.state).toBe("confirmed");

    const startsAt = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const session = await call(`/bookings/${bookingId}/sessions`, { token: tutor.token, body: { startsAt, durationMinutes: 60, timezone: "Europe/London", meetingUrl: "https://meet.example.test/x" } });
    await call(`/sessions/${session.body.data.sessionId}/respond`, { token: student, body: { accept: true } });
    await ownerQuery("UPDATE booking_sessions SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' WHERE id = $1", [session.body.data.sessionId]);
    const delivered = await call(`/bookings/${bookingId}/deliver`, { token: tutor.token, body: { summary: "Covered coefficient tables, assumptions and interpretation with a practice dataset.", attended: true } });
    expect(delivered.status).toBe(200);
    expect((await call(`/bookings/${bookingId}/complete`, { method: "POST", token: tutor.token })).status).toBe(403);
    expect((await call(`/bookings/${bookingId}/complete`, { method: "POST", token: student })).status).toBe(200);
    expect((await call(`/bookings/${bookingId}/reviews`, { token: student, body: { rating: 5, body: "Patient and clear." } })).status).toBe(200);

    const profile = await call(`/talent/${tutor.actor.accountId}`);
    expect(profile.body.data).toMatchObject({ rating_avg: 5, rating_count: 1, completed_bookings: 1 });
    const earnings = await call("/earnings", { token: tutor.token });
    expect(earnings.body.data.items[0]).toMatchObject({ gross_minor: 5000, commission_minor: 1000, net_minor: 4000, state: "eligible" });
  });

  it("a forged webhook over HTTP is refused with 403 and changes nothing", async () => {
    const body = JSON.stringify({ id: "evt_http_forged", type: "checkout.paid", objectRef: "cs_sim_x", paymentRef: "pay_x", amountMinor: 1, currency: "GBP", createdAt: new Date().toISOString() });
    const response = await call("/webhooks/payments/simulated", { body, headers: { [SIMULATED_SIGNATURE_HEADER]: signPayload("wrong-secret", body) } });
    expect(response.status).toBe(403);
    expect((await call("/webhooks/payments/stripe", { body })).status).toBe(404);
  });
});

describe("cross-tenant access over HTTP (ACL-01)", () => {
  it("guessing another organisation's identifiers returns 404 with no data", async () => {
    const alpha = await createApprovedOrg(staff.verifier, { name: "Alpha HTTP" });
    const beta = await createApprovedOrg(staff.verifier, { name: "Beta HTTP" });
    const learner = await createLearner(alpha.owner, alpha.orgId);
    const { id: requestId } = await requests.createRequest(alpha.owner.actor, { ...REQUEST_INPUT, orgId: alpha.orgId, learnerRefId: learner.id }, { submit: true });
    const paths = [
      `/organisations/${alpha.orgId}`,
      `/organisations/${alpha.orgId}/overview`,
      `/organisations/${alpha.orgId}/team`,
      `/organisations/${alpha.orgId}/learners`,
      `/organisations/${alpha.orgId}/spending`,
      `/requests?orgId=${alpha.orgId}`,
      `/requests/${requestId}`,
      `/requests/${requestId}/proposals`,
      `/bookings?as=partner&orgId=${alpha.orgId}`,
      `/invoices?orgId=${alpha.orgId}`,
      `/payments?orgId=${alpha.orgId}`,
      `/conversations?orgId=${alpha.orgId}`,
    ];
    for (const path of paths) {
      const response = await call(path, { token: beta.owner.token });
      expect(response.status, path).toBe(404);
      expect(JSON.stringify(response.body), path).not.toContain("Alpha HTTP");
    }
    const write = await call(`/organisations/${alpha.orgId}/learners`, {
      token: beta.owner.token,
      body: { purpose: "Trying to add a learner to another tenant.", authorityBasis: "written_consent", authorityReference: "none", institutionalLimits: "none", dataSharingBasis: "none at all, honestly", adultConfirmed: true, learnerInformed: true },
    });
    expect(write.status).toBe(404);
    expect((await call(`/organisations/${alpha.orgId}/learners`, { token: alpha.owner.token })).body.data).toHaveLength(1);
  });
});

describe("administrative permissions over HTTP (ACL-02, AUTH-07)", () => {
  it("staff routes require an MFA-verified staff session", async () => {
    // A member gets 404: the operations API does not acknowledge itself to non-staff.
    const member = await createMember();
    expect((await call("/ops/overview", { token: member.token })).status).toBe(404);
    expect((await call("/ops/requests", { token: member.token })).status).toBe(404);

    const staffEmail = uniqueEmail("ops");
    const { identity } = await import("../src/index");
    const { inviteToken } = await identity.createStaffAccount({ email: staffEmail, displayName: "New Moderator", roles: ["moderator"] }, staff.admin.actor);
    await identity.acceptStaffInvite(inviteToken, PASSWORD);
    const login = await call("/auth/login", { body: { email: staffEmail, password: PASSWORD, client: "web" } });
    expect(login.body.data).toMatchObject({ kind: "staff", mfaEnrolmentRequired: true });
    const cookie = cookieFrom(login.headers);
    const blocked = await call("/ops/overview", { cookie });
    expect(blocked.status).toBe(401);
    expect(blocked.body.error).toMatchObject({ code: "MFA_REQUIRED", details: { enrol: true } });

    const enrol = await call("/auth/mfa/enrol", { method: "POST", cookie, headers: { origin: ORIGIN } });
    expect(enrol.body.data.uri).toMatch(/^otpauth:\/\/totp\//);
    const confirm = await call("/auth/mfa/confirm", { cookie, body: { code: totpCode(enrol.body.data.secret) }, headers: { origin: ORIGIN } });
    expect(confirm.body.data.recoveryCodes).toHaveLength(10);
    expect((await call("/ops/overview", { cookie })).status).toBe(200);

    // A later sign-in must present the second factor again.
    const next = cookieFrom((await call("/auth/login", { body: { email: staffEmail, password: PASSWORD, client: "web" } })).headers);
    expect((await call("/ops/overview", { cookie: next })).body.error).toMatchObject({ code: "MFA_REQUIRED", details: { enrol: false } });
    expect((await call("/auth/login", { body: { email: staffEmail, password: PASSWORD, client: "mobile" } })).status).toBe(403);
  });

  it("each staff role reaches only its own functions", async () => {
    const student = await createMember();
    const { id: requestId } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
    const decision = { decision: "approve", reason: "Eligible tutoring request." };
    for (const [role, session] of Object.entries({ finance: staff.finance, support: staff.support, verifier: staff.verifier })) {
      expect((await call(`/ops/requests/${requestId}/decision`, { token: session.token, body: decision })).status, role).toBe(403);
    }
    expect((await call(`/ops/requests/${requestId}/decision`, { token: staff.moderator.token, body: decision })).status).toBe(200);

    const booking = await completedBooking(staff);
    const [transfer] = await q<{ id: string }>("SELECT id FROM transfers WHERE booking_id = $1", [booking.bookingId]);
    for (const [role, session] of Object.entries({ moderator: staff.moderator, support: staff.support, verifier: staff.verifier })) {
      expect((await call(`/ops/payouts/${transfer!.id}/release`, { method: "POST", token: session.token })).status, role).toBe(403);
      expect((await call("/ops/reconciliation", { method: "POST", token: session.token })).status, role).toBe(403);
      expect((await call("/ops/ledger", { token: session.token })).status, role).toBe(403);
    }
    expect((await call(`/ops/payouts/${transfer!.id}/release`, { method: "POST", token: staff.finance.token })).status).toBe(200);

    // What each role sees on the overview differs.
    const keys = async (token: string) => ((await call("/ops/overview", { token })).body.data.queues as Array<{ key: string }>).map((queue) => queue.key);
    expect(await keys(staff.verifier.token)).toEqual(["verification"]);
    expect(await keys(staff.finance.token)).toEqual(["cases", "exceptions", "payouts"]);
    expect(await keys(staff.moderator.token)).toEqual(["requests", "proposals", "listings", "moderation", "appeals"]);
    expect((await call("/ops/overview", { token: staff.moderator.token })).body.data.headline).toBeNull();
    expect((await call("/ops/overview", { token: staff.finance.token })).body.data.headline).not.toBeNull();
  });

  it("privileged actions are audited with actor, time, action, reason and target", async () => {
    const student = await createMember();
    const { id } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
    await call(`/ops/requests/${id}/decision`, { token: staff.moderator.token, body: { decision: "reject", reason: "Outside the launch service scope." } });
    const events = await admin.listAuditEvents(staff.admin.actor, { objectType: "request", objectId: id });
    const decision = events.find((e) => e.action === "request.reject")!;
    expect(decision).toMatchObject({ actor_id: staff.moderator.actor.accountId, actor_kind: "staff", reason: "Outside the launch service scope.", object_id: id });
    expect(Date.parse(decision.created_at)).toBeGreaterThan(Date.now() - 60_000);
    await expectAppError(admin.listAuditEvents(staff.support.actor), "FORBIDDEN");
  });

  it("only administrators manage staff, settings and automation keys; role changes end the person's sessions", async () => {
    for (const other of [staff.moderator, staff.finance, staff.support, staff.verifier]) {
      await expectAppError(admin.listStaff(other.actor), "FORBIDDEN");
      await expectAppError(admin.updateSetting(other.actor, "payments.payout_release", "auto", "Trying to switch payouts to automatic."), "FORBIDDEN");
      await expectAppError(automation.createAutomationKey(other.actor, { name: "x", scopes: ["metrics:read"] }), "FORBIDDEN");
    }
    await expectAppError(admin.updateSetting(staff.admin.actor, "payments.currency", "USD", "Trying an unsupported currency."), "VALIDATION");
    await admin.updateSetting(staff.admin.actor, "marketplace.request_expiry_days", 21, "Longer window during the pilot.");
    const settings = await admin.listSettings(staff.admin.actor);
    expect(settings.find((s) => s.key === "marketplace.request_expiry_days")?.value).toBe(21);

    const temp = await createStaff(["support"]);
    await admin.setStaffRoles(staff.admin.actor, temp.actor.accountId, ["verifier"], "Moved to the verification team.");
    expect((await call("/ops/overview", { token: temp.token })).status).toBe(401);
    await expectAppError(admin.setStaffRoles(staff.admin.actor, staff.admin.actor.accountId, ["support"], "Removing my own admin role."), "FORBIDDEN");
    await expectAppError(admin.suspendAccount(staff.admin.actor, staff.admin.actor.accountId, "Suspending myself by mistake."), "FORBIDDEN");
    // Support can view members but cannot suspend them.
    const member = await createMember();
    await expectAppError(admin.suspendAccount(staff.support.actor, member.actor.accountId, "Support trying to suspend a member."), "FORBIDDEN");
  });
});

describe("automation interface (AUTO-01)", () => {
  it("scoped keys read aggregates only; a key without the scope, or revoked, is refused", async () => {
    const { key, id } = await automation.createAutomationKey(staff.admin.actor, { name: "n8n weekly report", scopes: ["metrics:read", "queues:read"] });
    expect(await q("SELECT 1 FROM automation_keys WHERE key_hash = $1", [key])).toHaveLength(0);
    const metrics = await call("/automation/metrics/weekly", { token: key });
    expect(metrics.status).toBe(200);
    expect(metrics.body.data).toHaveProperty("gmv_minor");
    expect(JSON.stringify(metrics.body.data)).not.toMatch(/@example\.test/);
    expect((await call("/automation/queues", { token: key })).body.data.map((row: { queue: string }) => row.queue)).toContain("request_review");
    expect((await call("/automation/retention/candidates", { token: key })).status).toBe(403);
    expect((await call("/automation/metrics/weekly")).status).toBe(401);
    expect((await call("/automation/metrics/weekly", { token: "ack_not-a-real-key" })).status).toBe(401);
    // An automation key is not a user session.
    expect((await call("/me", { token: key })).status).toBe(401);
    expect((await call("/ops/overview", { token: key })).status).toBe(401);
    await automation.revokeAutomationKey(staff.admin.actor, id);
    expect((await call("/automation/metrics/weekly", { token: key })).status).toBe(401);
  });

  it("retention candidates only ever include people who opted in to marketing", async () => {
    const optedIn = await completedBooking(staff);
    const optedOut = await completedBooking(staff);
    const { identity } = await import("../src/index");
    await identity.updateConsent(optedIn.student.actor, { marketingConsent: true, analyticsConsent: false });
    await ownerQuery(
      "UPDATE bookings SET created_at = now() - interval '31 days', completed_at = now() - interval '30 days' WHERE id = ANY($1::uuid[])",
      [[optedIn.bookingId, optedOut.bookingId]],
    );
    const result = await automation.retentionCandidates();
    expect(result.contactable.map((c) => c.email)).toEqual([optedIn.student.email]);
    expect(result.not_contactable).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(result)).not.toContain(optedOut.student.email);
  });

  it("only treats an event as delivered when the receiver explicitly acknowledges it", async () => {
    // n8n answers 200 with an empty body when a workflow fails before its respond node.
    const { createServer } = await import("node:http");
    let mode: "empty" | "ack" | "rejected" = "empty";
    const server = createServer((req, res) => {
      req.resume();
      req.on("end", () => {
        if (mode === "rejected") res.writeHead(401, { "content-type": "application/json" }).end('{"received":false,"error":"Signature mismatch"}');
        else if (mode === "ack") res.writeHead(200, { "content-type": "application/json" }).end('{"received":true}');
        else res.writeHead(200).end();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const config = loadConfig();
    const previous = config.automation.webhookUrl;
    config.automation.webhookUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/webhook/afterclass-events`;
    try {
      await ownerQuery("UPDATE outbox SET delivered_at = now() WHERE delivered_at IS NULL");
      const student = await createMember();
      await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });

      const silent = await automation.dispatchOutbox();
      expect(silent.delivered).toBe(0);
      expect(silent.failed).toBeGreaterThanOrEqual(1);
      const [row] = await q<{ last_error: string; delivered_at: string | null }>("SELECT last_error, delivered_at FROM outbox WHERE delivered_at IS NULL ORDER BY occurred_at DESC LIMIT 1");
      expect(row!.last_error).toMatch(/without acknowledging/);

      mode = "rejected";
      await ownerQuery("UPDATE outbox SET available_at = now(), locked_until = NULL WHERE delivered_at IS NULL");
      expect((await automation.dispatchOutbox()).delivered).toBe(0);

      mode = "ack";
      await ownerQuery("UPDATE outbox SET available_at = now(), locked_until = NULL WHERE delivered_at IS NULL");
      const acknowledged = await automation.dispatchOutbox();
      expect(acknowledged.delivered).toBeGreaterThanOrEqual(1);
      expect(acknowledged.failed).toBe(0);
    } finally {
      config.automation.webhookUrl = previous;
      await new Promise((resolve) => server.close(resolve));
    }
  });

  it("delivers signed events from the outbox, retries with backoff, dead-letters and replays with an audit entry", async () => {
    const config = loadConfig();
    const previous = config.automation.webhookUrl;
    config.automation.webhookUrl = "https://n8n.example.test/webhook/afterclass";
    try {
      await ownerQuery("UPDATE outbox SET delivered_at = now() WHERE delivered_at IS NULL");
      const student = await createMember();
      const { id: requestId } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
      await requests.decideRequest(staff.moderator.actor, requestId, { decision: "approve", reason: "Eligible tutoring request." });

      const received: Array<{ body: string; headers: Record<string, string> }> = [];
      const ok = await automation.dispatchOutbox({
        sender: async (_url, body, headers) => {
          received.push({ body, headers });
          return { ok: true, status: 200 };
        },
      });
      expect(ok.delivered).toBeGreaterThanOrEqual(3);
      const approved = received.map((r) => ({ ...r, event: JSON.parse(r.body) })).find((r) => r.event.event_type === "request.approved")!;
      expect(approved.event).toMatchObject({ schema_version: 1, aggregate_type: "request", aggregate_id: requestId });
      expect(approved.event.payload).toEqual({ request_id: requestId, subject: "Statistics", category: "Business & quantitative skills", buyer_type: "student", direct: false });
      // The receiver can verify the signature with the shared secret, and de-duplicate on the event id.
      expect(verifySignedPayload(config.automation.signingSecret, approved.body, approved.headers[AUTOMATION_SIGNATURE_HEADER]!)).toEqual({ ok: true });
      expect(approved.headers[AUTOMATION_EVENT_ID_HEADER]).toBe(approved.event.event_id);
      // No personal data travels in events.
      for (const item of received) {
        expect(item.body).not.toContain(student.email);
        expect(item.body).not.toContain(student.actor.displayName);
        expect(item.body).not.toContain(REQUEST_INPUT.learningGoal);
      }
      expect((await automation.dispatchOutbox({ sender: async () => ({ ok: true, status: 200 }) })).delivered).toBe(0);

      // A failing receiver: the event is retried later, then dead-lettered.
      await requests.cancelRequest(student.actor, requestId, "Testing delivery failure handling.");
      const { id: second } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
      const failing = async () => ({ ok: false, status: 503 });
      const first = await automation.dispatchOutbox({ sender: failing });
      expect(first.failed).toBeGreaterThanOrEqual(1);
      const [pending] = await q<{ id: string; attempts: number; last_error: string; wait: number }>(
        "SELECT id, attempts, last_error, extract(epoch FROM available_at - now())::int AS wait FROM outbox WHERE aggregate_id = $1 AND delivered_at IS NULL",
        [second],
      );
      expect(pending).toMatchObject({ attempts: 1, last_error: "Receiver responded 503" });
      expect(pending!.wait).toBeGreaterThan(15);
      expect((await automation.dispatchOutbox({ sender: failing })).failed).toBe(0);
      await ownerQuery("UPDATE outbox SET attempts = 7, available_at = now() WHERE id = $1", [pending!.id]);
      expect((await automation.dispatchOutbox({ sender: failing })).deadLettered).toBe(1);

      const status = await automation.getOutboxStatus(staff.admin.actor);
      expect(status.deadLettered).toBe(1);
      await expectAppError(automation.replayOutboxEvent(staff.moderator.actor, pending!.id, "Not allowed to replay."), "FORBIDDEN");
      await automation.replayOutboxEvent(staff.admin.actor, pending!.id, "Receiver was down; replaying after recovery.");
      expect((await automation.dispatchOutbox({ sender: async () => ({ ok: true, status: 200 }) })).delivered).toBe(1);
      expect(await q("SELECT 1 FROM audit_events WHERE action = 'automation.event_replayed' AND object_id = $1", [pending!.id])).toHaveLength(1);
    } finally {
      config.automation.webhookUrl = previous;
    }
  });

  it("backoff grows exponentially, is capped at an hour and is jittered", () => {
    expect(automation.backoffSeconds(1, () => 0.5)).toBe(30);
    expect(automation.backoffSeconds(3, () => 0.5)).toBe(120);
    expect(automation.backoffSeconds(20, () => 0.5)).toBe(3600);
    expect(automation.backoffSeconds(2, () => 0)).toBe(45);
    expect(automation.backoffSeconds(2, () => 1)).toBe(75);
  });

  it("assist functions advise only: suggestions name reasons and always leave the decision with a person", async () => {
    await createApprovedTalent(staff.verifier, { name: "Suggested Tutor", skills: ["statistics"] });
    const student = await createMember();
    const { id } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
    const suggestions = await automation.suggestTalentForRequest(staff.moderator.actor, id);
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0]!.reasons[0]).toBe("Verified in Statistics");
    // Suggesting someone creates no proposal, booking or notification.
    expect(await q("SELECT 1 FROM proposals WHERE request_id = $1", [id])).toHaveLength(0);
    const classified = automation.classifyRequestText("I need someone to write my dissertation on regression in SPSS");
    expect(classified.needsHumanReview).toBe(true);
    expect(classified.screening.verdict).toBe("likely_prohibited");
    expect(classified.suggestedSubjects.map((s) => s.slug)).toEqual(expect.arrayContaining(["statistics", "spss"]));
    await expectAppError(automation.suggestTalentForRequest(student.actor, id), "NOT_FOUND");
  });
});

describe("analytics (GROW-02)", () => {
  it("reports marketplace figures to analytics staff only, using the documented definitions", async () => {
    const figures = await admin.getMarketplaceAnalytics(staff.finance.actor, 30);
    expect(figures.paidBookings).toBeGreaterThanOrEqual(3);
    expect(figures.gmvMinor).toBe(figures.paidBookings * 5000);
    expect(figures.platformFeesMinor).toBe(figures.paidBookings * 1250);
    // Requests opened minutes ago have no complete 24-hour window, so no match rate is claimed.
    expect(figures.matchRate24h).toBeNull();
    expect(figures.byChannel.map((c) => c.channel)).toContain("Direct students");
    const growth = await admin.getGrowthAnalytics(staff.admin.actor, 30);
    expect(growth.funnel[0]!.count).toBeGreaterThan(growth.funnel[4]!.count);
    expect(growth.sources.every((s) => ["Not shared", "Direct / unknown"].includes(s.source))).toBe(true);
    for (const other of [staff.moderator, staff.support, staff.verifier]) {
      await expectAppError(admin.getMarketplaceAnalytics(other.actor), "FORBIDDEN");
    }
  });

  it("lets a member export their own data, and privacy staff export on request, but nobody else", async () => {
    const member = await createMember({ name: "Export Me" });
    const mine = await admin.exportAccountData(member.actor, member.actor.accountId);
    expect((mine.account as { email: string }).email).toBe(member.email);
    const other = await createMember();
    await expectAppError(admin.exportAccountData(other.actor, member.actor.accountId), "NOT_FOUND");
    await expectAppError(admin.exportAccountData(staff.moderator.actor, member.actor.accountId), "FORBIDDEN");
    expect(await admin.exportAccountData(staff.admin.actor, member.actor.accountId)).toHaveProperty("policy_acceptances");
  });
});
