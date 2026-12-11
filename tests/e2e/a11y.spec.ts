import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { demo, signIn, staffSecret, totp } from "./helpers";

/**
 * Automated accessibility checks with axe-core against WCAG 2.0/2.1/2.2 levels A and AA,
 * plus keyboard behaviour that axe cannot see. Automated rules catch roughly a third of
 * real barriers: this does not replace testing with a screen reader and with disabled people.
 *
 * Every page is checked at a desktop width and again at a phone width, because the
 * navigation, tables and tab bars are different markup at each.
 */

const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 800 };

const PUBLIC_PAGES = [
  "/",
  "/explore",
  "/solutions",
  "/services",
  "/community",
  "/how-it-works",
  "/students",
  "/talent",
  "/partners",
  "/pricing",
  "/about",
  "/resources",
  "/resources/reading-regression-output",
  "/faq",
  "/help",
  "/help/create-an-account",
  "/contact",
  "/academic-integrity",
  "/community-guidelines",
  "/privacy",
  "/terms",
  "/login",
  "/register",
  "/forgot-password",
];
const STUDENT_PAGES = [
  "/app/student",
  "/app/student/experts",
  "/app/student/requests",
  "/app/student/requests/new",
  "/app/student/bookings",
  "/app/student/messages",
  "/app/student/saved",
  "/app/student/payments",
  "/app/community",
  "/app/projects",
  "/app/community/groups",
  "/app/community/g/student-lounge",
  "/app/community/new",
  "/app/community/events",
  "/app/notifications",
  "/app/settings",
  "/app/settings/security",
  "/app/settings/notifications",
  "/app/settings/privacy",
  "/app/settings/moderation",
  "/app/support",
  "/app/support/new",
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
const OPS_PAGES = [
  "/ops",
  "/ops/verification",
  "/ops/requests",
  "/ops/proposals",
  "/ops/listings",
  "/ops/moderation",
  "/ops/appeals",
  "/ops/support",
  "/ops/bookings",
  "/ops/cases",
  "/ops/finance",
  "/ops/finance/payouts",
  "/ops/finance/exceptions",
  "/ops/finance/ledger",
  "/ops/finance/reconciliation",
  "/ops/finance/commission",
  "/ops/people",
  "/ops/organisations",
  "/ops/analytics",
  "/ops/audit",
  "/ops/settings",
  "/ops/staff",
  "/ops/automation",
  "/ops/privacy",
  "/ops/account",
];

interface Finding {
  route: string;
  width: number;
  rule: string;
  impact: string | null | undefined;
  help: string;
  nodes: string[];
}

const findings: Finding[] = [];
let pagesChecked = 0;

async function scan(page: Page, route: string): Promise<void> {
  for (const viewport of [DESKTOP, PHONE]) {
    await page.setViewportSize(viewport);
    const response = await page.goto(route);
    expect(response?.status(), route).toBe(200);
    await expect(page.locator("h1").first()).toBeVisible();
    const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
    pagesChecked += 1;
    for (const violation of result.violations) {
      findings.push({
        route,
        width: viewport.width,
        rule: violation.id,
        impact: violation.impact,
        help: violation.help,
        nodes: violation.nodes.slice(0, 4).map((node) => `${node.target.join(" ")} :: ${node.failureSummary?.split("\n").slice(1, 3).join(" ").trim().slice(0, 220) ?? ""}`),
      });
    }
  }
}

function summarise(scope: string, before: number): string {
  const mine = findings.slice(before);
  const byRule = new Map<string, number>();
  for (const finding of mine) byRule.set(finding.rule, (byRule.get(finding.rule) ?? 0) + 1);
  return mine.length === 0
    ? ""
    : `${scope}: ${mine.length} axe violation(s) — ${[...byRule].map(([rule, count]) => `${rule}×${count}`).join(", ")}\n` +
        mine
          .slice(0, 12)
          .map((finding) => `  [${finding.impact}] ${finding.rule} @ ${finding.route} (${finding.width}px)\n    ${finding.nodes[0]}`)
          .join("\n");
}

test.afterAll(() => {
  const out = path.resolve(process.cwd(), "tests/e2e/.artifacts");
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, "a11y-report.json"), JSON.stringify({ pagesChecked, tags: TAGS, findings }, null, 1));
});

