import { expect, test } from "@playwright/test";
import { PASSWORD, apiSession, expectNotFound, formAlert, demo, latestMailLink, signIn, signOut, staffApiSession, unique } from "./helpers";


test.describe("public site", () => {
  test("the homepage explains the ecosystem and offers the four primary calls to action", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("University is hard");
    for (const name of ["Find your support", "Join the community", "Become an expert", "Explore AfterClass Partners"]) {
      await expect(page.getByRole("link", { name }).first()).toBeVisible();
    }
    await expect(page.getByRole("heading", { name: /Help that respects your own work/ })).toBeVisible();
    await expect(page).toHaveTitle(/AfterClass/);
  });

  test("signed-out visitors are sent to sign in, and come back to where they were going", async ({ page }) => {
    await page.goto("/app/student/requests");
    await expect(page).toHaveURL(/\/login\?next=%2Fapp%2Fstudent%2Frequests/);
    await page.getByLabel("Email address").fill(demo("alex"));
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/app\/student\/requests$/);
    await expect(page.getByRole("heading", { level: 1, name: "My learning requests" })).toBeVisible();
  });

  test("a wrong password is refused without saying whether the account exists", async ({ page }) => {
    await signIn(page, demo("alex"), "definitely-not-the-password", { expectSuccess: false });
    await expect(formAlert(page)).toContainText("do not match");
    await signIn(page, "nobody-here@afterclass.example", "definitely-not-the-password", { expectSuccess: false });
    await expect(formAlert(page)).toContainText("do not match");
  });
});

