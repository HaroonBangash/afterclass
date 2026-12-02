/**
 * Automation layer integration (AUTO-01…03, TAD-001 §07).
 *
 *  OUTBOUND  signed domain events are delivered from the transactional outbox to one approved
 *            webhook (n8n), with leases, exponential backoff + jitter, dead-lettering and
 *            audited replay.
 *  INBOUND   automation reads a small set of aggregate, scoped endpoints with a hashed API key.
 *            It gets no database credentials and cannot mutate money, permissions, moderation
 *            or verification outcomes.
 *  ASSIST    deterministic, explainable helpers (matching suggestions, classification,
 *            support suggestions, operations summary). They advise people; they decide nothing.
 */
import {
  AUTOMATION_EVENT_ID_HEADER,
  AUTOMATION_SIGNATURE_HEADER,
  AUTOMATION_TIMESTAMP_HEADER,
  AppError,
  SUBJECT_CATEGORIES,
  conflict,
  forbidden,
  invalid,
  notFound,
  screenText,
  type EventEnvelope,
  type ScreeningResult,
} from "@afterclass/core";
import { loadConfig } from "../config";
import { requireStaff, type Actor } from "../context";
import { randomToken, sha256Hex, signPayload } from "../crypto";
import { exec, maybeOne, one, q } from "../db";
import { audit, emit } from "../platform";
import { searchTalent, type TalentCard } from "./talent";

/* ───────────── Outbox delivery ───────────── */

const MAX_ATTEMPTS = 8;
const LEASE_SECONDS = 60;

interface OutboxRow {
  id: string;
  event_type: string;
  schema_version: number;
  aggregate_type: string;
  aggregate_id: string;
  payload: Record<string, unknown>;
  correlation_id: string | null;
  occurred_at: string;
  attempts: number;
}

export function toEnvelope(row: OutboxRow): EventEnvelope {
  return {
    event_id: row.id,
    schema_version: row.schema_version,
    event_type: row.event_type as EventEnvelope["event_type"],
    aggregate_type: row.aggregate_type,
    aggregate_id: row.aggregate_id,
    occurred_at: row.occurred_at,
    correlation_id: row.correlation_id,
    payload: row.payload as EventEnvelope["payload"],
  };
}

/** 30s, 1m, 2m, 4m … capped at 1h, with ±25% jitter so retries do not synchronise. */
export function backoffSeconds(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(30 * 2 ** Math.max(attempt - 1, 0), 3600);
  return Math.round(base * (0.75 + random() * 0.5));
}

export type EventSender = (url: string, body: string, headers: Record<string, string>) => Promise<{ ok: boolean; status: number }>;

const httpSender: EventSender = async (url, body, headers) => {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body,
    signal: AbortSignal.timeout(10_000),
    redirect: "error",
  });
  if (!response.ok) return { ok: false, status: response.status };
  // A 2xx alone is not an acknowledgement: n8n answers 200 with an empty body when a workflow
  // fails before its respond node. The receiver must say it took the event.
  const text = (await response.text().catch(() => "")).slice(0, 2000);
  let received = false;
  try {
    received = (JSON.parse(text) as { received?: unknown }).received === true;
  } catch {
    received = false;
  }
  return { ok: received, status: response.status };
};

/**
 * Claims a batch of ready events under a lease and delivers each one. An event
 * is marked delivered only after the receiver answers 2xx with `{"received": true}`. With no
 * webhook configured, events simply wait in the outbox.
 */
