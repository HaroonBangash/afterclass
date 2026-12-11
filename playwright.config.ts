import { defineConfig, devices } from "@playwright/test";

/**
 * Browser end-to-end tests. They run against a local app with freshly seeded demo data:
 *
 *   npm run db:up && npm run db:reset && npm run db:seed
 *   npm run test:e2e
 *
 * The web server is started automatically if it is not already running.
 */
// Each run presents its own client address, so repeated local runs do not trip the per-address
// sign-in limiter (40 attempts per 15 minutes) that protects real deployments.
const runAddress = `10.88.${Math.floor(Math.random() * 250)}.${1 + Math.floor(Math.random() * 250)}`;

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  outputDir: "tests/e2e/.artifacts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"]],
  use: {
    // Tests assert behaviour, not motion: decorative animation is switched off, as it is for any
    // visitor who asks for reduced motion.
    reducedMotion: "reduce",
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    extraHTTPHeaders: { "x-forwarded-for": runAddress },
    // A missing control should fail in seconds, not use up the whole test timeout.
    actionTimeout: 20_000,
    navigationTimeout: 45_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] }, testMatch: /responsive\.spec\.ts/ },
  ],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
