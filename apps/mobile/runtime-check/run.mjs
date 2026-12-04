/**
 * Mobile web-runtime check. Usage (web app on :3000 with seeded data, `npm run web` in apps/mobile on :8081):
 *   node apps/mobile/runtime-check/run.mjs
 * Writes screenshots and report.json to .data/mobile-web/. See lib.mjs for what this does and does not prove.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { APP, PASSWORD, clippedElements, go, launch, newPhone, signIn, visibleText } from "./lib.mjs";

const API = process.env.API_URL ?? "http://localhost:3000/api/v1";
const OUT = process.env.MOBILE_CHECK_OUT ?? ".data/mobile-web";
mkdirSync(OUT, { recursive: true });

async function api(email) {
  const login = await fetch(`${API}/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.66.0.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify({ email, password: PASSWORD, client: "mobile" }),
  });
  const token = (await login.json()).data.token;
  return async (path) => (await (await fetch(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } })).json()).data;
}

const report = { startedAt: new Date().toISOString(), screens: [], flows: [], problems: [] };
const BAD = /something went wrong|unmatched route|cannot read prop|undefined is not/i;

async function sweep(page, role, routes) {
  for (const route of routes) {
    await go(page, route);
    await page.waitForLoadState("networkidle").catch(() => {});
    await page.waitForTimeout(600);
    // Give data-driven screens time to leave their loading state before judging them.
    await page.waitForFunction(() => !/Loading.*…/.test(document.body.innerText), null, { timeout: 8000 }).catch(() => {});
    const text = await visibleText(page, 4000);
    const stuck = /Loading.*…/.test(text);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const name = `${role}${route.replace(/[^a-z0-9]+/gi, "_")}`.slice(0, 90);
    await page.screenshot({ path: `${OUT}/${name}.png` });
    const clipped = await clippedElements(page);
    const verdict = BAD.test(text) ? "ERROR_TEXT" : stuck ? "STUCK_LOADING" : clipped.length > 0 ? "CLIPPED" : text.length < 20 ? "BLANK" : overflow > 2 ? "OVERFLOW" : "ok";
    report.screens.push({ role, route, verdict, overflow, chars: text.length, head: text.slice(0, 110).replace(/\n/g, " | ") });
    console.log(`${verdict.padEnd(10)} ${role} ${route}  «${text.slice(0, 70).replace(/\n/g, " | ")}»`);
  }
}

async function flow(name, fn) {
  if (process.env.LAYOUT_ONLY === "1") return;
  try {
    const note = await fn();
    report.flows.push({ name, result: "pass", note: note ?? "" });
    console.log(`FLOW pass  ${name} ${note ?? ""}`);
  } catch (error) {
    const message = String(error.message).split("\n")[0].slice(0, 300);
    report.flows.push({ name, result: "FAIL", note: message });
    console.log(`FLOW FAIL  ${name}: ${message}`);
  }
}

async function tabs(page, home, names) {
  await go(page, home);
  for (const tab of names) {
    await page
      .getByRole("tab", { name: new RegExp(tab) })
      .or(page.getByRole("link", { name: new RegExp(`^${tab}`) }))
      .first()
      .click();
    await page.waitForTimeout(700);
  }
}

const browser = await launch();

/* ── Signed out ───────────────────────────────────────────── */
{
  const { page, problems, context } = await newPhone(browser, "guest");
  await page.goto(APP, { waitUntil: "networkidle" });
  await sweep(page, "guest", ["/welcome", "/sign-in", "/register", "/forgot-password"]);
  await flow("guest: a protected route sends a signed-out visitor to welcome", async () => {
    await page.goto(`${APP}/bookings`, { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);
    if (!/welcome|sign-in/.test(page.url())) throw new Error(`landed on ${page.url()}`);
  });
  await flow("guest: a wrong password shows the server message and stays on sign-in", async () => {
    await page.goto(`${APP}/sign-in`, { waitUntil: "networkidle" });
    await page.getByLabel("Email", { exact: true }).fill("alex@afterclass.example");
    await page.getByLabel("Password", { exact: true }).fill("not-the-password-123");
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.getByText(/do not match/i).waitFor({ timeout: 10000 });
  });
  await flow("guest: registration refuses an under-18 date of birth, then accepts an adult and reaches check-email", async () => {
    await page.goto(`${APP}/register`, { waitUntil: "networkidle" });
    const email = `mw.${Date.now().toString(36)}@e2e.afterclass.example`;
    await page.getByLabel("Your name").fill("Mobile Web Check");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
    await page.getByLabel("Day").fill("01");
    await page.getByLabel("Month").fill("01");
    await page.getByLabel("Year").fill(String(new Date().getFullYear() - 15));
    await page.getByText("I accept the AfterClass policies.").click();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForTimeout(1500);
    if (!page.url().includes("register")) throw new Error("left the form with an under-18 date");
    await page.getByLabel("Year").fill("1999");
    await page.getByRole("button", { name: "Create account" }).click();
    await page.waitForFunction(() => location.pathname.includes("check-email"), null, { timeout: 15000 });
    return email;
  });
  report.problems.push(...problems);
  await context.close();
}

/* ── Student ──────────────────────────────────────────────── */
{
  const get = await api("alex@afterclass.example");
  const [bookings, requests, conversations, groups, experts] = await Promise.all([
    get("/bookings?as=student"),
    get("/requests"),
    get("/conversations"),
    get("/community/groups"),
    get("/talent"),
  ]);
  const feed = await get("/community/feed").catch(() => null);
  const posts = Array.isArray(feed) ? feed : (feed?.posts ?? feed?.items ?? []);
  const { page, problems, context } = await newPhone(browser, "student");
  await signIn(page, "alex@afterclass.example");
  const routes = [
    "/student",
    "/student/explore",
    "/student/community",
    "/student/inbox",
    "/student/profile",
    "/requests",
    "/requests/new",
    "/bookings",
    "/payments",
    "/notifications",
    "/community/groups",
    "/community/events",
    "/community/study-groups",
    "/community/new-post",
    "/settings",
    "/settings/profile",
    "/settings/preferences",
    "/settings/security",
    "/settings/blocked",
    "/settings/delete-account",
    "/support",
    "/support/new",
    "/talent-setup/apply",
    "/partner-setup/apply",
  ];
  if (bookings?.[0]) routes.push(`/bookings/${bookings[0].id}`);
  if (requests?.[0]) routes.push(`/requests/${requests[0].id}`);
  if (conversations?.[0]) routes.push(`/conversations/${conversations[0].id}`);
  if (groups?.[0]) routes.push(`/community/group/${groups[0].slug}`);
  if (posts?.[0]) routes.push(`/community/post/${posts[0].id}`);
  const expertList = Array.isArray(experts) ? experts : (experts?.items ?? experts?.results ?? []);
  if (expertList?.[0]) routes.push(`/expert/${expertList[0].account_id ?? expertList[0].id}`);
  routes.push("/bookings/00000000-0000-4000-8000-000000000000", "/no-such-screen");
  await sweep(page, "student", routes);

  await flow("student: bottom tabs are Home, Explore, Community, Inbox, Profile and each opens", () => tabs(page, "/student", ["Explore", "Community", "Inbox", "Profile", "Home"]));
  await flow("student: the request form blocks an empty submit and warns on prohibited wording", async () => {
    await go(page, "/requests/new");
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.waitForTimeout(800);
    if (!page.url().includes("/requests/new")) throw new Error("empty form was submitted");
    await page.getByLabel("What do you want to understand or be able to do?").fill("Please write my dissertation chapter for me and I will submit it as my own.");
    await page.getByText(/cannot help with|reviewer may/i).first().waitFor({ timeout: 8000 });
  });
  await flow("student: a valid request submitted in the app is stored and visible through the API the web app uses", async () => {
    await go(page, "/requests/new");
    const title = `Mobile check ${Date.now().toString(36)}: confidence intervals`;
    await page.getByLabel("Title").fill(title);
    await page
      .getByLabel("What do you want to understand or be able to do?")
      .fill("I want to understand what a confidence interval means and practise interpreting them using example datasets, so I can explain the idea in my own words.");
    for (const chip of [/^Statistics$/, /^Undergraduate$/i]) {
      const target = page.getByText(chip).first();
      if (await target.count()) await target.click();
    }
    await page.getByLabel(/institution.s rules/).fill("Tutoring and explanation are allowed. I do my own work.");
    await page.getByLabel("When suits you?").fill("Weekday evenings");
    await page.getByLabel("Budget (£)").fill("40");
    await page.getByText(/This request is for permitted learning support/).click();
    await page.getByRole("button", { name: "Submit for review" }).click();
    await page.waitForFunction(() => !location.pathname.endsWith("/requests/new"), null, { timeout: 15000 });
    const mine = await (await api("alex@afterclass.example"))("/requests");
    if (!mine.some((r) => r.title === title)) throw new Error("request not found through the API after submitting in the app");
  });
  if (conversations?.[0]) {
    await flow("student: a message sent in a conversation appears in the thread", async () => {
      await go(page, `/conversations/${conversations[0].id}`);
      const body = `Mobile runtime check ${Date.now().toString(36)}`;
      await page.locator('textarea[aria-label="Message"], input[aria-label="Message"]').first().fill(body);
      await page.getByRole("button", { name: /send/i }).first().click();
      await page.getByText(body).first().waitFor({ timeout: 10000 });
    });
  }
  report.flows.push({ name: "student: sign out (confirmation uses a native OS alert)", result: "NEEDS_DEVICE", note: "Alert.alert has no web implementation; verify on a phone." });
  report.problems.push(...problems);
  await context.close();
}

/* ── Talent ───────────────────────────────────────────────── */
{
  const get = await api("maya@afterclass.example");
  const [bookings, opps, conversations] = await Promise.all([get("/bookings?as=talent"), get("/opportunities"), get("/conversations")]);
  const { page, problems, context } = await newPhone(browser, "talent");
  await signIn(page, "maya@afterclass.example");
  const routes = [
    "/talent",
    "/talent/opportunities",
    "/talent/bookings",
    "/talent/inbox",
    "/talent/earnings",
    "/proposals",
    "/talent-setup/profile",
    "/talent-setup/availability",
    "/talent-setup/reviews",
    "/talent-setup/apply",
    "/notifications",
    "/settings",
  ];
  if (bookings?.[0]) routes.push(`/bookings/${bookings[0].id}`);
  if (opps?.[0]) routes.push(`/opportunities/${opps[0].id}`);
  if (conversations?.[0]) routes.push(`/conversations/${conversations[0].id}`);
  await flow("talent: bottom tabs are Dashboard, Opportunities, Bookings, Inbox, Earnings", () => tabs(page, "/talent", ["Opportunities", "Bookings", "Inbox", "Earnings", "Dashboard"]));
  await sweep(page, "talent", routes);
  await flow("talent: role switching — the same account opens the student workspace and comes back", async () => {
    await go(page, "/student");
    await page.waitForTimeout(800);
    const student = await visibleText(page, 300);
    await go(page, "/talent");
    await page.waitForTimeout(800);
    const talent = await visibleText(page, 300);
    if (student === talent) throw new Error("student and talent home rendered identical content");
  });
  report.problems.push(...problems);
  await context.close();
}

/* ── Partner ──────────────────────────────────────────────── */
{
  const get = await api("olivia@afterclass.example");
  const session = await get("/auth/session");
  const orgId = session.memberships[0].orgId;
  const { page, problems, context } = await newPhone(browser, "partner");
  await signIn(page, "olivia@afterclass.example");
  await sweep(page, "partner", [
    `/partner/${orgId}`,
    `/partner/${orgId}/requests`,
    `/partner/${orgId}/talent`,
    `/partner/${orgId}/bookings`,
    `/partner/${orgId}/account`,
    `/org/${orgId}/learners`,
    `/org/${orgId}/team`,
    `/org/${orgId}/settings`,
    "/org-inbox",
    "/notifications",
  ]);
  await flow("partner: bottom tabs are Dashboard, Requests, Talent, Bookings, Account", () => tabs(page, `/partner/${orgId}`, ["Requests", "Talent", "Bookings", "Account", "Dashboard"]));
  await flow("partner: a foreign organisation id shows no organisation data", async () => {
    await go(page, "/partner/00000000-0000-4000-8000-000000000000");
    await page.waitForTimeout(1500);
    const text = await visibleText(page, 500);
    if (/Northfield/.test(text)) throw new Error("showed organisation data for a foreign id");
    return `«${text.slice(0, 80).replace(/\n/g, " | ")}»`;
  });
  report.problems.push(...problems);
  await context.close();
}

/* ── Network interruption ─────────────────────────────────── */
{
  const { page, problems, context } = await newPhone(browser, "offline");
  await signIn(page, "priya@afterclass.example");
  await flow("network: with the API unreachable a screen shows an error with a retry, and recovers when it returns", async () => {
    await context.route("**/api/v1/**", (route) => route.abort("internetdisconnected"));
    await go(page, "/bookings");
    await page.waitForTimeout(2500);
    const offline = await visibleText(page, 600);
    await page.screenshot({ path: `${OUT}/offline_bookings.png` });
    if (!/try again|retry|connect|offline|network|could not|couldn.t/i.test(offline)) throw new Error(`no visible error state: «${offline.slice(0, 120).replace(/\n/g, " | ")}»`);
    await context.unroute("**/api/v1/**");
    const retry = page.getByRole("button", { name: /try again|retry/i }).first();
    if (!(await retry.count())) throw new Error("error shown but no retry button");
    await retry.click();
    await page.waitForTimeout(2500);
    const back = await visibleText(page, 600);
    if (/try again|retry/i.test(back) && !/booking/i.test(back)) throw new Error("did not recover after retry");
  });
  report.problems.push(...problems.filter((p) => !/internetdisconnected|ERR_INTERNET|Failed to fetch|Network request failed/i.test(p.text)));
  await context.close();
}

await browser.close();
const noise = /accessibilityElementsHidden|importantForAccessibility/;
report.webOnlyWarnings = report.problems.filter((p) => noise.test(p.text)).length;
report.problems = report.problems.filter((p) => !noise.test(p.text));
writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 2));
const bad = report.screens.filter((s) => s.verdict !== "ok");
const passed = report.flows.filter((f) => f.result === "pass").length;
const needsDevice = report.flows.filter((f) => f.result === "NEEDS_DEVICE").length;
console.log(`\nSCREENS ${report.screens.length} (${bad.length} not ok)  FLOWS ${passed} pass, ${report.flows.length - passed - needsDevice} fail, ${needsDevice} need a device  RUNTIME PROBLEMS ${report.problems.length}`);
for (const p of report.problems.slice(0, 25)) console.log(` - [${p.label}] ${p.kind}: ${p.text.slice(0, 220)}  @ ${p.at.replace(APP, "")}`);
