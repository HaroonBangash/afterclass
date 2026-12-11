import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { approvedRequest, auditTrail, call, formAlertIn, memberPage, newMember, staffContext, statusOf, type Member } from "./world";

/**
 * Becoming a specialist: application with evidence, a human verification decision
 * (approval and rejection), a service listing, a proposal and payout set-up — through the real forms.
 */
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const run = Date.now().toString(36);
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n", "latin1");

let applicant: Member;
let page: Page;
let verifierPage: Page;
let moderatorPage: Page;
const contexts: BrowserContext[] = [];
const applicantName = `Rowan Applicant ${run}`;
const listingTitle = `Reading statistical output with confidence ${run}`;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  // Registers as an ordinary member, then chooses to become a specialist from inside the app.
  applicant = await newMember(applicantName, "talent"); // experts sign up as experts (D-044)
  const a = await memberPage(browser, applicant.email);
  const v = await staffContext(browser, "verifier");
  const m = await staffContext(browser, "moderator");
  contexts.push(a.context, v.context, m.context);
  page = a.page;
  verifierPage = v.page;
  moderatorPage = m.page;
});

test.afterAll(async () => {
  for (const context of contexts) await context.close();
});

test("a member applies: profile, evidence document, declarations — and is not verified by applying", async () => {
  await page.goto("/app/talent/profile");
  // An expert account already has a draft profile; older flows showed a start button first.
  const start = page.getByRole("button", { name: "Start your application" });
  if (await start.isVisible().catch(() => false)) await start.click();
  await expect(page.getByRole("heading", { level: 1, name: "Profile & verification" })).toBeVisible();
  // Nothing can be submitted until the profile is complete.
  await expect(page.getByText("Complete your profile first")).toBeVisible();

  // An "about you" that is too short is refused, and what was typed is kept.
  await page.getByLabel("Usual hourly rate").fill("30");
  await page.getByLabel("Headline").fill("Statistics explained patiently, one worked example at a time");
  await page.getByLabel("About you").fill("Too short.");
  await page.getByRole("textbox", { name: "Qualifications" }).fill("MSc Statistics, University of Leeds, 2019.");
  await page.getByLabel("Teaching experience").fill("Three years as a graduate teaching assistant for first-year statistics.");
  await page.getByLabel("English", { exact: true }).check();
  await page.locator('input[name="skill:statistics"]').check();
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(formAlertIn(page).first()).toBeVisible();
  await expect(page.getByLabel("Headline")).toHaveValue("Statistics explained patiently, one worked example at a time");

  await page.getByLabel("About you").fill("I teach statistics by working through small practice datasets with you until you can explain each step in your own words. Sessions are calm and question-led.");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByLabel("Why you would like to teach on AfterClass")).toBeVisible();

  // Evidence: a file that is not what it claims to be is rejected; a real PDF is attached privately.
  const upload = page.getByLabel(/^Document/);
  await upload.setInputFiles({ name: "certificate.pdf", mimeType: "application/pdf", buffer: Buffer.from("this is not a pdf at all") });
  await expect(page.locator("#evidence_status_0")).toHaveClass(/field-error/);
  await upload.setInputFiles({ name: "msc-certificate.pdf", mimeType: "application/pdf", buffer: PDF });
  await expect(page.locator("#evidence_status_0")).toContainText("msc-certificate.pdf is attached privately");
  await page.getByLabel("What is it?").fill("MSc Statistics certificate, University of Leeds, 2019");

  // The declarations are required.
  await page.getByLabel("Why you would like to teach on AfterClass").fill("I enjoy helping first-year students understand what their statistics output actually means.");
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await expect(formAlertIn(page).first()).toBeVisible();
  await expect(page.locator("#evidence_status_0")).toBeVisible();

  // After a refused submit the uploaded document has to be attached again (the page says so by showing the empty state).
  if (!(await page.locator("#evidence_status_0").innerText()).includes("attached privately")) {
    await page.getByLabel(/^Document/).setInputFiles({ name: "msc-certificate.pdf", mimeType: "application/pdf", buffer: PDF });
    await expect(page.locator("#evidence_status_0")).toContainText("attached privately");
  }
  await page.getByLabel("Why you would like to teach on AfterClass").fill("I enjoy helping first-year students understand what their statistics output actually means.");
  await page.getByLabel(/I will only teach, coach and give permitted feedback/).check();
  await page.getByLabel(/I am entitled to provide these services/).check();
  await page.getByRole("button", { name: "Submit for verification" }).click();
  await expect(page.getByText("Application submitted")).toBeVisible();

  // Applying is not verification: no opportunities, no proposals, not in search.
  await page.goto("/app/talent/opportunities?tab=requests");
  await expect(page.getByText(/open once you are verified/)).toBeVisible();
  const student = await newMember("Peri Buyer");
  const requestId = await approvedRequest(student, `Pending specialists cannot propose ${run}`);
  expect(await statusOf(applicant, "post", `/opportunities/${requestId}/proposals`, { learningPlan: "x".repeat(80), scope: "One session and a recap.", sessionCount: 1, sessionMinutes: 60, availabilityNote: "Any evening", baseMinor: 5000, expiresInDays: 7 })).not.toBe(200);
  await page.goto("/explore?q=" + encodeURIComponent(applicantName));
  await expect(page.getByText(applicantName)).toHaveCount(0);
});

