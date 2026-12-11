import { expect, test } from "@playwright/test";
import { demo, expectNoHorizontalOverflow, signIn } from "./helpers";

/**
 * Layout and basic accessibility checks. Runs on a desktop and a phone profile
 * (see playwright.config.ts). These are structural checks, not a full WCAG audit.
 */

const PUBLIC_PAGES = ["/", "/login", "/register", "/forgot-password"];
const STUDENT_PAGES = [
  "/app/student",
  "/app/student/experts",
  "/app/student/requests",
  "/app/student/requests/new",
  "/app/student/bookings",
  "/app/student/messages",
  "/app/student/payments",
  "/app/community",
  "/app/projects",
  "/app/community/groups",
  "/app/community/events",
  "/app/notifications",
  "/app/settings",
  "/app/settings/security",
  "/app/settings/notifications",
  "/app/settings/privacy",
  "/app/support",
];

const TALENT_PAGES = [
  "/app/talent",
  "/app/talent/opportunities",
  "/app/talent/proposals",
  "/app/talent/bookings",
  "/app/talent/messages",
  "/app/talent/earnings",
  "/app/talent/services",
  "/app/talent/services/new",
  "/app/talent/reviews",
  "/app/talent/profile",
];
const PARTNER_PAGES = ["", "/requests", "/requests/new", "/learners", "/talent", "/bookings", "/messages", "/invoices", "/team", "/settings"];
const MORE_PUBLIC_PAGES = ["/explore", "/solutions", "/services", "/how-it-works", "/pricing", "/partners", "/talent", "/students", "/community", "/faq", "/help", "/contact", "/terms", "/privacy", "/academic-integrity"];

async function checkStructure(page: import("@playwright/test").Page, route: string) {
  const response = await page.goto(route);
  expect(response?.status(), route).toBe(200);
  await expect(page.locator("h1"), `${route} should have exactly one h1`).toHaveCount(1);
  await expect(page.locator("main#main"), `${route} needs a main landmark`).toHaveCount(1);
  await expect(page.locator("html")).toHaveAttribute("lang", "en-GB");
  await expectNoHorizontalOverflow(page);

  // Every visible form control has an accessible name.
  const unnamed = await page.evaluate(() => {
    const controls = Array.from(document.querySelectorAll<HTMLElement>("input:not([type=hidden]), select, textarea"));
    return controls
      .filter((el) => el.offsetParent !== null)
      .filter((el) => {
        const id = el.getAttribute("id");
        const labelled = (id && document.querySelector(`label[for="${CSS.escape(id)}"]`)) || el.closest("label") || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
        return !labelled;
      })
      .map((el) => el.outerHTML.slice(0, 120));
  });
  expect(unnamed, `${route} has form controls without a label`).toEqual([]);

  // Every image-like element is either decorative or described.
  const badImages = await page.evaluate(() => Array.from(document.querySelectorAll("img:not([alt])")).length);
  expect(badImages, `${route} has images without alt text`).toBe(0);

  // Buttons and links that are visible have discernible text.
  const nameless = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("a[href], button"))
      .filter((el) => el.offsetParent !== null)
      .filter((el) => !(el.textContent || "").trim() && !el.querySelector("img[alt], svg[aria-label], [aria-label]") && !el.getAttribute("aria-label") && !el.getAttribute("title"))
      .map((el) => el.outerHTML.slice(0, 120)),
  );
  expect(nameless, `${route} has links or buttons without a name`).toEqual([]);
}

test.describe("public pages", () => {
  for (const route of PUBLIC_PAGES) {
    test(`${route} is structurally sound and does not overflow`, async ({ page }) => {
      await checkStructure(page, route);
    });
  }

  test("the skip link is the first thing a keyboard user reaches", async ({ page, isMobile }) => {
    test.skip(isMobile, "keyboard navigation is a desktop check");
    await page.goto("/");
    await page.keyboard.press("Tab");
    const focused = page.locator(":focus");
    await expect(focused).toHaveText("Skip to main content");
    await expect(focused).toBeVisible();
  });
});

test.describe("more public pages", () => {
  test("marketing, help and policy pages are structurally sound and do not overflow", async ({ page }) => {
    test.setTimeout(240_000);
    for (const route of MORE_PUBLIC_PAGES) await checkStructure(page, route);
  });
});

test.describe("talent workspace", () => {
  test("every page is structurally sound and does not overflow", async ({ page }) => {
    test.setTimeout(240_000);
    await signIn(page, demo("maya"));
    for (const route of TALENT_PAGES) await checkStructure(page, route);
  });

  test("the phone tab bar follows the talent order", async ({ page, isMobile }) => {
    test.skip(!isMobile, "bottom tabs are a phone layout");
    await signIn(page, demo("maya"));
    await page.goto("/app/talent");
    await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link")).toHaveText(["Dashboard", "Opportunities", "Bookings", "Inbox", "Earnings"]);
  });
});

test.describe("partner workspace", () => {
  test("every page is structurally sound, does not overflow, and the phone tabs follow the partner order", async ({ page, isMobile }) => {
    test.setTimeout(240_000);
    await signIn(page, demo("olivia"));
    const session = (await (await page.request.get("/api/v1/auth/session")).json()).data;
    const base = `/app/partner/${session.memberships[0].orgId}`;
    for (const route of PARTNER_PAGES) await checkStructure(page, `${base}${route}`);
    if (isMobile) {
      await page.goto(base);
      await expect(page.getByRole("navigation", { name: "Primary" }).getByRole("link")).toHaveText(["Dashboard", "Requests", "Talent", "Bookings", "Account"]);
    }
  });
});

test.describe("student workspace", () => {
  test("every page is structurally sound and does not overflow", async ({ page }) => {
    test.setTimeout(240_000);
    await signIn(page, demo("alex"));
    await expect(page).toHaveURL(/\/app/);
    for (const route of STUDENT_PAGES) await checkStructure(page, route);
  });

  test("navigation matches the device: five bottom tabs on a phone, a sidebar on desktop", async ({ page, isMobile }) => {
    await signIn(page, demo("alex"));
    await page.goto("/app/student");
    const tabs = page.getByRole("navigation", { name: "Primary" });
    if (isMobile) {
      await expect(tabs).toBeVisible();
      await expect(tabs.getByRole("link")).toHaveText(["Home", "Explore", "Community", "Inbox", "Profile"]);
      // Touch targets are at least 44px tall.
      const heights = await tabs.getByRole("link").evaluateAll((links) => links.map((l) => l.getBoundingClientRect().height));
      for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
    } else {
      await expect(tabs).toBeHidden();
      await expect(page.getByRole("navigation", { name: "Student navigation" })).toBeVisible();
    }
  });
});
