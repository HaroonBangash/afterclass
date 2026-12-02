import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { demo, expectNotFound, latestMailLink } from "./helpers";
import {
  PROPOSAL_BODY,
  auditTrail,
  call,
  formAlertIn,
  memberPage,
  memberSession,
  newMember,
  payThroughCheckout,
  sessionTimeArrives,
  staffApi,
  staffContext,
  statusOf,
  type Member,
} from "./world";

/**
 * A partner organisation from application to a completed, invoiced booking, with its team's
 * permissions and its isolation from other organisations — through the real forms.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const run = Date.now().toString(36);
const orgName = `Harbour Study Partners ${run}`;
const requestTitle = `Explain hypothesis testing to an evening learner ${run}`;

let owner: Member;
let coordinator: Member;
let viewer: Member;
let ownerPage: Page;
let coordinatorPage: Page;
let viewerPage: Page;
let verifierPage: Page;
let orgId = "";
let base = "";
let learnerRefId = "";
let requestId = "";
let bookingId = "";
const contexts: BrowserContext[] = [];

const APPLICATION = {
  orgType: "tutoring_agency",
  country: "GB",
  serviceDescription: "We arrange one-to-one tutoring and study-skills coaching for adult learners on part-time university courses. Tutors explain concepts and give feedback on practice work only.",
  learnerAuthorisationProcess: "Each learner signs our service agreement, which names the support requested and what may be shared with a tutor.",
  representativeRole: "Director",
  authorityConfirmed: true,
  integrityConfirmed: true,
};

/** A second, approved organisation created through the API, for the isolation checks. */
async function otherApprovedOrg(name: string): Promise<{ owner: Member; orgId: string }> {
  const other = await newMember(`Owner of ${name}`, "partner");
  const created = await call<{ id?: string; orgId?: string }>(other, "post", "/organisations", { ...APPLICATION, legalName: name, billingEmail: other.email });
  const id = (created.orgId ?? created.id)!;
  const verifier = await staffApi("verifier");
  const cases = await call<Array<{ id: string; subject_name: string }> | { items: Array<{ id: string; subject_name: string }> }>(verifier, "get", "/ops/verification?kind=organisation&status=pending");
  const list = Array.isArray(cases) ? cases : cases.items;
  const mine = list.find((item) => item.subject_name === name);
  expect(mine, `verification case for ${name}`).toBeTruthy();
  await call(verifier, "post", `/ops/verification/${mine!.id}/decision`, { decision: "approve", reason: "Legitimate tutoring organisation (e2e set-up)." });
  return { owner: other, orgId: id };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  owner = await newMember("Ada Owner", "partner");
  coordinator = await newMember("Cory Coordinator");
  viewer = await newMember("Vic Viewer");
  const o = await memberPage(browser, owner.email);
  const c = await memberPage(browser, coordinator.email);
  const v = await memberPage(browser, viewer.email);
  const staff = await staffContext(browser, "verifier");
  contexts.push(o.context, c.context, v.context, staff.context);
  ownerPage = o.page;
  coordinatorPage = c.page;
  viewerPage = v.page;
  verifierPage = staff.page;
});

test.afterAll(async () => {
  for (const context of contexts) await context.close();
});

test("an organisation applies and can do nothing on the marketplace until a person verifies it", async () => {
  await ownerPage.goto("/app/partner/apply");
  await ownerPage.getByLabel("Registered legal name").fill(orgName);
  await ownerPage.getByLabel("Type of organisation").selectOption("tutoring_agency");
  await ownerPage.getByLabel("Website").fill("https://harbour-study.example.org");
  await ownerPage.getByLabel("What services do you provide to learners?").fill(APPLICATION.serviceDescription);
  await ownerPage.getByLabel("How do your learners agree to specialist support?").fill(APPLICATION.learnerAuthorisationProcess);
  await ownerPage.getByLabel("Your role in the organisation").fill("Director");
  await ownerPage.getByLabel("Billing email").fill(owner.email);

  // The declarations are required.
  await ownerPage.getByRole("button", { name: "Submit application" }).click();
  await expect(formAlertIn(ownerPage).first()).toBeVisible();
  await expect(ownerPage.getByLabel("Registered legal name")).toHaveValue(orgName);

  await ownerPage.getByLabel(/I am authorised to act for this organisation/).check();
  await ownerPage.getByLabel(/does not provide, arrange or advertise completed assessed work/).check();
  await ownerPage.getByRole("button", { name: "Submit application" }).click();
  await ownerPage.waitForURL(/\/app\/partner\/[0-9a-f-]{36}/);
  orgId = /partner\/([0-9a-f-]{36})/.exec(ownerPage.url())![1]!;
  base = `/app/partner/${orgId}`;
  await expect(ownerPage.getByText("Your organisation is awaiting verification")).toBeVisible();

  // Registered is not verified: no requests, no learner references, no invitations.
  await ownerPage.goto(`${base}/requests/new`);
  await expect(ownerPage.getByText("Available once your organisation is verified")).toBeVisible();
  expect(await statusOf(owner, "post", "/requests", { subjectSlug: "statistics", title: "Should not be possible yet", learningGoal: "x".repeat(60), level: "undergraduate", institutionalRules: "Tutoring only", preferredTimes: "Evenings", timezone: "Europe/London", budgetMinor: 5000, sessionCount: 1, integrityAck: true, orgId })).not.toBe(200);
});

