/**
 * Verification queues for specialists and partner organisations (ADM-02).
 *
 * Verification is a human decision recorded with reviewer, reason, policy
 * version and time. The database refuses to mark a profile or organisation as
 * approved without such a decision (migration 0006), and a reviewer can never
 * decide their own case.
 */
import { CURRENT_POLICY_VERSIONS, conflict, forbidden, notFound } from "@afterclass/core";
import { requireStaff, type Actor } from "../context";
import { exec, maybeOne, one, q, tx } from "../db";
import { notify, notifyMany } from "../notify";
import { audit, clampPage, emit, recordTransition, type Page } from "../platform";

export interface VerificationQueueItem {
  id: string;
  subject_kind: "talent" | "organisation";
  status: string;
  submitted_at: string;
  subject_name: string;
  subject_detail: string;
  account_id: string | null;
  org_id: string | null;
  evidence_count: number;
}

export async function listVerificationCases(
  actor: Actor,
  filter: { status?: string; kind?: string } = {},
  page?: Partial<Page>,
): Promise<VerificationQueueItem[]> {
  requireStaff(actor, "verification.review");
  const { limit, offset } = clampPage(page);
  return q<VerificationQueueItem>(
    `SELECT c.id, c.subject_kind, c.status, c.submitted_at, c.account_id, c.org_id,
            coalesce(t.display_name, o.legal_name) AS subject_name,
            coalesce(t.headline, o.org_type || ' · ' || o.country) AS subject_detail,
            (SELECT count(*)::int FROM verification_evidence e WHERE e.case_id = c.id) AS evidence_count
       FROM verification_cases c
       LEFT JOIN talent_profiles t ON t.account_id = c.account_id
       LEFT JOIN organisations o ON o.id = c.org_id
      WHERE ($1::text IS NULL OR c.status = $1) AND ($2::text IS NULL OR c.subject_kind = $2)
      ORDER BY CASE c.status WHEN 'pending' THEN 0 WHEN 'clarification' THEN 1 ELSE 2 END, c.submitted_at
      LIMIT $3 OFFSET $4`,
    [filter.status ?? null, filter.kind ?? null, limit, offset],
  );
}

export interface VerificationCaseDetail {
  id: string;
  subject_kind: "talent" | "organisation";
  account_id: string | null;
  org_id: string | null;
  status: string;
  statement: string;
  submitted_at: string;
  submitted_by: string;
  decided_at: string | null;
  decision_reason: string | null;
  policy_version: string | null;
  decided_by_name: string | null;
  evidence: Array<{
    id: string;
    kind: string;
    description: string;
    reference_url: string | null;
    file_id: string | null;
    file_name: string | null;
    scan_state: string | null;
  }>;
  talent: Record<string, unknown> | null;
  organisation: Record<string, unknown> | null;
  notes: Array<{ id: string; body: string; created_at: string; author: string }>;
}

export async function getVerificationCase(actor: Actor, caseId: string): Promise<VerificationCaseDetail> {
  requireStaff(actor, "verification.review");
  const record = await maybeOne<Omit<VerificationCaseDetail, "evidence" | "talent" | "organisation" | "notes">>(
    `SELECT c.id, c.subject_kind, c.account_id, c.org_id, c.status, c.statement, c.submitted_at, c.submitted_by, c.decided_at,
            c.decision_reason, c.policy_version, d.display_name AS decided_by_name
       FROM verification_cases c LEFT JOIN accounts d ON d.id = c.decided_by
      WHERE c.id = $1`,
    [caseId],
  );
  if (!record) throw notFound();
  const evidence = await q<VerificationCaseDetail["evidence"][number]>(
    `SELECT e.id, e.kind, e.description, e.reference_url, e.file_id, f.original_name AS file_name, f.scan_state
       FROM verification_evidence e LEFT JOIN files f ON f.id = e.file_id
      WHERE e.case_id = $1 ORDER BY e.created_at`,
    [caseId],
  );
  let talent: Record<string, unknown> | null = null;
  let organisation: Record<string, unknown> | null = null;
  if (record.subject_kind === "talent") {
    talent = await maybeOne(
      `SELECT t.account_id, t.display_name, t.headline, t.bio, t.qualifications, t.teaching_experience, t.languages,
              t.hourly_rate_minor, t.timezone, t.verification_status, a.email, a.created_at AS account_created_at,
              (SELECT json_agg(json_build_object('slug', s.slug, 'name', s.name, 'verified', k.verified) ORDER BY s.name)
                 FROM talent_skills k JOIN subjects s ON s.id = k.subject_id WHERE k.talent_id = t.account_id) AS skills,
              (SELECT json_agg(json_build_object('kind', p.kind, 'title', p.title, 'organisation', p.organisation,
                        'start_year', p.start_year, 'end_year', p.end_year) ORDER BY p.created_at)
                 FROM talent_portfolio_items p WHERE p.talent_id = t.account_id) AS portfolio
         FROM talent_profiles t JOIN accounts a ON a.id = t.account_id WHERE t.account_id = $1`,
      [record.account_id],
    );
  } else {
    organisation = await maybeOne(
      `SELECT o.id, o.legal_name, o.trading_name, o.country, o.org_type, o.website, o.registration_number, o.service_description,
              o.learner_authorisation_process, o.representative_role, o.billing_email, o.status, o.created_at,
              a.display_name AS representative_name, a.email AS representative_email
         FROM organisations o JOIN accounts a ON a.id = o.created_by WHERE o.id = $1`,
      [record.org_id],
    );
  }
  const notes = await q<VerificationCaseDetail["notes"][number]>(
    `SELECT n.id, n.body, n.created_at, a.display_name AS author
       FROM case_notes n JOIN accounts a ON a.id = n.author_id
      WHERE n.object_type = 'verification_case' AND n.object_id = $1 ORDER BY n.created_at`,
    [caseId],
  );
  // Opening private evidence is itself an audited action (ADM-04).
  await audit({ actor, action: "verification.case_viewed", objectType: "verification_case", objectId: caseId });
  return { ...record, evidence, talent, organisation, notes };
}

