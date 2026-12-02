/**
 * Bookings: proposal selection, scheduling, delivery, completion, cancellation,
 * disputes and reviews (BOOK-01…05, FLOW-01/02, REV-01).
 */
import {
  CURRENT_POLICY_VERSIONS,
  DISPUTABLE_BOOKING_STATES,
  calculateFees,
  conflict,
  forbidden,
  invalid,
  notFound,
  screenText,
  type BookingState,
  type DisputeInput,
  type ReviewInput,
  type ScheduleSessionInput,
} from "@afterclass/core";
import { hasStaffPermission, membershipOf, requireActive, requireMember, requireStaff, requireVerified, type Actor } from "../context";
import { advisoryLock, exec, isUniqueViolation, maybeOne, one, q, tx, withOrgScope } from "../db";
import { notify, notifyMany } from "../notify";
import { audit, clampPage, emit, getSetting, listTransitions, recordTransition, type Page, type TransitionRecord } from "../platform";
import { currentFeeRates } from "./fees";
import { markTransferEligible } from "./payments";
import { assertBuyerScope } from "./requests";

/* ───────────── Selection → booking ───────────── */

/**
 * The buyer accepts one proposal. Everything happens in one transaction with
 * the request row locked, so two people (or two tabs) accepting different
 * proposals at the same moment produce exactly one booking; a partial unique
 * index on bookings(request_id) is the last line of defence (FLOW-01).
 */
export async function selectProposal(actor: Actor, proposalId: string): Promise<{ bookingId: string }> {
  requireMember(actor);
  requireVerified(actor);
  return tx(async () => {
    const found = await maybeOne<{ request_id: string }>("SELECT request_id FROM proposals WHERE id = $1", [proposalId]);
    if (!found) throw notFound();
    const request = await maybeOne<{
      id: string;
      buyer_id: string;
      org_id: string | null;
      learner_ref_id: string | null;
      state: string;
      revision: number;
      currency: string;
      title: string;
      learning_goal: string;
      level: string;
      institutional_rules: string;
      timezone: string;
      subject: string;
      policy_version: string | null;
    }>(
      `SELECT r.id, r.buyer_id, r.org_id, r.learner_ref_id, r.state, r.revision, r.currency, r.title, r.learning_goal, r.level,
              r.institutional_rules, r.timezone, s.name AS subject, r.policy_version
         FROM requests r JOIN subjects s ON s.id = r.subject_id WHERE r.id = $1 FOR UPDATE OF r`,
      [found.request_id],
    );
    if (!request) throw notFound();
    assertBuyerScope(actor, request, "org.proposals.select", { approvedOnly: true });
    if (request.state !== "open") {
      throw conflict(request.state === "awarded" ? "An expert has already been selected for this request." : "This request is not open for selection.");
    }
    if (request.org_id && request.learner_ref_id) {
      const learner = await one<{ usable: boolean }>(
        "SELECT (revoked_at IS NULL AND (authority_expires_at IS NULL OR authority_expires_at >= current_date)) AS usable FROM learner_refs WHERE id = $1",
        [request.learner_ref_id],
      );
      // PAR-06: booking is blocked if authority is uncertain.
      if (!learner.usable) throw conflict("This learner's authority has expired or been withdrawn, so a booking cannot be made.");
    }

    const proposal = await maybeOne<{
      id: string;
      talent_id: string;
      request_revision: number;
      state: string;
      moderation_state: string;
      expired: boolean;
      base_minor: number;
      learning_plan: string;
      scope: string;
      session_count: number;
      session_minutes: number;
      availability_note: string;
      talent_ok: boolean;
    }>(
      `SELECT p.id, p.talent_id, p.request_revision, p.state, p.moderation_state, (p.expires_at <= now()) AS expired, p.base_minor,
              p.learning_plan, p.scope, p.session_count, p.session_minutes, p.availability_note,
              (t.verification_status = 'approved' AND a.status = 'active') AS talent_ok
         FROM proposals p JOIN talent_profiles t ON t.account_id = p.talent_id JOIN accounts a ON a.id = t.account_id
        WHERE p.id = $1 AND p.request_id = $2 FOR UPDATE OF p`,
      [proposalId, request.id],
    );
    if (!proposal) throw notFound();
    if (proposal.moderation_state !== "approved" || proposal.state !== "submitted") throw conflict("This proposal is no longer available.");
    if (proposal.expired) throw conflict("This proposal has expired. Ask the specialist to send a new one.");
    if (proposal.request_revision !== request.revision) throw conflict("This proposal was written for an earlier version of your request.");
    if (!proposal.talent_ok) throw conflict("This specialist is not currently available.");
    if (proposal.talent_id === actor.accountId) throw forbidden("You cannot book yourself.");

    // PAY-01: the price is frozen now, with the fee rates in force now.
    const rates = await currentFeeRates(request.org_id ? "partner" : "student");
    const fees = calculateFees(proposal.base_minor, rates);
    const policyVersion = CURRENT_POLICY_VERSIONS.terms;
    const snapshot = {
      title: request.title,
      subject: request.subject,
      level: request.level,
      learning_goal: request.learning_goal,
      institutional_rules: request.institutional_rules,
      learning_plan: proposal.learning_plan,
      scope: proposal.scope,
      session_count: proposal.session_count,
      session_minutes: proposal.session_minutes,
      availability_note: proposal.availability_note,
      request_revision: request.revision,
      policy_versions: { terms: policyVersion, academic_integrity: CURRENT_POLICY_VERSIONS.academic_integrity },
    };

    let booking: { id: string };
    try {
      booking = await one<{ id: string }>(
        `INSERT INTO bookings (request_id, proposal_id, talent_id, buyer_id, org_id, learner_ref_id, scope_snapshot, policy_version, state,
                               currency, base_minor, buyer_fee_minor, talent_fee_minor, tax_minor, fee_rates)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'awaiting_payment', $9, $10, $11, $12, $13, $14)
         RETURNING id`,
        [
          request.id,
          proposal.id,
          proposal.talent_id,
          request.org_id ? actor.accountId : request.buyer_id,
          request.org_id,
          request.learner_ref_id,
          JSON.stringify(snapshot),
          policyVersion,
          request.currency,
          fees.baseMinor,
          fees.buyerFeeMinor,
          fees.talentFeeMinor,
          fees.taxMinor,
          JSON.stringify(fees.rates),
        ],
      );
    } catch (error) {
      if (isUniqueViolation(error, "bookings_one_live_per_request")) {
        throw conflict("An expert has already been selected for this request.");
      }
      throw error;
    }
    await exec("UPDATE proposals SET state = 'selected', updated_at = now() WHERE id = $1", [proposal.id]);
    await exec("UPDATE requests SET state = 'awarded', updated_at = now() WHERE id = $1", [request.id]);
    await recordTransition({ objectType: "proposal", objectId: proposal.id, from: "submitted", to: "selected", actor });
    await recordTransition({ objectType: "request", objectId: request.id, from: "open", to: "awarded", actor });
    await recordTransition({ objectType: "booking", objectId: booking.id, from: null, to: "awaiting_payment", actor });

    // One conversation per engagement: reuse the proposal thread if the buyer already asked a question.
    const conversation = await maybeOne<{ id: string }>("SELECT id FROM conversations WHERE proposal_id = $1 FOR UPDATE", [proposal.id]);
    if (conversation) {
      await exec("UPDATE conversations SET booking_id = $2 WHERE id = $1", [conversation.id, booking.id]);
    } else {
      const created = await one<{ id: string }>(
        "INSERT INTO conversations (proposal_id, booking_id, org_id, subject) VALUES ($1, $2, $3, $4) RETURNING id",
        [proposal.id, booking.id, request.org_id, request.title],
      );
      await exec("INSERT INTO conversation_members (conversation_id, account_id) VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING", [
        created.id,
        actor.accountId,
        proposal.talent_id,
      ]);
    }

    await audit({
      actor,
      action: "proposal.selected",
      objectType: "booking",
      objectId: booking.id,
      orgId: request.org_id,
      metadata: { request_id: request.id, proposal_id: proposal.id, base_minor: fees.baseMinor, total_minor: fees.totalMinor, rates: fees.rates },
    });
    await emit("proposal.selected", { type: "proposal", id: proposal.id }, { proposal_id: proposal.id, request_id: request.id, booking_id: booking.id });
    await notify({
      accountId: proposal.talent_id,
      category: "proposals",
      title: "Your proposal was selected",
      body: "The buyer chose your proposal. The booking is confirmed as soon as their payment goes through.",
      link: `/app/talent/bookings/${booking.id}`,
      dedupeKey: `proposal:${proposal.id}:selected`,
    });
    return { bookingId: booking.id };
  });
}

