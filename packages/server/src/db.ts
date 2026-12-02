/**
 * PostgreSQL access. One pool per process; transactions are carried in
 * AsyncLocalStorage so domain services compose without threading a client
 * through every call. Always parameterised — no SQL is ever built from input.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";
import { loadConfig } from "./config";

const { Pool, types: pgTypes } = pg;

const parseTimestamp = pgTypes.getTypeParser(1184) as (value: string) => Date;

/** bigint → number (all amounts are well inside 2^53), timestamps → ISO strings, dates stay as YYYY-MM-DD. */
const types = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (format !== "binary") {
      if (oid === 20) return (value: string) => Number(value);
      if (oid === 1184 || oid === 1114) return (value: string) => parseTimestamp(value).toISOString();
      if (oid === 1082) return (value: string) => value;
    }
    return pgTypes.getTypeParser(oid, format as "text");
  },
} as pg.CustomTypesConfig;

interface TxState {
  client: pg.PoolClient;
  afterCommit: Array<() => void | Promise<void>>;
}

const txStorage = new AsyncLocalStorage<TxState>();

const globalRef = globalThis as typeof globalThis & { __afterclassPool?: pg.Pool };

export function getPool(): pg.Pool {
  if (!globalRef.__afterclassPool) {
    const config = loadConfig();
    const pool = new Pool({
      connectionString: config.databaseUrl,
      max: Number(process.env.DATABASE_POOL_MAX ?? 10),
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      types,
    });
    pool.on("error", (error) => {
      console.error("[db] idle client error", error.message);
    });
    globalRef.__afterclassPool = pool;
  }
  return globalRef.__afterclassPool;
}

export async function closeDb(): Promise<void> {
  const pool = globalRef.__afterclassPool;
  globalRef.__afterclassPool = undefined;
  if (pool) await pool.end();
}

type Params = readonly unknown[];

/** Runs a query on the current transaction if there is one, otherwise on the pool. */
export async function q<T = Record<string, unknown>>(text: string, params: Params = []): Promise<T[]> {
  const state = txStorage.getStore();
  const result = state
    ? await state.client.query(text, params as unknown[])
    : await getPool().query(text, params as unknown[]);
  return result.rows as T[];
}

export async function maybeOne<T = Record<string, unknown>>(text: string, params: Params = []): Promise<T | null> {
  const rows = await q<T>(text, params);
  return rows[0] ?? null;
}

export async function one<T = Record<string, unknown>>(text: string, params: Params = []): Promise<T> {
  const row = await maybeOne<T>(text, params);
  if (!row) throw new Error("Expected a row but the query returned none");
  return row;
}

/** Number of rows affected by an INSERT/UPDATE/DELETE. */
export async function exec(text: string, params: Params = []): Promise<number> {
  const state = txStorage.getStore();
  const result = state
    ? await state.client.query(text, params as unknown[])
    : await getPool().query(text, params as unknown[]);
  return result.rowCount ?? 0;
}

export function inTransaction(): boolean {
  return txStorage.getStore() !== undefined;
}

/**
 * Runs `fn` in a transaction. Nested calls join the outer transaction, so a
 * service that needs atomicity can ask for it without caring whether its
 * caller already opened one.
 */
export async function tx<T>(fn: () => Promise<T>): Promise<T> {
  if (txStorage.getStore()) return fn();
  const client = await getPool().connect();
  const state: TxState = { client, afterCommit: [] };
  try {
    await client.query("BEGIN");
    const result = await txStorage.run(state, fn);
    await client.query("COMMIT");
    for (const hook of state.afterCommit) {
      try {
        await hook();
      } catch (error) {
        console.error("[db] afterCommit hook failed", error);
      }
    }
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The connection is unusable; releasing it with an error below discards it.
    }
    throw error;
  } finally {
    client.release();
  }
}

/** Runs after the surrounding transaction commits (immediately if there is none). */
export function afterCommit(hook: () => void | Promise<void>): void {
  const state = txStorage.getStore();
  if (state) state.afterCommit.push(hook);
  else void Promise.resolve().then(hook).catch((error) => console.error("[db] afterCommit hook failed", error));
}

interface PgError {
  code?: string;
  constraint?: string;
  message?: string;
}

export function isUniqueViolation(error: unknown, constraint?: string): boolean {
  const e = error as PgError;
  return e?.code === "23505" && (!constraint || e.constraint === constraint);
}

export function isCheckViolation(error: unknown): boolean {
  return (error as PgError)?.code === "23514";
}

export function isForeignKeyViolation(error: unknown): boolean {
  return (error as PgError)?.code === "23503";
}

/** Serialises work on one logical resource for the life of the transaction (e.g. a specialist's calendar). */
export async function advisoryLock(namespace: string, key: string): Promise<void> {
  await q("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [`${namespace}:${key}`]);
}
