/**
 * Trust and safety: member reports, screening cases, moderator decisions and
 * appeals (COM-02/03, ADM-03, SAFE-01/02).
 *
 * Moderators see the reported item only — one message, not the conversation;
 * one post, not the author's history — plus a count of earlier upheld cases
 * about the same member so repeat behaviour is visible.
 */
import {
  CURRENT_POLICY_VERSIONS,
  conflict,
  forbidden,
  invalid,
  notFound,
  type ReportInput,
  type ScreeningResult,
} from "@afterclass/core";
import { membershipOf, requireActive, requireMember, requireStaff, type Actor } from "../context";
import { exec, isUniqueViolation, maybeOne, one, q, tx } from "../db";
import { notify } from "../notify";
import { audit, clampPage, emit, rateLimit, recordTransition, type Page } from "../platform";

export type ModeratedObject = "post" | "comment" | "message" | "review" | "profile" | "listing" | "project_post";

interface Target {
  subjectAccountId: string;
  exists: boolean;
}

/** Resolves the thing being reported and proves the reporter can actually see it. */
async function resolveTarget(actor: Actor, objectType: ModeratedObject, objectId: string): Promise<Target> {
  switch (objectType) {
    case "post": {
      const row = await maybeOne<{ author_id: string }>("SELECT author_id FROM posts WHERE id = $1 AND status IN ('visible', 'hidden')", [objectId]);
      if (!row) throw notFound();
      return { subjectAccountId: row.author_id, exists: true };
    }
    case "comment": {
      const row = await maybeOne<{ author_id: string }>("SELECT author_id FROM comments WHERE id = $1 AND status IN ('visible', 'hidden')", [objectId]);
      if (!row) throw notFound();
      return { subjectAccountId: row.author_id, exists: true };
    }
    case "message": {
      // Only someone who can read the conversation can report a message in it.
      const row = await maybeOne<{ sender_id: string; org_id: string | null; talent_id: string; buyer_id: string }>(
        `SELECT m.sender_id, c.org_id, coalesce(p.talent_id, c.started_by) AS talent_id, coalesce(r.buyer_id, pp.author_id) AS buyer_id
           FROM messages m JOIN conversations c ON c.id = m.conversation_id
           LEFT JOIN proposals p ON p.id = c.proposal_id LEFT JOIN requests r ON r.id = p.request_id
           LEFT JOIN project_posts pp ON pp.id = c.project_post_id
          WHERE m.id = $1 AND m.removed_at IS NULL`,
        [objectId],
      );
      if (!row) throw notFound();
      const participant =
        row.talent_id === actor.accountId ||
        (row.org_id ? ["owner", "coordinator"].includes(membershipOf(actor, row.org_id)?.role ?? "") : row.buyer_id === actor.accountId);
      if (!participant) throw notFound();
      return { subjectAccountId: row.sender_id, exists: true };
    }
    case "review": {
      const row = await maybeOne<{ author_id: string }>("SELECT author_id FROM reviews WHERE id = $1 AND status = 'published'", [objectId]);
      if (!row) throw notFound();
      return { subjectAccountId: row.author_id, exists: true };
    }
    case "listing": {
      const row = await maybeOne<{ talent_id: string }>("SELECT talent_id FROM service_listings WHERE id = $1 AND state = 'published'", [objectId]);
      if (!row) throw notFound();
      return { subjectAccountId: row.talent_id, exists: true };
    }
    case "project_post": {
      const row = await maybeOne<{ author_id: string }>("SELECT author_id FROM project_posts WHERE id = $1 AND status IN ('open', 'closed')", [objectId]);
      if (!row) throw notFound();
      return { subjectAccountId: row.author_id, exists: true };
    }
    case "profile": {
      const row = await maybeOne<{ id: string }>("SELECT id FROM accounts WHERE id = $1 AND status = 'active' AND kind = 'member'", [objectId]);
      if (!row) throw notFound();
      return { subjectAccountId: row.id, exists: true };
    }
  }
}

