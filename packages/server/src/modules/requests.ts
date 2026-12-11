/**
 * Marketplace: moderated learning requests and competing proposals
 * (MKT-01…06, FLOW-01/02). One model serves students and partner
 * organisations; partner requests pass exactly the same review.
 */
import {
  AppError,
  CURRENT_POLICY_VERSIONS,
  calculateFees,
  conflict,
  forbidden,
  invalid,
  notFound,
  screenText,
  type FeeBreakdown,
  type ModerationDecisionInput,
  type ProposalInput,
  type RequestInput,
  type ScreeningResult,
} from "@afterclass/core";
import { requireApprovedTalent, requireOrg, requireStaff, requireStudent, type Actor } from "../context";
import { exec, isUniqueViolation, maybeOne, one, q, tx, withOrgScope } from "../db";
import { notify, notifyMany } from "../notify";
import { audit, clampPage, emit, getSetting, rateLimit, recordTransition, type Page } from "../platform";
import { currentFeeRates } from "./fees";

/* ───────────── Views ───────────── */

export interface RequestView {
  id: string;
  buyer_id: string;
  buyer_type: "student" | "partner";
  org_id: string | null;
  learner_ref_id: string | null;
  learner_pseudonym: string | null;
  subject: string;
  subject_slug: string;
  category: string;
  title: string;
  learning_goal: string;
  level: string;
  institutional_rules: string;
  preferred_times: string;
  timezone: string;
  session_count: number;
  budget_minor: number;
  currency: string;
  state: string;
  revision: number;
  direct_talent_id: string | null;
  direct_talent_name: string | null;
  moderation_reason: string | null;
  submitted_at: string | null;
  opened_at: string | null;
  expires_at: string | null;
  created_at: string;
  proposal_count: number;
}

const REQUEST_SELECT = `SELECT r.id, r.buyer_id, CASE WHEN r.org_id IS NULL THEN 'student' ELSE 'partner' END AS buyer_type,
    r.org_id, r.learner_ref_id, l.pseudonym AS learner_pseudonym, s.name AS subject, s.slug AS subject_slug, c.name AS category,
    r.title, r.learning_goal, r.level, r.institutional_rules, r.preferred_times, r.timezone, r.session_count, r.budget_minor,
    r.currency, r.state, r.revision, r.direct_talent_id, dt.display_name AS direct_talent_name, r.moderation_reason,
    r.submitted_at, r.opened_at, r.expires_at, r.created_at,
    (SELECT count(*)::int FROM proposals p WHERE p.request_id = r.id AND p.request_revision = r.revision
        AND p.moderation_state = 'approved' AND p.state IN ('submitted', 'selected')) AS proposal_count
  FROM requests r
  JOIN subjects s ON s.id = r.subject_id
  JOIN subject_categories c ON c.id = s.category_id
  LEFT JOIN learner_refs l ON l.id = r.learner_ref_id
  LEFT JOIN talent_profiles dt ON dt.account_id = r.direct_talent_id`;

/** What a specialist sees: no buyer identity, no organisation, no learner reference (MKT-03). */
export interface OpportunityView {
  id: string;
  buyer_type: "student" | "partner";
  subject: string;
  subject_slug: string;
  category: string;
  title: string;
  learning_goal: string;
  level: string;
  institutional_rules: string;
  preferred_times: string;
  timezone: string;
  session_count: number;
  budget_minor: number;
  currency: string;
  revision: number;
  direct: boolean;
  opened_at: string | null;
  expires_at: string | null;
  competing_proposals: number;
  my_proposal_id: string | null;
  my_proposal_state: string | null;
  my_proposal_moderation: string | null;
}

/* ───────────── Scope ───────────── */

interface RequestRow {
  id: string;
  buyer_id: string;
  org_id: string | null;
  learner_ref_id: string | null;
  subject_id: string;
  state: string;
  revision: number;
  direct_talent_id: string | null;
  currency: string;
  expires_at: string | null;
}

/** Proves the actor may act for the buyer of this request. Out-of-scope requests look missing. */
export function assertBuyerScope(
  actor: Actor,
  request: { buyer_id: string; org_id: string | null },
  orgPermission: "org.requests.view" | "org.requests.manage" | "org.proposals.select" | "org.bookings.view" | "org.bookings.manage" | "org.pay" | "org.billing.view" | "org.messages",
  options: { approvedOnly?: boolean; write?: boolean } = {},
): void {
  if (request.org_id) {
    requireOrg(actor, request.org_id, orgPermission, options);
    return;
  }
  if (request.buyer_id !== actor.accountId) throw notFound();
}

async function assertLearnerUsable(orgId: string, learnerRefId: string): Promise<void> {
  const learner = await maybeOne<{ usable: boolean }>(
    `SELECT (revoked_at IS NULL AND (authority_expires_at IS NULL OR authority_expires_at >= current_date)) AS usable
       FROM learner_refs WHERE id = $1 AND org_id = $2`,
    [learnerRefId, orgId],
  );
  if (!learner) throw invalid("Choose one of your organisation's learner references.", { learnerRefId: "Unknown learner reference" });
  if (!learner.usable) {
    // PAR-03: no request may proceed without current authority.
    throw new AppError("POLICY_REVIEW", "This learner's authority has expired or been withdrawn. Record current authority before requesting support.");
  }
}

async function subjectIdFor(slug: string): Promise<string> {
  const subject = await maybeOne<{ id: string }>("SELECT id FROM subjects WHERE slug = $1 AND enabled", [slug]);
  if (!subject) throw invalid("Choose a subject from the list.", { subjectSlug: "Unknown subject" });
  return subject.id;
}