export async function dispatchOutbox(options: { limit?: number; sender?: EventSender } = {}): Promise<{ delivered: number; failed: number; deadLettered: number }> {
  const config = loadConfig();
  const url = config.automation.webhookUrl;
  if (!url) return { delivered: 0, failed: 0, deadLettered: 0 };
  const sender = options.sender ?? httpSender;
  const claimed = await q<OutboxRow>(
    `UPDATE outbox SET locked_until = now() + make_interval(secs => $2), attempts = attempts + 1
      WHERE id IN (
        SELECT id FROM outbox
         WHERE delivered_at IS NULL AND dead_letter_at IS NULL AND available_at <= now()
           AND (locked_until IS NULL OR locked_until < now())
         ORDER BY occurred_at LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING id, event_type, schema_version, aggregate_type, aggregate_id, payload, correlation_id, occurred_at, attempts`,
    [options.limit ?? 25, LEASE_SECONDS],
  );
  let delivered = 0;
  let failed = 0;
  let deadLettered = 0;
  for (const row of claimed) {
    const body = JSON.stringify(toEnvelope(row));
    const timestamp = Math.floor(Date.now() / 1000);
    let error: string | null = null;
    try {
      const result = await sender(url, body, {
        [AUTOMATION_SIGNATURE_HEADER]: signPayload(config.automation.signingSecret, body, timestamp),
        [AUTOMATION_EVENT_ID_HEADER]: row.id,
        [AUTOMATION_TIMESTAMP_HEADER]: String(timestamp),
      });
      if (!result.ok) error = result.status >= 200 && result.status < 300 ? `Receiver responded ${result.status} without acknowledging the event` : `Receiver responded ${result.status}`;
    } catch (cause) {
      error = (cause as Error).message.slice(0, 300);
    }
    if (!error) {
      await exec("UPDATE outbox SET delivered_at = now(), locked_until = NULL, last_error = NULL WHERE id = $1", [row.id]);
      delivered += 1;
    } else if (row.attempts >= MAX_ATTEMPTS) {
      await exec("UPDATE outbox SET dead_letter_at = now(), locked_until = NULL, last_error = $2 WHERE id = $1", [row.id, error]);
      deadLettered += 1;
    } else {
      await exec("UPDATE outbox SET available_at = now() + make_interval(secs => $2), locked_until = NULL, last_error = $3 WHERE id = $1", [
        row.id,
        backoffSeconds(row.attempts),
        error,
      ]);
      failed += 1;
    }
  }
  return { delivered, failed, deadLettered };
}

export interface OutboxStatus {
  pending: number;
  deadLettered: number;
  oldestPendingSeconds: number | null;
  deliveredLast24h: number;
  webhookConfigured: boolean;
}

export async function getOutboxStatus(actor: Actor): Promise<OutboxStatus> {
  requireStaff(actor, "automation.manage");
  const row = await one<{ pending: number; dead: number; oldest: number | null; delivered: number }>(
    `SELECT count(*) FILTER (WHERE delivered_at IS NULL AND dead_letter_at IS NULL)::int AS pending,
            count(*) FILTER (WHERE dead_letter_at IS NOT NULL)::int AS dead,
            extract(epoch FROM now() - min(occurred_at) FILTER (WHERE delivered_at IS NULL AND dead_letter_at IS NULL))::int AS oldest,
            count(*) FILTER (WHERE delivered_at > now() - interval '24 hours')::int AS delivered
       FROM outbox`,
  );
  return { pending: row.pending, deadLettered: row.dead, oldestPendingSeconds: row.oldest, deliveredLast24h: row.delivered, webhookConfigured: !!loadConfig().automation.webhookUrl };
}

export async function listOutbox(actor: Actor, filter: { state?: "pending" | "dead" | "delivered" } = {}) {
  requireStaff(actor, "automation.manage");
  return q<{ id: string; event_type: string; aggregate_type: string; aggregate_id: string; occurred_at: string; attempts: number; last_error: string | null; delivered_at: string | null; dead_letter_at: string | null }>(
    `SELECT id, event_type, aggregate_type, aggregate_id, occurred_at, attempts, last_error, delivered_at, dead_letter_at
       FROM outbox
      WHERE CASE $1::text WHEN 'pending' THEN delivered_at IS NULL AND dead_letter_at IS NULL
                          WHEN 'dead' THEN dead_letter_at IS NOT NULL
                          WHEN 'delivered' THEN delivered_at IS NOT NULL ELSE true END
      ORDER BY occurred_at DESC LIMIT 100`,
    [filter.state ?? null],
  );
}

