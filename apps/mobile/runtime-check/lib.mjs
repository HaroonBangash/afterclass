/**
 * Drives the Expo app in its WEB runtime (react-native-web) with Playwright.
 *
 * What this proves: the screens mount, navigate and talk to the real API without
 * JavaScript runtime errors. What it does NOT prove: anything native — safe areas,
 * the keyboard, SecureStore, push, deep links from the OS, gestures, or performance
 * on a phone. Those need a device (see docs/MOBILE_TESTING.md).
 *
 * The browser runs with web security disabled because the API (port 3000) sends no
 * CORS headers: native apps do not need them, and the API is deliberately not opened
 * to cross-origin browsers.
 */
import { chromium } from "playwright";

export const APP = process.env.MOBILE_WEB_URL ?? "http://localhost:8081";
export const PASSWORD = process.env.DEMO_PASSWORD ?? "afterclass-demo-2026";

export async function launch() {
  const browser = await chromium.launch({ args: ["--disable-web-security", "--disable-site-isolation-trials"] });
  return browser;
}

export async function newPhone(browser, label) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
    userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
  });
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push({ kind: "pageerror", label, text: String(e.message).slice(0, 400), at: page.url() }));
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (/favicon|Failed to load resource: the server responded with a status of 40[134]/.test(text)) return;
    problems.push({ kind: "console.error", label, text: text.slice(0, 400), at: page.url() });
  });
  page.on("response", (r) => {
    const url = r.url();
    if (!url.includes("/api/v1/")) return;
    if (r.status() >= 500) problems.push({ kind: "api-5xx", label, text: `${r.status()} ${r.request().method()} ${url}`, at: page.url() });
    // A screen that sends a request the server rejects as invalid is a client bug (unless a test did it on purpose).
    else if (r.status() === 400 || r.status() === 422) problems.push({ kind: "api-rejected", label, text: `${r.status()} ${r.request().method()} ${url.replace(/^.*\/api\/v1/, "")}`, at: page.url() });
  });
  return { context, page, problems };
}

/** Client-side navigation without a reload (the web build keeps the session token in memory only). */
export async function go(page, path) {
  await page.evaluate((p) => {
    window.history.pushState({}, "", p);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await page.waitForTimeout(1200);
}

export async function visibleText(page, max = 600) {
  const text = await page.evaluate(() => document.body.innerText.replace(/\n{2,}/g, "\n").trim());
  return text.slice(0, max);
}

export async function signIn(page, email, password = PASSWORD) {
  await page.goto(`${APP}/sign-in`, { waitUntil: "networkidle" });
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForFunction(() => !location.pathname.includes("sign-in"), null, { timeout: 20000 });
  await page.waitForTimeout(1500);
}