/* ───────────── Buyer: create, edit, submit, cancel ───────────── */

export async function createRequest(actor: Actor, input: RequestInput, options: { submit?: boolean } = {}): Promise<{ id: string; state: string }> {
  if (input.orgId) {
    requireOrg(actor, input.orgId, "org.requests.manage", { approvedOnly: true });
    if (!input.learnerRefId) throw invalid("Select the authorised learner this request is for.", { learnerRefId: "Required" });
    await assertLearnerUsable(input.orgId, input.learnerRefId);
  } else {
    requireStudent(actor);
    if (input.learnerRefId) throw invalid("Learner references are only used by partner organisations.");
  }
  await rateLimit(`request-create:${actor.accountId}`, 20, 86_400);
  const subjectId = await subjectIdFor(input.subjectSlug);

  let directTalentId = input.directTalentId ?? null;
  let listingId: string | null = null;
  if (input.listingId) {
    const listing = await maybeOne<{ id: string; talent_id: string; subject_id: string }>(
      "SELECT id, talent_id, subject_id FROM service_listings WHERE id = $1 AND state = 'published'",
      [input.listingId],
    );
    if (!listing) throw invalid("That service is no longer available.");
    if (listing.subject_id !== subjectId) throw invalid("The subject does not match the selected service.");
    directTalentId = listing.talent_id;
    listingId = listing.id;
  }
  if (directTalentId) {
    if (directTalentId === actor.accountId) throw invalid("You cannot book yourself.");
    const eligible = await maybeOne(
      `SELECT 1 FROM talent_profiles t JOIN accounts a ON a.id = t.account_id
        JOIN talent_skills k ON k.talent_id = t.account_id AND k.subject_id = $2 AND k.verified
        WHERE t.account_id = $1 AND t.verification_status = 'approved' AND a.status = 'active'`,
      [directTalentId, subjectId],
    );
    if (!eligible) throw invalid("That specialist is not available for this subject.", { directTalentId: "Not available" });
  }

  return tx(async () => {
    const created = await one<{ id: string }>(
      `INSERT INTO requests (buyer_id, org_id, learner_ref_id, subject_id, title, learning_goal, level, institutional_rules,
                             preferred_times, timezone, session_count, budget_minor, state, integrity_ack_at, direct_talent_id,
                             listing_id, policy_version)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'draft', now(), $13, $14, $15)
       RETURNING id`,
      [
        actor.accountId,
        input.orgId ?? null,
        input.orgId ? input.learnerRefId : null,
        subjectId,
        input.title,
        input.learningGoal,
        input.level,
        input.institutionalRules,
        input.preferredTimes,
        input.timezone,
        input.sessionCount,
        input.budgetMinor,
        directTalentId,
        listingId,
        CURRENT_POLICY_VERSIONS.academic_integrity,
      ],
    );
    await recordTransition({ objectType: "request", objectId: created.id, from: null, to: "draft", actor });
    await audit({ actor, action: "request.created", objectType: "request", objectId: created.id, orgId: input.orgId ?? null });
    if (options.submit) {
      await submitRequestLocked(actor, created.id);
      return { id: created.id, state: "submitted" };
    }
    return { id: created.id, state: "draft" };
  });
}

/** Moves a request into the moderation queue with the screening result attached for the reviewer. */
async function submitRequestLocked(actor: Actor, requestId: string): Promise<void> {
  const request = await maybeOne<RequestRow & { title: string; learning_goal: string; institutional_rules: string; preferred_times: string; subject: string }>(
    `SELECT r.id, r.buyer_id, r.org_id, r.learner_ref_id, r.subject_id, r.state, r.revision, r.direct_talent_id, r.currency, r.expires_at,
            r.title, r.learning_goal, r.institutional_rules, r.preferred_times, s.name AS subject
       FROM requests r JOIN subjects s ON s.id = r.subject_id WHERE r.id = $1 FOR UPDATE OF r`,
    [requestId],
  );
  if (!request) throw notFound();
  assertBuyerScope(actor, request, "org.requests.manage", { approvedOnly: true });
  if (!["draft", "clarification", "open"].includes(request.state)) {
    throw conflict("This request has already been submitted.");
  }
  if (request.org_id && request.learner_ref_id) await assertLearnerUsable(request.org_id, request.learner_ref_id);
  const screening = screenText("request", request.title, request.learning_goal, request.institutional_rules, request.preferred_times);
  await exec(
    "UPDATE requests SET state = 'submitted', submitted_at = now(), screening = $2, moderation_reason = NULL, opened_at = NULL, expires_at = NULL, updated_at = now() WHERE id = $1",
    [requestId, JSON.stringify(screening)],
  );
  await recordTransition({ objectType: "request", objectId: requestId, from: request.state, to: "submitted", actor });
  await emit(
    "request.submitted",
    { type: "request", id: requestId },
    { request_id: requestId, buyer_type: request.org_id ? "partner" : "student", subject: request.subject, screening: screening.verdict },
    { dedupeKey: `request.submitted:${requestId}:${request.revision}` },
  );
}

export async function submitRequest(actor: Actor, requestId: string): Promise<void> {
  await tx(() => submitRequestLocked(actor, requestId));
}

/**
 * Edits a request. Any edit after the first submission is treated as material:
 * the revision increases, earlier proposals are closed and the request returns
 * to review (PRD-001 §03 "Material edits return to review").
 */