test.describe("axe: WCAG 2.2 A and AA", () => {
  // Against the development server a hot-reload message can reload the page in the middle of a
  // scan. The scans are about the rendered page, so the hot-reload socket is isolated here. The
  // keyboard tests below leave it alone because they need the page fully interactive.
  test.beforeEach(async ({ page }) => {
    await page.routeWebSocket(/\/_next\//, () => {});
  });

  test("public site", async ({ page }) => {
    test.setTimeout(420_000);
    const before = findings.length;
    for (const route of PUBLIC_PAGES) await scan(page, route);
    expect(summarise("public", before)).toBe("");
  });

  test("student workspace, community, settings and support", async ({ page }) => {
    test.setTimeout(420_000);
    await signIn(page, demo("tom"));
    const before = findings.length;
    for (const route of STUDENT_PAGES) await scan(page, route);
    expect(summarise("student", before)).toBe("");
  });

  test("talent workspace", async ({ page }) => {
    test.setTimeout(300_000);
    await signIn(page, demo("sam"));
    const before = findings.length;
    for (const route of TALENT_PAGES) await scan(page, route);
    expect(summarise("talent", before)).toBe("");
  });

  test("partner workspace", async ({ page }) => {
    test.setTimeout(300_000);
    await signIn(page, demo("olivia"));
    // Let the post-sign-in redirect settle before navigating again.
    await expect(page.locator("h1").first()).toBeVisible();
    const session = (await (await page.request.get("/api/v1/auth/session")).json()).data;
    const base = `/app/partner/${session.memberships[0].orgId}`;
    const before = findings.length;
    for (const route of PARTNER_PAGES) await scan(page, `${base}${route}`);
    expect(summarise("partner", before)).toBe("");
  });

  test("operations console", async ({ page }) => {
    test.setTimeout(480_000);
    // An administrator can open every section, so every page below is scanned for real
    // (a narrower role is redirected to the overview for pages outside its remit).
    const email = demo("admin");
    await signIn(page, email);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await page.getByLabel("Verification code").fill(totp(staffSecret(email)));
      await page.getByRole("button", { name: "Continue" }).click();
      try {
        await page.waitForURL(/\/ops/, { timeout: 10_000 });
        break;
      } catch (error) {
        if (attempt === 1) throw error;
        await page.waitForTimeout(30_500 - (Date.now() % 30_000));
      }
    }
    const before = findings.length;
    for (const route of OPS_PAGES) {
      for (const viewport of [DESKTOP, PHONE]) {
        await page.setViewportSize(viewport);
        await page.goto(route);
        await expect(page.locator("h1").first()).toBeVisible();
        expect(new URL(page.url()).pathname, `${route} should open for an administrator`).toBe(route);
        const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
        pagesChecked += 1;
        for (const violation of result.violations) {
          findings.push({ route, width: viewport.width, rule: violation.id, impact: violation.impact, help: violation.help, nodes: violation.nodes.slice(0, 4).map((node) => `${node.target.join(" ")} :: ${node.failureSummary?.split("\n").slice(1, 3).join(" ").trim().slice(0, 220) ?? ""}`) });
        }
      }
    }
    expect(summarise("ops", before)).toBe("");
  });
});

