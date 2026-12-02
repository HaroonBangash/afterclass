/**
 * npm run db:reset — drops and rebuilds the LOCAL database schema, then applies all migrations.
 * Destructive. Refuses to run in production or against a non-local host.
 */
import { rm } from "node:fs/promises";
import path from "node:path";
import { DEV_APP_DB_PASSWORD, loadConfig } from "../config";
import { dropAllSchemas, runMigrations } from "../migrations";

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.env === "production") throw new Error("db:reset never runs in production.");
  if (!config.databaseOwnerUrl) throw new Error("DATABASE_OWNER_URL is required.");
  const host = new URL(config.databaseOwnerUrl).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(host) && process.env.AFTERCLASS_ALLOW_REMOTE_RESET !== "yes") {
    throw new Error(`Refusing to reset a database on ${host}. This command is for local development.`);
  }
  await dropAllSchemas(config.databaseOwnerUrl);
  const result = await runMigrations({
    ownerUrl: config.databaseOwnerUrl,
    appRolePassword: process.env.AFTERCLASS_APP_DB_PASSWORD ?? DEV_APP_DB_PASSWORD,
    log: (line) => console.log(`[reset] ${line}`),
  });
  await rm(path.resolve(process.cwd(), "../../.data/storage"), { recursive: true, force: true });
  console.log(`[reset] schema rebuilt with ${result.applied.length} migrations. Run "npm run db:seed" for demo data.`);
}

main().catch((error) => {
  console.error(`[reset] ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