/** Replay requires permission and is audited. Consumers de-duplicate on event id, so a replay is safe. */
export async function replayOutboxEvent(actor: Actor, eventId: string, reason: string): Promise<void> {
  requireStaff(actor, "automation.manage");
  const changed = await exec(
    "UPDATE outbox SET delivered_at = NULL, dead_letter_at = NULL, attempts = 0, available_at = now(), locked_until = NULL, last_error = NULL WHERE id = $1",
    [eventId],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "automation.event_replayed", objectType: "outbox", objectId: eventId, reason });
}

/* ───────────── Scoped API keys ───────────── */

export const AUTOMATION_SCOPES = [
  "metrics:read",
  "queues:read",
  "reminders:read",
  "community:read",
  "partners:read",
  "retention:read",
  "events:read",
  "errors:write",
] as const;
export type AutomationScope = (typeof AUTOMATION_SCOPES)[number];

export async function createAutomationKey(actor: Actor, input: { name: string; scopes: AutomationScope[] }): Promise<{ id: string; key: string }> {
  requireStaff(actor, "automation.manage");
  const scopes = [...new Set(input.scopes)].filter((s) => AUTOMATION_SCOPES.includes(s));
  if (scopes.length === 0) throw invalid("Choose at least one scope.");
  const key = `ack_${randomToken(32)}`;
  const row = await one<{ id: string }>(
    "INSERT INTO automation_keys (name, key_prefix, key_hash, scopes, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING id",
    [input.name, key.slice(0, 10), sha256Hex(key), scopes, actor.accountId],
  );
  await audit({ actor, action: "automation.key_created", objectType: "automation_key", objectId: row.id, metadata: { scopes } });
  // Shown once. Only the hash is stored.
  return { id: row.id, key };
}

export async function listAutomationKeys(actor: Actor) {
  requireStaff(actor, "automation.manage");
  return q<{ id: string; name: string; key_prefix: string; scopes: string[]; created_at: string; last_used_at: string | null; revoked_at: string | null }>(
    "SELECT id, name, key_prefix, scopes, created_at, last_used_at, revoked_at FROM automation_keys ORDER BY created_at DESC",
  );
}

export async function revokeAutomationKey(actor: Actor, keyId: string): Promise<void> {
  requireStaff(actor, "automation.manage");
  const changed = await exec("UPDATE automation_keys SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL", [keyId]);
  if (changed === 0) throw notFound();
  await audit({ actor, action: "automation.key_revoked", objectType: "automation_key", objectId: keyId });
}

export interface AutomationPrincipal {
  keyId: string;
  name: string;
  scopes: string[];
}

export async function authenticateAutomationKey(header: string | null): Promise<AutomationPrincipal> {
  const key = header?.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (!key || !key.startsWith("ack_")) throw new AppError("UNAUTHENTICATED", "A valid automation key is required.");
  const row = await maybeOne<{ id: string; name: string; scopes: string[] }>(
    "UPDATE automation_keys SET last_used_at = now() WHERE key_hash = $1 AND revoked_at IS NULL RETURNING id, name, scopes",
    [sha256Hex(key)],
  );
  if (!row) throw new AppError("UNAUTHENTICATED", "A valid automation key is required.");
  return { keyId: row.id, name: row.name, scopes: row.scopes };
}

export function requireScope(principal: AutomationPrincipal, scope: AutomationScope): void {
  if (!principal.scopes.includes(scope)) throw forbidden(`This automation key does not have the ${scope} scope.`);
}

/* ───────────── Read models for automation ───────────── */