/* ───────────── Reading bookings ───────────── */

export type BookingPerspective = "buyer" | "talent" | "staff";

export interface SessionView {
  id: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  status: string;
  proposed_by: string;
  proposed_by_me: boolean;
  note: string | null;
  replaces_session_id: string | null;
}

export interface BookingView {
  id: string;
  request_id: string;
  state: BookingState;
  perspective: BookingPerspective;
  buyer_type: "student" | "partner";
  org_id: string | null;
  title: string;
  subject: string;
  scope: Record<string, unknown>;
  policy_version: string;
  currency: string;
  base_minor: number;
  /** Buyer and staff only. */
  buyer_fee_minor: number | null;
  total_minor: number | null;
  /** Talent and staff only. */
  talent_fee_minor: number | null;
  talent_net_minor: number | null;
  fee_rates: { talentFeeBps: number; buyerFeeBps: number; taxBps: number };
  talent_id: string;
  talent_name: string;
  /** How the buyer is shown to the specialist: a first name, or the organisation with a learner pseudonym. Never learner identity. */
  buyer_label: string;
  learner_pseudonym: string | null;
  meeting_url: string | null;
  delivered_at: string | null;
  delivery_summary: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  conversation_id: string | null;
  payment: { state: string; amount_minor: number; refunded_minor: number } | null;
  payout: { state: string; amount_minor: number; hold_reason: string | null; failure_reason: string | null } | null;
  open_case: { id: string; kind: string; state: string; category: string | null; detail: string; created_at: string } | null;
  last_case: { kind: string; outcome: string | null; decision_reason: string | null; decided_at: string | null } | null;
  sessions: SessionView[];
  history: TransitionRecord[];
  my_review: { rating: number; body: string | null } | null;
  can: {
    pay: boolean;
    proposeSession: boolean;
    markDelivered: boolean;
    confirmCompletion: boolean;
    cancel: boolean;
    dispute: boolean;
    review: boolean;
  };
}

interface BookingRow {
  id: string;
  request_id: string;
  proposal_id: string;
  talent_id: string;
  buyer_id: string;
  org_id: string | null;
  learner_ref_id: string | null;
  state: BookingState;
  state_before_dispute: string | null;
  scope_snapshot: Record<string, unknown>;
  policy_version: string;
  currency: string;
  base_minor: number;
  buyer_fee_minor: number;
  talent_fee_minor: number;
  tax_minor: number;
  total_minor: number;
  talent_net_minor: number;
  fee_rates: { talentFeeBps: number; buyerFeeBps: number; taxBps: number };
  meeting_url: string | null;
  delivered_at: string | null;
  delivery_summary: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
}

const BOOKING_COLUMNS = `b.id, b.request_id, b.proposal_id, b.talent_id, b.buyer_id, b.org_id, b.learner_ref_id, b.state, b.state_before_dispute,
  b.scope_snapshot, b.policy_version, b.currency, b.base_minor, b.buyer_fee_minor, b.talent_fee_minor, b.tax_minor, b.total_minor,
  b.talent_net_minor, b.fee_rates, b.meeting_url, b.delivered_at, b.delivery_summary, b.completed_at, b.cancelled_at, b.cancel_reason, b.created_at`;

/** Works out how the actor relates to a booking, or throws NOT_FOUND if they do not (BOOK-01, ACL-01). */
function perspectiveOf(actor: Actor, booking: { talent_id: string; buyer_id: string; org_id: string | null }, need: "view" | "manage" = "view"): BookingPerspective {
  if (actor.kind === "staff") {
    if (hasStaffPermission(actor, "bookings.view") && need === "view") return "staff";
    throw notFound();
  }
  if (booking.talent_id === actor.accountId) return "talent";
  if (booking.org_id) {
    assertBuyerScope(actor, booking, need === "manage" ? "org.bookings.manage" : "org.bookings.view");
    return "buyer";
  }
  if (booking.buyer_id === actor.accountId) return "buyer";
  throw notFound();
}