test("a verifier reviews the evidence and approves, with a reason, and it is audited", async () => {
  await verifierPage.goto("/ops/verification");
  await verifierPage.getByRole("link", { name: applicantName }).click();
  await expect(verifierPage.getByRole("main")).toContainText("MSc Statistics certificate, University of Leeds, 2019");
  await expect(verifierPage.getByRole("main")).toContainText("msc-certificate.pdf");
  const caseId = /verification\/([0-9a-f-]{36})/.exec(verifierPage.url())![1]!;

  // No decision without a proper reason.
  await verifierPage.getByLabel("Outcome").selectOption("approve");
  await verifierPage.getByLabel("Reason").fill("ok");
  await verifierPage.getByRole("button", { name: "Record decision" }).click();
  await expect(formAlertIn(verifierPage).first()).toBeVisible();

  await verifierPage.getByLabel("Outcome").selectOption("approve");
  await verifierPage.getByLabel("Reason").fill("Certificate matches the stated MSc; teaching experience is plausible and specific (e2e).");
  await verifierPage.getByRole("button", { name: "Record decision" }).click();
  await expect(verifierPage.getByText("Decision recorded")).toBeVisible();

  // The decision is on the audit trail with who made it and why. A verifier cannot read the audit log itself.
  const decision = (await auditTrail(caseId)).find((entry) => entry.reason?.includes("Certificate matches the stated MSc"));
  expect(decision, "audit entry for the approval").toBeTruthy();
  expect(decision!.actor_name).toBe("Dana Whitfield");
  await verifierPage.goto(`/ops/audit?object=${caseId}`);
  await expect(verifierPage).toHaveURL(/\/ops\?denied=1/);

  // The applicant is now a verified specialist with a verified skill.
  await page.goto("/app/talent/profile");
  await expect(page.locator("label", { hasText: "Statistics" }).first()).toContainText("Verified");
  await page.goto("/app/talent");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/open once you are verified/)).toHaveCount(0);
});

