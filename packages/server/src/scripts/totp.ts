/**
 * npm run dev:totp -- <staff email>
 * Prints the current two-step verification code for a seeded demo staff account,
 * using the secret the seed wrote to .data/dev-credentials.json. Local development only:
 * two-step verification stays fully enforced; this is just a stand-in for an authenticator app.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { TOTP_STEP_SECONDS, totpCode } from "../crypto";

async function main(): Promise<void> {
  const email = process.argv[2]?.toLowerCase();
  const file = path.resolve(process.cwd(), "../../.data/dev-credentials.json");
  const credentials = JSON.parse(await readFile(file, "utf8")) as { staff: Record<string, { totpSecret: string }> };
  const emails = Object.keys(credentials.staff);
  if (!email || !credentials.staff[email]) {
    console.error(`Usage: npm run dev:totp -- <email>\nKnown demo staff: ${emails.join(", ")}`);
    process.exit(1);
  }
  const remaining = TOTP_STEP_SECONDS - (Math.floor(Date.now() / 1000) % TOTP_STEP_SECONDS);
  console.log(`${totpCode(credentials.staff[email].totpSecret)}  (valid for ${remaining}s)`);
}

main().catch((error) => {
  console.error(`Could not read demo credentials. Run "npm run db:seed" first. (${(error as Error).message})`);
  process.exit(1);
});