export async function getBooking(actor: Actor, bookingId: string): Promise<BookingView> {
  const booking = await maybeOne<BookingRow>(`SELECT ${BOOKING_COLUMNS} FROM bookings b WHERE b.id = $1`, [bookingId]);
  if (!booking) throw notFound();
  const perspective = perspectiveOf(actor, booking);

  const [names, payment, payout, openCase, lastCase, sessions, history, myReview, conversation, windowDays] = await Promise.all([
    one<{ talent_name: string; buyer_name: string; org_name: string | null; learner_pseudonym: string | null }>(
      `SELECT t.display_name AS talent_name, a.display_name AS buyer_name, coalesce(o.trading_name, o.legal_name) AS org_name, l.pseudonym AS learner_pseudonym
         FROM bookings b JOIN talent_profiles t ON t.account_id = b.talent_id JOIN accounts a ON a.id = b.buyer_id
         LEFT JOIN organisations o ON o.id = b.org_id LEFT JOIN learner_refs l ON l.id = b.learner_ref_id
        WHERE b.id = $1`,
      [bookingId],
    ),
    maybeOne<{ state: string; amount_minor: number; refunded_minor: number }>(
      "SELECT state, amount_minor, refunded_minor FROM payment_attempts WHERE booking_id = $1 ORDER BY (captured_at IS NOT NULL) DESC, created_at DESC LIMIT 1",
      [bookingId],
    ),
    maybeOne<{ state: string; amount_minor: number; hold_reason: string | null; failure_reason: string | null }>(
      "SELECT state, amount_minor, hold_reason, failure_reason FROM transfers WHERE booking_id = $1",
      [bookingId],
    ),
    maybeOne<NonNullable<BookingView["open_case"]>>(
      "SELECT id, kind, state, category, detail, created_at FROM financial_cases WHERE booking_id = $1 AND state IN ('open', 'investigating') ORDER BY created_at DESC LIMIT 1",
      [bookingId],
    ),
    maybeOne<NonNullable<BookingView["last_case"]>>(
      "SELECT kind, outcome, decision_reason, decided_at FROM financial_cases WHERE booking_id = $1 AND state = 'resolved' ORDER BY decided_at DESC LIMIT 1",
      [bookingId],
    ),
    q<Omit<SessionView, "proposed_by_me">>(
      "SELECT id, starts_at, ends_at, timezone, status, proposed_by, note, replaces_session_id FROM booking_sessions WHERE booking_id = $1 ORDER BY starts_at, created_at",
      [bookingId],
    ),
    listTransitions("booking", bookingId),
    maybeOne<{ rating: number; body: string | null }>("SELECT rating, body FROM reviews WHERE booking_id = $1 AND author_id = $2", [bookingId, actor.accountId]),
    maybeOne<{ id: string }>("SELECT id FROM conversations WHERE booking_id = $1", [bookingId]),
    getSetting("booking.dispute_window_days"),
  ]);

  const isBuyer = perspective === "buyer";
  const isTalent = perspective === "talent";
  const canManage = isBuyer && (!booking.org_id || ["owner", "coordinator"].includes(membershipOf(actor, booking.org_id)?.role ?? ""));
  const canPay = isBuyer && (!booking.org_id || ["owner", "coordinator", "billing"].includes(membershipOf(actor, booking.org_id)?.role ?? ""));
  const sessionStarted = sessions.some((s) => s.status === "scheduled" && Date.parse(s.starts_at) <= Date.now());
  const withinDisputeWindow =
    booking.state !== "completed" || (booking.completed_at !== null && Date.now() - Date.parse(booking.completed_at) <= windowDays * 86_400_000);
  // Viewer and billing roles see the booking but not the private meeting link or the delivery notes.
  const seesPrivateDetail = isTalent || perspective === "staff" || canManage;

  return {
    id: booking.id,
    request_id: booking.request_id,
    state: booking.state,
    perspective,
    buyer_type: booking.org_id ? "partner" : "student",
    org_id: isTalent ? null : booking.org_id,
    title: String(booking.scope_snapshot.title ?? "Learning support"),
    subject: String(booking.scope_snapshot.subject ?? ""),
    scope: booking.scope_snapshot,
    policy_version: booking.policy_version,
    currency: booking.currency,
    base_minor: booking.base_minor,
    buyer_fee_minor: isTalent ? null : booking.buyer_fee_minor,
    total_minor: isTalent ? null : booking.total_minor,
    talent_fee_minor: isBuyer ? null : booking.talent_fee_minor,
    talent_net_minor: isBuyer ? null : booking.talent_net_minor,
    fee_rates: booking.fee_rates,
    talent_id: booking.talent_id,
    talent_name: names.talent_name,
    buyer_label: booking.org_id ? (names.org_name ?? "Partner organisation") : (names.buyer_name.split(" ")[0] ?? "Student"),
    learner_pseudonym: names.learner_pseudonym,
    meeting_url: seesPrivateDetail ? booking.meeting_url : null,
    delivered_at: booking.delivered_at,
    delivery_summary: seesPrivateDetail ? booking.delivery_summary : null,
    completed_at: booking.completed_at,
    cancelled_at: booking.cancelled_at,
    cancel_reason: booking.cancel_reason,
    created_at: booking.created_at,
    conversation_id: seesPrivateDetail && perspective !== "staff" ? (conversation?.id ?? null) : null,
    payment: isTalent ? (payment ? { state: payment.state, amount_minor: 0, refunded_minor: 0 } : null) : payment,
    payout: isBuyer ? null : payout,
    open_case: openCase,
    last_case: lastCase,
    sessions: sessions.map((s) => ({ ...s, proposed_by_me: s.proposed_by === actor.accountId })),
    history,
    my_review: myReview,
    can: {
      pay: canPay && booking.state === "awaiting_payment",
      proposeSession: (canManage || isTalent) && ["confirmed", "scheduled"].includes(booking.state),
      markDelivered: isTalent && ["scheduled", "in_progress"].includes(booking.state) && sessionStarted,
      confirmCompletion: canManage && booking.state === "completion_pending",
      cancel: (canManage || isTalent) && ["awaiting_payment", "confirmed", "scheduled"].includes(booking.state),
      dispute: canManage && DISPUTABLE_BOOKING_STATES.includes(booking.state) && withinDisputeWindow && !openCase,
      review: (canManage || isTalent) && booking.state === "completed" && !myReview,
    },
  };
}

/** The live booking for a request, if the actor is allowed to see it. Used to link a request to its booking. */
export async function getBookingIdForRequest(actor: Actor, requestId: string): Promise<string | null> {
  const row = await maybeOne<{ id: string; talent_id: string; buyer_id: string; org_id: string | null }>(
    "SELECT id, talent_id, buyer_id, org_id FROM bookings WHERE request_id = $1 AND state <> 'cancelled' ORDER BY created_at DESC LIMIT 1",
    [requestId],
  );
  if (!row) return null;
  try {
    perspectiveOf(actor, row);
    return row.id;
  } catch {
    return null;
  }
}

export interface BookingListItem {
  id: string;
  state: BookingState;
  title: string;
  subject: string;
  talent_name: string;
  buyer_label: string;
  learner_pseudonym: string | null;
  currency: string;
  base_minor: number;
  total_minor: number;
  talent_net_minor: number;
  next_session_at: string | null;
  created_at: string;
  open_case: boolean;
}

