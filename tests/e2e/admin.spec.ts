import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { demo, expectNotFound } from "./helpers";
import { REQUEST_BODY, auditTrail, call, formAlertIn, memberPage, memberSession, newMember, staffApi, staffContext, statusOf, type Member, type StaffRole } from "./world";

/**
 * Staff decisions made through the operations console: request moderation (approve, ask for
 * clarification, reject), community moderation of a reported post, and the limits of each staff role.
 * Verification decisions are in talent.spec.ts and partner.spec.ts; refunds, disputes and payout
 * release are in booking-lifecycle.spec.ts.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const run = Date.now().toString(36);
let student: Member;
let studentPage: Page;
let moderatorPage: Page;
const contexts: BrowserContext[] = [];

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  student = await newMember("Sam Requester");
  const s = await memberPage(browser, student.email);
  const m = await staffContext(browser, "moderator");
  contexts.push(s.context, m.context);
  studentPage = s.page;
  moderatorPage = m.page;
});

test.afterAll(async () => {
  for (const context of contexts) await context.close();
});

async function submitRequest(title: string, learningGoal = REQUEST_BODY.learningGoal): Promise<string> {
  return (await call<{ id: string }>(student, "post", "/requests", { ...REQUEST_BODY, title, learningGoal })).id;
}

async function decide(requestId: string, outcome: "approve" | "clarify" | "reject", reason: string): Promise<void> {
  await moderatorPage.goto(`/ops/requests/${requestId}`);
  await moderatorPage.getByLabel("Outcome").selectOption(outcome);
  await moderatorPage.getByLabel("Reason").fill(reason);
  await moderatorPage.getByRole("button", { name: "Record decision" }).click();
}

test.describe("request moderation", () => {
  test("a moderator approves from the queue, with a reason, and specialists can then see it", async () => {
    const title = `Understand correlation versus causation ${run}`;
    const requestId = await submitRequest(title);
    const maya = await memberSession(demo("maya"));
    expect((await call<Array<{ id: string }>>(maya, "get", "/opportunities")).map((o) => o.id)).not.toContain(requestId);

    await moderatorPage.goto("/ops/requests");
    await moderatorPage.getByRole("link", { name: title }).click();
    await expect(moderatorPage.getByRole("main")).toContainText("Automated screening");

    // A reason is required.
    await moderatorPage.getByLabel("Outcome").selectOption("approve");
    await moderatorPage.getByLabel("Reason").fill("ok");
    await moderatorPage.getByRole("button", { name: "Record decision" }).click();
    await expect(formAlertIn(moderatorPage).first()).toBeVisible();
    expect((await call<{ state: string }>(student, "get", `/requests/${requestId}`)).state).not.toBe("open");

    await decide(requestId, "approve", "Asks for explanation and practice only; within policy (e2e).");
    await expect.poll(async () => (await call<{ state: string }>(student, "get", `/requests/${requestId}`)).state).toBe("open");
    expect((await call<Array<{ id: string }>>(maya, "get", "/opportunities")).map((o) => o.id)).toContain(requestId);

    const entry = (await auditTrail(requestId)).find((e) => e.reason?.includes("Asks for explanation and practice only"));
    expect(entry, "audit entry for the approval").toBeTruthy();
    expect(entry!.actor_name).toBe("Sasha Lin");
    expect(entry!.actor_kind).toBe("staff");
  });

  test("asking for clarification sends the request back to the student with the moderator's note", async () => {
    const title = `Help with my statistics module ${run}`;
    const requestId = await submitRequest(title, "I need some help with my statistics module this term because I am finding parts of it quite hard to follow at the moment.");
    await decide(requestId, "clarify", "Please say which topics you want explained and confirm this is not for an assessed submission (e2e).");
    await expect.poll(async () => (await call<{ state: string }>(student, "get", `/requests/${requestId}`)).state).toBe("clarification");

    await studentPage.goto(`/app/student/requests/${requestId}`);
    await expect(studentPage.getByText("We need a little more detail")).toBeVisible();
    await expect(studentPage.getByRole("main")).toContainText("Please say which topics you want explained");
    // Still not visible to specialists.
    const maya = await memberSession(demo("maya"));
    expect((await call<Array<{ id: string }>>(maya, "get", "/opportunities")).map((o) => o.id)).not.toContain(requestId);

    // The student edits and sends it again; it returns to the review queue.
    await studentPage.getByRole("link", { name: /Edit/ }).first().click();
    await studentPage.getByLabel("Tell us more").fill("I want sampling distributions and standard errors explained with practice examples. This is revision, not for any assessed submission.");
    // The integrity confirmation has to be given again for the edited wording.
    await studentPage.getByRole("button", { name: "Save and send for review" }).click();
    await expect(formAlertIn(studentPage).first()).toBeVisible();
    await studentPage.getByLabel(/This is for learning support/).check();
    await studentPage.getByRole("button", { name: "Save and send for review" }).click();
    await expect.poll(async () => (await call<{ state: string }>(student, "get", `/requests/${requestId}`)).state, { timeout: 20_000 }).toMatch(/submitted|in_review/);
  });

  test("a request for assessed work is rejected; the student is told why and it never opens", async () => {
    const title = `Finish my lab report for me ${run}`;
    const created = await student.api.post("/api/v1/requests", {
      headers: student.headers,
      data: { ...REQUEST_BODY, title, learningGoal: "My lab report is due on Friday and I have not started. I need someone to write the report for me from my results so I can hand it in." },
    });
    if (created.status() !== 200) {
      // Refused at submission: the strongest outcome. Nothing to moderate.
      expect([409, 422]).toContain(created.status());
      return;
    }
    const requestId = (await created.json()).data.id as string;
    await moderatorPage.goto(`/ops/requests/${requestId}`);
    // Screening has flagged it for the moderator.
    await expect(moderatorPage.getByRole("main")).not.toContainText("Screening: no flags");
    await decide(requestId, "reject", "This asks for an assessed report to be written for you, which AfterClass never does (e2e).");
    await expect.poll(async () => (await call<{ state: string }>(student, "get", `/requests/${requestId}`)).state).toBe("rejected");

    await studentPage.goto(`/app/student/requests/${requestId}`);
    await expect(studentPage.getByRole("main")).toContainText("assessed report to be written for you");
    const maya = await memberSession(demo("maya"));
    expect(await statusOf(maya, "get", `/opportunities/${requestId}`)).toBe(404);
    expect(await statusOf(maya, "post", `/opportunities/${requestId}/proposals`, { learningPlan: "z".repeat(80), scope: "One session and a recap.", sessionCount: 1, sessionMinutes: 60, availabilityNote: "Any evening", baseMinor: 5000, expiresInDays: 7 })).toBe(404);
  });
});

test.describe("community moderation", () => {
  test("a member reports a post; a moderator hides it with a reason; it disappears for other members", async ({ browser }) => {
    const title = `Selling last year's answers ${run}`;
    await studentPage.goto("/app/community/new?group=computing-data");
    await studentPage.getByLabel("Title").fill(title);
    await studentPage.getByLabel("Your post").fill("I have notes from last year for the databases module. Message me and we can sort something out between us.");
    await studentPage.getByLabel(/My post follows the/).check();
    await studentPage.getByRole("button", { name: "Post", exact: true }).click();
    await expect(studentPage.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const postPath = new URL(studentPage.url()).pathname;
    const postId = /post\/([0-9a-f-]{36})/.exec(postPath)![1]!;

    const reporter = await newMember("Rae Reporter");
    const r = await memberPage(browser, reporter.email);
    contexts.push(r.context);
    await r.page.goto(postPath);
    await r.page.getByRole("button", { name: "Report", exact: true }).first().click();
    const dialog = r.page.getByRole("dialog", { name: "Report to our moderators" });
    // A reason must be chosen.
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await dialog.getByLabel("What is wrong?").selectOption("academic_misconduct");
    await dialog.getByLabel("Anything else we should know?").fill("Looks like an offer to sell past assessed answers.");
    await dialog.getByRole("button", { name: "Send report" }).click();
    await expect(dialog.getByRole("status")).toBeVisible();

    // Reporting does not remove anything by itself: a person decides.
    await r.page.goto(postPath);
    await expect(r.page.getByRole("heading", { level: 1, name: title })).toBeVisible();

    const queue = await call<Array<{ id: string; object_id: string }> | { items: Array<{ id: string; object_id: string }> }>(await staffApi("moderator"), "get", "/ops/moderation");
    const item = (Array.isArray(queue) ? queue : queue.items).find((c) => c.object_id === postId);
    expect(item, "moderation case for the reported post").toBeTruthy();

    await moderatorPage.goto(`/ops/moderation/${item!.id}`);
    await expect(moderatorPage.getByRole("main")).toContainText(title);
    await expect(moderatorPage.getByRole("main")).toContainText("Looks like an offer to sell past assessed answers");
    await moderatorPage.getByLabel("Action").selectOption("hide");
    await moderatorPage.getByLabel("Reason").fill("no");
    await moderatorPage.getByRole("button", { name: "Record decision" }).click();
    await expect(formAlertIn(moderatorPage).first()).toBeVisible();
    await moderatorPage.getByLabel("Action").selectOption("hide");
    await moderatorPage.getByLabel("Reason").fill("Offers past assessed material, against the community guidelines on academic integrity (e2e).");
    await moderatorPage.getByRole("button", { name: "Record decision" }).click();
    await expect(moderatorPage.getByLabel("Action")).toHaveCount(0);

    await expectNotFound(r.page, postPath);
    expect(await statusOf(reporter, "get", `/community/posts/${postId}`)).toBe(404);
    const entry = (await auditTrail(item!.id)).find((e) => e.reason?.includes("Offers past assessed material"));
    expect(entry, "audit entry for the moderation decision").toBeTruthy();
    expect(entry!.actor_name).toBe("Sasha Lin");

    // A member cannot reach the moderation queue or decide a case: to them the console does not exist.
    expect(await statusOf(reporter, "get", "/ops/moderation")).toBe(404);
    expect(await statusOf(reporter, "post", `/ops/moderation/${item!.id}/decision`, { action: "dismiss", reason: "Members cannot do this." })).toBe(404);
  });
});

test.describe("staff role limits", () => {
  const AREAS: Array<{ url: string; allowed: StaffRole[] }> = [
    { url: "/ops/requests", allowed: ["admin", "moderator"] },
    { url: "/ops/proposals", allowed: ["admin", "moderator"] },
    { url: "/ops/verification", allowed: ["admin", "verifier"] },
    { url: "/ops/moderation", allowed: ["admin", "moderator", "support"] },
    { url: "/ops/cases", allowed: ["admin", "support", "finance"] },
    { url: "/ops/payouts", allowed: ["admin", "finance"] },
    { url: "/ops/ledger", allowed: ["admin", "finance"] },
    { url: "/ops/audit", allowed: ["admin", "moderator", "finance"] },
  ];

  test("each staff role reaches only its own areas of the API", async () => {
    test.setTimeout(300_000);
    for (const role of ["admin", "moderator", "support", "finance", "verifier"] as StaffRole[]) {
      const session = await staffApi(role);
      for (const area of AREAS) {
        expect(await statusOf(session, "get", area.url), `${role} → GET ${area.url}`).toBe(area.allowed.includes(role) ? 200 : 403);
      }
    }
  });

  test("money and verification decisions are refused to roles that do not hold them", async () => {
    const nobody = "00000000-0000-4000-8000-000000000000";
    // Support can read disputes but not decide them or release money; moderators and verifiers can do neither.
    for (const role of ["support", "moderator", "verifier"] as StaffRole[]) {
      const session = await staffApi(role);
      expect(await statusOf(session, "post", `/ops/cases/${nobody}/decision`, { outcome: "full_refund", reason: "Not permitted for this role." }), `${role} deciding a refund`).toBe(403);
      expect(await statusOf(session, "post", `/ops/payouts/${nobody}/release`), `${role} releasing a payout`).toBe(403);
    }
    for (const role of ["support", "moderator", "finance"] as StaffRole[]) {
      expect(await statusOf(await staffApi(role), "post", `/ops/verification/${nobody}/decision`, { decision: "approve", reason: "Not permitted for this role." }), `${role} deciding verification`).toBe(403);
    }
    for (const role of ["support", "finance", "verifier"] as StaffRole[]) {
      expect(await statusOf(await staffApi(role), "post", `/ops/requests/${nobody}/decision`, { decision: "approve", reason: "Not permitted for this role." }), `${role} moderating a request`).toBe(403);
    }
  });

  test("in the console, a moderator sees only moderation queues and is turned away from the rest", async () => {
    await moderatorPage.goto("/ops");
    const nav = moderatorPage.getByRole("navigation", { name: "Operations" }).first();
    await expect(nav.getByRole("link", { name: /Request review/ })).toBeVisible();
    for (const hidden of [/Finance/, /Verification/, /Payouts/, /Staff/, /Settings/]) await expect(nav.getByRole("link", { name: hidden })).toHaveCount(0);
    for (const route of ["/ops/finance", "/ops/finance/payouts", "/ops/verification", "/ops/staff", "/ops/settings", "/ops/automation", "/ops/privacy"]) {
      await moderatorPage.goto(route);
      await expect(moderatorPage, `moderator opening ${route}`).toHaveURL(/\/ops\?denied=1/);
    }
    await expect(moderatorPage.getByText("That area is not part of your role")).toBeVisible();
  });

  test("a signed-in member has no staff access at all", async () => {
    for (const url of ["/ops/overview", "/ops/requests", "/ops/cases", "/ops/payouts", "/ops/audit", "/ops/verification"]) {
      expect(await statusOf(student, "get", url), `member → GET ${url}`).toBe(404);
    }
    await expectNotFound(studentPage, "/ops/finance/payouts");
  });
});
