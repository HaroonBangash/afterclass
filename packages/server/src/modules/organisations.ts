/**
 * AfterClass Partners: organisation tenants, team membership, single-use
 * invitations, pseudonymous learner references and preferred specialists.
 *
 * Every function takes the organisation id from the caller and proves the
 * actor's membership before touching anything (ACL-01). All queries carry the
 * organisation id in their WHERE clause as well.
 */
import {
  CURRENT_POLICY_VERSIONS,
  conflict,
  forbidden,
  invalid,
  notFound,
  type LearnerRefInput,
  type OrgApplicationInput,
  type OrgRole,
} from "@afterclass/core";
import { requireActive, requireMember, requireOrg, requireVerified, type Actor } from "../context";
import { randomToken, sha256Hex } from "../crypto";
import { advisoryLock, exec, maybeOne, one, q, tx, withOrgScope } from "../db";
import { appLink, sendMail } from "../mail";
import { notify } from "../notify";
import { audit, emit, rateLimit, recordTransition } from "../platform";

export interface OrganisationView {
  id: string;
  legal_name: string;
  trading_name: string | null;
  country: string;
  org_type: string;
  website: string | null;
  registration_number: string | null;
  service_description: string;
  learner_authorisation_process: string;
  representative_role: string;
  billing_email: string;
  billing_address: string | null;
  vat_number: string | null;
  status: string;
  status_reason: string | null;
  approved_at: string | null;
  created_at: string;
}

const ORG_COLUMNS = `id, legal_name, trading_name, country, org_type, website, registration_number, service_description,
  learner_authorisation_process, representative_role, billing_email, billing_address, vat_number, status, status_reason,
  approved_at, created_at`;

/** AUTH-06: a business applies at organisation level; it cannot post or pay until a verifier approves it. */
export async function applyAsOrganisation(actor: Actor, input: OrgApplicationInput): Promise<{ orgId: string; caseId: string }> {
  requireMember(actor);
  requireVerified(actor);
  await rateLimit(`org-apply:${actor.accountId}`, 3, 86_400);
  return tx(async () => {
    const org = await one<{ id: string }>(
      `INSERT INTO organisations (legal_name, trading_name, country, org_type, website, registration_number, service_description,
                                  learner_authorisation_process, representative_role, billing_email, status, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', $11) RETURNING id`,
      [
        input.legalName,
        input.tradingName ?? null,
        input.country,
        input.orgType,
        input.website ?? null,
        input.registrationNumber ?? null,
        input.serviceDescription,
        input.learnerAuthorisationProcess,
        input.representativeRole,
        input.billingEmail,
        actor.accountId,
      ],
    );
    await exec("INSERT INTO memberships (org_id, account_id, role, status) VALUES ($1, $2, 'owner', 'active')", [org.id, actor.accountId]);
    const verification = await one<{ id: string }>(
      `INSERT INTO verification_cases (subject_kind, org_id, status, statement, submitted_by, policy_version)
       VALUES ('organisation', $1, 'pending', $2, $3, $4) RETURNING id`,
      [org.id, input.serviceDescription, actor.accountId, CURRENT_POLICY_VERSIONS.academic_integrity],
    );
    if (input.website) {
      await exec(
        "INSERT INTO verification_evidence (case_id, kind, description, reference_url) VALUES ($1, 'service_offering', 'Public website describing the services offered', $2)",
        [verification.id, input.website],
      );
    }
    if (input.registrationNumber) {
      await exec(
        "INSERT INTO verification_evidence (case_id, kind, description) VALUES ($1, 'business_registration', $2)",
        [verification.id, `Registration number supplied: ${input.registrationNumber}`],
      );
    }
    await recordTransition({ objectType: "organisation", objectId: org.id, from: null, to: "pending", actor });
    await audit({ actor, action: "organisation.applied", objectType: "organisation", objectId: org.id, orgId: org.id });
    await emit("partner.application_submitted", { type: "organisation", id: org.id }, {
      org_id: org.id,
      case_id: verification.id,
      country: input.country,
    });
    return { orgId: org.id, caseId: verification.id };
  });
}