async function listBookingsUnscoped(
  actor: Actor,
  scope: { as: "student" } | { as: "talent" } | { as: "partner"; orgId: string },
  filter: { states?: string[] } = {},
  page?: Partial<Page>,
): Promise<BookingListItem[]> {
  requireMember(actor);
  const { limit, offset } = clampPage(page);
  let where: string;
  let id: string;
  if (scope.as === "partner") {
    assertBuyerScope(actor, { buyer_id: "", org_id: scope.orgId }, "org.bookings.view");
    where = "b.org_id = $1";
    id = scope.orgId;
  } else if (scope.as === "talent") {
    where = "b.talent_id = $1";
    id = actor.accountId;
  } else {
    where = "b.buyer_id = $1 AND b.org_id IS NULL";
    id = actor.accountId;
  }
  return q<BookingListItem>(
    `SELECT b.id, b.state, (b.scope_snapshot ->> 'title') AS title, (b.scope_snapshot ->> 'subject') AS subject, t.display_name AS talent_name,
            CASE WHEN b.org_id IS NOT NULL THEN coalesce(o.trading_name, o.legal_name) ELSE split_part(a.display_name, ' ', 1) END AS buyer_label,
            l.pseudonym AS learner_pseudonym, b.currency, b.base_minor, b.total_minor, b.talent_net_minor,
            (SELECT min(s.starts_at) FROM booking_sessions s WHERE s.booking_id = b.id AND s.status = 'scheduled' AND s.ends_at > now()) AS next_session_at,
            b.created_at,
            EXISTS (SELECT 1 FROM financial_cases c WHERE c.booking_id = b.id AND c.state IN ('open', 'investigating')) AS open_case
       FROM bookings b JOIN talent_profiles t ON t.account_id = b.talent_id JOIN accounts a ON a.id = b.buyer_id
       LEFT JOIN organisations o ON o.id = b.org_id LEFT JOIN learner_refs l ON l.id = b.learner_ref_id
      WHERE ${where} AND ($2::text[] IS NULL OR b.state = ANY($2))
      ORDER BY CASE WHEN b.state IN ('awaiting_payment', 'completion_pending', 'disputed') THEN 0
                    WHEN b.state IN ('confirmed', 'scheduled', 'in_progress') THEN 1 ELSE 2 END, b.created_at DESC
      LIMIT $3 OFFSET $4`,
    [id, filter.states ?? null, limit, offset],
  );
}

/* ───────────── Scheduling ───────────── */

async function loadForAction(bookingId: string): Promise<BookingRow> {
  const booking = await maybeOne<BookingRow>(`SELECT ${BOOKING_COLUMNS} FROM bookings b WHERE b.id = $1 FOR UPDATE OF b`, [bookingId]);
  if (!booking) throw notFound();
  return booking;
}

/** Who should hear about something the actor just did on a booking. */
async function counterparts(actor: Actor, booking: BookingRow): Promise<{ ids: string[]; link: (id: string) => string }> {
  if (actor.accountId === booking.talent_id) {
    const ids = booking.org_id
      ? (await q<{ account_id: string }>("SELECT account_id FROM memberships WHERE org_id = $1 AND status = 'active' AND role IN ('owner', 'coordinator')", [booking.org_id])).map((m) => m.account_id)
      : [booking.buyer_id];
    return { ids, link: () => (booking.org_id ? `/app/partner/${booking.org_id}/bookings/${booking.id}` : `/app/student/bookings/${booking.id}`) };
  }
  return { ids: [booking.talent_id], link: () => `/app/talent/bookings/${booking.id}` };
}

/**
 * BOOK-02: sessions are scheduled only after payment is confirmed, by mutual
 * consent, and never double-book a specialist. One party proposes a time; the
 * other accepts or declines.
 */
export async function proposeSession(actor: Actor, bookingId: string, input: ScheduleSessionInput & { replacesSessionId?: string }): Promise<{ sessionId: string }> {
  requireMember(actor);
  requireActive(actor);
  const startsAt = new Date(input.startsAt);
  if (startsAt.getTime() < Date.now() + 5 * 60_000) throw invalid("Choose a time in the future.", { startsAt: "Must be in the future" });
  const endsAt = new Date(startsAt.getTime() + input.durationMinutes * 60_000);
  return tx(async () => {
    const booking = await loadForAction(bookingId);
    perspectiveOf(actor, booking, "manage");
    if (!["confirmed", "scheduled"].includes(booking.state)) {
      throw conflict(booking.state === "awaiting_payment" ? "Sessions can be scheduled once payment is confirmed." : "This booking can no longer be scheduled.");
    }
    await advisoryLock("talent-calendar", booking.talent_id);
    const clash = await maybeOne(
      `SELECT 1 FROM booking_sessions WHERE talent_id = $1 AND status = 'scheduled' AND id IS DISTINCT FROM $4
          AND tstzrange(starts_at, ends_at) && tstzrange($2::timestamptz, $3::timestamptz)`,
      [booking.talent_id, startsAt.toISOString(), endsAt.toISOString(), input.replacesSessionId ?? null],
    );
    if (clash) throw conflict("The specialist already has a session at that time. Please choose another slot.");
    if (input.replacesSessionId) {
      const target = await maybeOne("SELECT 1 FROM booking_sessions WHERE id = $1 AND booking_id = $2 AND status = 'scheduled'", [input.replacesSessionId, bookingId]);
      if (!target) throw notFound();
    }
    await exec("UPDATE booking_sessions SET status = 'declined' WHERE booking_id = $1 AND status = 'proposed'", [bookingId]);
    const session = await one<{ id: string }>(
      `INSERT INTO booking_sessions (booking_id, talent_id, starts_at, ends_at, timezone, status, proposed_by, replaces_session_id)
       VALUES ($1, $2, $3, $4, $5, 'proposed', $6, $7) RETURNING id`,
      [bookingId, booking.talent_id, startsAt.toISOString(), endsAt.toISOString(), input.timezone, actor.accountId, input.replacesSessionId ?? null],
    );
    if (input.meetingUrl && actor.accountId === booking.talent_id) {
      await exec("UPDATE bookings SET meeting_url = $2, updated_at = now() WHERE id = $1", [bookingId, input.meetingUrl]);
    }
    const others = await counterparts(actor, booking);
    await notifyMany(others.ids, {
      category: "bookings",
      title: input.replacesSessionId ? "A new session time has been suggested" : "A session time has been suggested",
      body: "Open the booking to accept the time or suggest another.",
      link: others.link(bookingId),
      dedupeKey: `session:${session.id}:proposed`,
    });
    await audit({ actor, action: "session.proposed", objectType: "booking", objectId: bookingId, orgId: booking.org_id, metadata: { session_id: session.id, reschedule: !!input.replacesSessionId } });
    return { sessionId: session.id };
  });
}