export async function updateRequest(actor: Actor, requestId: string, input: RequestInput): Promise<{ state: string }> {
  const subjectId = await subjectIdFor(input.subjectSlug);
  return tx(async () => {
    const request = await maybeOne<RequestRow>(
      "SELECT id, buyer_id, org_id, learner_ref_id, subject_id, state, revision, direct_talent_id, currency, expires_at FROM requests WHERE id = $1 FOR UPDATE",
      [requestId],
    );
    if (!request) throw notFound();
    assertBuyerScope(actor, request, "org.requests.manage", { approvedOnly: true });
    if (!["draft", "clarification", "open"].includes(request.state)) {
      throw conflict("This request can no longer be edited.");
    }
    if (request.org_id) {
      if (!input.learnerRefId) throw invalid("Select the authorised learner this request is for.", { learnerRefId: "Required" });
      await assertLearnerUsable(request.org_id, input.learnerRefId);
    }
    const wasSubmitted = request.state !== "draft";
    await exec(
      `UPDATE requests SET subject_id = $2, title = $3, learning_goal = $4, level = $5, institutional_rules = $6, preferred_times = $7,
              timezone = $8, session_count = $9, budget_minor = $10, learner_ref_id = $11, integrity_ack_at = now(),
              revision = revision + $12, updated_at = now()
        WHERE id = $1`,
      [
        requestId,
        subjectId,
        input.title,
        input.learningGoal,
        input.level,
        input.institutionalRules,
        input.preferredTimes,
        input.timezone,
        input.sessionCount,
        input.budgetMinor,
        request.org_id ? input.learnerRefId : null,
        wasSubmitted ? 1 : 0,
      ],
    );
    if (!wasSubmitted) return { state: "draft" };

    const stale = await q<{ id: string; talent_id: string }>(
      "UPDATE proposals SET state = 'expired', updated_at = now() WHERE request_id = $1 AND state = 'submitted' RETURNING id, talent_id",
      [requestId],
    );
    for (const proposal of stale) {
      await recordTransition({ objectType: "proposal", objectId: proposal.id, from: "submitted", to: "expired", actor: null, actorKind: "system", reason: "Request was changed by the buyer" });
    }
    await notifyMany(
      stale.map((p) => p.talent_id),
      {
        category: "proposals",
        title: "A request you proposed on has changed",
        body: "The buyer edited their request, so earlier proposals were closed. You can send a new proposal once it is re-approved.",
        link: "/app/talent/proposals",
        dedupeKey: `request-changed:${requestId}:${request.revision + 1}`,
      },
    );
    await submitRequestLocked(actor, requestId);
    return { state: "submitted" };
  });
}

export async function cancelRequest(actor: Actor, requestId: string, reason: string): Promise<void> {
  await tx(async () => {
    const request = await maybeOne<RequestRow>(
      "SELECT id, buyer_id, org_id, learner_ref_id, subject_id, state, revision, direct_talent_id, currency, expires_at FROM requests WHERE id = $1 FOR UPDATE",
      [requestId],
    );
    if (!request) throw notFound();
    assertBuyerScope(actor, request, "org.requests.manage", { write: true });
    if (!["draft", "submitted", "in_review", "clarification", "open"].includes(request.state)) {
      throw conflict(
        request.state === "awarded" ? "An expert has been selected. Cancel the booking instead." : "This request is already closed.",
      );
    }
    await exec("UPDATE requests SET state = 'cancelled', updated_at = now() WHERE id = $1", [requestId]);
    await recordTransition({ objectType: "request", objectId: requestId, from: request.state, to: "cancelled", actor, reason });
    const closed = await q<{ id: string; talent_id: string }>(
      "UPDATE proposals SET state = 'declined', updated_at = now() WHERE request_id = $1 AND state = 'submitted' RETURNING id, talent_id",
      [requestId],
    );
    for (const proposal of closed) {
      await recordTransition({ objectType: "proposal", objectId: proposal.id, from: "submitted", to: "declined", actor: null, actorKind: "system", reason: "Request cancelled" });
    }
    await notifyMany(
      closed.map((p) => p.talent_id),
      {
        category: "proposals",
        title: "A request you proposed on was cancelled",
        body: "The buyer cancelled their request, so your proposal has been closed.",
        link: "/app/talent/proposals",
        dedupeKey: `request-cancelled:${requestId}`,
      },
    );
    await audit({ actor, action: "request.cancelled", objectType: "request", objectId: requestId, orgId: request.org_id, reason });
  });
}

async function listMyRequestsUnscoped(
  actor: Actor,
  scope: { orgId?: string; states?: string[] },
  page?: Partial<Page>,
): Promise<RequestView[]> {
  const { limit, offset } = clampPage(page);
  if (scope.orgId) {
    requireOrg(actor, scope.orgId, "org.requests.view");
    return q<RequestView>(
      `${REQUEST_SELECT} WHERE r.org_id = $1 AND ($2::text[] IS NULL OR r.state = ANY($2)) ORDER BY r.created_at DESC LIMIT $3 OFFSET $4`,
      [scope.orgId, scope.states ?? null, limit, offset],
    );
  }
  return q<RequestView>(
    `${REQUEST_SELECT} WHERE r.buyer_id = $1 AND r.org_id IS NULL AND ($2::text[] IS NULL OR r.state = ANY($2)) ORDER BY r.created_at DESC LIMIT $3 OFFSET $4`,
    [actor.accountId, scope.states ?? null, limit, offset],
  );
}