test.describe("keyboard", () => {
  test("the skip link is first, visible on focus, and moves focus into the main content", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    const skip = page.locator(":focus");
    await expect(skip).toHaveText("Skip to main content");
    await expect(skip).toBeInViewport();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main$/);
    // The next Tab lands inside <main>, not back in the header.
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest("main"))).toBe(true);
  });

  test("every focusable control on the homepage shows a visible focus indicator", async ({ page }) => {
    await page.goto("/");
    const invisible: string[] = [];
    for (let i = 0; i < 45; i += 1) {
      await page.keyboard.press("Tab");
      const state = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const style = getComputedStyle(el);
        const outlined = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
        const ringed = style.boxShadow !== "none";
        return { label: `${el.tagName}:${(el.textContent ?? "").trim().slice(0, 40)}`, visible: outlined || ringed };
      });
      if (state && !state.visible) invisible.push(state.label);
    }
    expect(invisible).toEqual([]);
  });

  test("a sign-in error moves focus to the error summary and marks the form for assistive technology", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email address").fill(demo("alex"));
    await page.getByLabel("Password").fill("not-the-password-at-all");
    await page.getByRole("button", { name: "Sign in" }).focus();
    await page.keyboard.press("Enter");
    const alert = page.locator('[role="alert"]:not(#__next-route-announcer__)').first();
    await expect(alert).toBeVisible();
    await expect(alert).toBeFocused();
  });

  test("field errors are tied to their inputs with aria-invalid and aria-describedby", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Your name").fill("A");
    await page.getByLabel("Email address").fill("not-an-email");
    await page.getByLabel("Password").fill("short");
    await page.getByLabel("Date of birth").fill("1999-03-14");
    await page.getByLabel(/I agree to the/).check();
    await page.getByRole("button", { name: "Create account" }).click();
    const email = page.getByLabel("Email address");
    await expect(email).toHaveAttribute("aria-invalid", "true");
    const describedBy = (await email.getAttribute("aria-describedby")) ?? "";
    expect(describedBy).not.toBe("");
    const messages = await Promise.all(describedBy.split(/\s+/).map((id) => page.locator(`[id="${id}"]`).innerText().catch(() => "")));
    expect(messages.join(" ").trim().length).toBeGreaterThan(3);
  });

  test("dialogs trap focus, close on Escape and return focus to the button that opened them", async ({ page }) => {
    await signIn(page, demo("tom"));
    await expect(page.locator("h1").first()).toBeVisible();
    // A member's profile always offers "Report this member", which opens the shared dialog.
    const priya = (await (await page.request.get("/api/v1/community/feed?limit=50")).json()).data;
    const other = (Array.isArray(priya) ? priya : priya.items).find((post: { mine: boolean }) => !post.mine);
    await page.goto(`/app/community/members/${other.author_id}`);
    const opener = page.getByRole("button", { name: /^Report/ }).first();
    await expect(opener).toBeVisible();
    await opener.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(await page.evaluate(() => !!document.activeElement?.closest("dialog,[role=dialog]"))).toBe(true);
    for (let i = 0; i < 14; i += 1) {
      await page.keyboard.press("Tab");
      // A native modal dialog makes the rest of the page inert. At the end of the cycle focus may
      // pass through the browser's own controls (reported as <body>) but never a control behind the dialog.
      const where = await page.evaluate(() => {
        const el = document.activeElement;
        return !el || el === document.body ? "browser" : el.closest("dialog,[role=dialog]") ? "dialog" : `outside: ${el.tagName} ${(el.textContent ?? "").trim().slice(0, 30)}`;
      });
      expect(["dialog", "browser"], `after ${i + 1} tabs focus was ${where}`).toContain(where);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test("the phone navigation menu opens and closes from the keyboard and names its state", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto("/");
    const toggle = page.locator("summary", { hasText: "Menu" }).first();
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "How it works" }).first()).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("link", { name: "How it works" }).first()).toBeHidden();
  });

  test("the workspace switcher is reachable and operable from the keyboard", async ({ page }) => {
    // A client who belongs to an organisation moves between their own and the organisation's workspace (D-044).
    await signIn(page, demo("olivia"));
    await page.goto("/app/student");
    const switcher = page.getByRole("navigation", { name: "Workspace", exact: true }).first();
    await expect(switcher).toBeVisible();
    await expect(switcher.getByText("Client account")).toBeVisible();
    const organisation = switcher.getByRole("link", { name: /Northfield/ }).first();
    await organisation.focus();
    await expect(organisation).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/app\/partner\//);
  });
});
