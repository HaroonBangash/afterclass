/**
 * Forward-only SQL migration runner. Files in supabase/migrations are applied
 * in name order, each in its own transaction, and recorded with a checksum so
 * an edited, already-applied migration is detected instead of silently ignored.
 *
 * Runs with the database OWNER connection. The application itself never does.
 */
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const here = path.dirname(fileURLToPath(import.meta.url));
export const MIGRATIONS_DIR = path.resolve(here, "../../../supabase/migrations");

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export async function runMigrations(options: {
  ownerUrl: string;
  /** If given, the application role is allowed to log in with this password. Local/test use only. */
  appRolePassword?: string;
  log?: (line: string) => void;
}): Promise<MigrationResult> {
  const log = options.log ?? (() => {});
  const client = new pg.Client({ connectionString: options.ownerUrl });
  await client.connect();
  const applied: string[] = [];
  const skipped: string[] = [];
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS public.afterclass_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )`);
    // One migrator at a time.
    await client.query("SELECT pg_advisory_lock(hashtext('afterclass_migrations'))");

    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();
    const done = new Map<string, string>(
      (await client.query<{ name: string; checksum: string }>("SELECT name, checksum FROM public.afterclass_migrations")).rows.map(
        (r) => [r.name, r.checksum],
      ),
    );

    for (const file of files) {
      const sql = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      const checksum = createHash("sha256").update(sql.replace(/\r\n/g, "\n")).digest("hex");
      const previous = done.get(file);
      if (previous) {
        if (previous !== checksum) {
          throw new Error(
            `Migration ${file} was changed after it was applied. Migrations are forward-only: add a new file instead.`,
          );
        }
        skipped.push(file);
        continue;
      }
      log(`applying ${file}`);
      try {
        await client.query("BEGIN");
        await client.query(sql);
        await client.query("INSERT INTO public.afterclass_migrations (name, checksum) VALUES ($1, $2)", [file, checksum]);
        await client.query("COMMIT");
        applied.push(file);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${file} failed: ${(error as Error).message}`, { cause: error });
      } finally {
        await client.query("RESET search_path");
      }
    }

    if (options.appRolePassword) {
      // Identifier is fixed; the password is passed through format() with %L to quote it safely.
      const { rows } = await client.query<{ sql: string }>(
        "SELECT format('ALTER ROLE afterclass_app LOGIN PASSWORD %L', $1::text) AS sql",
        [options.appRolePassword],
      );
      await client.query(rows[0]!.sql);
    }
    await client.query("SELECT pg_advisory_unlock(hashtext('afterclass_migrations'))");
  } finally {
    await client.end();
  }
  return { applied, skipped };
}

/** Creates a database if it does not exist (used for the isolated test database). */
export async function ensureDatabase(ownerUrl: string): Promise<void> {
  const url = new URL(ownerUrl);
  const dbName = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (!/^[a-z_][a-z0-9_]*$/.test(dbName)) throw new Error(`Refusing to create database with unusual name: ${dbName}`);
  url.pathname = "/postgres";
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    const exists = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (exists.rowCount === 0) await client.query(`CREATE DATABASE ${dbName}`);
  } finally {
    await client.end();
  }
}

/** Drops and recreates the application schemas. Destructive: local development and tests only. */
export async function dropAllSchemas(ownerUrl: string): Promise<void> {
  const client = new pg.Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    await client.query("DROP SCHEMA IF EXISTS afterclass CASCADE");
    await client.query("DROP SCHEMA IF EXISTS afterclass_sim CASCADE");
    await client.query("DROP TABLE IF EXISTS public.afterclass_migrations");
  } finally {
    await client.end();
  }
}