export async function getRequest(actor: Actor, requestId: string): Promise<RequestView> {
  const request = await maybeOne<RequestView>(`${REQUEST_SELECT} WHERE r.id = $1`, [requestId]);
  if (!request) throw notFound();
  assertBuyerScope(actor, request, "org.requests.view");
  return request;
}

/* ───────────── Moderation ───────────── */

export interface RequestReviewItem extends RequestView {
  screening: ScreeningResult | null;
  buyer_name: string;
  org_name: string | null;
  learner_authority: string | null;
  learner_limits: string | null;
}

export async function listRequestsForReview(actor: Actor, filter: { state?: string } = {}, page?: Partial<Page>): Promise<RequestReviewItem[]> {
  requireStaff(actor, "requests.moderate");
  const { limit, offset } = clampPage(page);
  const states = filter.state ? [filter.state] : ["submitted", "in_review"];
  return q<RequestReviewItem>(
    `SELECT x.*, r2.screening, a.display_name AS buyer_name, coalesce(o.trading_name, o.legal_name) AS org_name,
            l2.authority_basis AS learner_authority, l2.institutional_limits AS learner_limits
       FROM (${REQUEST_SELECT}) x
       JOIN requests r2 ON r2.id = x.id
       JOIN accounts a ON a.id = x.buyer_id
       LEFT JOIN organisations o ON o.id = x.org_id
       LEFT JOIN learner_refs l2 ON l2.id = x.learner_ref_id
      WHERE x.state = ANY($1)
      ORDER BY x.submitted_at NULLS LAST LIMIT $2 OFFSET $3`,
    [states, limit, offset],
  );
}

export async function getRequestForReview(actor: Actor, requestId: string): Promise<RequestReviewItem> {
  requireStaff(actor, "requests.moderate");
  const row = await maybeOne<RequestReviewItem>(
    `SELECT x.*, r2.screening, a.display_name AS buyer_name, coalesce(o.trading_name, o.legal_name) AS org_name,
            l2.authority_basis AS learner_authority, l2.institutional_limits AS learner_limits
       FROM (${REQUEST_SELECT}) x
       JOIN requests r2 ON r2.id = x.id
       JOIN accounts a ON a.id = x.buyer_id
       LEFT JOIN organisations o ON o.id = x.org_id
       LEFT JOIN learner_refs l2 ON l2.id = x.learner_ref_id
      WHERE x.id = $1`,
    [requestId],
  );
  if (!row) throw notFound();
  return row;
}

/**
 * MKT-02: the eligibility decision. Nothing reaches specialists before this,
 * and a rejected request can never receive bids. The automated screening is
 * shown to the moderator; approving against a "likely prohibited" flag is
 * recorded as an explicit override.
 */
export async function decideRequest(actor: Actor, requestId: string, input: ModerationDecisionInput): Promise<void> {
  requireStaff(actor, "requests.moderate");
  await tx(async () => {
    const request = await maybeOne<RequestRow & { screening: ScreeningResult | null; subject: string; category: string; title: string }>(
      `SELECT r.id, r.buyer_id, r.org_id, r.learner_ref_id, r.subject_id, r.state, r.revision, r.direct_talent_id, r.currency, r.expires_at,
              r.screening, s.name AS subject, c.name AS category, r.title
         FROM requests r JOIN subjects s ON s.id = r.subject_id JOIN subject_categories c ON c.id = s.category_id
        WHERE r.id = $1 FOR UPDATE OF r`,
      [requestId],
    );
    if (!request) throw notFound();
    if (!["submitted", "in_review"].includes(request.state)) throw conflict("This request is not waiting for review.");
    if (request.buyer_id === actor.accountId) throw forbidden("You cannot review your own request.");

    const next = input.decision === "approve" ? "open" : input.decision === "clarify" ? "clarification" : "rejected";
    const expiryDays = await getSetting("marketplace.request_expiry_days");
    await exec(
      `UPDATE requests SET state = $2, moderation_reason = $3, moderated_by = $4, moderated_at = now(), policy_version = $5,
              opened_at = CASE WHEN $2 = 'open' THEN now() ELSE opened_at END,
              expires_at = CASE WHEN $2 = 'open' THEN now() + make_interval(days => $6) ELSE NULL END,
              updated_at = now()
        WHERE id = $1`,
      [requestId, next, input.reason, actor.accountId, CURRENT_POLICY_VERSIONS.academic_integrity, expiryDays],
    );
    await recordTransition({ objectType: "request", objectId: requestId, from: request.state, to: next, actor, reason: input.reason });
    const override = input.decision === "approve" && request.screening?.verdict === "likely_prohibited";
    await audit({
      actor,
      action: `request.${input.decision}`,
      objectType: "request",
      objectId: requestId,
      orgId: request.org_id,
      reason: input.reason,
      metadata: {
        policy_version: CURRENT_POLICY_VERSIONS.academic_integrity,
        screening_verdict: request.screening?.verdict ?? null,
        screening_override: override,
      },
    });

    const buyerLink = request.org_id ? `/app/partner/${request.org_id}/requests/${requestId}` : `/app/student/requests/${requestId}`;
    if (input.decision === "approve") {
      await emit(
        "request.approved",
        { type: "request", id: requestId },
        {
          request_id: requestId,
          subject: request.subject,
          category: request.category,
          buyer_type: request.org_id ? "partner" : "student",
          direct: request.direct_talent_id !== null,
        },
        { dedupeKey: `request.approved:${requestId}:${request.revision}` },
      );
      await notify({
        accountId: request.buyer_id,
        category: "requests",
        title: "Your learning request is open for proposals",
        body: "Verified specialists can now send you proposals. We will let you know when the first one arrives.",
        link: buyerLink,
        dedupeKey: `request:${requestId}:${request.revision}:open`,
      });
      // Relevant verified talent only; the notification carries no learner or buyer detail.
      const talent = request.direct_talent_id
        ? [{ account_id: request.direct_talent_id }]
        : await q<{ account_id: string }>(
            `SELECT t.account_id FROM talent_profiles t JOIN accounts a ON a.id = t.account_id
               JOIN talent_skills k ON k.talent_id = t.account_id AND k.subject_id = $1 AND k.verified
              WHERE t.verification_status = 'approved' AND a.status = 'active' AND t.account_id <> $2
              LIMIT 200`,
            [request.subject_id, request.buyer_id],
          );
      await notifyMany(
        talent.map((t) => t.account_id),
        {
          category: "proposals",
          title: request.direct_talent_id ? "You have a direct booking request" : `New ${request.subject} opportunity`,
          body: request.direct_talent_id
            ? "A buyer has asked to work with you. Review the request and send your proposal."
            : "A new eligible learning request matches your verified skills.",
          link: `/app/talent/opportunities/${requestId}`,
          dedupeKey: `opportunity:${requestId}:${request.revision}`,
        },
      );
    } else if (input.decision === "clarify") {
      await emit("request.clarification_needed", { type: "request", id: requestId }, { request_id: requestId }, {
        dedupeKey: `request.clarification:${requestId}:${request.revision}`,
      });
      await notify({
        accountId: request.buyer_id,
        category: "requests",
        title: "We need a little more detail on your request",
        body: "Our team has a question before your request can go to specialists. Open it to see what to clarify.",
        link: buyerLink,
        dedupeKey: `request:${requestId}:${request.revision}:clarification`,
      });
    } else {
      await emit("request.rejected", { type: "request", id: requestId }, { request_id: requestId }, {
        dedupeKey: `request.rejected:${requestId}:${request.revision}`,
      });
      await notify({
        accountId: request.buyer_id,
        category: "requests",
        title: "Your learning request was not approved",
        body: "Open the request to read the reason and what kinds of support AfterClass can help with.",
        link: buyerLink,
        dedupeKey: `request:${requestId}:${request.revision}:rejected`,
      });
    }
  });
}