/** Aggregates only: no names, emails, message text or learner references. */
export async function weeklyScorecard(): Promise<Record<string, number | string | null>> {
  const row = await one<Record<string, number | null>>(
    `SELECT
       (SELECT count(*)::int FROM accounts WHERE kind = 'member' AND created_at > now() - interval '7 days') AS new_members,
       (SELECT count(*)::int FROM requests WHERE opened_at > now() - interval '7 days') AS qualified_requests,
       (SELECT count(*)::int FROM requests r WHERE r.opened_at > now() - interval '8 days' AND r.opened_at < now() - interval '1 day'
          AND EXISTS (SELECT 1 FROM proposals p WHERE p.request_id = r.id AND p.moderation_state = 'approved' AND p.created_at <= r.opened_at + interval '24 hours')) AS matched_within_24h,
       (SELECT count(*)::int FROM requests r WHERE r.opened_at > now() - interval '8 days' AND r.opened_at < now() - interval '1 day') AS matchable_requests,
       (SELECT count(*)::int FROM payment_attempts WHERE captured_at > now() - interval '7 days') AS paid_bookings,
       (SELECT count(*)::int FROM bookings WHERE completed_at > now() - interval '7 days') AS completed_bookings,
       coalesce((SELECT sum(b.base_minor) FROM bookings b JOIN payment_attempts p ON p.booking_id = b.id WHERE p.captured_at > now() - interval '7 days'), 0)::bigint AS gmv_minor,
       coalesce((SELECT sum(l.credit_minor) - sum(l.debit_minor) FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
                  WHERE l.account_code = 'platform_fees' AND e.posted_at > now() - interval '7 days'), 0)::bigint AS platform_fees_minor,
       (SELECT count(*)::int FROM financial_cases WHERE created_at > now() - interval '7 days' AND kind = 'dispute') AS disputes_opened,
       (SELECT count(*)::int FROM financial_cases WHERE state IN ('open', 'investigating')) AS open_cases,
       (SELECT count(*)::int FROM finance_exceptions WHERE state = 'open') AS open_finance_exceptions,
       (SELECT count(*)::int FROM moderation_cases WHERE status IN ('open', 'review', 'appealed')) AS open_moderation_cases,
       (SELECT count(*)::int FROM posts WHERE status = 'visible' AND created_at > now() - interval '7 days') AS community_posts,
       (SELECT count(*)::int FROM comments WHERE status = 'visible' AND created_at > now() - interval '7 days') AS community_replies,
       (SELECT count(*)::int FROM talent_profiles WHERE verification_status = 'approved') AS verified_talent,
       (SELECT count(*)::int FROM organisations WHERE status = 'approved') AS approved_partners`,
  );
  return { week_ending: new Date().toISOString().slice(0, 10), currency: "GBP", ...row };
}

export async function queueDepths(): Promise<Array<{ queue: string; depth: number; oldest_minutes: number | null }>> {
  return q(
    `SELECT 'verification' AS queue, count(*)::int AS depth, (extract(epoch FROM now() - min(submitted_at)) / 60)::int AS oldest_minutes FROM verification_cases WHERE status = 'pending'
     UNION ALL SELECT 'request_review', count(*)::int, (extract(epoch FROM now() - min(submitted_at)) / 60)::int FROM requests WHERE state IN ('submitted', 'in_review')
     UNION ALL SELECT 'proposal_review', count(*)::int, (extract(epoch FROM now() - min(created_at)) / 60)::int FROM proposals WHERE state = 'submitted' AND moderation_state = 'pending'
     UNION ALL SELECT 'moderation', count(*)::int, (extract(epoch FROM now() - min(created_at)) / 60)::int FROM moderation_cases WHERE status IN ('open', 'review', 'appealed')
     UNION ALL SELECT 'support', count(*)::int, (extract(epoch FROM now() - min(updated_at)) / 60)::int FROM support_tickets WHERE status = 'open'
     UNION ALL SELECT 'financial_cases', count(*)::int, (extract(epoch FROM now() - min(created_at)) / 60)::int FROM financial_cases WHERE state IN ('open', 'investigating')
     UNION ALL SELECT 'finance_exceptions', count(*)::int, (extract(epoch FROM now() - min(created_at)) / 60)::int FROM finance_exceptions WHERE state = 'open'
     UNION ALL SELECT 'outbox', count(*)::int, (extract(epoch FROM now() - min(occurred_at)) / 60)::int FROM outbox WHERE delivered_at IS NULL AND dead_letter_at IS NULL`,
  );
}