test("a verifier approves the organisation with a reason; another is rejected and told why", async ({ browser }) => {
  await verifierPage.goto("/ops/verification");
  await verifierPage.getByRole("link", { name: orgName }).click();
  await expect(verifierPage.getByRole("main")).toContainText("one-to-one tutoring and study-skills coaching");
  const caseId = /verification\/([0-9a-f-]{36})/.exec(verifierPage.url())![1]!;
  await verifierPage.getByLabel("Outcome").selectOption("approve");
  await verifierPage.getByLabel("Reason").fill("Website and description show tutoring and coaching only; learner agreement process is clear (e2e).");
  await verifierPage.getByRole("button", { name: "Record decision" }).click();
  await expect(verifierPage.getByText("Decision recorded")).toBeVisible();
  const decision = (await auditTrail(caseId)).find((entry) => entry.reason?.includes("learner agreement process is clear"));
  expect(decision, "audit entry for the approval").toBeTruthy();
  expect(decision!.actor_name).toBe("Dana Whitfield");

  await ownerPage.goto(base);
  await expect(ownerPage.getByText("Your organisation is awaiting verification")).toHaveCount(0);

  // A second applicant whose description is an essay-writing service is rejected.
  const rejectedName = `Essays Delivered ${run}`;
  const rejectedOwner = await newMember("Rex Rejected", "partner");
  const created = await call<{ id?: string; orgId?: string }>(rejectedOwner, "post", "/organisations", {
    ...APPLICATION,
    legalName: rejectedName,
    billingEmail: rejectedOwner.email,
    serviceDescription: "We connect busy students with graduates who help them get their coursework and dissertations finished to a high standard before the deadline every time.",
  });
  const rejectedOrgId = (created.orgId ?? created.id)!;
  await verifierPage.goto("/ops/verification");
  await verifierPage.getByRole("link", { name: rejectedName }).click();
  await verifierPage.getByLabel("Outcome").selectOption("reject");
  await verifierPage.getByLabel("Reason").fill("The described service is completing assessed work for students, which AfterClass does not support (e2e).");
  await verifierPage.getByRole("button", { name: "Record decision" }).click();
  await expect(verifierPage.getByText("Decision recorded")).toBeVisible();

  const rejected = await memberPage(browser, rejectedOwner.email);
  contexts.push(rejected.context);
  await rejected.page.goto(`/app/partner/${rejectedOrgId}`);
  await expect(rejected.page.getByRole("main")).toContainText("application was not approved");
  await expect(rejected.page.getByRole("main")).toContainText("completing assessed work for students");
  await rejected.page.goto(`/app/partner/${rejectedOrgId}/requests/new`);
  await expect(rejected.page.getByLabel("What do you want to learn?")).toHaveCount(0);
});