async function getOrganisationUnscoped(actor: Actor, orgId: string): Promise<OrganisationView & { myRole: OrgRole }> {
  const membership = requireOrg(actor, orgId, "org.view");
  const org = await maybeOne<OrganisationView>(`SELECT ${ORG_COLUMNS} FROM organisations WHERE id = $1`, [orgId]);
  if (!org) throw notFound();
  // Billing details are only for roles that handle billing.
  if (membership.role !== "owner" && membership.role !== "billing") {
    org.billing_address = null;
    org.vat_number = null;
  }
  return { ...org, myRole: membership.role };
}

export async function updateOrganisationSettings(
  actor: Actor,
  orgId: string,
  input: { tradingName?: string; website?: string; billingEmail: string; billingAddress?: string; vatNumber?: string },
): Promise<void> {
  requireOrg(actor, orgId, "org.settings", { write: true });
  await exec(
    `UPDATE organisations SET trading_name = $2, website = $3, billing_email = $4, billing_address = $5, vat_number = $6, updated_at = now()
      WHERE id = $1`,
    [orgId, input.tradingName ?? null, input.website ?? null, input.billingEmail, input.billingAddress ?? null, input.vatNumber ?? null],
  );
  await audit({ actor, action: "organisation.settings_updated", objectType: "organisation", objectId: orgId, orgId });
}

/** Responding to a verifier's clarification request re-opens the same case. */
export async function respondToOrgClarification(actor: Actor, orgId: string, statement: string): Promise<void> {
  requireOrg(actor, orgId, "org.settings", { write: true });
  await tx(async () => {
    const changed = await exec(
      `UPDATE verification_cases SET status = 'pending', statement = statement || E'\n\n— Reply —\n' || $2, submitted_at = now(),
              decided_by = NULL, decided_at = NULL
        WHERE org_id = $1 AND status = 'clarification'`,
      [orgId, statement],
    );
    if (changed === 0) throw conflict("There is no clarification request open for this organisation.");
    await exec("UPDATE organisations SET status = 'pending', updated_at = now() WHERE id = $1 AND status = 'clarification'", [orgId]);
    await recordTransition({ objectType: "organisation", objectId: orgId, from: "clarification", to: "pending", actor });
    await audit({ actor, action: "organisation.clarification_answered", objectType: "organisation", objectId: orgId, orgId });
  });
}

/* ───────────── Team ───────────── */

export interface MemberView {
  account_id: string;
  display_name: string;
  email: string;
  role: OrgRole;
  status: string;
  created_at: string;
}

export interface InvitationView {
  id: string;
  email: string;
  role: string;
  expires_at: string;
  created_at: string;
  state: "pending" | "accepted" | "revoked" | "expired";
}

async function listTeamUnscoped(actor: Actor, orgId: string): Promise<{ members: MemberView[]; invitations: InvitationView[] }> {
  requireOrg(actor, orgId, "org.team");
  const members = await q<MemberView>(
    `SELECT m.account_id, a.display_name, a.email, m.role, m.status, m.created_at
       FROM memberships m JOIN accounts a ON a.id = m.account_id
      WHERE m.org_id = $1 ORDER BY m.status, m.created_at`,
    [orgId],
  );
  const invitations = await q<InvitationView>(
    `SELECT id, email, role, expires_at, created_at,
            CASE WHEN accepted_at IS NOT NULL THEN 'accepted' WHEN revoked_at IS NOT NULL THEN 'revoked'
                 WHEN expires_at < now() THEN 'expired' ELSE 'pending' END AS state
       FROM org_invitations WHERE org_id = $1 ORDER BY created_at DESC LIMIT 50`,
    [orgId],
  );
  return { members, invitations };
}