/** Sessions starting in the next `hours`. Identifiers only; the workflow must not email content itself. */
export async function remindersDue(hours = 24): Promise<Array<{ booking_id: string; session_id: string; starts_at: string; timezone: string }>> {
  return q(
    `SELECT s.booking_id, s.id AS session_id, s.starts_at, s.timezone
       FROM booking_sessions s JOIN bookings b ON b.id = s.booking_id
      WHERE s.status = 'scheduled' AND b.state = 'scheduled' AND s.starts_at > now() AND s.starts_at <= now() + make_interval(hours => $1)
      ORDER BY s.starts_at LIMIT 500`,
    [Math.min(Math.max(hours, 1), 72)],
  );
}

export async function communitySummary(): Promise<Array<{ group: string; members: number; posts_7d: number; replies_7d: number; unanswered_questions: number }>> {
  return q(
    `SELECT g.name AS group, (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS members,
            (SELECT count(*)::int FROM posts p WHERE p.group_id = g.id AND p.status = 'visible' AND p.created_at > now() - interval '7 days') AS posts_7d,
            (SELECT count(*)::int FROM comments c JOIN posts p ON p.id = c.post_id WHERE p.group_id = g.id AND c.status = 'visible' AND c.created_at > now() - interval '7 days') AS replies_7d,
            (SELECT count(*)::int FROM posts p WHERE p.group_id = g.id AND p.status = 'visible' AND p.kind = 'question' AND p.comment_count = 0
                AND p.created_at > now() - interval '7 days') AS unanswered_questions
       FROM community_groups g WHERE g.active AND g.kind <> 'study_group' ORDER BY g.name`,
  );
}

/** Partner engagement by organisation id. No staff or learner details. */
export async function partnerEngagement(): Promise<Array<{ org_id: string; status: string; open_requests: number; bookings_30d: number; days_since_last_booking: number | null }>> {
  return q(
    `SELECT o.id AS org_id, o.status,
            (SELECT count(*)::int FROM requests r WHERE r.org_id = o.id AND r.state IN ('submitted', 'in_review', 'clarification', 'open')) AS open_requests,
            (SELECT count(*)::int FROM bookings b WHERE b.org_id = o.id AND b.created_at > now() - interval '30 days' AND b.state <> 'cancelled') AS bookings_30d,
            (SELECT extract(day FROM now() - max(b.created_at))::int FROM bookings b WHERE b.org_id = o.id AND b.state <> 'cancelled') AS days_since_last_booking
       FROM organisations o WHERE o.status = 'approved' ORDER BY o.created_at`,
  );
}

/**
 * Buyers who completed a booking 21–60 days ago and have not booked since.
 * Contact details are returned ONLY for people who opted in to marketing;
 * everyone else is counted but not listed (AUTH-04, GROW-03).
 */
export async function retentionCandidates(): Promise<{ contactable: Array<{ account_id: string; first_name: string; email: string; last_completed_at: string }>; not_contactable: number }> {
  const rows = await q<{ account_id: string; first_name: string; email: string; last_completed_at: string; marketing_consent: boolean }>(
    `SELECT a.id AS account_id, split_part(a.display_name, ' ', 1) AS first_name, a.email, max(b.completed_at) AS last_completed_at, a.marketing_consent
       FROM bookings b JOIN accounts a ON a.id = b.buyer_id
      WHERE b.org_id IS NULL AND b.state = 'completed' AND a.status = 'active'
      GROUP BY a.id
     HAVING max(b.completed_at) BETWEEN now() - interval '60 days' AND now() - interval '21 days'
        AND NOT EXISTS (SELECT 1 FROM bookings b2 WHERE b2.buyer_id = a.id AND b2.created_at > max(b.completed_at))
      LIMIT 500`,
  );
  const contactable = rows.filter((r) => r.marketing_consent).map(({ marketing_consent: _consent, ...rest }) => rest);
  return { contactable, not_contactable: rows.length - contactable.length };
}