export async function respondToSession(actor: Actor, sessionId: string, accept: boolean): Promise<void> {
  requireMember(actor);
  requireActive(actor);
  await tx(async () => {
    const found = await maybeOne<{ booking_id: string }>("SELECT booking_id FROM booking_sessions WHERE id = $1", [sessionId]);
    if (!found) throw notFound();
    const booking = await loadForAction(found.booking_id);
    perspectiveOf(actor, booking, "manage");
    const session = await one<{ id: string; status: string; proposed_by: string; starts_at: string; ends_at: string; replaces_session_id: string | null }>(
      "SELECT id, status, proposed_by, starts_at, ends_at, replaces_session_id FROM booking_sessions WHERE id = $1 FOR UPDATE",
      [sessionId],
    );
    if (session.status !== "proposed") throw conflict("This suggestion has already been answered.");
    // Mutual consent: the side that proposed cannot also accept.
    const proposerIsTalent = session.proposed_by === booking.talent_id;
    const actorIsTalent = actor.accountId === booking.talent_id;
    if (proposerIsTalent === actorIsTalent) throw forbidden("The other party needs to respond to this suggestion.");
    if (!["confirmed", "scheduled"].includes(booking.state)) throw conflict("This booking can no longer be scheduled.");

    if (!accept) {
      await exec("UPDATE booking_sessions SET status = 'declined' WHERE id = $1", [sessionId]);
    } else {
      if (Date.parse(session.starts_at) < Date.now()) throw conflict("That time has passed. Suggest a new one.");
      await advisoryLock("talent-calendar", booking.talent_id);
      const clash = await maybeOne(
        `SELECT 1 FROM booking_sessions WHERE talent_id = $1 AND status = 'scheduled' AND id IS DISTINCT FROM $4
            AND tstzrange(starts_at, ends_at) && tstzrange($2::timestamptz, $3::timestamptz)`,
        [booking.talent_id, session.starts_at, session.ends_at, session.replaces_session_id],
      );
      if (clash) throw conflict("The specialist now has another session at that time. Please agree a different slot.");
      if (session.replaces_session_id) {
        await exec("UPDATE booking_sessions SET status = 'cancelled' WHERE id = $1 AND status = 'scheduled'", [session.replaces_session_id]);
      }
      await exec("UPDATE booking_sessions SET status = 'scheduled', confirmed_by = $2, confirmed_at = now() WHERE id = $1", [sessionId, actor.accountId]);
      if (booking.state === "confirmed") {
        await exec("UPDATE bookings SET state = 'scheduled', updated_at = now() WHERE id = $1", [booking.id]);
        await recordTransition({ objectType: "booking", objectId: booking.id, from: "confirmed", to: "scheduled", actor });
      }
      await emit("booking.scheduled", { type: "booking", id: booking.id }, { booking_id: booking.id, session_id: sessionId, starts_at: session.starts_at }, { dedupeKey: `booking.scheduled:${sessionId}` });
    }
    const others = await counterparts(actor, booking);
    await notifyMany(others.ids, {
      category: "bookings",
      title: accept ? "Your session time is confirmed" : "A different session time is needed",
      body: accept ? "The session is in both your calendars' hands now. You will get a reminder beforehand." : "The suggested time did not work. Open the booking to suggest another.",
      link: others.link(booking.id),
      dedupeKey: `session:${sessionId}:${accept ? "accepted" : "declined"}`,
    });
    await audit({ actor, action: accept ? "session.accepted" : "session.declined", objectType: "booking", objectId: booking.id, orgId: booking.org_id, metadata: { session_id: sessionId } });
  });
}

export async function setMeetingLink(actor: Actor, bookingId: string, meetingUrl: string): Promise<void> {
  requireMember(actor);
  if (!/^https:\/\/[^\s]+$/i.test(meetingUrl)) throw invalid("Use a secure https:// meeting link.", { meetingUrl: "Invalid link" });
  const changed = await exec(
    "UPDATE bookings SET meeting_url = $2, updated_at = now() WHERE id = $1 AND talent_id = $3 AND state IN ('confirmed', 'scheduled', 'in_progress')",
    [bookingId, meetingUrl, actor.accountId],
  );
  if (changed === 0) throw notFound();
}

/* ───────────── Delivery and completion ───────────── */

/** TAL-03 / BOOK-03: the specialist records attendance and a learning summary. Unpaid bookings can never reach here. */
export async function markDelivered(actor: Actor, bookingId: string, input: { summary: string; attended: boolean }): Promise<void> {
  requireMember(actor);
  requireActive(actor);
  const screening = screenText("message", input.summary);
  await tx(async () => {
    const booking = await loadForAction(bookingId);
    if (booking.talent_id !== actor.accountId) throw notFound();
    if (!["scheduled", "in_progress"].includes(booking.state)) throw conflict("This booking is not ready to be marked as delivered.");
    const session = await maybeOne<{ id: string }>(
      "SELECT id FROM booking_sessions WHERE booking_id = $1 AND status = 'scheduled' AND starts_at <= now() ORDER BY starts_at DESC LIMIT 1",
      [bookingId],
    );
    if (!session) throw conflict("You can record delivery once the scheduled session has started.");
    await exec("UPDATE booking_sessions SET status = $2, note = $3 WHERE booking_id = $1 AND status = 'scheduled' AND starts_at <= now()", [
      bookingId,
      input.attended ? "attended" : "no_show",
      input.attended ? null : "Learner did not attend",
    ]);
    await exec(
      "UPDATE bookings SET state = 'completion_pending', delivered_at = now(), delivery_summary = $2, updated_at = now() WHERE id = $1",
      [bookingId, input.summary],
    );
    await recordTransition({ objectType: "booking", objectId: bookingId, from: booking.state, to: "completion_pending", actor, reason: input.attended ? "Session delivered" : "Learner did not attend" });
    if (screening.verdict !== "clear") {
      await audit({ actor, action: "booking.delivery_flagged", objectType: "booking", objectId: bookingId, metadata: { rules: screening.flags.map((f) => f.rule) } });
    }
    const others = await counterparts(actor, booking);
    await notifyMany(others.ids, {
      category: "bookings",
      title: "Please confirm your session",
      body: "Your specialist has recorded the session as delivered. Confirm it went ahead, or tell us if something was not right.",
      link: others.link(bookingId),
      dedupeKey: `booking:${bookingId}:delivered`,
    });
    await emit("booking.delivered", { type: "booking", id: bookingId }, { booking_id: bookingId });
    await audit({ actor, action: "booking.delivered", objectType: "booking", objectId: bookingId, orgId: booking.org_id, metadata: { attended: input.attended } });
  });
}

async function completeBooking(booking: BookingRow, actor: Actor, reason: string | null): Promise<void> {
  await exec("UPDATE bookings SET state = 'completed', completed_at = now(), completion_confirmed_by = $2, updated_at = now() WHERE id = $1", [
    booking.id,
    actor.accountId,
  ]);
  await recordTransition({ objectType: "booking", objectId: booking.id, from: booking.state, to: "completed", actor, reason });
  await exec("UPDATE requests SET state = 'closed', updated_at = now() WHERE id = $1 AND state = 'awarded'", [booking.request_id]);
  await recordTransition({ objectType: "request", objectId: booking.request_id, from: "awarded", to: "closed", actor: null, actorKind: "system", reason: "Booking completed" });
  // PAY-04: earnings become payable only now, and only if nothing is contested.
  await markTransferEligible(booking.id, actor);
  await notify({
    accountId: booking.talent_id,
    category: "bookings",
    title: "Your session was confirmed as complete",
    body: "Thank you. Your earnings for this booking are now being prepared for payout.",
    link: `/app/talent/bookings/${booking.id}`,
    dedupeKey: `booking:${booking.id}:completed`,
  });
  await emit("booking.completed", { type: "booking", id: booking.id }, { booking_id: booking.id, feedback_due: true });
  await audit({ actor, action: "booking.completed", objectType: "booking", objectId: booking.id, orgId: booking.org_id, reason });
}