/* ───────────── Talent: opportunities ───────────── */

const OPPORTUNITY_SELECT = `SELECT r.id, CASE WHEN r.org_id IS NULL THEN 'student' ELSE 'partner' END AS buyer_type,
    s.name AS subject, s.slug AS subject_slug, c.name AS category, r.title, r.learning_goal, r.level, r.institutional_rules,
    r.preferred_times, r.timezone, r.session_count, r.budget_minor, r.currency, r.revision,
    (r.direct_talent_id IS NOT NULL) AS direct, r.opened_at, r.expires_at,
    (SELECT count(*)::int FROM proposals p WHERE p.request_id = r.id AND p.request_revision = r.revision AND p.state = 'submitted') AS competing_proposals,
    mp.id AS my_proposal_id, mp.state AS my_proposal_state, mp.moderation_state AS my_proposal_moderation
  FROM requests r
  JOIN subjects s ON s.id = r.subject_id
  JOIN subject_categories c ON c.id = s.category_id
  LEFT JOIN proposals mp ON mp.request_id = r.id AND mp.talent_id = $1 AND mp.request_revision = r.revision`;

/** The eligibility predicate shared by listing, viewing and proposing. */
const OPPORTUNITY_ELIGIBLE = `r.state = 'open' AND (r.expires_at IS NULL OR r.expires_at > now())
    AND r.buyer_id <> $1
    AND (r.direct_talent_id IS NULL OR r.direct_talent_id = $1)
    AND (r.org_id IS NULL OR NOT EXISTS (SELECT 1 FROM memberships m WHERE m.org_id = r.org_id AND m.account_id = $1 AND m.status = 'active'))`;
// D-044: every verified expert sees every open request, whatever the subject. Proposals are still
// reviewed by a moderator, and buyers see which of an expert's skills are verified.

export async function listOpportunities(
  actor: Actor,
  filter: { subjectSlug?: string; categorySlug?: string; query?: string; maxBudgetMinor?: number; minBudgetMinor?: number; unanswered?: boolean } = {},
  page?: Partial<Page>,
): Promise<OpportunityView[]> {
  requireApprovedTalent(actor);
  const { limit, offset } = clampPage(page);
  const params: unknown[] = [actor.accountId];
  const where: string[] = [OPPORTUNITY_ELIGIBLE];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (filter.subjectSlug) where.push(`s.slug = ${add(filter.subjectSlug)}`);
  if (filter.categorySlug) where.push(`c.slug = ${add(filter.categorySlug)}`);
  if (filter.minBudgetMinor) where.push(`r.budget_minor >= ${add(filter.minBudgetMinor)}`);
  if (filter.maxBudgetMinor) where.push(`r.budget_minor <= ${add(filter.maxBudgetMinor)}`);
  if (filter.unanswered) where.push("mp.id IS NULL");
  if (filter.query) {
    const p = add(`%${filter.query.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(r.title ILIKE ${p} OR r.learning_goal ILIKE ${p})`);
  }
  return q<OpportunityView>(
    `${OPPORTUNITY_SELECT} WHERE ${where.join(" AND ")}
      ORDER BY (r.direct_talent_id IS NOT NULL) DESC, r.opened_at DESC LIMIT ${add(limit)} OFFSET ${add(offset)}`,
    params,
  );
}