const HIGH_SEVERITY_REASONS = new Set(["harassment", "private_information"]);
const AUTO_HIDE_AT_REPORTS = 3;

/** COM-02: a report always creates (or joins) a case, and the reporter is told it was received — never the outcome's detail. */
export async function reportContent(actor: Actor, input: ReportInput): Promise<{ caseId: string }> {
  requireMember(actor);
  requireActive(actor);
  await rateLimit(`report:${actor.accountId}`, 20, 3600);
  const target = await resolveTarget(actor, input.objectType, input.objectId);
  if (target.subjectAccountId === actor.accountId) throw invalid("You cannot report your own content.");

  return tx(async () => {
    let record = await maybeOne<{ id: string; report_count: number; severity: string }>(
      "SELECT id, report_count, severity FROM moderation_cases WHERE object_type = $1 AND object_id = $2 AND status IN ('open', 'review') FOR UPDATE",
      [input.objectType, input.objectId],
    );
    const severity = HIGH_SEVERITY_REASONS.has(input.reason) ? "high" : "normal";
    let created = false;
    if (!record) {
      record = await one<{ id: string; report_count: number; severity: string }>(
        `INSERT INTO moderation_cases (object_type, object_id, source, status, severity, reason, subject_account_id, policy_version)
         VALUES ($1, $2, 'report', 'open', $3, $4, $5, $6) RETURNING id, report_count, severity`,
        [input.objectType, input.objectId, severity, input.reason, target.subjectAccountId, CURRENT_POLICY_VERSIONS.community_guidelines],
      );
      created = true;
    }
    try {
      await exec("INSERT INTO reports (case_id, reporter_id, reason, detail) VALUES ($1, $2, $3, $4)", [
        record.id,
        actor.accountId,
        input.reason,
        input.detail ?? null,
      ]);
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("You have already reported this. Our moderators will review it.");
      throw error;
    }
    const count = record.report_count + 1;
    await exec(
      `UPDATE moderation_cases SET report_count = $2,
              severity = CASE WHEN $3 = 'high' AND severity IN ('low', 'normal') THEN 'high' ELSE severity END, updated_at = now()
        WHERE id = $1`,
      [record.id, count, severity],
    );
    // Several independent reports hide public content while a human reviews it. Nothing is removed automatically.
    if (count >= AUTO_HIDE_AT_REPORTS && (input.objectType === "post" || input.objectType === "comment")) {
      const table = input.objectType === "post" ? "posts" : "comments";
      await exec(`UPDATE ${table} SET status = 'hidden' WHERE id = $1 AND status = 'visible'`, [input.objectId]);
    }
    if (created) {
      await emit("community.report_filed", { type: "moderation_case", id: record.id }, { case_id: record.id, object_type: input.objectType, severity });
    }
    await audit({ actor, action: "report.filed", objectType: "moderation_case", objectId: record.id, metadata: { object_type: input.objectType, reason: input.reason } });
    return { caseId: record.id };
  });
}

/** Opens a case because automated screening flagged something. Assists moderators; decides nothing. */
export async function openScreeningCase(input: {
  objectType: ModeratedObject;
  objectId: string;
  subjectAccountId: string;
  screening: ScreeningResult;
}): Promise<void> {
  const severity = input.screening.verdict === "likely_prohibited" ? "high" : "normal";
  const row = await maybeOne<{ id: string }>(
    `INSERT INTO moderation_cases (object_type, object_id, source, status, severity, reason, subject_account_id, policy_version)
     VALUES ($1, $2, 'screening', 'open', $3, $4, $5, $6)
     ON CONFLICT DO NOTHING RETURNING id`,
    [
      input.objectType,
      input.objectId,
      severity,
      input.screening.flags.map((f) => f.rule).join(", ").slice(0, 300) || "screening",
      input.subjectAccountId,
      CURRENT_POLICY_VERSIONS.community_guidelines,
    ],
  );
  if (row) {
    await emit("community.report_filed", { type: "moderation_case", id: row.id }, { case_id: row.id, object_type: input.objectType, severity });
  }
}