export async function getEventEnvelope(eventId: string): Promise<EventEnvelope> {
  const row = await maybeOne<OutboxRow>(
    "SELECT id, event_type, schema_version, aggregate_type, aggregate_id, payload, correlation_id, occurred_at, attempts FROM outbox WHERE id = $1",
    [eventId],
  );
  if (!row) throw notFound();
  return toEnvelope(row);
}

/** Automation error monitoring: a workflow reports its own failure so operations can see it. */
export async function reportAutomationError(principal: AutomationPrincipal, input: { workflow: string; message: string; eventId?: string }): Promise<void> {
  await exec(
    `INSERT INTO audit_events (actor_kind, action, object_type, object_id, reason, metadata)
     VALUES ('automation', 'automation.error_reported', 'automation_key', $1, $2, $3)`,
    [principal.keyId, input.message.slice(0, 500), JSON.stringify({ workflow: input.workflow.slice(0, 120), event_id: input.eventId ?? null })],
  );
}

export async function listAutomationErrors(actor: Actor) {
  requireStaff(actor, "automation.manage");
  return q<{ id: number; reason: string | null; metadata: Record<string, unknown>; created_at: string }>(
    "SELECT id, reason, metadata, created_at FROM audit_events WHERE action = 'automation.error_reported' ORDER BY id DESC LIMIT 50",
  );
}

/** Worker: once a week, announce that the scorecard is ready so n8n can fetch and send it. */
export async function emitWeeklyMetricsReady(now: Date = new Date()): Promise<boolean> {
  const day = now.getUTCDay();
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - ((day + 6) % 7)));
  const weekStart = monday.toISOString().slice(0, 10);
  const before = await one<{ n: number }>("SELECT count(*)::int AS n FROM outbox WHERE dedupe_key = $1", [`weekly.metrics_ready:${weekStart}`]);
  if (before.n > 0) return false;
  await emit("weekly.metrics_ready", { type: "report", id: "00000000-0000-0000-0000-000000000000" }, { week_start: weekStart }, { dedupeKey: `weekly.metrics_ready:${weekStart}` });
  return true;
}

/* ───────────── Rule-based assist ───────────── */

export interface MatchSuggestion {
  talent: TalentCard;
  reasons: string[];
}

/**
 * AUTO-02: suggests eligible specialists for an approved request from verified
 * skills, availability and track record. A person chooses whether to act on
 * it; a suggestion never bypasses screening or contacts anyone by itself.
 */
export async function suggestTalentForRequest(actor: Actor, requestId: string): Promise<MatchSuggestion[]> {
  requireStaff(actor, "requests.moderate");
  const request = await maybeOne<{ subject_slug: string; subject: string; budget_minor: number; session_count: number; buyer_id: string }>(
    `SELECT s.slug AS subject_slug, s.name AS subject, r.budget_minor, r.session_count, r.buyer_id
       FROM requests r JOIN subjects s ON s.id = r.subject_id WHERE r.id = $1`,
    [requestId],
  );
  if (!request) throw notFound();
  const { items } = await searchTalent({ subjectSlug: request.subject_slug }, { limit: 12, offset: 0 });
  return items
    .filter((talent) => talent.account_id !== request.buyer_id)
    .slice(0, 5)
    .map((talent) => {
      const reasons = [`Verified in ${request.subject}`];
      if (talent.rating_count > 0) reasons.push(`${talent.rating_avg} average from ${talent.rating_count} review${talent.rating_count === 1 ? "" : "s"}`);
      if (talent.is_new) reasons.push("New specialist — included for fair exposure");
      if (talent.has_availability) reasons.push("Has published availability");
      const perSession = request.budget_minor / Math.max(request.session_count, 1);
      if (talent.hourly_rate_minor <= perSession) reasons.push("Usual rate is within the stated budget");
      return { talent, reasons };
    });
}

/** Records that staff acted on (or overrode) a suggestion, with a reason (AUTO-02 "human can override with reason"). */
export async function recordMatchDecision(actor: Actor, requestId: string, input: { talentIds: string[]; followedSuggestion: boolean; reason: string }): Promise<void> {
  requireStaff(actor, "requests.moderate");
  await audit({
    actor,
    action: input.followedSuggestion ? "assist.match_followed" : "assist.match_overridden",
    objectType: "request",
    objectId: requestId,
    reason: input.reason,
    metadata: { talent_ids: input.talentIds },
  });
}