test("another applicant is rejected with a reason they can read, and stays unable to propose", async ({ browser }) => {
  const rejectedName = `Jules Declined ${run}`;
  const rejected = await newMember(rejectedName, "talent");
  await call(rejected, "post", "/talent-workspace/start");
  await call(rejected, "put", "/talent-workspace/profile", {
    displayName: rejectedName,
    headline: "General tutoring across lots of subjects",
    bio: "I can help with most things. I have tutored friends informally for a while and would like to do more of it here on the platform.",
    qualifications: "Currently studying; no completed qualification yet.",
    teachingExperience: "Informal help for friends on my course.",
    languages: ["English"],
    hourlyRateMinor: 2000,
    timezone: "Europe/London",
    skills: ["statistics"],
  });
  const { context, page: rejectedPage } = await memberPage(browser, rejected.email);
  contexts.push(context);
  await rejectedPage.goto("/app/talent/profile");
  await rejectedPage.getByLabel("Why you would like to teach on AfterClass").fill("I would like to earn some money helping other students with their modules.");
  await rejectedPage.getByLabel("What is it?").fill("No certificate yet, I am in my second year");
  await rejectedPage.getByLabel(/Link we can check/).fill("https://example.org/my-profile");
  await rejectedPage.getByLabel(/I will only teach, coach and give permitted feedback/).check();
  await rejectedPage.getByLabel(/I am entitled to provide these services/).check();
  await rejectedPage.getByRole("button", { name: "Submit for verification" }).click();
  await expect(rejectedPage.getByText("Application submitted")).toBeVisible();

  await verifierPage.goto("/ops/verification");
  await verifierPage.getByRole("link", { name: rejectedName }).click();
  await verifierPage.getByLabel("Outcome").selectOption("reject");
  await verifierPage.getByLabel("Reason").fill("We could not confirm a completed qualification or teaching experience in this subject (e2e).");
  await verifierPage.getByRole("button", { name: "Record decision" }).click();
  await expect(verifierPage.getByText("Decision recorded")).toBeVisible();

  await rejectedPage.goto("/app/talent/profile");
  await expect(rejectedPage.getByText("Note from our verification team")).toBeVisible();
  await expect(rejectedPage.getByRole("main")).toContainText("We could not confirm a completed qualification");
  await rejectedPage.goto("/app/talent/opportunities?tab=requests");
  await expect(rejectedPage.getByText(/open once you are verified/)).toBeVisible();
  const overview = await call<{ status?: string; talentStatus?: string }>(rejected, "get", "/auth/session");
  expect(JSON.stringify(overview)).toContain("rejected");

  // A verifier cannot moderate marketplace content; a moderator cannot decide verification.
  await verifierPage.goto("/ops/proposals");
  await expect(verifierPage).toHaveURL(/\/ops\?denied=1/);
  await moderatorPage.goto("/ops/verification");
  await expect(moderatorPage).toHaveURL(/\/ops\?denied=1/);
});

test("the verified specialist publishes a service only after a moderator reviews it", async () => {
  await page.goto("/app/talent/services/new");
  await page.getByLabel("Subject").selectOption("statistics");
  await page.getByLabel("Title").fill(listingTitle);
  await page.getByLabel("What happens in the session").fill("We take one piece of output from a practice dataset and read it line by line until you can say what each number means and what it does not.");
  await page.getByLabel("What the learner will be able to do afterwards").fill("Read a regression table and explain coefficients, standard errors and p-values in plain words.");
  await page.getByLabel("Price").fill("45");
  await page.getByRole("button", { name: "Send for review" }).click();
  await expect(page.getByText("Sent for review")).toBeVisible();
  await expect(page.locator("li, article, tr", { hasText: listingTitle }).first()).toContainText("In review");

  // Not public until a person approves it.
  await page.goto("/services?q=" + encodeURIComponent(run));
  await expect(page.getByText(listingTitle)).toHaveCount(0);

  await moderatorPage.goto("/ops/listings");
  const card = moderatorPage.locator("li", { hasText: listingTitle });
  await card.getByRole("button", { name: "Publish" }).click();
  const dialog = moderatorPage.getByRole("dialog", { name: "Publish this listing" });
  await dialog.getByLabel("Reason").fill("Describes teaching and understanding only; no grade promises (e2e).");
  await dialog.getByRole("button", { name: "Publish" }).click();
  await expect(moderatorPage.locator("li", { hasText: listingTitle })).toHaveCount(0);

  await page.goto("/services?q=" + encodeURIComponent(run));
  await expect(page.getByText(listingTitle).first()).toBeVisible();
});