/* ───────────── Moderator console ───────────── */

export interface ModerationCaseView {
  id: string;
  object_type: ModeratedObject;
  object_id: string;
  source: string;
  status: string;
  severity: string;
  reason: string;
  report_count: number;
  subject_account_id: string | null;
  subject_name: string | null;
  action: string | null;
  decision_reason: string | null;
  decided_at: string | null;
  created_at: string;
}

const CASE_SELECT = `SELECT m.id, m.object_type, m.object_id, m.source, m.status, m.severity, m.reason, m.report_count, m.subject_account_id,
    a.display_name AS subject_name, m.action, m.decision_reason, m.decided_at, m.created_at
  FROM moderation_cases m LEFT JOIN accounts a ON a.id = m.subject_account_id`;

function permissionFor(objectType: ModeratedObject): "community.moderate" | "reports.handle" | "listings.moderate" {
  if (objectType === "post" || objectType === "comment" || objectType === "project_post") return "community.moderate";
  if (objectType === "listing") return "listings.moderate";
  return "reports.handle";
}

export async function listModerationCases(actor: Actor, filter: { status?: string; objectType?: string } = {}, page?: Partial<Page>): Promise<ModerationCaseView[]> {
  requireStaff(actor, "reports.handle");
  const { limit, offset } = clampPage(page);
  return q<ModerationCaseView>(
    `${CASE_SELECT}
      WHERE ($1::text IS NULL OR m.status = $1 OR ($1 = 'active' AND m.status IN ('open', 'review', 'appealed')))
        AND ($2::text IS NULL OR m.object_type = $2)
      ORDER BY CASE m.severity WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, m.created_at
      LIMIT $3 OFFSET $4`,
    [filter.status ?? null, filter.objectType ?? null, limit, offset],
  );
}

async function loadEvidence(objectType: ModeratedObject, objectId: string): Promise<{ title: string | null; body: string | null; status: string | null; screening: ScreeningResult | null; context: string | null }> {
  switch (objectType) {
    case "post": {
      const row = await maybeOne<{ title: string; body: string; status: string; screening: ScreeningResult | null; group_name: string }>(
        "SELECT p.title, p.body, p.status, p.screening, g.name AS group_name FROM posts p JOIN community_groups g ON g.id = p.group_id WHERE p.id = $1",
        [objectId],
      );
      return { title: row?.title ?? null, body: row?.body ?? null, status: row?.status ?? null, screening: row?.screening ?? null, context: row ? `Post in ${row.group_name}` : null };
    }
    case "comment": {
      const row = await maybeOne<{ body: string; status: string; screening: ScreeningResult | null; post_title: string }>(
        "SELECT c.body, c.status, c.screening, p.title AS post_title FROM comments c JOIN posts p ON p.id = c.post_id WHERE c.id = $1",
        [objectId],
      );
      return { title: null, body: row?.body ?? null, status: row?.status ?? null, screening: row?.screening ?? null, context: row ? `Reply on "${row.post_title}"` : null };
    }
    case "message": {
      // Minimised evidence: the single reported message, not the thread around it.
      const row = await maybeOne<{ body: string; removed: boolean; screening: ScreeningResult | null }>(
        "SELECT body, (removed_at IS NOT NULL) AS removed, screening FROM messages WHERE id = $1",
        [objectId],
      );
      return { title: null, body: row?.body ?? null, status: row ? (row.removed ? "removed" : "visible") : null, screening: row?.screening ?? null, context: "Private message (single message shown)" };
    }
    case "review": {
      const row = await maybeOne<{ body: string | null; rating: number; status: string }>("SELECT body, rating, status FROM reviews WHERE id = $1", [objectId]);
      return { title: row ? `${row.rating}-star review` : null, body: row?.body ?? null, status: row?.status ?? null, screening: null, context: "Review of a completed booking" };
    }
    case "listing": {
      const row = await maybeOne<{ title: string; description: string; state: string; screening: ScreeningResult | null }>(
        "SELECT title, description, state, screening FROM service_listings WHERE id = $1",
        [objectId],
      );
      return { title: row?.title ?? null, body: row?.description ?? null, status: row?.state ?? null, screening: row?.screening ?? null, context: "Service listing" };
    }
    case "project_post": {
      const row = await maybeOne<{ body: string; status: string; screening: ScreeningResult | null }>("SELECT body, status, screening FROM project_posts WHERE id = $1", [objectId]);
      return { title: "Project board post", body: row?.body ?? null, status: row?.status ?? null, screening: row?.screening ?? null, context: "Project board" };
    }
    case "profile": {
      const row = await maybeOne<{ display_name: string; bio: string; status: string }>("SELECT display_name, bio, status FROM accounts WHERE id = $1", [objectId]);
      return { title: row?.display_name ?? null, body: row?.bio ?? null, status: row?.status ?? null, screening: null, context: "Member profile" };
    }
  }
}

