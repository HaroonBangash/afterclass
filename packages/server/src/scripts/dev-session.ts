/**
 * npm run dev:session -w @afterclass/server -- <demo email>
 *
 * Local tooling for screenshots and manual API calls: signs a seeded demo account in
 * with its real password (and, for staff, the real TOTP code from .data/dev-credentials.json)
 * and prints the resulting session cookie. It uses the normal login path — there is no
 * bypass — and refuses to run in production.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { loadConfig } from "../config";
import { totpCode } from "../crypto";
import { closeDb } from "../db";
import { authenticate, login, verifyMfa } from "../modules/identity";

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.env === "production") throw new Error("dev:session never runs in production.");
  const email = process.argv[2]?.toLowerCase();
  if (!email) throw new Error("Usage: dev-session <demo email>");
  const credentials = JSON.parse(await readFile(path.resolve(process.cwd(), "../../.data/dev-credentials.json"), "utf8")) as {
    password: string;
    staff: Record<string, { totpSecret: string }>;
  };
  const grant = await login({ email, password: credentials.password, client: "web" }, { ip: `127.0.0.${1 + Math.floor(Math.random() * 250)}`, userAgent: "dev-session" });
  if (grant.mfaRequired) {
    const actor = await authenticate(grant.token);
    const secret = credentials.staff[email]?.totpSecret;
    if (!actor || !secret) throw new Error("This account needs a second factor that the demo credentials file does not have.");
    // Wait for a fresh time step if this one was already used by another sign-in.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        await verifyMfa(actor, totpCode(secret));
        break;
      } catch (error) {
        if (attempt === 2) throw error;
        await new Promise((resolve) => setTimeout(resolve, 31_000));
      }
    }
  }
  console.log(`${config.session.cookieName}=${grant.token}`);
  await closeDb();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : String(error));
  await closeDb().catch(() => undefined);
  process.exit(1);
});