export async function inviteMember(actor: Actor, orgId: string, input: { email: string; role: OrgRole }): Promise<{ invitationId: string; token: string }> {
  // Only a verified organisation may send invitations: an unverified one must not email people on AfterClass's behalf.
  const membership = requireOrg(actor, orgId, "org.team", { write: true, approvedOnly: true });
  if (input.role === "owner") throw invalid("Ownership is transferred, not invited.");
  await rateLimit(`org-invite:${orgId}`, 20, 86_400);
  return tx(async () => {
    const already = await maybeOne(
      `SELECT 1 FROM memberships m JOIN accounts a ON a.id = m.account_id
        WHERE m.org_id = $1 AND a.email = $2 AND m.status = 'active'`,
      [orgId, input.email],
    );
    if (already) throw conflict("That person is already a member of this organisation.");
    // A fresh invitation replaces any outstanding one for the same address.
    await exec(
      "UPDATE org_invitations SET revoked_at = now() WHERE org_id = $1 AND email = $2 AND accepted_at IS NULL AND revoked_at IS NULL",
      [orgId, input.email],
    );
    const token = randomToken(32);
    const invitation = await one<{ id: string }>(
      `INSERT INTO org_invitations (org_id, email, role, token_hash, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, now() + interval '7 days') RETURNING id`,
      [orgId, input.email, input.role, sha256Hex(token), actor.accountId],
    );
    await audit({ actor, action: "organisation.member_invited", objectType: "invitation", objectId: invitation.id, orgId, metadata: { role: input.role } });
    await sendMail({
      to: input.email,
      subject: `You have been invited to ${membership.orgName} on AfterClass`,
      text: `${actor.displayName} has invited you to join ${membership.orgName} on AfterClass Partners.\n\nAccept the invitation here:\n${appLink(`/invite?token=${token}`)}\n\nYou will need to sign in, or create an AfterClass account with this email address first. The invitation works once and expires in 7 days.`,
      template: "org_invite",
    });
    return { invitationId: invitation.id, token };
  });
}

export async function revokeInvitation(actor: Actor, orgId: string, invitationId: string): Promise<void> {
  requireOrg(actor, orgId, "org.team", { write: true });
  const changed = await exec(
    "UPDATE org_invitations SET revoked_at = now() WHERE id = $1 AND org_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL",
    [invitationId, orgId],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "organisation.invitation_revoked", objectType: "invitation", objectId: invitationId, orgId });
}

export async function previewInvitation(token: string): Promise<{ orgName: string; role: string; email: string } | null> {
  return maybeOne<{ orgName: string; role: string; email: string }>(
    `SELECT coalesce(o.trading_name, o.legal_name) AS "orgName", i.role, i.email
       FROM org_invitations i JOIN organisations o ON o.id = i.org_id
      WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()`,
    [sha256Hex(token)],
  );
}

/**
 * PAR-02: an invitation is consumed atomically and can never be reused. It can
 * only be accepted by the verified owner of the invited email address.
 */
export async function acceptInvitation(actor: Actor, token: string): Promise<{ orgId: string }> {
  requireMember(actor);
  requireVerified(actor);
  return tx(async () => {
    const invitation = await maybeOne<{ id: string; org_id: string; email: string; role: OrgRole; invited_by: string }>(
      `SELECT id, org_id, email, role, invited_by FROM org_invitations
        WHERE token_hash = $1 AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > now()
        FOR UPDATE`,
      [sha256Hex(token)],
    );
    if (!invitation) throw invalid("This invitation is invalid, has expired or was already used.");
    if (invitation.email !== actor.email) {
      throw forbidden("This invitation was sent to a different email address. Sign in with that address to accept it.");
    }
    await exec("UPDATE org_invitations SET accepted_at = now(), accepted_by = $2 WHERE id = $1", [invitation.id, actor.accountId]);
    await exec(
      `INSERT INTO memberships (org_id, account_id, role, status, invited_by) VALUES ($1, $2, $3, 'active', $4)
       ON CONFLICT (org_id, account_id) DO UPDATE SET role = EXCLUDED.role, status = 'active', revoked_at = NULL, invited_by = EXCLUDED.invited_by`,
      [invitation.org_id, actor.accountId, invitation.role, invitation.invited_by],
    );
    await audit({ actor, action: "organisation.member_joined", objectType: "organisation", objectId: invitation.org_id, orgId: invitation.org_id, metadata: { role: invitation.role } });
    await notify({
      accountId: invitation.invited_by,
      category: "account",
      title: "A team member joined your organisation",
      body: "Someone you invited has accepted and now has access to the partner workspace.",
      link: `/app/partner/${invitation.org_id}/team`,
    });
    return { orgId: invitation.org_id };
  });
}