export async function getModerationCase(actor: Actor, caseId: string) {
  requireStaff(actor, "reports.handle");
  const record = await maybeOne<ModerationCaseView>(`${CASE_SELECT} WHERE m.id = $1`, [caseId]);
  if (!record) throw notFound();
  const evidence = await loadEvidence(record.object_type, record.object_id);
  const reports = await q<{ reason: string; detail: string | null; created_at: string }>(
    "SELECT reason, detail, created_at FROM reports WHERE case_id = $1 ORDER BY created_at",
    [caseId],
  );
  // SAFE-02: repeat violations are tracked per member.
  const history = record.subject_account_id
    ? await one<{ upheld: number; open: number }>(
        `SELECT count(*) FILTER (WHERE action IN ('hide', 'remove', 'warn'))::int AS upheld,
                count(*) FILTER (WHERE status IN ('open', 'review'))::int AS open
           FROM moderation_cases WHERE subject_account_id = $1 AND id <> $2`,
        [record.subject_account_id, caseId],
      )
    : { upheld: 0, open: 0 };
  const notes = await q<{ id: string; body: string; created_at: string; author: string }>(
    `SELECT n.id, n.body, n.created_at, a.display_name AS author FROM case_notes n JOIN accounts a ON a.id = n.author_id
      WHERE n.object_type = 'moderation_case' AND n.object_id = $1 ORDER BY n.created_at`,
    [caseId],
  );
  const appeal = await maybeOne<{ id: string; statement: string; status: string; created_at: string }>(
    "SELECT id, statement, status, created_at FROM appeals WHERE object_type = 'moderation_case' AND object_id = $1",
    [caseId],
  );
  await audit({ actor, action: "moderation.case_viewed", objectType: "moderation_case", objectId: caseId });
  return { ...record, evidence, reports, history, notes, appeal };
}

async function setContentStatus(objectType: ModeratedObject, objectId: string, action: "hide" | "remove" | "restore"): Promise<void> {
  if (objectType === "post" || objectType === "comment") {
    const table = objectType === "post" ? "posts" : "comments";
    const status = action === "restore" ? "visible" : action === "hide" ? "hidden" : "removed";
    await exec(`UPDATE ${table} SET status = $2 WHERE id = $1`, [objectId, status]);
  } else if (objectType === "project_post") {
    // Restoring a held post publishes it to the board.
    const status = action === "restore" ? "open" : action === "hide" ? "hidden" : "removed";
    // A post its author had closed stays closed when a report about it is dismissed.
    await exec("UPDATE project_posts SET status = CASE WHEN $2 = 'open' AND status = 'closed' THEN 'closed' ELSE $2 END WHERE id = $1", [objectId, status]);
  } else if (objectType === "message") {
    await exec("UPDATE messages SET removed_at = CASE WHEN $2 THEN NULL ELSE now() END WHERE id = $1", [objectId, action === "restore"]);
  } else if (objectType === "review") {
    await exec("UPDATE reviews SET status = $2 WHERE id = $1", [objectId, action === "restore" ? "published" : action === "hide" ? "hidden" : "removed"]);
  } else if (objectType === "listing") {
    if (action !== "restore") {
      await exec("UPDATE service_listings SET state = 'rejected', updated_at = now() WHERE id = $1", [objectId]);
    }
  }
}