test("a listing that offers to do assessed work is not published", async () => {
  await page.goto("/app/talent/services/new");
  await page.getByLabel("Subject").selectOption("statistics");
  const title = `Assignment done for you ${run}`;
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("What happens in the session").fill("Send me your assignment brief and I will write your assignment for you and guarantee a first class grade, delivered before the deadline.");
  await page.getByLabel("What the learner will be able to do afterwards").fill("Submit the completed assignment as their own work.");
  await page.getByLabel("Price").fill("80");
  await page.getByRole("button", { name: "Send for review" }).click();
  // Either refused outright, or held for a person — never public.
  await expect(formAlertIn(page).first().or(page.getByText("Sent for review"))).toBeVisible();
  await page.goto("/services?q=" + encodeURIComponent(run));
  await expect(page.getByText(title)).toHaveCount(0);
});

test("the specialist proposes through the opportunity page; a moderator approves; the buyer can compare it", async () => {
  const buyer = await newMember("Noor Buyer");
  const title = `Interpret regression output for my methods module ${run}`;
  const requestId = await approvedRequest(buyer, title);

  await page.goto("/app/talent/opportunities?tab=requests");
  await page.getByRole("link", { name: title }).first().click();
  await expect(page.getByRole("heading", { name: "Send a proposal" })).toBeVisible();

  // A plan that is too thin is refused.
  await page.getByLabel("How you would teach this").fill("I will help.");
  await page.getByLabel("What is included").fill("One 60-minute session and a short recap of the concepts.");
  await page.getByLabel("When you could do it").fill("Tuesday or Thursday evening");
  await page.getByLabel("Your price for all of this").fill("50");
  await page.getByRole("button", { name: "Send proposal" }).click();
  await expect(formAlertIn(page).first()).toBeVisible();

  await page.getByLabel("How you would teach this").fill("We will read one regression table from a practice dataset together, then you will interpret two more while I ask questions and correct misunderstandings.");
  // The specialist sees what they will receive before sending: £50.00 less 20% commission.
  await expect(page.getByText("£40.00").first()).toBeVisible();
  await page.getByRole("button", { name: "Send proposal" }).click();
  await expect(page.getByText("Proposal sent for review")).toBeVisible();

  // The buyer cannot see it until it has been reviewed.
  const hidden = await call<Array<{ id: string }>>(buyer, "get", `/requests/${requestId}/proposals`);
  expect(hidden).toHaveLength(0);
  // One proposal per specialist per request.
  expect(await statusOf(applicant, "post", `/opportunities/${requestId}/proposals`, { learningPlan: "y".repeat(80), scope: "One session and a recap of it.", sessionCount: 1, sessionMinutes: 60, availabilityNote: "Any evening", baseMinor: 5000, expiresInDays: 7 })).toBe(409);

  await moderatorPage.goto("/ops/proposals");
  const card = moderatorPage.locator("li.card", { hasText: title });
  await card.getByRole("button", { name: "Approve" }).click();
  const dialog = moderatorPage.getByRole("dialog", { name: "Approve this proposal" });
  await dialog.getByLabel("Reason").fill("Teaching plan only; scope within policy (e2e).");
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(moderatorPage.locator("li.card", { hasText: title })).toHaveCount(0);

  const visible = await call<Array<{ talent_name?: string; base_minor?: number }>>(buyer, "get", `/requests/${requestId}/proposals`);
  expect(visible).toHaveLength(1);
  await page.goto("/app/talent/proposals");
  await expect(page.getByRole("main")).toContainText(title);
});

test("payouts are set up with the simulated provider and labelled as test mode", async () => {
  await page.goto("/app/talent/earnings");
  await expect(page.getByText("Payments are in test mode")).toBeVisible();
  await page.getByRole("button", { name: "Set up payouts (simulated)" }).click();
  await expect(page.getByText("Payouts are set up")).toBeVisible();
  await expect(page.getByText("No earnings yet")).toBeVisible();
});