export async function changeMemberRole(actor: Actor, orgId: string, accountId: string, role: OrgRole): Promise<void> {
  requireOrg(actor, orgId, "org.team", { write: true });
  if (accountId === actor.accountId) throw invalid("You cannot change your own role.");
  if (role === "owner") throw invalid("Use ownership transfer to change the owner.");
  const changed = await exec(
    "UPDATE memberships SET role = $3 WHERE org_id = $1 AND account_id = $2 AND status = 'active' AND role <> 'owner'",
    [orgId, accountId, role],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "organisation.member_role_changed", objectType: "account", objectId: accountId, orgId, metadata: { role } });
}

/** Revoked staff lose access on their very next request: membership is re-read for every call. */
export async function revokeMember(actor: Actor, orgId: string, accountId: string): Promise<void> {
  requireOrg(actor, orgId, "org.team", { write: true });
  if (accountId === actor.accountId) throw invalid("You cannot remove yourself. Transfer ownership first.");
  const changed = await exec(
    "UPDATE memberships SET status = 'revoked', revoked_at = now() WHERE org_id = $1 AND account_id = $2 AND status = 'active' AND role <> 'owner'",
    [orgId, accountId],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "organisation.member_revoked", objectType: "account", objectId: accountId, orgId });
}

/* ───────────── Learner references ───────────── */

export interface LearnerRefView {
  id: string;
  pseudonym: string;
  label: string | null;
  purpose: string;
  authority_basis: string;
  authority_reference: string;
  institutional_limits: string;
  data_sharing_basis: string;
  authority_expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
  usable: boolean;
}

const LEARNER_COLUMNS = `id, pseudonym, label, purpose, authority_basis, authority_reference, institutional_limits,
  data_sharing_basis, authority_expires_at, revoked_at, created_at,
  (revoked_at IS NULL AND (authority_expires_at IS NULL OR authority_expires_at >= current_date)) AS usable`;

async function listLearnerRefsUnscoped(actor: Actor, orgId: string): Promise<LearnerRefView[]> {
  requireOrg(actor, orgId, "org.learners.view");
  return q<LearnerRefView>(`SELECT ${LEARNER_COLUMNS} FROM learner_refs WHERE org_id = $1 ORDER BY created_at DESC`, [orgId]);
}

export async function createLearnerRef(actor: Actor, orgId: string, input: LearnerRefInput): Promise<LearnerRefView> {
  requireOrg(actor, orgId, "org.learners.manage", { approvedOnly: true });
  requireActive(actor);
  if (input.label && /@|\d{5,}/.test(input.label)) {
    throw invalid("Keep the label free of email addresses and ID numbers. Use your own internal reference.", {
      label: "Do not include contact details or ID numbers",
    });
  }
  return tx(async () => {
    // Pseudonyms are allocated one at a time per organisation.
    await advisoryLock("learner_ref", orgId);
    const next = await one<{ n: number }>(
      "SELECT coalesce(max(substring(pseudonym FROM 5)::int), 0) + 1 AS n FROM learner_refs WHERE org_id = $1 AND pseudonym ~ '^AC-L[0-9]+$'",
      [orgId],
    );
    const row = await one<LearnerRefView>(
      `INSERT INTO learner_refs (org_id, pseudonym, label, purpose, authority_basis, authority_reference, institutional_limits,
                                 data_sharing_basis, adult_confirmed, learner_informed, authority_expires_at, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, true, $9, $10)
       RETURNING ${LEARNER_COLUMNS}`,
      [
        orgId,
        `AC-L${String(next.n).padStart(3, "0")}`,
        input.label ?? null,
        input.purpose,
        input.authorityBasis,
        input.authorityReference,
        input.institutionalLimits,
        input.dataSharingBasis,
        input.authorityExpiresAt ?? null,
        actor.accountId,
      ],
    );
    await audit({ actor, action: "learner_ref.created", objectType: "learner_ref", objectId: row.id, orgId });
    return row;
  });
}