export async function decideModerationCase(
  actor: Actor,
  caseId: string,
  input: { action: "dismiss" | "hide" | "remove" | "restore" | "warn" | "escalate"; reason: string },
): Promise<void> {
  await tx(async () => {
    const record = await maybeOne<{ object_type: ModeratedObject; object_id: string; status: string; subject_account_id: string | null }>(
      "SELECT object_type, object_id, status, subject_account_id FROM moderation_cases WHERE id = $1 FOR UPDATE",
      [caseId],
    );
    requireStaff(actor, record ? permissionFor(record.object_type) : "reports.handle");
    if (!record) throw notFound();
    if (!["open", "review", "appealed"].includes(record.status)) throw conflict("This case has already been decided.");
    if (record.subject_account_id === actor.accountId) throw forbidden("You cannot decide a case about yourself.");

    if (input.action === "escalate") {
      // Urgent cases stay open and jump the queue for a senior decision.
      await exec("UPDATE moderation_cases SET severity = 'urgent', status = 'review', assigned_to = NULL, updated_at = now() WHERE id = $1", [caseId]);
      await exec("INSERT INTO case_notes (object_type, object_id, author_id, body) VALUES ('moderation_case', $1, $2, $3)", [
        caseId,
        actor.accountId,
        `Escalated: ${input.reason}`,
      ]);
      await emit("case.opened", { type: "moderation_case", id: caseId }, { case_id: caseId, kind: "moderation_escalation", severity: "urgent" }, { dedupeKey: `case.escalated:${caseId}:${Date.now()}` });
    } else {
      if (input.action === "hide" || input.action === "remove") await setContentStatus(record.object_type, record.object_id, input.action);
      if (input.action === "dismiss" || input.action === "restore") await setContentStatus(record.object_type, record.object_id, "restore");
      await exec(
        `UPDATE moderation_cases SET status = 'resolved', action = $2, decided_by = $3, decided_at = now(), decision_reason = $4,
                policy_version = $5, updated_at = now() WHERE id = $1`,
        [caseId, input.action, actor.accountId, input.reason, CURRENT_POLICY_VERSIONS.community_guidelines],
      );
      if (record.subject_account_id && ["hide", "remove", "warn"].includes(input.action)) {
        await notify({
          accountId: record.subject_account_id,
          category: "account",
          title: input.action === "warn" ? "A reminder about our community guidelines" : "Something you shared was removed from view",
          body: "A moderator reviewed it against the Community Guidelines. You can read the decision and appeal from Settings → Moderation.",
          link: "/app/settings/moderation",
          dedupeKey: `moderation:${caseId}:${input.action}`,
        });
      }
    }
    await audit({
      actor,
      action: `moderation.${input.action}`,
      objectType: "moderation_case",
      objectId: caseId,
      reason: input.reason,
      metadata: { object_type: record.object_type, policy_version: CURRENT_POLICY_VERSIONS.community_guidelines },
    });
  });
}

export async function addModerationNote(actor: Actor, caseId: string, body: string): Promise<void> {
  requireStaff(actor, "reports.handle");
  const exists = await maybeOne("SELECT 1 FROM moderation_cases WHERE id = $1", [caseId]);
  if (!exists) throw notFound();
  await exec("INSERT INTO case_notes (object_type, object_id, author_id, body) VALUES ('moderation_case', $1, $2, $3)", [caseId, actor.accountId, body]);
}

/* ───────────── What a member sees about decisions on their own content ───────────── */

