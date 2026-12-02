/**
 * Server-controlled lifecycle state machines (PRD-001 §03, TAD-001 §05).
 *
 * These tables are the single definition of which transitions exist. The
 * server additionally checks *who* may perform each one and enforces them with
 * compare-and-set updates inside transactions; a database trigger rejects any
 * transition that is not listed here (see migration 0006).
 */

export const REQUEST_STATES = [
  "draft",
  "submitted",
  "in_review",
  "clarification",
  "open",
  "rejected",
  "awarded",
  "closed",
  "expired",
  "cancelled",
] as const;
export type RequestState = (typeof REQUEST_STATES)[number];

export const PROPOSAL_STATES = [
  "draft",
  "submitted",
  "withdrawn",
  "declined",
  "expired",
  "selected",
  "rejected",
] as const;
export type ProposalState = (typeof PROPOSAL_STATES)[number];

export const PROPOSAL_MODERATION_STATES = ["pending", "approved", "rejected"] as const;
export type ProposalModerationState = (typeof PROPOSAL_MODERATION_STATES)[number];

export const BOOKING_STATES = [
  "awaiting_payment",
  "confirmed",
  "scheduled",
  "in_progress",
  "completion_pending",
  "completed",
  "cancelled",
  "disputed",
] as const;
export type BookingState = (typeof BOOKING_STATES)[number];

export const PAYMENT_STATES = [
  "pending",
  "captured",
  "failed",
  "cancelled",
  "partially_refunded",
  "refunded",
  "chargeback",
] as const;
export type PaymentState = (typeof PAYMENT_STATES)[number];

export const TRANSFER_STATES = ["not_eligible", "eligible", "held", "pending", "paid", "failed", "reversed", "cancelled"] as const;
export type TransferState = (typeof TRANSFER_STATES)[number];

export const VERIFICATION_STATES = ["draft", "pending", "clarification", "approved", "rejected", "suspended"] as const;
export type VerificationState = (typeof VERIFICATION_STATES)[number];

export const ORGANISATION_STATES = ["pending", "clarification", "approved", "rejected", "suspended"] as const;
export type OrganisationState = (typeof ORGANISATION_STATES)[number];

type TransitionMap<S extends string> = Readonly<Record<S, readonly S[]>>;

export const REQUEST_TRANSITIONS: TransitionMap<RequestState> = {
  draft: ["submitted", "cancelled"],
  submitted: ["in_review", "open", "clarification", "rejected", "cancelled"],
  in_review: ["open", "clarification", "rejected", "cancelled"],
  // A material edit after clarification returns the request to review.
  clarification: ["submitted", "cancelled", "rejected"],
  // A material edit of an open request also returns it to review.
  open: ["awarded", "expired", "cancelled", "submitted", "closed"],
  rejected: [],
  // If the awaiting-payment booking is cancelled the request can be reopened.
  awarded: ["closed", "open", "cancelled"],
  closed: [],
  expired: [],
  cancelled: [],
};

export const PROPOSAL_TRANSITIONS: TransitionMap<ProposalState> = {
  draft: ["submitted", "withdrawn"],
  submitted: ["selected", "withdrawn", "declined", "expired", "rejected"],
  withdrawn: [],
  declined: [],
  expired: [],
  // A selected proposal returns to submitted only if its unpaid booking is cancelled.
  selected: ["submitted", "declined"],
  rejected: [],
};

export const BOOKING_TRANSITIONS: TransitionMap<BookingState> = {
  awaiting_payment: ["confirmed", "cancelled"],
  confirmed: ["scheduled", "cancelled", "disputed"],
  scheduled: ["in_progress", "completion_pending", "confirmed", "cancelled", "disputed"],
  in_progress: ["completion_pending", "disputed"],
  completion_pending: ["completed", "disputed"],
  completed: ["disputed"],
  cancelled: [],
  // A case resolves to completed (released / part-refunded), cancelled (fully refunded) or, if the
  // request is declined, back to the state the booking was in before the case was opened.
  disputed: ["completed", "cancelled", "completion_pending", "confirmed", "scheduled", "in_progress"],
};

export const PAYMENT_TRANSITIONS: TransitionMap<PaymentState> = {
  pending: ["captured", "failed", "cancelled"],
  captured: ["partially_refunded", "refunded", "chargeback"],
  failed: [],
  cancelled: [],
  partially_refunded: ["refunded", "chargeback"],
  refunded: [],
  chargeback: [],
};

export const TRANSFER_TRANSITIONS: TransitionMap<TransferState> = {
  not_eligible: ["eligible", "held", "cancelled"],
  eligible: ["pending", "held", "cancelled"],
  held: ["eligible", "cancelled"],
  pending: ["paid", "failed"],
  paid: ["reversed"],
  failed: ["eligible", "held", "cancelled"],
  reversed: [],
  cancelled: [],
};

export function canTransition<S extends string>(map: TransitionMap<S>, from: S, to: S): boolean {
  return (map[from] ?? []).includes(to);
}

/** States in which a booking still occupies its request (blocks a second booking). */
export const ACTIVE_BOOKING_STATES: readonly BookingState[] = BOOKING_STATES.filter((s) => s !== "cancelled");

/** States in which the buyer may open a dispute. */
export const DISPUTABLE_BOOKING_STATES: readonly BookingState[] = [
  "confirmed",
  "scheduled",
  "in_progress",
  "completion_pending",
  "completed",
];

/** Plain-language labels. Interfaces always show state, next action and who is responsible (UX-001 §03). */
export const REQUEST_STATE_LABEL: Record<RequestState, string> = {
  draft: "Draft",
  submitted: "Submitted for review",
  in_review: "In review",
  clarification: "Needs clarification",
  open: "Open for proposals",
  rejected: "Not approved",
  awarded: "Expert selected",
  closed: "Closed",
  expired: "Expired",
  cancelled: "Cancelled",
};

export const PROPOSAL_STATE_LABEL: Record<ProposalState, string> = {
  draft: "Draft",
  submitted: "Submitted",
  withdrawn: "Withdrawn",
  declined: "Not selected",
  expired: "Expired",
  selected: "Selected",
  rejected: "Not approved",
};

export const BOOKING_STATE_LABEL: Record<BookingState, string> = {
  awaiting_payment: "Awaiting payment",
  confirmed: "Confirmed",
  scheduled: "Scheduled",
  in_progress: "In progress",
  completion_pending: "Awaiting your confirmation",
  completed: "Completed",
  cancelled: "Cancelled",
  disputed: "Under review",
};

export const TRANSFER_STATE_LABEL: Record<TransferState, string> = {
  not_eligible: "Not yet eligible",
  eligible: "Eligible for payout",
  held: "On hold",
  pending: "Payout in progress",
  paid: "Paid",
  failed: "Payout failed",
  reversed: "Reversed",
  cancelled: "Cancelled",
};

export type StatusTone = "neutral" | "info" | "positive" | "warning" | "danger";

export function bookingTone(state: BookingState): StatusTone {
  switch (state) {
    case "completed":
      return "positive";
    case "awaiting_payment":
    case "completion_pending":
      return "warning";
    case "disputed":
      return "danger";
    case "cancelled":
      return "neutral";
    default:
      return "info";
  }
}

export function requestTone(state: RequestState): StatusTone {
  switch (state) {
    case "open":
    case "awarded":
      return "positive";
    case "clarification":
      return "warning";
    case "rejected":
      return "danger";
    case "draft":
    case "closed":
    case "expired":
    case "cancelled":
      return "neutral";
    default:
      return "info";
  }
}