test.describe("student journey", () => {
  test.describe.configure({ mode: "serial" });
  const email = unique("student");
  let requestId = "";
  let proposalId = "";

  test("registers, confirms the email from the link, and lands in the student workspace", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Your name").fill("Robin E2E");
    await page.getByLabel("Email address").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByLabel("Date of birth").fill("1999-03-14");
    await page.getByLabel(/I agree to the/).check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Check your inbox" })).toBeVisible();

    // An unverified member can sign in, is told what to do, and cannot post a request.
    await signIn(page, email);
    await expect(page.getByText("Confirm your email to get started")).toBeVisible();

    const link = await latestMailLink(page, email, "/verify-email");
    await page.goto(link);
    await page.getByRole("button", { name: "Confirm my email" }).click();
    await expect(page).toHaveURL(/\/app/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Hey Robin");
    await expect(page.getByText("Confirm your email to get started")).toHaveCount(0);
  });

  test("an under-18 date of birth is refused", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Your name").fill("Too Young");
    await page.getByLabel("Email address").fill(unique("minor"));
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByLabel("Date of birth").fill(`${new Date().getFullYear() - 16}-01-01`);
    await page.getByLabel(/I agree to the/).check();
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(formAlert(page)).toBeVisible();
    await expect(page.getByText(/adults aged 18 and over/).first()).toBeVisible();
  });

  test("posts a learning request, which waits for a human reviewer", async ({ page }) => {
    await signIn(page, email);
    await page.goto("/app/student/requests/new");
    await page.getByLabel("Subject").selectOption("statistics");
    await page.getByLabel("What do you want to learn?").fill("Understand confidence intervals with practice data");
    await page.getByLabel("Tell us more").fill("I can calculate a confidence interval by following steps but I do not understand what it means. I want to work through practice examples until I can explain it.");
    await page.getByLabel("What does your course allow?").fill("Tutoring and explanation are allowed. I will do my own work.");
    await page.getByLabel("When suits you?").fill("Weekday evenings");
    await page.getByLabel("Budget for this request").fill("50");
    await page.getByLabel(/This is for learning support/).check();
    await page.getByRole("button", { name: "Send for review" }).click();
    await expect(page.getByText("Sent for review")).toBeVisible();
    await expect(page.getByText("With our review team")).toBeVisible();
    requestId = /requests\/([0-9a-f-]{36})/.exec(page.url())![1]!;
  });

  test("the form warns, without blocking, when the wording looks like prohibited help", async ({ page }) => {
    await signIn(page, email);
    await page.goto("/app/student/requests/new");
    await page.getByLabel("Tell us more").fill("I need someone to write my dissertation chapter for me by Friday.");
    await expect(page.getByText("This reads like something we cannot help with")).toBeVisible();
  });

  test("a moderator approves it, a verified specialist proposes, a moderator approves the proposal", async () => {
    const moderator = await staffApiSession(demo("moderator"));
    const approve = await moderator.api.post(`/api/v1/ops/requests/${requestId}/decision`, { data: { decision: "approve", reason: "Eligible tutoring request (e2e)." }, headers: moderator.headers });
    expect(approve.status()).toBe(200);

    const maya = await apiSession(demo("maya"));
    const opportunities = await maya.api.get("/api/v1/opportunities", { headers: maya.headers });
    expect((await opportunities.json()).data.map((o: { id: string }) => o.id)).toContain(requestId);
    const proposal = await maya.api.post(`/api/v1/opportunities/${requestId}/proposals`, {
      headers: maya.headers,
      data: {
        learningPlan: "We will build the idea of a confidence interval from repeated sampling with a practice dataset, then you will interpret three intervals yourself.",
        scope: "One 60-minute online session and a short recap of the concepts covered.",
        sessionCount: 1,
        sessionMinutes: 60,
        availabilityNote: "Tuesday 18:30 UK time",
        baseMinor: 5000,
        expiresInDays: 7,
      },
    });
    expect(proposal.status()).toBe(200);
    proposalId = (await proposal.json()).data.id;

    // A finance user cannot moderate; a moderator can.
    const finance = await staffApiSession(demo("finance"));
    const denied = await finance.api.post(`/api/v1/ops/proposals/${proposalId}/decision`, { data: { decision: "approve", reason: "Not my job (e2e)." }, headers: finance.headers });
    expect(denied.status()).toBe(403);
    const ok = await moderator.api.post(`/api/v1/ops/proposals/${proposalId}/decision`, { data: { decision: "approve", reason: "Teaching plan within policy (e2e)." }, headers: moderator.headers });
    expect(ok.status()).toBe(200);
  });

  test("compares the proposal with fees shown, chooses it, pays through the simulated provider and sees the booking confirmed", async ({ page }) => {
    await signIn(page, email);
    await page.goto(`/app/student/requests/${requestId}`);
    await expect(page.getByText("1 proposal to compare")).toBeVisible();
    await expect(page.getByText("Maya Rahman").first()).toBeVisible();
    // £50 session → £2.50 service fee → £52.50 total, shown before any commitment.
    await expect(page.getByText("£52.50").first()).toBeVisible();
    await page.getByRole("button", { name: "Choose Maya" }).click();

    await expect(page).toHaveURL(/\/app\/student\/bookings\/[0-9a-f-]{36}/);
    await expect(page.getByText("Pay to confirm your booking")).toBeVisible();
    await page.getByRole("button", { name: "Continue to payment" }).click();

    await expect(page).toHaveURL(/\/sandbox\/checkout\/cs_sim_/);
    await expect(page.getByText(/SIMULATED PAYMENT PROVIDER/)).toBeVisible();
    await expect(page.getByText("£52.50").first()).toBeVisible();
    await page.getByRole("button", { name: "Simulate declined payment" }).click();
    await expect(page.getByText("Payment declined")).toBeVisible();
    await expect(page.getByText("Pay to confirm your booking")).toBeVisible();

    await page.getByRole("button", { name: "Continue to payment" }).click();
    await page.getByRole("button", { name: "Simulate successful payment" }).click();
    await expect(page.getByText("Payment confirmed — agree a session time")).toBeVisible();
    await expect(page.locator(".pill", { hasText: "Paid" }).first()).toBeVisible();

    await page.goto("/app/student/payments");
    await expect(page.getByRole("cell", { name: "£52.50" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /^R-\d{4}-\d{6}$/ }).first()).toBeVisible();
  });

  test("the same booking is visible to the specialist through the mobile API with their own figures", async () => {
    const maya = await apiSession(demo("maya"));
    const bookings = await maya.api.get("/api/v1/bookings?as=talent&states=confirmed", { headers: maya.headers });
    const mine = (await bookings.json()).data.find((b: { title: string }) => b.title === "Understand confidence intervals with practice data");
    expect(mine).toBeTruthy();
    const detail = (await (await maya.api.get(`/api/v1/bookings/${mine.id}`, { headers: maya.headers })).json()).data;
    expect(detail.state).toBe("confirmed");
    expect(detail.talent_net_minor).toBe(4000);
    expect(detail.total_minor).toBeNull();
    expect(detail.buyer_label).toBe("Robin");
  });
});