export async function listMyModerationDecisions(actor: Actor) {
  return q<{ id: string; object_type: string; action: string; decision_reason: string | null; decided_at: string; appeal_status: string | null }>(
    `SELECT m.id, m.object_type, m.action, m.decision_reason, m.decided_at,
            (SELECT a.status FROM appeals a WHERE a.object_type = 'moderation_case' AND a.object_id = m.id AND a.account_id = $1) AS appeal_status
       FROM moderation_cases m
      WHERE m.subject_account_id = $1 AND m.action IN ('hide', 'remove', 'warn')
      ORDER BY m.decided_at DESC LIMIT 50`,
    [actor.accountId],
  );
}

/* ───────────── Appeals ───────────── */

export async function submitAppeal(
  actor: Actor,
  input: { objectType: "moderation_case" | "verification_case" | "request" | "account"; objectId: string; statement: string },
): Promise<{ id: string }> {
  await rateLimit(`appeal:${actor.accountId}`, 5, 86_400);
  // An appeal can only be made by the person the decision was about.
  let mine = false;
  if (input.objectType === "moderation_case") {
    mine = !!(await maybeOne("SELECT 1 FROM moderation_cases WHERE id = $1 AND subject_account_id = $2 AND status IN ('resolved', 'appealed')", [
      input.objectId,
      actor.accountId,
    ]));
  } else if (input.objectType === "verification_case") {
    mine = !!(await maybeOne(
      `SELECT 1 FROM verification_cases c WHERE c.id = $1 AND c.status = 'rejected'
          AND (c.account_id = $2 OR c.org_id IN (SELECT org_id FROM memberships WHERE account_id = $2 AND role = 'owner' AND status = 'active'))`,
      [input.objectId, actor.accountId],
    ));
  } else if (input.objectType === "request") {
    mine = !!(await maybeOne(
      `SELECT 1 FROM requests r WHERE r.id = $1 AND r.state = 'rejected'
          AND (r.buyer_id = $2 OR r.org_id IN (SELECT org_id FROM memberships WHERE account_id = $2 AND status = 'active' AND role IN ('owner', 'coordinator')))`,
      [input.objectId, actor.accountId],
    ));
  } else {
    mine = input.objectId === actor.accountId && actor.status === "suspended";
  }
  if (!mine) throw notFound();
  try {
    const row = await tx(async () => {
      const created = await one<{ id: string }>(
        "INSERT INTO appeals (account_id, object_type, object_id, statement) VALUES ($1, $2, $3, $4) RETURNING id",
        [actor.accountId, input.objectType, input.objectId, input.statement],
      );
      if (input.objectType === "moderation_case") {
        await exec("UPDATE moderation_cases SET status = 'appealed', updated_at = now() WHERE id = $1", [input.objectId]);
      }
      await audit({ actor, action: "appeal.submitted", objectType: "appeal", objectId: created.id, metadata: { object_type: input.objectType } });
      return created;
    });
    return row;
  } catch (error) {
    if (isUniqueViolation(error)) throw conflict("You have already appealed this decision.");
    throw error;
  }
}

export async function listAppeals(actor: Actor, filter: { status?: string } = {}) {
  requireStaff(actor, "reports.handle");
  return q<{ id: string; object_type: string; object_id: string; statement: string; status: string; created_at: string; account_name: string; decision_reason: string | null }>(
    `SELECT p.id, p.object_type, p.object_id, p.statement, p.status, p.created_at, a.display_name AS account_name, p.decision_reason
       FROM appeals p JOIN accounts a ON a.id = p.account_id
      WHERE ($1::text IS NULL OR p.status = $1)
      ORDER BY (p.status = 'open') DESC, p.created_at LIMIT 100`,
    [filter.status ?? null],
  );
}

/**
 * Decides an appeal. Upholding an appeal against a moderation decision
 * restores the content. Appeals about verification, requests or suspensions
 * are recorded here and acted on by the team that owns that decision.
 */
