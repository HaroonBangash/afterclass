/**
 * The authenticated actor and the authorisation guards every service uses.
 *
 * Authorisation algorithm (TAD-001 §03): resolve the account, its roles and
 * organisation memberships from authoritative records → load the target in
 * that scope → check state and permission → reject by default. Objects outside
 * the actor's scope are reported as NOT_FOUND so existence never leaks.
 */
import {
  AppError,
  forbidden,
  notFound,
  orgCan,
  staffCan,
  type OrgPermission,
  type OrgRole,
  type OrganisationState,
  type StaffPermission,
  type StaffRole,
  type VerificationState,
} from "@afterclass/core";
import { q } from "./db";

export interface ActorMembership {
  orgId: string;
  orgName: string;
  role: OrgRole;
  orgStatus: OrganisationState;
}

export interface Actor {
  accountId: string;
  kind: "member" | "staff";
  email: string;
  displayName: string;
  status: "active" | "suspended" | "closed";
  emailVerified: boolean;
  adult: boolean;
  timezone: string;
  isStudent: boolean;
  /**
   * D-044: every member account is either a client (hires: requests, project posts, organisations)
   * or an expert (works: profile, proposals, project-board replies) — never both, like Upwork.
   */
  accountType: "client" | "expert" | "staff";
  /** null when the account has never started a talent application. */
  talentStatus: VerificationState | null;
  staffRoles: StaffRole[];
  memberships: ActorMembership[];
  sessionId: string | null;
  client: "web" | "mobile" | null;
  mfaEnrolled: boolean;
  mfaVerified: boolean;
}

interface AccountRow {
  id: string;
  kind: "member" | "staff";
  email: string;
  display_name: string;
  status: "active" | "suspended" | "closed";
  email_verified_at: string | null;
  adult_confirmed_at: string | null;
  timezone: string;
  talent_status: VerificationState | null;
  mfa_confirmed_at: string | null;
}

export async function loadActor(
  accountId: string,
  session: { id: string; client: "web" | "mobile"; mfaVerifiedAt: string | null } | null,
): Promise<Actor | null> {
  const [account] = await q<AccountRow>(
    `SELECT a.id, a.kind, a.email, a.display_name, a.status, a.email_verified_at, a.adult_confirmed_at, a.timezone,
            t.verification_status AS talent_status, m.confirmed_at AS mfa_confirmed_at
       FROM accounts a
       LEFT JOIN talent_profiles t ON t.account_id = a.id
       LEFT JOIN mfa_factors m ON m.account_id = a.id
      WHERE a.id = $1 AND a.deleted_at IS NULL`,
    [accountId],
  );
  if (!account || account.status === "closed") return null;

  const roles = await q<{ role: string }>(
    "SELECT role FROM account_roles WHERE account_id = $1 AND status = 'approved'",
    [accountId],
  );
  const memberships = await q<{ org_id: string; role: OrgRole; legal_name: string; trading_name: string | null; status: OrganisationState }>(
    `SELECT m.org_id, m.role, o.legal_name, o.trading_name, o.status
       FROM memberships m JOIN organisations o ON o.id = m.org_id
      WHERE m.account_id = $1 AND m.status = 'active'
      ORDER BY o.created_at`,
    [accountId],
  );

  const roleNames = roles.map((r) => r.role);
  return {
    accountId: account.id,
    kind: account.kind,
    email: account.email,
    displayName: account.display_name,
    status: account.status,
    emailVerified: account.email_verified_at !== null,
    adult: account.adult_confirmed_at !== null,
    timezone: account.timezone,
    isStudent: roleNames.includes("student"),
    accountType: account.kind === "staff" ? "staff" : account.talent_status !== null ? "expert" : "client",
    talentStatus: account.talent_status,
    staffRoles: roleNames.filter((r): r is StaffRole => ["admin", "moderator", "support", "finance", "verifier"].includes(r)),
    memberships: memberships.map((m) => ({
      orgId: m.org_id,
      orgName: m.trading_name ?? m.legal_name,
      role: m.role,
      orgStatus: m.status,
    })),
    sessionId: session?.id ?? null,
    client: session?.client ?? null,
    mfaEnrolled: account.mfa_confirmed_at !== null,
    mfaVerified: session?.mfaVerifiedAt != null,
  };
}