/** BOOK-04: the buyer confirms the service was delivered. */
export async function confirmCompletion(actor: Actor, bookingId: string): Promise<void> {
  requireMember(actor);
  requireActive(actor);
  await tx(async () => {
    const booking = await loadForAction(bookingId);
    if (perspectiveOf(actor, booking, "manage") !== "buyer") throw forbidden("Only the buyer can confirm completion.");
    if (booking.state !== "completion_pending") throw conflict("This booking is not waiting for confirmation.");
    await completeBooking(booking, actor, null);
  });
}

/**
 * If the buyer neither confirms nor raises a problem inside the policy
 * window, a member of staff — never a timer — confirms completion after
 * checking the record (BOOK-04 "unresolved cases go to human review").
 */
export async function confirmCompletionByStaff(actor: Actor, bookingId: string, reason: string): Promise<void> {
  requireStaff(actor, "bookings.confirm_completion");
  await tx(async () => {
    const booking = await loadForAction(bookingId);
    if (booking.state !== "completion_pending") throw conflict("This booking is not waiting for confirmation.");
    const windowDays = await getSetting("booking.completion_window_days");
    if (!booking.delivered_at || Date.now() - Date.parse(booking.delivered_at) < windowDays * 86_400_000) {
      throw conflict(`The buyer still has time to respond. Staff can confirm ${windowDays} days after delivery was recorded.`);
    }
    await completeBooking(booking, actor, reason);
    await notify({
      accountId: booking.buyer_id,
      category: "bookings",
      title: "Your booking was marked as complete",
      body: "We did not hear back after your session, so our team reviewed and closed the booking. Contact support if something was not right.",
      link: booking.org_id ? `/app/partner/${booking.org_id}/bookings/${booking.id}` : `/app/student/bookings/${booking.id}`,
      dedupeKey: `booking:${booking.id}:completed:staff`,
    });
  });
}

export async function listCompletionReviewQueue(actor: Actor) {
  requireStaff(actor, "bookings.confirm_completion");
  const windowDays = await getSetting("booking.completion_window_days");
  return q<{ id: string; title: string; delivered_at: string; talent_name: string; buyer_type: string; delivery_summary: string | null }>(
    `SELECT b.id, (b.scope_snapshot ->> 'title') AS title, b.delivered_at, t.display_name AS talent_name,
            CASE WHEN b.org_id IS NULL THEN 'student' ELSE 'partner' END AS buyer_type, b.delivery_summary
       FROM bookings b JOIN talent_profiles t ON t.account_id = b.talent_id
      WHERE b.state = 'completion_pending' AND b.delivered_at < now() - make_interval(days => $1)
      ORDER BY b.delivered_at`,
    [windowDays],
  );
}

/* ───────────── Cancellation and disputes ───────────── */

/**
 * BOOK-05. Before payment a booking simply cancels and the request reopens.
 * After payment, cancelling opens a refund case with the amount the published
 * policy recommends; a finance decision moves the money. Payout is blocked
 * for as long as the case is open.
 */
export async function cancelBooking(actor: Actor, bookingId: string, reason: string): Promise<{ refundCaseId: string | null }> {
  requireMember(actor);
  requireActive(actor);
  return tx(async () => {
    const booking = await loadForAction(bookingId);
    const perspective = perspectiveOf(actor, booking, "manage");

    if (booking.state === "awaiting_payment") {
      const pending = await maybeOne<{ id: string }>("SELECT id FROM payment_attempts WHERE booking_id = $1 AND state = 'pending' FOR UPDATE", [bookingId]);
      if (pending) {
        await exec("UPDATE payment_attempts SET state = 'cancelled', failure_reason = 'Booking cancelled before payment', updated_at = now() WHERE id = $1", [pending.id]);
        await recordTransition({ objectType: "payment", objectId: pending.id, from: "pending", to: "cancelled", actor });
      }
      await releaseUnpaidBooking(booking, actor, reason);
      const others = await counterparts(actor, booking);
      await notifyMany(others.ids, {
        category: "bookings",
        title: "A booking was cancelled before payment",
        body: "Nothing was charged. The request is open again if it has not expired.",
        link: others.link(bookingId),
        dedupeKey: `booking:${bookingId}:cancelled`,
      });
      return { refundCaseId: null };
    }

    if (!["confirmed", "scheduled"].includes(booking.state)) {
      throw conflict("This booking can no longer be cancelled here. If something went wrong, raise a problem from the booking page or contact support.");
    }
    const attempt = await maybeOne<{ amount_minor: number; refunded_minor: number }>(
      "SELECT amount_minor, refunded_minor FROM payment_attempts WHERE booking_id = $1 AND state IN ('captured', 'partially_refunded')",
      [bookingId],
    );
    const refundable = attempt ? attempt.amount_minor - attempt.refunded_minor : 0;
    const noticeHours = await getSetting("booking.full_refund_notice_hours");
    const lateBps = await getSetting("booking.late_cancel_refund_bps");
    const nextSession = await maybeOne<{ starts_at: string }>(
      "SELECT starts_at FROM booking_sessions WHERE booking_id = $1 AND status = 'scheduled' AND starts_at > now() ORDER BY starts_at LIMIT 1",
      [bookingId],
    );
    const late = perspective === "buyer" && nextSession !== null && Date.parse(nextSession.starts_at) - Date.now() < noticeHours * 3_600_000;
    // A specialist cancelling, or a buyer cancelling with notice, is recommended a full refund.
    const recommended = late ? Math.floor((refundable * lateBps) / 10_000) : refundable;

    const created = await one<{ id: string }>(
      `INSERT INTO financial_cases (booking_id, kind, state, category, detail, opened_by, requested_minor, policy_version)
       VALUES ($1, 'refund', 'open', $2, $3, $4, $5, $6) RETURNING id`,
      [
        bookingId,
        perspective === "talent" ? "cancelled_by_talent" : late ? "late_cancellation" : "cancelled_by_buyer",
        reason,
        actor.accountId,
        recommended > 0 ? recommended : null,
        CURRENT_POLICY_VERSIONS.terms,
      ],
    );
    await exec("UPDATE bookings SET state = 'disputed', state_before_dispute = $2, updated_at = now() WHERE id = $1", [bookingId, booking.state]);
    await recordTransition({ objectType: "booking", objectId: bookingId, from: booking.state, to: "disputed", actor, reason: `Cancellation requested: ${reason}` });
    await exec("UPDATE booking_sessions SET status = 'cancelled' WHERE booking_id = $1 AND status IN ('scheduled', 'proposed')", [bookingId]);
    await emit("case.opened", { type: "financial_case", id: created.id }, { case_id: created.id, kind: "refund", severity: "normal" });
    const others = await counterparts(actor, booking);
    await notifyMany(others.ids, {
      category: "bookings",
      title: "A booking cancellation was requested",
      body: "Our team will review the refund under the cancellation policy and confirm the outcome.",
      link: others.link(bookingId),
      dedupeKey: `booking:${bookingId}:cancel-requested`,
    });
    await audit({ actor, action: "booking.cancellation_requested", objectType: "booking", objectId: bookingId, orgId: booking.org_id, reason, metadata: { case_id: created.id, late, recommended_minor: recommended } });
    return { refundCaseId: created.id };
  });
}

