/**
 * Browser smoke test against a DEPLOYED staging site (production build, real HTTPS).
 *   STAGING_URL=… SITE_USER=… SITE_PASSWORD=… DEMO_PASSWORD=… STAFF_TOTP_CMD="<command that prints the current 6-digit code for admin>" \
 *   node deploy/staging/smoke-browser.mjs
 * Signs in as a student, a specialist, a partner owner and an administrator, opens their main
 * pages, and (if a seeded booking is awaiting payment) pays it through the simulated provider.
 */
import { execSync } from "node:child_process";
import { chromium } from "playwright";

const BASE = process.env.STAGING_URL.replace(/\/+$/, "");
const PASSWORD = process.env.DEMO_PASSWORD;
const httpCredentials = { username: process.env.SITE_USER, password: process.env.SITE_PASSWORD };
let passed = 0;
let failed = 0;
const check = (name, ok, detail = "") => {
  ok ? (passed += 1) : (failed += 1);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};

const browser = await chromium.launch();

async function session(email) {
  const context = await browser.newContext({ httpCredentials, viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e.message).slice(0, 160)));
  await page.goto(`${BASE}/login`);
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/login"), { timeout: 30000 });
  return { context, page, errors };
}

async function visit(page, label, paths) {
  for (const path of paths) {
    const response = await page.goto(`${BASE}${path}`);
    await page.locator("h1").first().waitFor({ timeout: 20000 }).catch(() => {});
    const h1 = (await page.locator("h1").first().innerText().catch(() => "")).trim();
    const notFound = await page.getByText("404 — not here").count();
    const stayed = new URL(page.url()).pathname === path;
    check(`${label} ${path}`, response?.status() === 200 && h1.length > 0 && notFound === 0 && stayed, stayed ? h1.slice(0, 40) : `redirected to ${new URL(page.url()).pathname}`);
  }
}

{
  const { context, page, errors } = await session("alex@afterclass.example");
  await visit(page, "student", ["/app/student", "/app/student/experts", "/app/student/requests", "/app/student/requests/new", "/app/student/bookings", "/app/student/messages", "/app/student/payments", "/app/community", "/app/settings", "/app/support"]);
  await page.goto(`${BASE}/ops`);
  check("student is shown not-found for the ops console", (await page.getByText("404 — not here").count()) > 0);
  check("student pages raised no script errors", errors.length === 0, errors[0] ?? "");
  await context.close();
}

{
  const { context, page, errors } = await session("maya@afterclass.example");
  await visit(page, "talent", ["/app/talent", "/app/talent/opportunities", "/app/talent/proposals", "/app/talent/bookings", "/app/talent/earnings", "/app/talent/services", "/app/talent/profile"]);
  check("talent pages raised no script errors", errors.length === 0, errors[0] ?? "");
  await context.close();
}

{
  const { context, page, errors } = await session("olivia@afterclass.example");
  const data = (await (await page.request.get(`${BASE}/api/v1/auth/session`)).json()).data;
  const base = `/app/partner/${data.memberships[0].orgId}`;
  await visit(page, "partner", ["", "/requests", "/learners", "/talent", "/bookings", "/invoices", "/team", "/settings"].map((p) => base + p));
  check("partner pages raised no script errors", errors.length === 0, errors[0] ?? "");
  await context.close();
}

// A seeded booking that is awaiting payment: pay it through the simulated provider.
{
  let paid = false;
  for (const name of ["tom", "priya", "lina", "alex"]) {
    const { context, page } = await session(`${name}@afterclass.example`);
    const list = (await (await page.request.get(`${BASE}/api/v1/bookings?as=student&states=awaiting_payment`)).json()).data ?? [];
    if (list[0]) {
      await page.goto(`${BASE}/app/student/bookings/${list[0].id}`);
      await page.getByRole("button", { name: "Continue to payment" }).click();
      await page.waitForURL(/\/sandbox\/checkout\/cs_sim_/, { timeout: 30000 });
      check("checkout page is clearly labelled as simulated", (await page.getByText(/SIMULATED PAYMENT PROVIDER/).count()) > 0);
      await page.getByRole("button", { name: "Simulate successful payment" }).click();
      await page.getByText(/Payment confirmed/).first().waitFor({ timeout: 30000 });
      const state = (await (await page.request.get(`${BASE}/api/v1/bookings/${list[0].id}`)).json()).data.state;
      check("booking is confirmed after the signed provider webhook", state === "confirmed", state);
      paid = true;
    }
    await context.close();
    if (paid) break;
  }
  if (!paid) console.log("SKIP  payment: no seeded booking is awaiting payment");
}

{
  const { context, page, errors } = await session("admin@afterclass.example");
  check("staff are held at the second factor", /\/mfa/.test(page.url()));
  // A code lives for 30 seconds, so it is fetched at the moment it is needed.
  const code = (execSync(process.env.STAFF_TOTP_CMD ?? "echo", { encoding: "utf8" }).match(/(?<!\d)\d{6}(?!\d)/) ?? [""])[0];
  await page.getByLabel("Verification code").fill(code);
  await page.getByRole("button", { name: "Continue" }).click();
  await page.waitForURL(/\/ops/, { timeout: 30000 }).catch(() => {});
  check("administrator reaches the console with a valid code", /\/ops/.test(page.url()));
  await visit(page, "ops", ["/ops", "/ops/verification", "/ops/requests", "/ops/moderation", "/ops/bookings", "/ops/cases", "/ops/finance", "/ops/finance/payouts", "/ops/finance/ledger", "/ops/finance/reconciliation", "/ops/people", "/ops/organisations", "/ops/support", "/ops/audit", "/ops/analytics", "/ops/settings", "/ops/staff", "/ops/automation"]);
  check("ops pages raised no script errors", errors.length === 0, errors[0] ?? "");
  await context.close();
}

await browser.close();
console.log(`\n${passed} passed, ${failed} failed`);
process.exitCode = failed === 0 ? 0 : 1;
