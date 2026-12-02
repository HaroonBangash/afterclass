/** npm run db:migrate — applies pending migrations using the database owner connection. */
import { DEV_APP_DB_PASSWORD, loadConfig } from "../config";
import { runMigrations } from "../migrations";

async function main(): Promise<void> {
  const config = loadConfig();
  if (!config.databaseOwnerUrl) {
    throw new Error("DATABASE_OWNER_URL is required to run migrations.");
  }
  // In production the application role's password is set by an operator, never by this script,
  // unless one is passed explicitly for a first-time bootstrap.
  const appRolePassword =
    process.env.AFTERCLASS_APP_DB_PASSWORD ?? (config.env === "production" ? undefined : DEV_APP_DB_PASSWORD);
  const result = await runMigrations({
    ownerUrl: config.databaseOwnerUrl,
    appRolePassword,
    log: (line) => console.log(`[migrate] ${line}`),
  });
  console.log(
    `[migrate] done: ${result.applied.length} applied, ${result.skipped.length} already up to date (${config.env}).`,
  );
}

main().catch((error) => {
  console.error(`[migrate] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