test.describe("access control in the browser", () => {
  test("a member gets the not-found page for the operations console", async ({ page }) => {
    await signIn(page, demo("alex"));
    await expect(page).toHaveURL(/\/app/);
    await expectNotFound(page, "/ops");
    await expect(page.getByRole("navigation", { name: /operations/i })).toHaveCount(0);
  });

  test("a student cannot open someone else's booking, request or conversation by guessing the address", async ({ page }) => {
    const priya = await apiSession(demo("priya"));
    const theirs = (await (await priya.api.get("/api/v1/bookings?as=student", { headers: priya.headers })).json()).data[0];
    const theirRequest = (await (await priya.api.get("/api/v1/requests", { headers: priya.headers })).json()).data[0];
    await signIn(page, demo("alex"));
    await expect(page).toHaveURL(/\/app/);
    await expectNotFound(page, `/app/student/bookings/${theirs.id}`);
    await expect(page.getByText(theirs.title)).toHaveCount(0);
    await expectNotFound(page, `/app/student/requests/${theirRequest.id}`);
    await expect(page.getByText(theirRequest.title)).toHaveCount(0);
    await expectNotFound(page, "/app/student/bookings/not-a-real-id");
  });

  test("a partner's workspace cannot be opened by a member of no organisation, or of another one", async ({ page }) => {
    const ben = await apiSession(demo("ben"));
    const session = (await (await ben.api.get("/api/v1/auth/session", { headers: ben.headers })).json()).data;
    const orgId = session.memberships[0].orgId as string;
    // Hana owns a different (pending) organisation.
    for (const outsider of ["alex", "hana"]) {
      await signOut(page);
      await signIn(page, demo(outsider));
      await expect(page).toHaveURL(/\/app/);
      const api = await page.request.get(`/api/v1/organisations/${orgId}/learners`);
      expect(api.status(), `${outsider} via API`).toBe(404);
    }
  });

  test("staff must pass the second factor before the console opens", async ({ page }) => {
    await signIn(page, demo("moderator"));
    await expect(page).toHaveURL(/\/mfa/);
    await expect(page.getByRole("heading", { name: "Enter your code" })).toBeVisible();
    const response = await page.goto("/ops");
    await expect(page).toHaveURL(/\/mfa/);
    expect(response?.ok()).toBeTruthy();
  });
});

test.describe("community", () => {
  test("a member posts, another replies, and a post asking for cheating is held for moderation", async ({ page }) => {
    await signIn(page, demo("priya"));
    await page.goto("/app/community/new?group=computing-data");
    const title = `Tips for reading SQL errors ${Date.now().toString(36)}`;
    await page.getByLabel("Title").fill(title);
    await page.getByLabel("Your post").fill("When a query fails I never know where to start. How do you read the error message and narrow it down?");
    await page.getByLabel(/My post follows the/).check();
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    const postUrl = page.url();

    await signOut(page);
    await signIn(page, demo("lina"));
    await page.goto(postUrl);
    await page.getByLabel("Add a reply").fill("Read the last line first, then check only the clause it names. It gets quicker with practice.");
    await page.getByRole("button", { name: "Reply", exact: true }).first().click();
    await expect(page.getByText("Read the last line first")).toBeVisible();

    await page.goto("/app/community/new");
    await page.getByLabel("Title").fill("Need this done by Friday");
    await page.getByLabel("Your post").fill("Looking for someone to write my assignment for the finance module, will pay well.");
    await page.getByLabel(/My post follows the/).check();
    await page.getByRole("button", { name: "Post", exact: true }).click();
    await expect(page.getByText("A moderator is checking this post")).toBeVisible();
    const heldUrl = page.url().split("?")[0]!;

    await signOut(page);
    await signIn(page, demo("priya"));
    await expectNotFound(page, heldUrl);
  });
});
