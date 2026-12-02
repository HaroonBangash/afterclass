/**
 * npm run staff:create -- <email> "<display name>" <role>[,<role>…]
 *
 * Bootstraps a staff identity (typically the first administrator) on any environment.
 * The person receives an emailed link to set their own password and must enrol
 * two-step verification at first sign-in. Roles: admin, moderator, support, finance, verifier.
 */
import { STAFF_ROLES, emailSchema, type StaffRole } from "@afterclass/core";
import { closeDb } from "../db";
import { appLink } from "../mail";
import { createStaffAccount } from "../modules/identity";

async function main(): Promise<void> {
  const [emailArg, name, rolesArg] = process.argv.slice(2);
  const roles = (rolesArg ?? "").split(",").map((r) => r.trim()).filter(Boolean) as StaffRole[];
  if (!emailArg || !name || roles.length === 0 || roles.some((r) => !STAFF_ROLES.includes(r))) {
    console.error(`Usage: npm run staff:create -- <email> "<display name>" <role>[,<role>]\nRoles: ${STAFF_ROLES.join(", ")}`);
    process.exit(1);
  }
  const email = emailSchema.parse(emailArg);
  const { inviteToken } = await createStaffAccount({ email, displayName: name, roles }, null);
  console.log(`Staff account created for ${email} with roles: ${roles.join(", ")}.`);
  console.log(`An invitation email was sent. If email is not configured yet, give them this single-use link (valid 72 hours):`);
  console.log(appLink(`/staff-invite?token=${inviteToken}`));
  await closeDb();
}

main().catch(async (error) => {
  console.error(error instanceof Error ? error.message : String(error));
  await closeDb().catch(() => undefined);
  process.exit(1);
});