/* ───────────── Guards ───────────── */

export function requireAuthenticated(actor: Actor | null): asserts actor is Actor {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
}

/** Suspended accounts can still read their own records but cannot act. */
export function requireActive(actor: Actor): void {
  if (actor.status !== "active") {
    throw forbidden("Your account is suspended. You can contact support or appeal from your account settings.");
  }
}

/** AUTH-01: an unverified account cannot publish, bid or book. */
export function requireVerified(actor: Actor): void {
  requireActive(actor);
  if (!actor.emailVerified) {
    throw forbidden("Verify your email address first. We sent you a link when you registered.");
  }
  if (!actor.adult) {
    throw forbidden("AfterClass is currently available to adults aged 18 and over.");
  }
}

export function requireMember(actor: Actor): void {
  if (actor.kind !== "member") throw forbidden("Staff accounts cannot use member workspaces.");
}

export function requireStudent(actor: Actor): void {
  requireMember(actor);
  requireVerified(actor);
  if (!actor.isStudent) throw forbidden("This needs a client account. Expert accounts cannot hire; sign up as a client with another email to post work.");
}

/** MKT-03 / TAL-01: only approved, unsuspended specialists see opportunities or propose. */
export function requireApprovedTalent(actor: Actor): void {
  requireMember(actor);
  requireVerified(actor);
  if (actor.talentStatus !== "approved") {
    throw forbidden("Your talent profile needs to be verified before you can do this.");
  }
}

export function membershipOf(actor: Actor, orgId: string): ActorMembership | null {
  return actor.memberships.find((m) => m.orgId === orgId) ?? null;
}

/**
 * Tenant guard. Not being a member of the organisation and the organisation
 * not existing are indistinguishable to the caller (ACL-01).
 */
export function requireOrg(
  actor: Actor,
  orgId: string,
  permission: OrgPermission,
  options: { approvedOnly?: boolean; write?: boolean } = {},
): ActorMembership {
  requireMember(actor);
  const membership = membershipOf(actor, orgId);
  if (!membership) throw notFound();
  if (!orgCan(membership.role, permission)) {
    throw forbidden("Your role in this organisation does not allow that. Ask the organisation owner.");
  }
  if (options.write || options.approvedOnly) requireVerified(actor);
  if (options.approvedOnly && membership.orgStatus !== "approved") {
    // AUTH-06: an unapproved partner cannot post or pay.
    throw forbidden(
      membership.orgStatus === "suspended"
        ? "This organisation is suspended. New procurement is paused while our team reviews it."
        : "This organisation has not been verified yet, so it cannot post requests or pay.",
    );
  }
  return membership;
}

/** AUTH-07: staff access without a verified MFA session is denied. */
export function requireStaff(actor: Actor | null, permission: StaffPermission): asserts actor is Actor {
  requireAuthenticated(actor);
  if (actor.kind !== "staff" || actor.staffRoles.length === 0) throw notFound();
  if (actor.status !== "active") throw forbidden("This staff account is suspended.");
  if (!actor.mfaEnrolled) {
    throw new AppError("MFA_REQUIRED", "Set up two-step verification before using the operations console.", {
      details: { enrol: true },
    });
  }
  if (!actor.mfaVerified) {
    throw new AppError("MFA_REQUIRED", "Enter your two-step verification code to continue.", { details: { enrol: false } });
  }
  if (!staffCan(actor.staffRoles, permission)) {
    throw forbidden("Your staff role does not include this permission.");
  }
}

export function isStaff(actor: Actor | null): boolean {
  return !!actor && actor.kind === "staff" && actor.staffRoles.length > 0;
}

export function hasStaffPermission(actor: Actor, permission: StaffPermission): boolean {
  return actor.kind === "staff" && actor.mfaVerified && staffCan(actor.staffRoles, permission);
}

/** A non-human actor for worker jobs and provider webhooks. */
export const SYSTEM = { kind: "system" as const };
export type ActorKind = "member" | "staff" | "system" | "provider" | "automation";