export async function getOpportunity(actor: Actor, requestId: string): Promise<OpportunityView> {
  requireApprovedTalent(actor);
  // A specialist can also still see a request they already proposed on, even after it closes.
  const row = await maybeOne<OpportunityView>(
    `${OPPORTUNITY_SELECT} WHERE r.id = $2 AND ((${OPPORTUNITY_ELIGIBLE}) OR mp.id IS NOT NULL)`,
    [actor.accountId, requestId],
  );
  if (!row) throw notFound();
  return row;
}

/* ───────────── Proposals ───────────── */

export interface ProposalView {
  id: string;
  request_id: string;
  request_title: string;
  request_state: string;
  subject: string;
  talent_id: string;
  talent_name: string;
  talent_headline: string;
  talent_avatar_hue: number;
  talent_rating_avg: number | null;
  talent_rating_count: number;
  talent_completed: number;
  learning_plan: string;
  scope: string;
  session_count: number;
  session_minutes: number;
  availability_note: string;
  base_minor: number;
  currency: string;
  expires_at: string;
  expired: boolean;
  state: string;
  moderation_state: string;
  moderation_reason: string | null;
  request_revision: number;
  created_at: string;
}

const PROPOSAL_SELECT = `SELECT p.id, p.request_id, r.title AS request_title, r.state AS request_state, s.name AS subject,
    p.talent_id, t.display_name AS talent_name, t.headline AS talent_headline, a.avatar_hue AS talent_avatar_hue,
    (SELECT round(avg(v.rating)::numeric, 1)::float FROM reviews v WHERE v.subject_id = p.talent_id AND v.direction = 'buyer_to_talent' AND v.status = 'published') AS talent_rating_avg,
    (SELECT count(*)::int FROM reviews v WHERE v.subject_id = p.talent_id AND v.direction = 'buyer_to_talent' AND v.status = 'published') AS talent_rating_count,
    (SELECT count(*)::int FROM bookings b WHERE b.talent_id = p.talent_id AND b.state = 'completed') AS talent_completed,
    p.learning_plan, p.scope, p.session_count, p.session_minutes, p.availability_note, p.base_minor, p.currency, p.expires_at,
    (p.expires_at <= now()) AS expired, p.state, p.moderation_state, p.moderation_reason, p.request_revision, p.created_at
  FROM proposals p
  JOIN requests r ON r.id = p.request_id
  JOIN subjects s ON s.id = r.subject_id
  JOIN talent_profiles t ON t.account_id = p.talent_id
  JOIN accounts a ON a.id = t.account_id`;