/** Cancels an unpaid booking and puts its proposal and request back the way they were. */
async function releaseUnpaidBooking(booking: BookingRow, actor: Actor | null, reason: string): Promise<void> {
  await exec("UPDATE bookings SET state = 'cancelled', cancelled_at = now(), cancel_reason = $2, updated_at = now() WHERE id = $1", [booking.id, reason]);
  await recordTransition({ objectType: "booking", objectId: booking.id, from: "awaiting_payment", to: "cancelled", actor, actorKind: actor ? undefined : "system", reason });
  const proposal = await one<{ expired: boolean }>("SELECT (expires_at <= now()) AS expired FROM proposals WHERE id = $1 FOR UPDATE", [booking.proposal_id]);
  const proposalNext = proposal.expired ? "declined" : "submitted";
  await exec("UPDATE proposals SET state = $2, updated_at = now() WHERE id = $1 AND state = 'selected'", [booking.proposal_id, proposalNext]);
  await recordTransition({ objectType: "proposal", objectId: booking.proposal_id, from: "selected", to: proposalNext, actor: null, actorKind: "system", reason: "Booking cancelled before payment" });
  const request = await one<{ expired: boolean }>("SELECT (expires_at IS NOT NULL AND expires_at <= now()) AS expired FROM requests WHERE id = $1 FOR UPDATE", [booking.request_id]);
  const requestNext = request.expired ? "closed" : "open";
  await exec("UPDATE requests SET state = $2, updated_at = now() WHERE id = $1 AND state = 'awarded'", [booking.request_id, requestNext]);
  await recordTransition({ objectType: "request", objectId: booking.request_id, from: "awarded", to: requestNext, actor: null, actorKind: "system", reason: "Booking cancelled before payment" });
  await emit("booking.cancelled", { type: "booking", id: booking.id }, { booking_id: booking.id, had_payment: false });
  await audit({ actor, actorKind: actor ? undefined : "system", action: "booking.cancelled", objectType: "booking", objectId: booking.id, orgId: booking.org_id, reason });
}