/** Withdrawing authority blocks new requests for this learner; existing bookings go to human review. */
export async function revokeLearnerRef(actor: Actor, orgId: string, learnerRefId: string, reason: string): Promise<void> {
  requireOrg(actor, orgId, "org.learners.manage", { write: true });
  const changed = await exec(
    "UPDATE learner_refs SET revoked_at = now(), revoked_reason = $3 WHERE id = $1 AND org_id = $2 AND revoked_at IS NULL",
    [learnerRefId, orgId, reason],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "learner_ref.revoked", objectType: "learner_ref", objectId: learnerRefId, orgId, reason });
}

/* ───────────── Preferred talent network ───────────── */

export async function addPreferredTalent(actor: Actor, orgId: string, talentId: string, note?: string): Promise<void> {
  requireOrg(actor, orgId, "org.talent.manage", { write: true });
  const talent = await maybeOne("SELECT 1 FROM talent_profiles WHERE account_id = $1 AND verification_status = 'approved'", [talentId]);
  if (!talent) throw notFound();
  await exec(
    `INSERT INTO preferred_talent (org_id, talent_id, note, added_by) VALUES ($1, $2, $3, $4)
     ON CONFLICT (org_id, talent_id) DO UPDATE SET note = EXCLUDED.note`,
    [orgId, talentId, note ?? null, actor.accountId],
  );
}

export async function removePreferredTalent(actor: Actor, orgId: string, talentId: string): Promise<void> {
  requireOrg(actor, orgId, "org.talent.manage", { write: true });
  await exec("DELETE FROM preferred_talent WHERE org_id = $1 AND talent_id = $2", [orgId, talentId]);
}

async function listPreferredTalentIdsUnscoped(actor: Actor, orgId: string): Promise<Array<{ talent_id: string; note: string | null }>> {
  requireOrg(actor, orgId, "org.view");
  return q("SELECT talent_id, note FROM preferred_talent WHERE org_id = $1 ORDER BY created_at DESC", [orgId]);
}

/* ───────────── Overview ───────────── */

export interface OrgOverview {
  activeBookings: number;
  openRequests: number;
  proposalsToReview: number;
  completedBookings: number;
  spendMinor: number;
  learnerRefs: number;
  teamSize: number;
}