export async function decideAppeal(actor: Actor, appealId: string, input: { uphold: boolean; reason: string }): Promise<void> {
  requireStaff(actor, "reports.handle");
  await tx(async () => {
    const appeal = await maybeOne<{ account_id: string; object_type: string; object_id: string; status: string }>(
      "SELECT account_id, object_type, object_id, status FROM appeals WHERE id = $1 FOR UPDATE",
      [appealId],
    );
    if (!appeal) throw notFound();
    if (appeal.status !== "open") throw conflict("This appeal has already been decided.");
    if (appeal.object_type === "moderation_case") {
      const original = await one<{ decided_by: string | null; object_type: ModeratedObject; object_id: string }>(
        "SELECT decided_by, object_type, object_id FROM moderation_cases WHERE id = $1 FOR UPDATE",
        [appeal.object_id],
      );
      // A second pair of eyes: the moderator who made the decision does not hear its appeal.
      if (original.decided_by === actor.accountId) throw forbidden("An appeal must be decided by someone other than the original moderator.");
      if (input.uphold) await setContentStatus(original.object_type, original.object_id, "restore");
      await exec(
        "UPDATE moderation_cases SET status = 'resolved', action = CASE WHEN $2 THEN 'restore' ELSE action END, updated_at = now() WHERE id = $1",
        [appeal.object_id, input.uphold],
      );
    }
    await exec("UPDATE appeals SET status = $2, decided_by = $3, decided_at = now(), decision_reason = $4 WHERE id = $1", [
      appealId,
      input.uphold ? "upheld" : "declined",
      actor.accountId,
      input.reason,
    ]);
    await notify({
      accountId: appeal.account_id,
      category: "account",
      title: "Your appeal has been decided",
      body: "Open your account settings to read the outcome.",
      link: "/app/settings/moderation",
      dedupeKey: `appeal:${appealId}`,
    });
    await audit({ actor, action: input.uphold ? "appeal.upheld" : "appeal.declined", objectType: "appeal", objectId: appealId, reason: input.reason });
  });
}

/* ───────────── Service listing review (CAT-01) ───────────── */

export async function listListingsForReview(actor: Actor) {
  requireStaff(actor, "listings.moderate");
  return q<{ id: string; title: string; description: string; outcomes: string; price_minor: number; session_minutes: number; format: string; subject: string; talent_name: string; screening: ScreeningResult | null; updated_at: string }>(
    `SELECT l.id, l.title, l.description, l.outcomes, l.price_minor, l.session_minutes, l.format, s.name AS subject, t.display_name AS talent_name,
            l.screening, l.updated_at
       FROM service_listings l JOIN subjects s ON s.id = l.subject_id JOIN talent_profiles t ON t.account_id = l.talent_id
      WHERE l.state = 'in_review' ORDER BY l.updated_at`,
  );
}

export async function decideListing(actor: Actor, listingId: string, input: { decision: "approve" | "reject"; reason: string }): Promise<void> {
  requireStaff(actor, "listings.moderate");
  await tx(async () => {
    const listing = await maybeOne<{ state: string; talent_id: string }>("SELECT state, talent_id FROM service_listings WHERE id = $1 FOR UPDATE", [listingId]);
    if (!listing) throw notFound();
    if (listing.state !== "in_review") throw conflict("This listing is not waiting for review.");
    if (listing.talent_id === actor.accountId) throw forbidden("You cannot review your own listing.");
    const next = input.decision === "approve" ? "published" : "rejected";
    await exec(
      "UPDATE service_listings SET state = $2, moderation_reason = $3, moderated_by = $4, moderated_at = now(), updated_at = now() WHERE id = $1",
      [listingId, next, input.reason, actor.accountId],
    );
    await recordTransition({ objectType: "listing", objectId: listingId, from: "in_review", to: next, actor, reason: input.reason });
    await notify({
      accountId: listing.talent_id,
      category: "account",
      title: input.decision === "approve" ? "Your service listing is live" : "Your service listing was not approved",
      body: input.decision === "approve" ? "Learners can now find and request it." : "Open your services to read the reason and edit the listing.",
      link: "/app/talent/services",
      dedupeKey: `listing:${listingId}:${next}:${Date.now()}`,
    });
    await audit({ actor, action: `listing.${input.decision}`, objectType: "listing", objectId: listingId, reason: input.reason });
  });
}