test("the owner records a learner's authority without identifying them", async () => {
  await ownerPage.goto(`${base}/learners`);
  await ownerPage.getByLabel("Your own label").fill("Evening cohort A");
  await ownerPage.getByLabel("What support is this learner seeking?").fill("Help understanding introductory statistics for a part-time degree.");
  await ownerPage.getByLabel("How did the learner authorise this?").selectOption("service_agreement");
  await ownerPage.getByLabel("Your reference for that authority").fill(`Service agreement HSP-${run}`);
  await ownerPage.getByLabel("What does the learner's institution allow?").fill("Tutoring and explanation only; no work on assessed submissions.");
  await ownerPage.getByLabel("What has the learner agreed can be shared with a specialist?").fill("Subject, level and availability only.");

  // Both confirmations are required.
  await ownerPage.getByRole("button", { name: "Create learner reference" }).click();
  await expect(formAlertIn(ownerPage).first()).toBeVisible();

  await ownerPage.getByLabel("This learner is an adult aged 18 or over.").check();
  await ownerPage.getByLabel(/The learner knows that a specialist arranged through AfterClass/).check();
  await ownerPage.getByRole("button", { name: "Create learner reference" }).click();
  await expect(ownerPage.getByRole("status").filter({ hasText: /Learner reference AC-L\d+ created/ })).toBeVisible();

  const learners = await call<Array<{ id: string; pseudonym: string }>>(owner, "get", `/organisations/${orgId}/learners`);
  expect(learners).toHaveLength(1);
  expect(learners[0]!.pseudonym).toMatch(/^AC-L\d+$/);
  learnerRefId = learners[0]!.id;
});

test("the owner invites a coordinator and a viewer; each accepts from their own email, and only the invited address can", async () => {
  await ownerPage.goto(`${base}/team`);
  for (const [person, role] of [
    [coordinator, "coordinator"],
    [viewer, "viewer"],
  ] as const) {
    await ownerPage.getByLabel("Work email address").fill(person.email);
    await ownerPage.getByLabel("Role", { exact: true }).selectOption(role);
    await ownerPage.getByRole("button", { name: "Send invitation" }).click();
    await expect(ownerPage.getByRole("status").filter({ hasText: `Invitation sent to ${person.email}` })).toBeVisible();
  }
  // The owner role cannot be handed out by invitation.
  expect(await statusOf(owner, "post", `/organisations/${orgId}/team/invitations`, { email: "someone@e2e.afterclass.example", role: "owner" })).not.toBe(200);

  // The viewer, signed in with a different address, cannot use the coordinator's invitation.
  const coordinatorLink = await latestMailLink(coordinatorPage, coordinator.email, "/invite");
  await viewerPage.goto(coordinatorLink);
  await expect(viewerPage.getByText("You are signed in with a different address")).toBeVisible();
  await expect(viewerPage.getByRole("button", { name: "Accept invitation" })).toHaveCount(0);

  await coordinatorPage.goto(coordinatorLink);
  await expect(coordinatorPage.getByRole("heading", { level: 1 })).toContainText(orgName);
  await coordinatorPage.getByRole("button", { name: "Accept invitation" }).click();
  await coordinatorPage.waitForURL(new RegExp(`/app/partner/${orgId}`));

  // An invitation works once.
  await coordinatorPage.goto(coordinatorLink);
  await expect(coordinatorPage.getByText("This invitation is no longer valid")).toBeVisible();

  const viewerLink = await latestMailLink(viewerPage, viewer.email, "/invite");
  await viewerPage.goto(viewerLink);
  await viewerPage.getByRole("button", { name: "Accept invitation" }).click();
  await viewerPage.waitForURL(new RegExp(`/app/partner/${orgId}`));

  const team = await call<{ members: Array<{ display_name: string; role: string }> } | Array<{ display_name: string; role: string }>>(owner, "get", `/organisations/${orgId}/team`);
  const members = Array.isArray(team) ? team : team.members;
  expect(members.map((m) => m.role).sort()).toEqual(["coordinator", "owner", "viewer"]);
});

