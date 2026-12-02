import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { demo } from "./helpers";
import {
  approvedProposal,
  approvedRequest,
  call,
  formAlertIn,
  memberPage,
  memberSession,
  newMember,
  paidStudentBooking,
  scheduledAndStarted,
  sessionTimeArrives,
  staffContext,
  statusOf,
  type Member,
  type PaidBooking,
} from "./world";

/**
 * What happens to a booking after it is paid, driven through the forms the student,
 * the specialist and the finance team actually use.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

let student: Member;
let studentPage: Page;
let mayaPage: Page;
let financePage: Page;
const contexts: BrowserContext[] = [];
const run = Date.now().toString(36);

test.beforeAll(async ({ browser }) => {
  test.setTimeout(180_000);
  student = await newMember("Casey Lifecycle");
  const s = await memberPage(browser, student.email);
  const m = await memberPage(browser, demo("maya"));
  const f = await staffContext(browser, "finance");
  contexts.push(s.context, m.context, f.context);
  studentPage = s.page;
  mayaPage = m.page;
  financePage = f.page;
});

test.afterAll(async () => {
  for (const context of contexts) await context.close();
});

test.describe("a session from scheduling to payout", () => {
  let booking: PaidBooking;
  const title = `Understand t-tests with practice data ${run}`;

  test("the student suggests a time, the specialist accepts it", async () => {
    booking = await paidStudentBooking(studentPage, student, title);
    const path = `/app/student/bookings/${booking.bookingId}`;

    // Nothing has been delivered: there is nothing to confirm and no review to leave.
    await studentPage.goto(path);
    await expect(studentPage.getByRole("button", { name: "Submit review" })).toHaveCount(0);
    await expect(studentPage.getByRole("button", { name: "Yes, it went ahead as agreed" })).toHaveCount(0);

    // A time in the past is refused.
    await studentPage.getByText("Suggest a session time").click();
    await studentPage.getByLabel("Date and time").fill("2020-01-01T18:00");
    await studentPage.getByRole("button", { name: "Suggest this time" }).click();
    await expect(formAlertIn(studentPage).first()).toBeVisible();
    await expect(studentPage.getByText("No session time has been agreed yet.")).toBeVisible();

    const when = new Date(Date.now() + 4 * 86_400_000);
    const local = `${when.getUTCFullYear()}-${String(when.getUTCMonth() + 1).padStart(2, "0")}-${String(when.getUTCDate()).padStart(2, "0")}T${String(8 + Math.floor(Math.random() * 3)).padStart(2, "0")}:${String(Math.floor(Math.random() * 60)).padStart(2, "0")}`;
    await studentPage.getByLabel("Date and time").fill(local);
    await studentPage.getByRole("button", { name: "Suggest this time" }).click();
    await expect(studentPage.getByText("A session time has been suggested")).toBeVisible();
    // The person who suggested a time cannot accept it themselves.
    await expect(studentPage.getByRole("button", { name: "Accept", exact: true })).toHaveCount(0);

    await mayaPage.goto(`/app/talent/bookings/${booking.bookingId}`);
    await expect(mayaPage.getByRole("heading", { level: 1 })).toContainText(title);
    await mayaPage.getByRole("button", { name: "Accept", exact: true }).click();
    await expect(mayaPage.getByText("Session scheduled").first()).toBeVisible();
    // The specialist sees their own figures, never the buyer's total.
    await expect(mayaPage.getByText("£40.00").first()).toBeVisible();
    await expect(mayaPage.getByText("£52.50")).toHaveCount(0);
  });

  test("the specialist can only record the session once it has started, and must summarise it", async () => {
    await mayaPage.goto(`/app/talent/bookings/${booking.bookingId}`);
    const early = await statusOf(booking.talent, "post", `/bookings/${booking.bookingId}/deliver`, { summary: "We covered when to use a t-test and read two outputs together.", attended: true });
    expect(early, "delivery before the session starts").toBe(409);

    await sessionTimeArrives(booking.bookingId);
    await mayaPage.reload();
    await mayaPage.getByLabel("Learning summary").fill("Too short");
    await mayaPage.getByRole("button", { name: "Record session" }).click();
    await expect(formAlertIn(mayaPage).first()).toBeVisible();

    await mayaPage.getByLabel("Learning summary").fill("We built the idea of a t-test from a practice dataset, ran one together and Casey interpreted two more outputs unaided.");
    await mayaPage.getByRole("button", { name: "Record session" }).click();
    await expect(mayaPage.getByText("Waiting for the buyer to confirm")).toBeVisible();
  });

  test("the student confirms it went ahead and leaves one review", async () => {
    await studentPage.goto(`/app/student/bookings/${booking.bookingId}`);
    await expect(studentPage.getByText("Did the session go ahead as agreed?")).toBeVisible();
    await expect(studentPage.getByText("Casey interpreted two more outputs unaided")).toBeVisible();
    await studentPage.getByRole("button", { name: "Yes, it went ahead as agreed" }).click();
    await expect(studentPage.getByText("Completed", { exact: true }).first()).toBeVisible();

    await studentPage.getByLabel("Rating").selectOption("5");
    await studentPage.getByLabel("Your review").fill(`Patient and clear. I can now explain what the output means. (${run})`);
    await studentPage.getByRole("button", { name: "Submit review" }).click();
    // The form goes away once the review is stored (the button text alone changes while it is sending).
    await expect(studentPage.getByLabel("Rating")).toHaveCount(0);

    // A second review is refused by the server, whatever the page offers.
    expect(await statusOf(student, "post", `/bookings/${booking.bookingId}/reviews`, { rating: 1, body: "Trying again." })).toBe(409);
    // A completed booking can no longer be cancelled.
    await expect(studentPage.getByRole("button", { name: "Cancel booking" })).toHaveCount(0);

    // The specialist sees the review in their workspace.
    await mayaPage.goto("/app/talent/reviews");
    await expect(mayaPage.getByText(`I can now explain what the output means. (${run})`)).toBeVisible();
  });

  test("finance releases the payout and the specialist sees it as paid", async () => {
    await mayaPage.goto("/app/talent/earnings");
    const earningRow = mayaPage.locator("tr, li", { hasText: title }).first();
    await expect(earningRow).toBeVisible();
    await expect(earningRow).toContainText("£40.00");

    await financePage.goto("/ops/finance/payouts?state=eligible");
    const payout = financePage.locator("li.card", { hasText: title });
    await expect(payout).toBeVisible();
    await expect(payout).toContainText("£40.00");
    await payout.getByRole("button", { name: "Release payout" }).click();
    await expect(financePage.locator("li.card", { hasText: title })).toHaveCount(0);

    await financePage.goto("/ops/finance/payouts?state=paid");
    await expect(financePage.locator("li.card", { hasText: title })).toContainText(/paid/i);

    await mayaPage.goto("/app/talent/earnings");
    await expect(mayaPage.locator("tr, li", { hasText: title }).first()).toContainText(/Paid/);

    // The release is in the audit log with the member of staff who did it.
    await financePage.goto("/ops/audit?action=payout.released");
    const firstRow = financePage.getByRole("row").nth(1);
    await expect(firstRow).toContainText("payout.released");
    await expect(firstRow).toContainText("Robin Hale");
  });
});

test.describe("cancelling", () => {
  test("an unpaid booking is cancelled at once and the request reopens", async () => {
    const title = `Cancel before paying ${run}`;
    const maya = await memberSession(demo("maya"));
    const requestId = await approvedRequest(student, title);
    const proposalId = await approvedProposal(maya, requestId);
    const { bookingId } = await call<{ bookingId: string }>(student, "post", `/proposals/${proposalId}/select`);

    await studentPage.goto(`/app/student/bookings/${bookingId}`);
    await studentPage.getByRole("button", { name: "Cancel booking" }).click();
    const dialog = studentPage.getByRole("dialog", { name: "Cancel this booking?" });
    await expect(dialog).toContainText("Nothing has been charged");
    await dialog.getByLabel("Reason").fill("I picked the wrong proposal and want to choose again.");
    await dialog.getByRole("button", { name: "Cancel booking" }).click();
    await expect(studentPage.getByText("Cancelled", { exact: true }).first()).toBeVisible();
    await expect(studentPage.getByRole("button", { name: "Continue to payment" })).toHaveCount(0);

    // The request is open again, so another proposal can be chosen.
    const request = await call<{ state: string }>(student, "get", `/requests/${requestId}`);
    expect(request.state).toBe("open");
    await studentPage.goto(`/app/student/requests/${requestId}`);
    await expect(studentPage.getByRole("heading", { level: 1 })).toContainText(title);
  });

  test("a paid booking asks finance for a refund; finance refunds in full and the student sees it", async ({ browser }) => {
    const title = `Cancel after paying ${run}`;
    const booking = await paidStudentBooking(studentPage, student, title);
    const path = `/app/student/bookings/${booking.bookingId}`;

    await studentPage.goto(path);
    await studentPage.getByRole("button", { name: "Cancel booking" }).click();
    const dialog = studentPage.getByRole("dialog", { name: "Cancel this booking?" });
    await expect(dialog).toContainText("nothing is refunded automatically");
    // A reason is required.
    await dialog.getByRole("button", { name: "Request cancellation" }).click();
    await expect(dialog.getByRole("alert")).toContainText("Please check the highlighted fields");
    // The message is written for people, not developers.
    await expect(dialog).not.toContainText(/Too small|expected string/);
    await expect(studentPage.getByText("Cancellation and refund under review")).toHaveCount(0);
    await dialog.getByLabel("Reason").fill("My timetable changed and I can no longer make any of the times.");
    await dialog.getByRole("button", { name: "Request cancellation" }).click();
    await expect(studentPage.getByText("Cancellation and refund under review")).toBeVisible();

    // Nothing has moved yet: a person decides.
    const before = await call<{ payment: { refunded_minor: number } }>(student, "get", `/bookings/${booking.bookingId}`);
    expect(before.payment.refunded_minor).toBe(0);

    // A moderator cannot open or decide finance cases.
    const moderator = await staffContext(browser, "moderator");
    await moderator.page.goto("/ops/cases");
    await expect(moderator.page).toHaveURL(/\/ops\?denied=1/);
    await moderator.context.close();

    await financePage.goto("/ops/cases");
    await financePage.getByRole("link", { name: title }).first().click();
    await expect(financePage).toHaveURL(/\/ops\/cases\/[0-9a-f-]{36}/);
    const caseId = /cases\/([0-9a-f-]{36})/.exec(financePage.url())![1]!;

    // A decision without a reason is refused.
    await financePage.getByLabel("Outcome").selectOption("full_refund");
    await financePage.getByLabel("Reason").fill("ok");
    await financePage.getByRole("button", { name: "Record decision" }).click();
    await expect(formAlertIn(financePage).first()).toBeVisible();

    await financePage.getByLabel("Outcome").selectOption("full_refund");
    await financePage.getByLabel("Reason").fill("Cancelled more than 24 hours before any session was agreed; full refund under the cancellation policy (e2e).");
    await financePage.getByRole("button", { name: "Record decision" }).click();
    await expect(financePage.getByLabel("Outcome")).toHaveCount(0);

    await studentPage.goto(path);
    await expect(studentPage.getByText("Cancelled", { exact: true }).first()).toBeVisible();
    await expect(studentPage.getByText("Refunded so far: £52.50")).toBeVisible();
    await studentPage.goto("/app/student/payments");
    await expect(studentPage.getByRole("main")).toContainText(/Refunded/);

    // The specialist is not paid for it.
    const talentView = await call<{ state: string; payout: { state: string } | null }>(booking.talent, "get", `/bookings/${booking.bookingId}`);
    expect(talentView.state).toBe("cancelled");
    expect(["paid", "eligible", "pending"]).not.toContain(talentView.payout?.state ?? "none");

    // The decision is on the audit log with the reason.
    await financePage.goto(`/ops/audit?object=${caseId}`);
    await expect(financePage.getByRole("main")).toContainText("full refund under the cancellation policy");
  });
});

test.describe("when something goes wrong", () => {
  test("the student disputes a delivered session; payout is frozen until finance decides a partial refund", async () => {
    const title = `Dispute a session ${run}`;
    const booking = await paidStudentBooking(studentPage, student, title);
    await scheduledAndStarted(booking);
    await call(booking.talent, "post", `/bookings/${booking.bookingId}/deliver`, { summary: "We covered the first half of the plan before the session ended early.", attended: true });

    await studentPage.goto(`/app/student/bookings/${booking.bookingId}`);
    await studentPage.getByRole("button", { name: "Something was not right" }).click();
    const dialog = studentPage.getByRole("dialog", { name: "Tell us what went wrong" });
    await dialog.getByLabel("What happened?").selectOption("scope");
    await dialog.getByLabel("What happened, in your own words").fill("short");
    await dialog.getByRole("button", { name: "Send to our team" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(studentPage.getByText("Under review by our team")).toHaveCount(0);
    await dialog.getByLabel("What happened, in your own words").fill("The session ended after thirty minutes instead of the sixty we agreed, so we only covered half of the plan.");
    await dialog.getByRole("button", { name: "Send to our team" }).click();
    await expect(studentPage.getByText("Under review by our team")).toBeVisible();
    // While it is under review the buyer cannot confirm, cancel or review.
    await expect(studentPage.getByRole("button", { name: "Yes, it went ahead as agreed" })).toHaveCount(0);
    await expect(studentPage.getByRole("button", { name: "Submit review" })).toHaveCount(0);

    // The payout cannot be released while the case is open.
    await financePage.goto("/ops/finance/payouts?state=all");
    const frozen = financePage.locator("li.card", { hasText: title });
    await expect(frozen).toContainText("Case open");
    await expect(frozen.getByRole("button", { name: "Release payout" })).toHaveCount(0);

    await financePage.goto("/ops/cases");
    await financePage.getByRole("link", { name: title }).first().click();
    await expect(financePage.getByRole("main")).toContainText("only covered half of the plan");

    // A partial refund must be smaller than the amount paid.
    await financePage.getByLabel("Outcome").selectOption("partial_refund");
    await financePage.getByLabel("Partial refund amount").fill("999");
    await financePage.getByLabel("Reason").fill("Half the session was delivered; refund half (e2e).");
    await financePage.getByRole("button", { name: "Record decision" }).click();
    await expect(formAlertIn(financePage).first()).toBeVisible();

    await financePage.getByLabel("Outcome").selectOption("partial_refund");
    await financePage.getByLabel("Partial refund amount").fill("26.25");
    await financePage.getByLabel("Reason").fill("Both accounts agree the session ran for half the agreed time; half of the amount paid is refunded (e2e).");
    await financePage.getByRole("button", { name: "Record decision" }).click();
    await expect(financePage.getByLabel("Outcome")).toHaveCount(0);

    await studentPage.goto(`/app/student/bookings/${booking.bookingId}`);
    await expect(studentPage.getByText("Decision on this booking")).toBeVisible();
    await expect(studentPage.getByText("Refunded so far: £26.25")).toBeVisible();

    // Fees are split pro rata: the specialist keeps half of their £40.00 net.
    const talentView = await call<{ state: string; talent_net_minor: number; payout: { amount_minor: number; state: string } | null }>(booking.talent, "get", `/bookings/${booking.bookingId}`);
    expect(talentView.state).toBe("completed");
    expect(talentView.payout?.amount_minor).toBe(2000);
  });

  test("a specialist cannot dispute, confirm or review as if they were the buyer", async () => {
    const title = `Wrong side ${run}`;
    const booking = await paidStudentBooking(studentPage, student, title);
    expect(await statusOf(booking.talent, "post", `/bookings/${booking.bookingId}/complete`)).not.toBe(200);
    expect(await statusOf(booking.talent, "post", `/bookings/${booking.bookingId}/checkout`)).not.toBe(200);
    const stranger = await memberSession(demo("sam"));
    expect(await statusOf(stranger, "get", `/bookings/${booking.bookingId}`)).toBe(404);
    expect(await statusOf(stranger, "post", `/bookings/${booking.bookingId}/deliver`, { summary: "I was never part of this booking at all, honestly.", attended: true })).toBe(404);
  });
});