/** PAR-01: every figure is limited to this organisation; a new organisation shows zeros. */
async function getOrgOverviewUnscoped(actor: Actor, orgId: string): Promise<OrgOverview> {
  const membership = requireOrg(actor, orgId, "org.view");
  const row = await one<{
    active_bookings: number;
    open_requests: number;
    proposals: number;
    completed: number;
    spend: number;
    learners: number;
    team: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM bookings WHERE org_id = $1 AND state IN ('confirmed','scheduled','in_progress','completion_pending','disputed')) AS active_bookings,
       (SELECT count(*)::int FROM requests WHERE org_id = $1 AND state IN ('submitted','in_review','clarification','open')) AS open_requests,
       (SELECT count(*)::int FROM proposals p JOIN requests r ON r.id = p.request_id
         WHERE r.org_id = $1 AND r.state = 'open' AND p.state = 'submitted' AND p.moderation_state = 'approved' AND p.expires_at > now()) AS proposals,
       (SELECT count(*)::int FROM bookings WHERE org_id = $1 AND state = 'completed') AS completed,
       (SELECT coalesce(sum(p.amount_minor - p.refunded_minor), 0)::bigint FROM payment_attempts p JOIN bookings b ON b.id = p.booking_id
         WHERE b.org_id = $1 AND p.state IN ('captured','partially_refunded')) AS spend,
       (SELECT count(*)::int FROM learner_refs WHERE org_id = $1 AND revoked_at IS NULL) AS learners,
       (SELECT count(*)::int FROM memberships WHERE org_id = $1 AND status = 'active') AS team`,
    [orgId],
  );
  const canSeeSpend = membership.role === "owner" || membership.role === "billing";
  return {
    activeBookings: row.active_bookings,
    openRequests: row.open_requests,
    proposalsToReview: row.proposals,
    completedBookings: row.completed,
    spendMinor: canSeeSpend ? row.spend : 0,
    learnerRefs: row.learners,
    teamSize: row.team,
  };
}

/** Spending by month and by subject for the organisation's own bookings (PAR-07). */
async function getOrgSpendingUnscoped(actor: Actor, orgId: string) {
  requireOrg(actor, orgId, "org.reports.view");
  const byMonth = await q<{ month: string; spend_minor: number; bookings: number }>(
    `SELECT to_char(date_trunc('month', p.captured_at), 'YYYY-MM') AS month,
            sum(p.amount_minor - p.refunded_minor)::bigint AS spend_minor, count(*)::int AS bookings
       FROM payment_attempts p JOIN bookings b ON b.id = p.booking_id
      WHERE b.org_id = $1 AND p.state IN ('captured','partially_refunded','refunded') AND p.captured_at IS NOT NULL
      GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
    [orgId],
  );
  const bySubject = await q<{ subject: string; spend_minor: number; bookings: number }>(
    `SELECT s.name AS subject, sum(p.amount_minor - p.refunded_minor)::bigint AS spend_minor, count(*)::int AS bookings
       FROM payment_attempts p JOIN bookings b ON b.id = p.booking_id
       JOIN requests r ON r.id = b.request_id JOIN subjects s ON s.id = r.subject_id
      WHERE b.org_id = $1 AND p.state IN ('captured','partially_refunded')
      GROUP BY s.name ORDER BY 2 DESC`,
    [orgId],
  );
  return { byMonth, bySubject };
}

/** Database-pinned to the organisation (see withOrgScope). */
export function getOrganisation(...args: Parameters<typeof getOrganisationUnscoped>): ReturnType<typeof getOrganisationUnscoped> {
  const orgId = args[1];
  return (orgId ? withOrgScope(orgId, () => getOrganisationUnscoped(...args)) : getOrganisationUnscoped(...args)) as ReturnType<typeof getOrganisationUnscoped>;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listTeam(...args: Parameters<typeof listTeamUnscoped>): ReturnType<typeof listTeamUnscoped> {
  const orgId = args[1];
  return (orgId ? withOrgScope(orgId, () => listTeamUnscoped(...args)) : listTeamUnscoped(...args)) as ReturnType<typeof listTeamUnscoped>;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listLearnerRefs(...args: Parameters<typeof listLearnerRefsUnscoped>): ReturnType<typeof listLearnerRefsUnscoped> {
  const orgId = args[1];
  return (orgId ? withOrgScope(orgId, () => listLearnerRefsUnscoped(...args)) : listLearnerRefsUnscoped(...args)) as ReturnType<typeof listLearnerRefsUnscoped>;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listPreferredTalentIds(...args: Parameters<typeof listPreferredTalentIdsUnscoped>): ReturnType<typeof listPreferredTalentIdsUnscoped> {
  const orgId = args[1];
  return (orgId ? withOrgScope(orgId, () => listPreferredTalentIdsUnscoped(...args)) : listPreferredTalentIdsUnscoped(...args)) as ReturnType<typeof listPreferredTalentIdsUnscoped>;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function getOrgOverview(...args: Parameters<typeof getOrgOverviewUnscoped>): ReturnType<typeof getOrgOverviewUnscoped> {
  const orgId = args[1];
  return (orgId ? withOrgScope(orgId, () => getOrgOverviewUnscoped(...args)) : getOrgOverviewUnscoped(...args)) as ReturnType<typeof getOrgOverviewUnscoped>;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function getOrgSpending(...args: Parameters<typeof getOrgSpendingUnscoped>): ReturnType<typeof getOrgSpendingUnscoped> {
  const orgId = args[1];
  return (orgId ? withOrgScope(orgId, () => getOrgSpendingUnscoped(...args)) : getOrgSpendingUnscoped(...args)) as ReturnType<typeof getOrgSpendingUnscoped>;
}
