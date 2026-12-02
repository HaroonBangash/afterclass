/**
 * Creates the isolated test database and applies every migration from scratch,
 * so each test run also verifies that the migration set builds a working schema.
 */
import { rm } from "node:fs/promises";
import { DEV_APP_DB_PASSWORD, loadConfig, resetConfigForTests } from "../src/config";
import { dropAllSchemas, ensureDatabase, runMigrations } from "../src/migrations";

export default async function setup(): Promise<void> {
  process.env.AFTERCLASS_ENV = "test";
  resetConfigForTests();
  const config = loadConfig();
  if (!config.databaseOwnerUrl || !/afterclass_test/.test(config.databaseOwnerUrl)) {
    throw new Error("Refusing to run tests: the owner URL does not point at the afterclass_test database.");
  }
  try {
    await ensureDatabase(config.databaseOwnerUrl);
  } catch (error) {
    throw new Error(
      `Could not reach PostgreSQL for the test suite. Start it with "npm run db:up". (${(error as Error).message})`,
    );
  }
  await dropAllSchemas(config.databaseOwnerUrl);
  const result = await runMigrations({ ownerUrl: config.databaseOwnerUrl, appRolePassword: DEV_APP_DB_PASSWORD });
  if (result.applied.length === 0) throw new Error("No migrations were applied to the test database.");
  await rm(".data/test-storage", { recursive: true, force: true });
}