export async function addVerificationNote(actor: Actor, caseId: string, body: string): Promise<void> {
  requireStaff(actor, "verification.review");
  const exists = await maybeOne("SELECT 1 FROM verification_cases WHERE id = $1", [caseId]);
  if (!exists) throw notFound();
  await exec("INSERT INTO case_notes (object_type, object_id, author_id, body) VALUES ('verification_case', $1, $2, $3)", [
    caseId,
    actor.accountId,
    body,
  ]);
}

/**
 * Records the decision. `verifiedSkills` lets the reviewer confirm only the
 * skills the evidence supports; omitted means all claimed skills are confirmed.
 */
export async function decideVerification(
  actor: Actor,
  caseId: string,
  input: { decision: "approve" | "clarify" | "reject"; reason: string; verifiedSkills?: string[] },
): Promise<void> {
  requireStaff(actor, "verification.review");
  await tx(async () => {
    const record = await maybeOne<{
      subject_kind: "talent" | "organisation";
      account_id: string | null;
      org_id: string | null;
      status: string;
      submitted_by: string;
    }>("SELECT subject_kind, account_id, org_id, status, submitted_by FROM verification_cases WHERE id = $1 FOR UPDATE", [caseId]);
    if (!record) throw notFound();
    if (record.status !== "pending") throw conflict("This case has already been decided or is waiting on the applicant.");
    if (record.submitted_by === actor.accountId || record.account_id === actor.accountId) {
      throw forbidden("You cannot decide your own verification case.");
    }
    const next = input.decision === "approve" ? "approved" : input.decision === "clarify" ? "clarification" : "rejected";
    await exec(
      "UPDATE verification_cases SET status = $2, decided_by = $3, decided_at = now(), decision_reason = $4, policy_version = $5 WHERE id = $1",
      [caseId, next, actor.accountId, input.reason, CURRENT_POLICY_VERSIONS.academic_integrity],
    );

    if (record.subject_kind === "talent" && record.account_id) {
      const talentId = record.account_id;
      const before = await one<{ verification_status: string }>(
        "SELECT verification_status FROM talent_profiles WHERE account_id = $1 FOR UPDATE",
        [talentId],
      );
      if (input.decision === "approve") {
        await exec(
          "UPDATE talent_profiles SET verification_status = 'approved', verified_at = now(), updated_at = now() WHERE account_id = $1",
          [talentId],
        );
        await exec(
          `INSERT INTO account_roles (account_id, role, status, granted_by) VALUES ($1, 'talent', 'approved', $2)
           ON CONFLICT (account_id, role) DO UPDATE SET status = 'approved', granted_by = EXCLUDED.granted_by, granted_at = now()`,
          [talentId, actor.accountId],
        );
        if (input.verifiedSkills) {
          await exec(
            "UPDATE talent_skills k SET verified = (SELECT s.slug = ANY($2::text[]) FROM subjects s WHERE s.id = k.subject_id) WHERE k.talent_id = $1",
            [talentId, input.verifiedSkills],
          );
        } else {
          await exec("UPDATE talent_skills SET verified = true WHERE talent_id = $1", [talentId]);
        }
        await exec("UPDATE talent_portfolio_items SET verified = true WHERE talent_id = $1 AND kind = 'qualification'", [talentId]);
        await emit("talent.approved", { type: "talent", id: talentId }, { account_id: talentId, case_id: caseId }, {
          dedupeKey: `talent.approved:${caseId}`,
        });
      } else {
        await exec("UPDATE talent_profiles SET verification_status = $2, updated_at = now() WHERE account_id = $1", [talentId, next]);
        if (input.decision === "reject") {
          await emit("talent.rejected", { type: "talent", id: talentId }, { account_id: talentId, case_id: caseId }, {
            dedupeKey: `talent.rejected:${caseId}`,
          });
        }
      }
      await notify({
        accountId: talentId,
        category: "account",
        title:
          input.decision === "approve"
            ? "Your talent profile is verified"
            : input.decision === "clarify"
              ? "We need a little more information"
              : "Your talent application was not approved",
        body:
          input.decision === "approve"
            ? "You can now browse eligible opportunities and send proposals."
            : input.decision === "clarify"
              ? "Our verification team has a question about your application. Open your talent profile to reply."
              : "Open your talent profile to read the reason and how to appeal.",
        link: input.decision === "approve" ? "/app/talent" : "/app/talent/profile",
        dedupeKey: `verification:${caseId}:${next}:${Date.now()}`,
      });
      await recordTransition({ objectType: "talent", objectId: talentId, from: before.verification_status, to: next, actor, reason: input.reason });
    }

    if (record.subject_kind === "organisation" && record.org_id) {
      const orgId = record.org_id;
      const before = await one<{ status: string }>("SELECT status FROM organisations WHERE id = $1 FOR UPDATE", [orgId]);
      await exec(
        `UPDATE organisations SET status = $2, status_reason = $3,
                approved_at = CASE WHEN $2 = 'approved' THEN now() ELSE approved_at END, updated_at = now()
          WHERE id = $1`,
        [orgId, next, input.decision === "approve" ? null : input.reason],
      );
      await recordTransition({ objectType: "organisation", objectId: orgId, from: before.status, to: next, actor, reason: input.reason });
      if (input.decision === "approve") {
        await emit("partner.approved", { type: "organisation", id: orgId }, { org_id: orgId, case_id: caseId }, {
          dedupeKey: `partner.approved:${caseId}`,
        });
      } else if (input.decision === "reject") {
        await emit("partner.rejected", { type: "organisation", id: orgId }, { org_id: orgId, case_id: caseId }, {
          dedupeKey: `partner.rejected:${caseId}`,
        });
      }
      const owners = await q<{ account_id: string }>(
        "SELECT account_id FROM memberships WHERE org_id = $1 AND role = 'owner' AND status = 'active'",
        [orgId],
      );
      await notifyMany(
        owners.map((o) => o.account_id),
        {
          category: "account",
          title:
            input.decision === "approve"
              ? "Your organisation is verified"
              : input.decision === "clarify"
                ? "We need a little more information about your organisation"
                : "Your organisation application was not approved",
          body:
            input.decision === "approve"
              ? "You can now add learner references, post requests and book specialists."
              : "Open your partner workspace to read the details and next steps.",
          link: `/app/partner/${orgId}`,
          dedupeKey: `verification:${caseId}:${next}:${Date.now()}`,
        },
      );
    }

    await audit({
      actor,
      action: `verification.${input.decision}`,
      objectType: "verification_case",
      objectId: caseId,
      orgId: record.org_id,
      reason: input.reason,
      metadata: { subject_kind: record.subject_kind, policy_version: CURRENT_POLICY_VERSIONS.academic_integrity },
    });
  });
}

/** Confirms (or withdraws) one skill on an already-approved profile. */
export async function setSkillVerified(actor: Actor, talentId: string, subjectSlug: string, verified: boolean, reason: string): Promise<void> {
  requireStaff(actor, "verification.review");
  if (talentId === actor.accountId) throw forbidden("You cannot verify your own skills.");
  const changed = await exec(
    "UPDATE talent_skills k SET verified = $3 FROM subjects s WHERE s.id = k.subject_id AND k.talent_id = $1 AND s.slug = $2",
    [talentId, subjectSlug, verified],
  );
  if (changed === 0) throw notFound();
  await audit({
    actor,
    action: verified ? "talent.skill_verified" : "talent.skill_unverified",
    objectType: "talent",
    objectId: talentId,
    reason,
    metadata: { subject: subjectSlug },
  });
}