export async function submitProposal(actor: Actor, requestId: string, input: ProposalInput): Promise<{ id: string; moderationState: string }> {
  requireApprovedTalent(actor);
  await rateLimit(`proposal:${actor.accountId}`, 30, 86_400);

  const screening = screenText("proposal", input.learningPlan, input.scope, input.availabilityNote);
  if (screening.verdict === "likely_prohibited") {
    // MKT-04 / TAL-03: a proposal for a prohibited deliverable is blocked outright, and the attempt is recorded.
    await audit({
      actor,
      action: "proposal.blocked",
      objectType: "request",
      objectId: requestId,
      reason: "Automated integrity screening",
      metadata: { rules: screening.flags.map((f) => f.rule) },
    });
    throw new AppError(
      "POLICY_REVIEW",
      "This proposal describes something AfterClass does not allow, such as completing assessed work or promising a grade. Describe how you will teach or coach instead.",
      { details: screening },
    );
  }

  return tx(async () => {
    // Lock the request so the open-proposal cap and state check are consistent with concurrent selection.
    const request = await maybeOne<{ id: string; revision: number; buyer_id: string; org_id: string | null; currency: string; title: string }>(
      `SELECT r.id, r.revision, r.buyer_id, r.org_id, r.currency, r.title FROM requests r WHERE r.id = $2 AND ${OPPORTUNITY_ELIGIBLE} FOR UPDATE OF r`,
      [actor.accountId, requestId],
    );
    if (!request) throw notFound("This opportunity is not available to you, or it has closed.");

    const cap = await getSetting("marketplace.max_open_proposals_per_request");
    const open = await one<{ n: number }>(
      "SELECT count(*)::int AS n FROM proposals WHERE request_id = $1 AND request_revision = $2 AND state = 'submitted'",
      [requestId, request.revision],
    );
    if (open.n >= cap) throw conflict("This request already has the maximum number of proposals.");

    const mode = await getSetting("marketplace.proposal_moderation");
    const moderationState = mode === "auto_when_clear" && screening.verdict === "clear" ? "approved" : "pending";
    let created: { id: string };
    try {
      created = await one<{ id: string }>(
        `INSERT INTO proposals (request_id, talent_id, request_revision, learning_plan, scope, session_count, session_minutes,
                                availability_note, base_minor, currency, expires_at, state, moderation_state, screening)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now() + make_interval(days => $11), 'submitted', $12, $13)
         RETURNING id`,
        [
          requestId,
          actor.accountId,
          request.revision,
          input.learningPlan,
          input.scope,
          input.sessionCount,
          input.sessionMinutes,
          input.availabilityNote,
          input.baseMinor,
          request.currency,
          input.expiresInDays,
          moderationState,
          JSON.stringify(screening),
        ],
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("You have already sent a proposal for this request.");
      throw error;
    }
    await recordTransition({ objectType: "proposal", objectId: created.id, from: null, to: "submitted", actor });
    await audit({ actor, action: "proposal.submitted", objectType: "proposal", objectId: created.id, metadata: { request_id: requestId, moderation: moderationState } });
    await emit("proposal.submitted", { type: "proposal", id: created.id }, { proposal_id: created.id, request_id: requestId });
    if (moderationState === "approved") await announceApprovedProposal(created.id, request);
    return { id: created.id, moderationState };
  });
}

async function announceApprovedProposal(proposalId: string, request: { id: string; buyer_id: string; org_id: string | null }): Promise<void> {
  await emit("proposal.approved", { type: "proposal", id: proposalId }, { proposal_id: proposalId, request_id: request.id });
  const recipients = request.org_id
    ? (
        await q<{ account_id: string }>(
          "SELECT account_id FROM memberships WHERE org_id = $1 AND status = 'active' AND role IN ('owner', 'coordinator')",
          [request.org_id],
        )
      ).map((m) => m.account_id)
    : [request.buyer_id];
  await notifyMany(recipients, {
    category: "proposals",
    title: "You have a new proposal",
    body: "A verified specialist has sent a proposal for your learning request. Compare it with the others before you choose.",
    link: request.org_id ? `/app/partner/${request.org_id}/requests/${request.id}` : `/app/student/requests/${request.id}`,
    dedupeKey: `proposal:${proposalId}:approved`,
  });
}

export async function withdrawProposal(actor: Actor, proposalId: string): Promise<void> {
  await tx(async () => {
    const proposal = await maybeOne<{ state: string }>("SELECT state FROM proposals WHERE id = $1 AND talent_id = $2 FOR UPDATE", [
      proposalId,
      actor.accountId,
    ]);
    if (!proposal) throw notFound();
    if (proposal.state !== "submitted") throw conflict("Only an open proposal can be withdrawn.");
    await exec("UPDATE proposals SET state = 'withdrawn', updated_at = now() WHERE id = $1", [proposalId]);
    await recordTransition({ objectType: "proposal", objectId: proposalId, from: "submitted", to: "withdrawn", actor });
  });
}

export async function listMyProposals(actor: Actor, page?: Partial<Page>): Promise<ProposalView[]> {
  const { limit, offset } = clampPage(page);
  return q<ProposalView>(`${PROPOSAL_SELECT} WHERE p.talent_id = $1 ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`, [
    actor.accountId,
    limit,
    offset,
  ]);
}

export interface ComparableProposal extends ProposalView {
  /** What the buyer would pay for this proposal, fees disclosed before any commitment (STU-03). */
  fees: FeeBreakdown;
  talent_skills: string[];
  selectable: boolean;
}

/** The buyer's comparison view: approved proposals for the current revision only. */
export async function listProposalsForRequest(actor: Actor, requestId: string): Promise<ComparableProposal[]> {
  const request = await maybeOne<{ buyer_id: string; org_id: string | null; revision: number; state: string }>(
    "SELECT buyer_id, org_id, revision, state FROM requests WHERE id = $1",
    [requestId],
  );
  if (!request) throw notFound();
  assertBuyerScope(actor, request, "org.requests.view");
  const rows = await q<ProposalView & { talent_skills: string[] | null }>(
    `SELECT x.*, (SELECT array_agg(s2.name ORDER BY s2.name) FROM talent_skills k JOIN subjects s2 ON s2.id = k.subject_id
                   WHERE k.talent_id = x.talent_id AND k.verified) AS talent_skills
       FROM (${PROPOSAL_SELECT}) x
      WHERE x.request_id = $1 AND x.request_revision = $2 AND x.moderation_state = 'approved'
        AND x.state IN ('submitted', 'selected', 'declined')
      ORDER BY CASE x.state WHEN 'selected' THEN 0 WHEN 'submitted' THEN 1 ELSE 2 END, x.base_minor, x.created_at`,
    [requestId, request.revision],
  );
  const rates = await currentFeeRates(request.org_id ? "partner" : "student");
  return rows.map((row) => ({
    ...row,
    talent_skills: row.talent_skills ?? [],
    fees: calculateFees(row.base_minor, rates),
    selectable: request.state === "open" && row.state === "submitted" && !row.expired,
  }));
}

export async function getProposal(actor: Actor, proposalId: string): Promise<ProposalView> {
  const row = await maybeOne<ProposalView & { buyer_id: string; org_id: string | null }>(
    `SELECT x.*, r3.buyer_id, r3.org_id FROM (${PROPOSAL_SELECT}) x JOIN requests r3 ON r3.id = x.request_id WHERE x.id = $1`,
    [proposalId],
  );
  if (!row) throw notFound();
  if (row.talent_id !== actor.accountId) {
    assertBuyerScope(actor, row, "org.requests.view");
    if (row.moderation_state !== "approved") throw notFound();
  }
  const { buyer_id: _buyer, org_id: _org, ...view } = row;
  return view;
}

/* ───────────── Proposal moderation ───────────── */

export interface ProposalReviewItem extends ProposalView {
  screening: ScreeningResult | null;
  request_goal: string;
  request_rules: string;
}

export async function listProposalsForReview(actor: Actor, page?: Partial<Page>): Promise<ProposalReviewItem[]> {
  requireStaff(actor, "proposals.moderate");
  const { limit, offset } = clampPage(page);
  return q<ProposalReviewItem>(
    `SELECT x.*, p2.screening, r3.learning_goal AS request_goal, r3.institutional_rules AS request_rules
       FROM (${PROPOSAL_SELECT}) x JOIN proposals p2 ON p2.id = x.id JOIN requests r3 ON r3.id = x.request_id
      WHERE x.moderation_state = 'pending' AND x.state = 'submitted'
      ORDER BY x.created_at LIMIT $1 OFFSET $2`,
    [limit, offset],
  );
}

export async function decideProposal(actor: Actor, proposalId: string, input: { decision: "approve" | "reject"; reason: string }): Promise<void> {
  requireStaff(actor, "proposals.moderate");
  await tx(async () => {
    const proposal = await maybeOne<{ state: string; moderation_state: string; talent_id: string; request_id: string; buyer_id: string; org_id: string | null }>(
      `SELECT p.state, p.moderation_state, p.talent_id, p.request_id, r.buyer_id, r.org_id
         FROM proposals p JOIN requests r ON r.id = p.request_id WHERE p.id = $1 FOR UPDATE OF p`,
      [proposalId],
    );
    if (!proposal) throw notFound();
    if (proposal.state !== "submitted" || proposal.moderation_state !== "pending") throw conflict("This proposal is not waiting for review.");
    if (proposal.talent_id === actor.accountId) throw forbidden("You cannot review your own proposal.");
    if (input.decision === "approve") {
      await exec(
        "UPDATE proposals SET moderation_state = 'approved', moderation_reason = $2, moderated_by = $3, moderated_at = now(), updated_at = now() WHERE id = $1",
        [proposalId, input.reason, actor.accountId],
      );
      await announceApprovedProposal(proposalId, { id: proposal.request_id, buyer_id: proposal.buyer_id, org_id: proposal.org_id });
      await notify({
        accountId: proposal.talent_id,
        category: "proposals",
        title: "Your proposal was approved",
        body: "Your proposal is now visible to the buyer.",
        link: "/app/talent/proposals",
        dedupeKey: `proposal:${proposalId}:talent-approved`,
      });
    } else {
      await exec(
        "UPDATE proposals SET moderation_state = 'rejected', state = 'rejected', moderation_reason = $2, moderated_by = $3, moderated_at = now(), updated_at = now() WHERE id = $1",
        [proposalId, input.reason, actor.accountId],
      );
      await recordTransition({ objectType: "proposal", objectId: proposalId, from: "submitted", to: "rejected", actor, reason: input.reason });
      await notify({
        accountId: proposal.talent_id,
        category: "proposals",
        title: "Your proposal was not approved",
        body: "Open your proposals to read the reason. You are welcome to revise your approach on future requests.",
        link: "/app/talent/proposals",
        dedupeKey: `proposal:${proposalId}:talent-rejected`,
      });
    }
    await audit({
      actor,
      action: `proposal.${input.decision}`,
      objectType: "proposal",
      objectId: proposalId,
      orgId: proposal.org_id,
      reason: input.reason,
      metadata: { policy_version: CURRENT_POLICY_VERSIONS.academic_integrity },
    });
  });
}

/* ───────────── Worker: expiry ───────────── */

export async function expireStaleMarketplaceItems(): Promise<{ requests: number; proposals: number }> {
  return tx(async () => {
    const proposals = await q<{ id: string }>(
      "UPDATE proposals SET state = 'expired', updated_at = now() WHERE state = 'submitted' AND expires_at <= now() RETURNING id",
    );
    for (const proposal of proposals) {
      await recordTransition({ objectType: "proposal", objectId: proposal.id, from: "submitted", to: "expired", actor: null, actorKind: "system", reason: "Proposal expiry reached" });
    }
    const requests = await q<{ id: string; buyer_id: string; org_id: string | null }>(
      "UPDATE requests SET state = 'expired', updated_at = now() WHERE state = 'open' AND expires_at <= now() RETURNING id, buyer_id, org_id",
    );
    for (const request of requests) {
      await recordTransition({ objectType: "request", objectId: request.id, from: "open", to: "expired", actor: null, actorKind: "system", reason: "Request expiry reached" });
      const closed = await q<{ id: string }>(
        "UPDATE proposals SET state = 'declined', updated_at = now() WHERE request_id = $1 AND state = 'submitted' RETURNING id",
        [request.id],
      );
      for (const proposal of closed) {
        await recordTransition({ objectType: "proposal", objectId: proposal.id, from: "submitted", to: "declined", actor: null, actorKind: "system", reason: "Request expired" });
      }
      await notify({
        accountId: request.buyer_id,
        category: "requests",
        title: "Your learning request has expired",
        body: "No expert was selected before the request closed. You can post it again whenever you are ready.",
        link: request.org_id ? `/app/partner/${request.org_id}/requests/${request.id}` : `/app/student/requests/${request.id}`,
        dedupeKey: `request:${request.id}:expired`,
      });
    }
    return { requests: requests.length, proposals: proposals.length };
  });
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listMyRequests(...args: Parameters<typeof listMyRequestsUnscoped>): ReturnType<typeof listMyRequestsUnscoped> {
  const orgId = args[1].orgId;
  return (orgId ? withOrgScope(orgId, () => listMyRequestsUnscoped(...args)) : listMyRequestsUnscoped(...args)) as ReturnType<typeof listMyRequestsUnscoped>;
}