test("roles limit what each person can do, on the page and on the server", async () => {
  // A viewer can read requests but cannot create learner references, requests or invitations.
  await viewerPage.goto(`${base}/requests`);
  await expect(viewerPage.getByRole("heading", { level: 1 })).toBeVisible();
  await viewerPage.goto(`${base}/requests/new`);
  await expect(viewerPage.getByLabel("What do you want to learn?")).toHaveCount(0);
  await viewerPage.goto(`${base}/team`);
  await expect(viewerPage.getByLabel("Work email address")).toHaveCount(0);
  expect(await statusOf(viewer, "post", `/organisations/${orgId}/learners`, { purpose: "Trying to add a learner as a viewer", authorityBasis: "written_consent", authorityReference: "none", institutionalLimits: "none", dataSharingBasis: "nothing at all", adultConfirmed: true, learnerInformed: true })).toBe(403);
  expect(await statusOf(viewer, "post", `/organisations/${orgId}/team/invitations`, { email: "friend@e2e.afterclass.example", role: "viewer" })).toBe(403);
  expect(await statusOf(viewer, "get", `/organisations/${orgId}/learners`)).toBe(403);
  // A coordinator runs requests but does not manage the team.
  expect(await statusOf(coordinator, "post", `/organisations/${orgId}/team/invitations`, { email: "friend@e2e.afterclass.example", role: "viewer" })).toBe(403);
  await coordinatorPage.goto(`${base}/team`);
  await expect(coordinatorPage.getByText("Only the owner manages the team")).toBeVisible();

  // The owner changes the viewer to billing; billing sees invoices but still cannot post requests.
  await ownerPage.goto(`${base}/team`);
  await ownerPage.getByLabel("Role for Vic Viewer").selectOption("billing");
  await ownerPage.locator("form", { has: ownerPage.getByLabel("Role for Vic Viewer") }).getByRole("button", { name: "Change role" }).click();
  await expect(ownerPage.getByRole("status").filter({ hasText: "Role updated." })).toBeVisible();
  await viewerPage.goto(`${base}/invoices`);
  await expect(viewerPage.getByRole("heading", { level: 1 })).toContainText(/Invoices/);
  expect(await statusOf(viewer, "get", `/organisations/${orgId}/spending`)).toBe(200);
  await viewerPage.goto(`${base}/requests/new`);
  await expect(viewerPage.getByLabel("What do you want to learn?")).toHaveCount(0);
  // Nobody but the owner can make someone an owner or change roles.
  expect(await statusOf(coordinator, "patch", `/organisations/${orgId}/team/members/${"00000000-0000-4000-8000-000000000000"}`, { role: "owner" })).not.toBe(200);
});

test("a partner request goes through the same integrity review as anyone's", async () => {
  await coordinatorPage.goto(`${base}/requests/new`);
  await coordinatorPage.getByLabel("Authorised learner").selectOption(learnerRefId);
  await coordinatorPage.getByLabel("Subject").selectOption("statistics");
  const badTitle = `Coursework completed for our client ${run}`;
  await coordinatorPage.getByLabel("What do you want to learn?").fill(badTitle);
  await coordinatorPage.getByLabel("Tell us more").fill("Our client needs someone to write the assignment for their statistics module and complete the coursework for them by Friday.");
  // The warning appears for partners exactly as it does for students.
  await expect(coordinatorPage.getByText("This reads like something we cannot help with")).toBeVisible();
  await coordinatorPage.getByLabel("What does your course allow?").fill("Unknown.");
  await coordinatorPage.getByLabel("When suits you?").fill("Any time");
  await coordinatorPage.getByLabel(/This is for learning support/).check();
  await coordinatorPage.getByRole("button", { name: "Send for review" }).click();
  await coordinatorPage.waitForLoadState("networkidle");

  // Whether it was refused outright or held for a moderator, it is never open to specialists.
  const maya = await memberSession(demo("maya"));
  const opportunities = await call<Array<{ title: string }>>(maya, "get", "/opportunities");
  expect(opportunities.map((o) => o.title)).not.toContain(badTitle);
  const orgRequests = await call<Array<{ id: string; title: string; state: string; screening?: { verdict?: string } }>>(coordinator, "get", `/requests?orgId=${orgId}`);
  const bad = orgRequests.find((r) => r.title === badTitle);
  if (bad) {
    expect(bad.state).not.toBe("open");
    // A moderator sees it flagged and rejects it; the partner is told why.
    const moderator = await staffApi("moderator");
    const queue = await call<Array<{ id: string; screening?: { verdict: string } }> | { items: Array<{ id: string; screening?: { verdict: string } }> }>(moderator, "get", "/ops/requests");
    const flagged = (Array.isArray(queue) ? queue : queue.items).find((r) => r.id === bad.id);
    expect(flagged, "the request is waiting for a human reviewer").toBeTruthy();
    expect(flagged!.screening?.verdict).not.toBe("clear");
    await call(moderator, "post", `/ops/requests/${bad.id}/decision`, { decision: "reject", reason: "This asks for assessed coursework to be completed for the learner (e2e)." });
    await coordinatorPage.goto(`${base}/requests/${bad.id}`);
    await expect(coordinatorPage.getByRole("main")).toContainText("assessed coursework to be completed");
  } else {
    await expect(formAlertIn(coordinatorPage).first()).toBeVisible();
  }
});

