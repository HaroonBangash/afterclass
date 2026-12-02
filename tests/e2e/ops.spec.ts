import { expect, test } from "@playwright/test";
import { demo, signIn, staffSecret, totp } from "./helpers";

/**
 * The staff console through the browser, with the real two-step sign-in.
 * Uses the verifier account, which no other test signs in as, so its one-time codes are never reused.
 */
test("a verifier signs in with a second factor, sees only their queues, and is turned away from finance", async ({ page }) => {
  test.setTimeout(150_000);
  const email = demo("verifier");
  await signIn(page, email);
  await expect(page).toHaveURL(/\/mfa/);

  // A wrong code is refused.
  await page.getByLabel("Verification code").fill("000000");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)').first()).toBeVisible();
  await expect(page).toHaveURL(/\/mfa/);

  // The right code opens the console. A code is single-use, so retry once in the next time step if needed.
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
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hello");

  const nav = page.getByRole("navigation", { name: "Operations" }).first();
  await expect(nav.getByRole("link", { name: /Verification/ })).toBeVisible();
  await expect(nav.getByRole("link", { name: /Payouts/ })).toHaveCount(0);

  await page.goto("/ops/verification");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  // Finance is not part of this role: the server refuses, whatever the address bar says.
  await page.goto("/ops/finance/payouts");
  await expect(page).toHaveURL(/\/ops\?denied=1/);
  const api = await page.request.get("/api/v1/ops/payouts");
  expect(api.status()).toBe(403);
});
