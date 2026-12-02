import { defineConfig } from "vitest/config";

/**
 * One suite for the whole monorepo.
 *  - packages/core tests are pure unit tests.
 *  - packages/server tests are integration tests against a real PostgreSQL database
 *    (`afterclass_test`, created and migrated by the global setup). They share that
 *    database, so test files run one at a time.
 */
export default defineConfig({
  test: {
    include: ["packages/*/test/**/*.test.ts"],
    globalSetup: ["packages/server/test/global-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      AFTERCLASS_ENV: "test",
      STORAGE_DIR: ".data/test-storage",
      DEV_MAILBOX: "1",
    },
  },
});