test("the coordinator posts an eligible request for the learner, chooses a proposal and pays", async () => {
  await coordinatorPage.goto(`${base}/requests/new`);
  await coordinatorPage.getByLabel("Authorised learner").selectOption(learnerRefId);
  await coordinatorPage.getByLabel("Subject").selectOption("statistics");
  await coordinatorPage.getByLabel("What do you want to learn?").fill(requestTitle);
  await coordinatorPage.getByLabel("Tell us more").fill("Our learner can run a hypothesis test in software but does not understand what the p-value means. They want it explained with practice data until they can explain it back.");
  await coordinatorPage.getByLabel("What does your course allow?").fill("Tutoring and explanation only; no work on assessed submissions.");
  await coordinatorPage.getByLabel("When suits you?").fill("Tuesday or Thursday evenings");
  await coordinatorPage.getByLabel("Budget for this request").fill("50");
  await coordinatorPage.getByLabel(/This is for learning support/).check();
  await coordinatorPage.getByRole("button", { name: "Send for review" }).click();
  await coordinatorPage.waitForURL(new RegExp(`${base}/requests/[0-9a-f-]{36}`));
  requestId = /requests\/([0-9a-f-]{36})/.exec(coordinatorPage.url())![1]!;
  await expect(coordinatorPage.getByRole("main")).toContainText(/review/i);

  await call(await staffApi("moderator"), "post", `/ops/requests/${requestId}/decision`, { decision: "approve", reason: "Eligible tutoring request from a verified partner (e2e)." });
  const maya = await memberSession(demo("maya"));
  // The specialist sees a pseudonymous learner, never the partner's private label.
  const opportunity = await call<Record<string, unknown>>(maya, "get", `/opportunities/${requestId}`);
  expect(JSON.stringify(opportunity)).not.toContain("Evening cohort A");
  const proposal = await call<{ id: string }>(maya, "post", `/opportunities/${requestId}/proposals`, PROPOSAL_BODY);
  await call(await staffApi("moderator"), "post", `/ops/proposals/${proposal.id}/decision`, { decision: "approve", reason: "Teaching plan within policy (e2e)." });

  // A billing member cannot choose a proposal.
  expect(await statusOf(viewer, "post", `/proposals/${proposal.id}/select`)).not.toBe(200);

  await coordinatorPage.goto(`${base}/requests/${requestId}`);
  await expect(coordinatorPage.getByText("£52.50").first()).toBeVisible();
  await coordinatorPage.getByRole("button", { name: "Choose Maya" }).click();
  await coordinatorPage.waitForURL(new RegExp(`${base}/bookings/[0-9a-f-]{36}`));
  bookingId = /bookings\/([0-9a-f-]{36})/.exec(coordinatorPage.url())![1]!;
  await payThroughCheckout(coordinatorPage, `${base}/bookings/${bookingId}`);
  await expect(coordinatorPage).toHaveURL(new RegExp(`${base}/bookings/${bookingId}`));
});

test("the session is coordinated, delivered and confirmed, and the organisation has its financial record", async () => {
  await coordinatorPage.goto(`${base}/bookings/${bookingId}`);
  await coordinatorPage.getByText("Suggest a session time").click();
  const when = new Date(Date.now() + 5 * 86_400_000);
  await coordinatorPage
    .getByLabel("Date and time")
    .fill(`${when.getUTCFullYear()}-${String(when.getUTCMonth() + 1).padStart(2, "0")}-${String(when.getUTCDate()).padStart(2, "0")}T0${6 + Math.floor(Math.random() * 3)}:${String(10 + Math.floor(Math.random() * 49))}`);
  await coordinatorPage.getByRole("button", { name: "Suggest this time" }).click();
  await expect(coordinatorPage.getByText("A session time has been suggested")).toBeVisible();

  const maya = await memberSession(demo("maya"));
  const view = await call<{ sessions: Array<{ id: string; status: string }>; buyer_label: string }>(maya, "get", `/bookings/${bookingId}`);
  await call(maya, "post", `/sessions/${view.sessions.find((s) => s.status === "proposed")!.id}/respond`, { accept: true });
  await sessionTimeArrives(bookingId);
  await call(maya, "post", `/bookings/${bookingId}/deliver`, { summary: "We worked through what a p-value is with two practice datasets and the learner explained it back.", attended: true });

  // A billing member can see money but cannot confirm delivery on the organisation's behalf.
  expect(await statusOf(viewer, "post", `/bookings/${bookingId}/complete`)).not.toBe(200);

  await coordinatorPage.goto(`${base}/bookings/${bookingId}`);
  await coordinatorPage.getByRole("button", { name: "Yes, it went ahead as agreed" }).click();
  await expect(coordinatorPage.getByText("Completed", { exact: true }).first()).toBeVisible();

  await ownerPage.goto(`${base}/invoices`);
  await expect(ownerPage.getByRole("main")).toContainText("£52.50");
  const invoices = await call<Array<{ id: string; total_minor?: number }>>(owner, "get", `/invoices?orgId=${orgId}`);
  expect(invoices.length).toBeGreaterThan(0);
  await ownerPage.goto(`${base}/invoices/${invoices[0]!.id}`);
  await expect(ownerPage.getByRole("main")).toContainText(orgName);
  await expect(ownerPage.getByRole("main")).toContainText("£52.50");
});