/** BOOK-04 / PAY-06: the buyer raises a problem. The booking freezes and so does the payout. */
export async function openDispute(actor: Actor, bookingId: string, input: DisputeInput): Promise<{ caseId: string }> {
  requireMember(actor);
  requireActive(actor);
  return tx(async () => {
    const booking = await loadForAction(bookingId);
    if (perspectiveOf(actor, booking, "manage") !== "buyer") {
      throw forbidden("Specialists raise concerns through support, so both sides are heard by the same team.");
    }
    if (!DISPUTABLE_BOOKING_STATES.includes(booking.state)) throw conflict("A problem cannot be raised on this booking in its current state.");
    if (booking.state === "completed") {
      const windowDays = await getSetting("booking.dispute_window_days");
      if (!booking.completed_at || Date.now() - Date.parse(booking.completed_at) > windowDays * 86_400_000) {
        throw conflict(`Problems can be raised up to ${windowDays} days after completion. Please contact support instead.`);
      }
    }
    let created: { id: string };
    try {
      created = await one<{ id: string }>(
        `INSERT INTO financial_cases (booking_id, kind, state, category, detail, opened_by, policy_version)
         VALUES ($1, 'dispute', 'open', $2, $3, $4, $5) RETURNING id`,
        [bookingId, input.category, input.detail, actor.accountId, CURRENT_POLICY_VERSIONS.terms],
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("There is already an open case on this booking.");
      throw error;
    }
    await exec("UPDATE bookings SET state = 'disputed', state_before_dispute = $2, updated_at = now() WHERE id = $1", [bookingId, booking.state]);
    await recordTransition({ objectType: "booking", objectId: bookingId, from: booking.state, to: "disputed", actor, reason: `Problem raised: ${input.category}` });
    // An eligible payout is held immediately. One already with the provider cannot be recalled here; the open
    // case still blocks any further release, and a refund after payout raises a recovery exception.
    const transfer = await maybeOne<{ id: string; state: string }>("SELECT id, state FROM transfers WHERE booking_id = $1 FOR UPDATE", [bookingId]);
    if (transfer && ["eligible", "failed"].includes(transfer.state)) {
      await exec("UPDATE transfers SET state = 'held', hold_reason = 'Booking under review', updated_at = now() WHERE id = $1", [transfer.id]);
      await recordTransition({ objectType: "transfer", objectId: transfer.id, from: transfer.state, to: "held", actor: null, actorKind: "system", reason: "Booking under review" });
    }
    const urgent = input.category === "conduct" || input.category === "integrity";
    await emit("dispute.opened", { type: "financial_case", id: created.id }, { case_id: created.id, booking_id: bookingId, severity: urgent ? "urgent" : "normal" });
    await emit("case.opened", { type: "financial_case", id: created.id }, { case_id: created.id, kind: "dispute", severity: urgent ? "urgent" : "normal" }, { dedupeKey: `case.opened:${created.id}` });
    await notify({
      accountId: booking.talent_id,
      category: "bookings",
      title: "A problem was raised on one of your bookings",
      body: "Our team will review it and may contact you. Your payout for this booking is paused meanwhile.",
      link: `/app/talent/bookings/${bookingId}`,
      dedupeKey: `case:${created.id}:opened`,
    });
    await audit({ actor, action: "dispute.opened", objectType: "financial_case", objectId: created.id, orgId: booking.org_id, metadata: { booking_id: bookingId, category: input.category } });
    return { caseId: created.id };
  });
}

/* ───────────── Reviews ───────────── */

/** REV-01: only participants of a completed, paid booking can review, once each. */
export async function submitReview(actor: Actor, bookingId: string, input: ReviewInput): Promise<{ id: string }> {
  requireMember(actor);
  requireActive(actor);
  const screening = screenText("review", input.body);
  if (screening.verdict === "likely_prohibited") {
    throw invalid("Reviews cannot promise or describe grades or prohibited services. Please describe the teaching you received.", { body: "Please revise" });
  }
  return tx(async () => {
    const booking = await loadForAction(bookingId);
    const perspective = perspectiveOf(actor, booking, "manage");
    if (booking.state !== "completed") throw conflict("You can leave a review once the booking is completed.");
    const direction = perspective === "talent" ? "talent_to_buyer" : "buyer_to_talent";
    const subjectId = perspective === "talent" ? booking.buyer_id : booking.talent_id;
    let review: { id: string };
    try {
      review = await one<{ id: string }>(
        "INSERT INTO reviews (booking_id, author_id, subject_id, direction, rating, body) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
        [bookingId, actor.accountId, subjectId, direction, input.rating, input.body ?? null],
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw conflict("You have already reviewed this booking.");
      throw error;
    }
    if (direction === "buyer_to_talent") {
      await notify({
        accountId: booking.talent_id,
        category: "bookings",
        title: "You received a new review",
        body: "A buyer left feedback on a completed booking.",
        link: "/app/talent/reviews",
        dedupeKey: `review:${review.id}`,
      });
    }
    await emit("review.submitted", { type: "review", id: review.id }, { review_id: review.id, booking_id: bookingId, rating: input.rating });
    return review;
  });
}

export interface ReviewView {
  id: string;
  booking_id: string;
  rating: number;
  body: string | null;
  created_at: string;
  booking_title: string;
  author_label: string;
  direction: string;
}

/** Reviews about the actor. Feedback from specialists about buyers is private to that buyer. */
export async function listReviewsAboutMe(actor: Actor, direction: "buyer_to_talent" | "talent_to_buyer"): Promise<ReviewView[]> {
  return q<ReviewView>(
    `SELECT r.id, r.booking_id, r.rating, r.body, r.created_at, (b.scope_snapshot ->> 'title') AS booking_title, r.direction,
            CASE WHEN r.direction = 'talent_to_buyer' THEN t.display_name
                 WHEN b.org_id IS NOT NULL THEN 'Partner organisation' ELSE split_part(a.display_name, ' ', 1) END AS author_label
       FROM reviews r JOIN bookings b ON b.id = r.booking_id JOIN accounts a ON a.id = r.author_id
       JOIN talent_profiles t ON t.account_id = b.talent_id
      WHERE r.subject_id = $1 AND r.direction = $2 AND r.status = 'published'
      ORDER BY r.created_at DESC LIMIT 100`,
    [actor.accountId, direction],
  );
}

/* ───────────── Worker jobs ───────────── */

/** Abandoned checkouts: an unpaid booking is released after 48 hours, unless the provider is still processing a payment. */
export async function releaseAbandonedBookings(): Promise<number> {
  const stale = await q<{ id: string }>(
    `SELECT b.id FROM bookings b
      WHERE b.state = 'awaiting_payment' AND b.created_at < now() - interval '48 hours'
        AND NOT EXISTS (SELECT 1 FROM payment_attempts p WHERE p.booking_id = b.id AND p.state = 'pending' AND p.created_at > now() - interval '2 hours')`,
  );
  let released = 0;
  for (const row of stale) {
    await tx(async () => {
      const booking = await loadForAction(row.id);
      if (booking.state !== "awaiting_payment") return;
      const pending = await q<{ id: string }>(
        "UPDATE payment_attempts SET state = 'cancelled', failure_reason = 'Checkout abandoned', updated_at = now() WHERE booking_id = $1 AND state = 'pending' RETURNING id",
        [booking.id],
      );
      for (const attempt of pending) {
        await recordTransition({ objectType: "payment", objectId: attempt.id, from: "pending", to: "cancelled", actor: null, actorKind: "system", reason: "Checkout abandoned" });
      }
      await releaseUnpaidBooking(booking, null, "Payment was not completed within 48 hours");
      await notify({
        accountId: booking.buyer_id,
        category: "bookings",
        title: "Your booking was released",
        body: "Payment was not completed, so the booking was cancelled. Your request is open again if it has not expired.",
        link: booking.org_id ? `/app/partner/${booking.org_id}/requests/${booking.request_id}` : `/app/student/requests/${booking.request_id}`,
        dedupeKey: `booking:${booking.id}:abandoned`,
      });
      released += 1;
    });
  }
  return released;
}

/** Moves bookings whose session has started to in-progress, and emits reminders 24 hours ahead. */
export async function advanceSessions(): Promise<{ started: number; reminders: number }> {
  return tx(async () => {
    const started = await q<{ id: string }>(
      `UPDATE bookings b SET state = 'in_progress', updated_at = now()
        WHERE b.state = 'scheduled'
          AND EXISTS (SELECT 1 FROM booking_sessions s WHERE s.booking_id = b.id AND s.status = 'scheduled' AND s.starts_at <= now())
        RETURNING b.id`,
    );
    for (const row of started) {
      await recordTransition({ objectType: "booking", objectId: row.id, from: "scheduled", to: "in_progress", actor: null, actorKind: "system", reason: "Session start time reached" });
    }
    const due = await q<{ id: string; booking_id: string; starts_at: string; talent_id: string; buyer_id: string; org_id: string | null }>(
      `UPDATE booking_sessions s SET reminder_sent_at = now()
         FROM bookings b
        WHERE b.id = s.booking_id AND s.status = 'scheduled' AND s.reminder_sent_at IS NULL
          AND s.starts_at > now() AND s.starts_at <= now() + interval '24 hours' AND b.state = 'scheduled'
        RETURNING s.id, s.booking_id, s.starts_at, b.talent_id, b.buyer_id, b.org_id`,
    );
    for (const session of due) {
      await emit("session.reminder_due", { type: "booking", id: session.booking_id }, { booking_id: session.booking_id, session_id: session.id, starts_at: session.starts_at }, { dedupeKey: `session.reminder:${session.id}` });
      await notify({
        accountId: session.talent_id,
        category: "bookings",
        title: "You have a session in the next 24 hours",
        body: "Open the booking for the time and meeting link.",
        link: `/app/talent/bookings/${session.booking_id}`,
        dedupeKey: `session:${session.id}:reminder:talent`,
      });
      await notify({
        accountId: session.buyer_id,
        category: "bookings",
        title: "You have a session in the next 24 hours",
        body: "Open the booking for the time and meeting link.",
        link: session.org_id ? `/app/partner/${session.org_id}/bookings/${session.booking_id}` : `/app/student/bookings/${session.booking_id}`,
        dedupeKey: `session:${session.id}:reminder:buyer`,
      });
    }
    return { started: started.length, reminders: due.length };
  });
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listBookings(...args: Parameters<typeof listBookingsUnscoped>): ReturnType<typeof listBookingsUnscoped> {
  const orgId = args[1].as === "partner" ? args[1].orgId : undefined;
  return (orgId ? withOrgScope(orgId, () => listBookingsUnscoped(...args)) : listBookingsUnscoped(...args)) as ReturnType<typeof listBookingsUnscoped>;
}