const SUBJECT_KEYWORDS: Record<string, string[]> = {
  python: ["python", "pandas", "numpy", "jupyter"],
  r: ["rstudio", "ggplot", "tidyverse", " r "],
  sql: ["sql", "database", "query", "postgres", "mysql"],
  spss: ["spss"],
  "power-bi": ["power bi", "powerbi", "dax"],
  excel: ["excel", "spreadsheet", "pivot", "vlookup"],
  statistics: ["statistic", "regression", "anova", "hypothesis", "p-value", "probability"],
  accounting: ["accounting", "ledger", "balance sheet", "ifrs", "journal entr"],
  finance: ["finance", "npv", "valuation", "portfolio", "capital"],
  economics: ["economics", "microeconomic", "macroeconomic", "elasticity"],
  management: ["management", "strategy", "leadership", "organisational"],
  "academic-writing": ["essay structure", "academic writing", "paragraph", "argument"],
  referencing: ["referenc", "citation", "harvard", "apa ", "bibliograph"],
  "study-skills": ["study skill", "revision", "time management", "note-taking", "exam technique"],
  "critical-thinking": ["critical thinking", "critical analysis", "evaluate sources"],
  "presentation-skills": ["presentation", "slides", "public speaking"],
  "web-development": ["html", "css", "javascript", "react", "web development"],
  "data-analysis": ["data analysis", "dataset", "visualisation", "visualization", "cleaning data"],
};

/**
 * Service classification assist for a draft request: suggests subjects and
 * runs integrity screening. Uncertain or flagged text is routed to people
 * (AUTO-03); this never rejects or approves anything.
 */
export function classifyRequestText(text: string): { suggestedSubjects: Array<{ slug: string; name: string; category: string }>; screening: ScreeningResult; needsHumanReview: boolean } {
  const lower = ` ${text.toLowerCase()} `;
  const suggestedSubjects: Array<{ slug: string; name: string; category: string }> = [];
  for (const category of SUBJECT_CATEGORIES) {
    for (const subject of category.subjects) {
      const keywords = SUBJECT_KEYWORDS[subject.slug] ?? [];
      if (keywords.some((k) => lower.includes(k))) suggestedSubjects.push({ slug: subject.slug, name: subject.name, category: category.name });
    }
  }
  const screening = screenText("request", text);
  return { suggestedSubjects: suggestedSubjects.slice(0, 4), screening, needsHumanReview: true };
}

/** Operational reporting assist: a plain-language digest of the weekly scorecard for managers. */
export async function operationsDigest(actor: Actor): Promise<{ lines: string[]; scorecard: Record<string, number | string | null> }> {
  requireStaff(actor, "analytics.view");
  const s = await weeklyScorecard();
  const n = (key: string) => Number(s[key] ?? 0);
  const matchable = n("matchable_requests");
  const lines = [
    `${n("new_members")} new members and ${n("qualified_requests")} approved learning requests in the last 7 days.`,
    matchable > 0
      ? `${n("matched_within_24h")} of ${matchable} requests with a full 24-hour window received an approved proposal in time (${Math.round((n("matched_within_24h") / matchable) * 100)}%; target 70%).`
      : "No requests have a complete 24-hour observation window yet, so the match rate is not reported.",
    `${n("paid_bookings")} paid bookings and ${n("completed_bookings")} completed sessions.`,
    `${n("open_cases")} open dispute or refund cases, ${n("open_finance_exceptions")} finance exceptions and ${n("open_moderation_cases")} moderation cases need attention.`,
    `${n("community_posts")} community posts and ${n("community_replies")} replies this week.`,
  ];
  return { lines, scorecard: s };
}

export function assertAutomationConfigured(): void {
  if (!loadConfig().automation.webhookUrl) throw conflict("No automation webhook is configured, so events are queuing in the outbox.");
}
