/**
 * Domain event contracts for the transactional outbox and the n8n automation
 * layer (TAD-001 §07, AUTO-01).
 *
 * Rules for payloads:
 *  - identifiers and aggregate facts only; never message bodies, file
 *    contents, learner identifiers, evidence or raw request text;
 *  - a consumer that needs more must call the scoped automation API;
 *  - automation consumes events, it never mutates money, permissions or
 *    moderation outcomes.
 */

export const EVENT_SCHEMA_VERSION = 1;

export interface EventEnvelope<T extends DomainEventType = DomainEventType> {
  event_id: string;
  schema_version: number;
  event_type: T;
  aggregate_type: string;
  aggregate_id: string;
  occurred_at: string;
  correlation_id: string | null;
  payload: DomainEventPayloads[T];
}

export interface DomainEventPayloads {
  "account.registered": { account_id: string; role_intent: "student" | "talent" | "partner"; marketing_consent: boolean };
  "account.email_verified": { account_id: string };
  "talent.application_submitted": { account_id: string; case_id: string };
  "talent.approved": { account_id: string; case_id: string };
  "talent.rejected": { account_id: string; case_id: string };
  "partner.application_submitted": { org_id: string; case_id: string; country: string };
  "partner.approved": { org_id: string; case_id: string };
  "partner.rejected": { org_id: string; case_id: string };
  "request.submitted": { request_id: string; buyer_type: "student" | "partner"; subject: string; screening: string };
  "request.approved": { request_id: string; subject: string; category: string; buyer_type: "student" | "partner"; direct: boolean };
  "request.clarification_needed": { request_id: string };
  "request.rejected": { request_id: string };
  "proposal.submitted": { proposal_id: string; request_id: string };
  "proposal.approved": { proposal_id: string; request_id: string };
  "proposal.selected": { proposal_id: string; request_id: string; booking_id: string };
  "booking.confirmed": { booking_id: string; buyer_type: "student" | "partner"; total_minor: number; currency: string };
  "booking.scheduled": { booking_id: string; session_id: string; starts_at: string };
  "session.reminder_due": { booking_id: string; session_id: string; starts_at: string };
  "booking.delivered": { booking_id: string };
  "booking.completed": { booking_id: string; feedback_due: boolean };
  "booking.cancelled": { booking_id: string; had_payment: boolean };
  "dispute.opened": { case_id: string; booking_id: string; severity: "normal" | "urgent" };
  "dispute.resolved": { case_id: string; booking_id: string; outcome: string };
  "payment.captured": { booking_id: string; payment_id: string; amount_minor: number; currency: string };
  "payment.failed": { booking_id: string; payment_id: string };
  "payment.refunded": { booking_id: string; refund_id: string; amount_minor: number; currency: string };
  "payment.exception": { exception_id: string; kind: string; booking_id: string | null };
  "payout.paid": { transfer_id: string; booking_id: string; amount_minor: number; currency: string };
  "payout.failed": { transfer_id: string; booking_id: string };
  "case.opened": { case_id: string; kind: string; severity: string };
  "community.report_filed": { case_id: string; object_type: string; severity: string };
  "support.ticket_opened": { ticket_id: string; category: string; priority: string };
  "review.submitted": { review_id: string; booking_id: string; rating: number };
  "weekly.metrics_ready": { week_start: string };
}

export type DomainEventType = keyof DomainEventPayloads;

export const DOMAIN_EVENT_TYPES = [
  "account.registered",
  "account.email_verified",
  "talent.application_submitted",
  "talent.approved",
  "talent.rejected",
  "partner.application_submitted",
  "partner.approved",
  "partner.rejected",
  "request.submitted",
  "request.approved",
  "request.clarification_needed",
  "request.rejected",
  "proposal.submitted",
  "proposal.approved",
  "proposal.selected",
  "booking.confirmed",
  "booking.scheduled",
  "session.reminder_due",
  "booking.delivered",
  "booking.completed",
  "booking.cancelled",
  "dispute.opened",
  "dispute.resolved",
  "payment.captured",
  "payment.failed",
  "payment.refunded",
  "payment.exception",
  "payout.paid",
  "payout.failed",
  "case.opened",
  "community.report_filed",
  "support.ticket_opened",
  "review.submitted",
  "weekly.metrics_ready",
] as const satisfies readonly DomainEventType[];

/** Header names used when delivering signed events to the automation endpoint. */
export const AUTOMATION_SIGNATURE_HEADER = "x-afterclass-signature";
export const AUTOMATION_EVENT_ID_HEADER = "x-afterclass-event-id";
export const AUTOMATION_TIMESTAMP_HEADER = "x-afterclass-timestamp";
