/**
 * Reads the demo staff accounts' authenticator secrets straight from the local database,
 * so the tests use the secrets the running app will actually check.
 *
 * `.data/dev-credentials.json` is rewritten by every `npm run db:seed`, including seeds run
 * against a different local database, so it can drift from the database the app is using.
 * Development and test only: the key below is the documented local default.
 */
import { createDecipheriv } from "node:crypto";
import pg from "pg";

const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgres://afterclass_owner:local_owner_password@127.0.0.1:54329/afterclass";
const KEY_HEX = process.env.APP_ENCRYPTION_KEY ?? "6c6f63616c2d6465762d6b65792d6e6f742d666f722d70726f64756374696f6e";

function decrypt(payload: string): string {
  const [version, iv, tag, ciphertext] = payload.split(".");
  if (version !== "v1" || !iv || !tag || !ciphertext) throw new Error("Unrecognised ciphertext format");
  const decipher = createDecipheriv("aes-256-gcm", Buffer.from(KEY_HEX, "hex"), Buffer.from(iv, "base64url"));
  decipher.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertext, "base64url")), decipher.final()]).toString("utf8");
}

export default async function globalSetup(): Promise<void> {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  try {
    await client.connect();
    const { rows } = await client.query<{ email: string; secret_encrypted: string }>(
      "SELECT a.email, m.secret_encrypted FROM afterclass.accounts a JOIN afterclass.mfa_factors m ON m.account_id = a.id WHERE a.kind = 'staff' AND m.confirmed_at IS NOT NULL",
    );
    const secrets: Record<string, string> = {};
    for (const row of rows) secrets[row.email] = decrypt(row.secret_encrypted);
    process.env.E2E_STAFF_SECRETS = JSON.stringify(secrets);
  } catch (error) {
    // Fall back to the credentials file (for example when the database is not local).
    console.warn(`[e2e] could not read staff secrets from the database: ${(error as Error).message}`);
  } finally {
    await client.end().catch(() => undefined);
  }
}