test("another organisation cannot see any of it, by page or by API", async ({ browser }) => {
  const other = await otherApprovedOrg(`Tideway Tutors ${run}`);
  const { context, page } = await memberPage(browser, other.owner.email);
  contexts.push(context);

  // Their own workspace works.
  await page.goto(`/app/partner/${other.orgId}`);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("404 — not here")).toHaveCount(0);

  // Ours does not exist for them — under our address or theirs.
  for (const route of [
    base,
    `${base}/requests`,
    `${base}/requests/${requestId}`,
    `${base}/bookings/${bookingId}`,
    `${base}/learners`,
    `${base}/invoices`,
    `${base}/team`,
    `/app/partner/${other.orgId}/requests/${requestId}`,
    `/app/partner/${other.orgId}/bookings/${bookingId}`,
  ]) {
    await expectNotFound(page, route);
    await expect(page.getByText(requestTitle)).toHaveCount(0);
  }
  for (const url of [
    `/organisations/${orgId}`,
    `/organisations/${orgId}/overview`,
    `/organisations/${orgId}/learners`,
    `/organisations/${orgId}/team`,
    `/organisations/${orgId}/spending`,
    `/requests/${requestId}`,
    `/requests/${requestId}/proposals`,
    `/bookings/${bookingId}`,
  ]) {
    expect(await statusOf(other.owner, "get", url), `GET ${url} as another organisation`).toBe(404);
  }
  const theirInvoices = await call<Array<{ id: string }>>(other.owner, "get", `/invoices?orgId=${other.orgId}`);
  expect(theirInvoices).toHaveLength(0);
  expect(await statusOf(other.owner, "get", `/invoices?orgId=${orgId}`)).not.toBe(200);
  const ourInvoice = (await call<Array<{ id: string }>>(owner, "get", `/invoices?orgId=${orgId}`))[0]!;
  expect(await statusOf(other.owner, "get", `/invoices/${ourInvoice.id}`)).toBe(404);
  // They cannot post a request against our learner reference, or act on our booking.
  expect(await statusOf(other.owner, "post", "/requests", { subjectSlug: "statistics", title: "Borrowing another organisation's learner", learningGoal: "x".repeat(60), level: "undergraduate", institutionalRules: "Tutoring only", preferredTimes: "Evenings", timezone: "Europe/London", budgetMinor: 5000, sessionCount: 1, integrityAck: true, orgId: other.orgId, learnerRefId })).not.toBe(200);
  expect(await statusOf(other.owner, "post", `/bookings/${bookingId}/cancel`, { reason: "Not my booking at all" })).toBe(404);
  expect(await statusOf(other.owner, "post", `/organisations/${orgId}/team/invitations`, { email: other.owner.email, role: "coordinator" })).toBe(404);
});

test("an organisation that has not been verified cannot send invitations in AfterClass's name", async () => {
  // Found by this suite: the page hid the form but the server accepted the request. Fixed in organisations.inviteMember.
  const pending = await newMember("Pat Pending", "partner");
  const created = await call<{ id?: string; orgId?: string }>(pending, "post", "/organisations", { ...APPLICATION, legalName: `Awaiting Review Tutors ${run}`, billingEmail: pending.email });
  const pendingOrgId = (created.orgId ?? created.id)!;
  expect(await statusOf(pending, "post", `/organisations/${pendingOrgId}/team/invitations`, { email: "invitee@e2e.afterclass.example", role: "viewer" })).toBe(403);
});
