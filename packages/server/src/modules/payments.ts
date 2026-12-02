/**
 * Payments, ledger, refunds, disputes and payouts (PAY-01…07).
 *
 * Ground rules:
 *  - a booking is only ever confirmed by a verified provider webhook, never by the browser;
 *  - every provider operation has an idempotency key and every ledger posting a unique
 *    external key, so retries and replayed webhooks cannot double-charge, double-book,
 *    double-refund or double-pay;
 *  - the ledger is append-only and balanced; corrections are compensating entries;
 *  - a payout cannot be released on an unfinished or contested booking (checked here
 *    and again by a database trigger);
 *  - people decide refunds, disputes and (by default) payout release. Nothing here is
 *    decided by automation or AI.
 */
import {
  AppError,
  CURRENT_POLICY_VERSIONS,
  allocateRefund,
  calculateFees,
  conflict,
  forbidden,
  formatBps,
  invalid,
  notFound,
  type DisputeResolutionInput,
  type FeeRates,
} from "@afterclass/core";
import { loadConfig } from "../config";
import { requireMember, requireStaff, requireVerified, type Actor } from "../context";
import { afterCommit, exec, isUniqueViolation, maybeOne, one, q, tx, withOrgScope } from "../db";
import { notify, notifyMany } from "../notify";
import { audit, clampPage, emit, getSetting, recordTransition, type Page, rateLimit, rateLimitExceeded } from "../platform";
import {
  markSimulatedEventDelivered,
  simulatedProvider,
  takeUndeliveredSimulatedEvents,
} from "../providers/simulated";
import type { PaymentProvider, ProviderEvent } from "../providers/types";
import { assertBuyerScope } from "./requests";

export function paymentProvider(): PaymentProvider {
  // Only the simulated provider exists until a real one is approved (config refuses anything else).
  return simulatedProvider;
}

/* ───────────── Ledger ───────────── */

type LedgerAccount = "psp_clearing" | "talent_payable" | "platform_fees" | "talent_recovery" | "chargeback_loss" | "processing_fees" | "tax_collected";

interface JournalLine {
  account: LedgerAccount;
  debit?: number;
  credit?: number;
}

/**
 * Posts one balanced entry. Returns false if an entry with this external key
 * already exists (the operation was already recorded). The balance itself is
 * verified by a deferred constraint trigger at commit.
 */
export async function postJournal(entry: {
  externalKey: string;
  bookingId: string | null;
  kind: "capture" | "refund" | "transfer" | "transfer_reversal" | "processing_fee" | "chargeback" | "adjustment";
  currency: string;
  memo: string;
  lines: JournalLine[];
}): Promise<boolean> {
  const lines = entry.lines.filter((l) => (l.debit ?? 0) > 0 || (l.credit ?? 0) > 0);
  const debit = lines.reduce((sum, l) => sum + (l.debit ?? 0), 0);
  const credit = lines.reduce((sum, l) => sum + (l.credit ?? 0), 0);
  if (debit !== credit || debit === 0) {
    throw new Error(`Refusing to post unbalanced journal entry ${entry.externalKey}: debit ${debit}, credit ${credit}`);
  }
  // The entry and its lines must commit together: the balance trigger runs at commit.
  return tx(async () => {
    const row = await maybeOne<{ id: string }>(
      `INSERT INTO journal_entries (booking_id, external_key, currency, kind, memo)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (external_key) DO NOTHING RETURNING id`,
      [entry.bookingId, entry.externalKey, entry.currency, entry.kind, entry.memo],
    );
    if (!row) return false;
    let lineNo = 0;
    for (const line of lines) {
      lineNo += 1;
      await exec("INSERT INTO journal_lines (entry_id, line_no, account_code, debit_minor, credit_minor) VALUES ($1, $2, $3, $4, $5)", [
        row.id,
        lineNo,
        line.account,
        line.debit ?? 0,
        line.credit ?? 0,
      ]);
    }
    return true;
  });
}

async function raiseException(
  kind: string,
  input: { bookingId?: string | null; reference?: string | null; detail?: Record<string, unknown>; dedupeKey?: string },
): Promise<void> {
  const row = await maybeOne<{ id: string }>(
    `INSERT INTO finance_exceptions (kind, booking_id, reference, detail, dedupe_key)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (dedupe_key) DO NOTHING RETURNING id`,
    [kind, input.bookingId ?? null, input.reference ?? null, JSON.stringify(input.detail ?? {}), input.dedupeKey ?? null],
  );
  if (row) {
    // PAY-07: finance is alerted; the alert is read-only for automation.
    await emit("payment.exception", { type: "finance_exception", id: row.id }, { exception_id: row.id, kind, booking_id: input.bookingId ?? null });
  }
}

/* ───────────── Invoices ───────────── */

interface InvoiceLine {
  description: string;
  amount_minor: number;
}

const INVOICE_PREFIX: Record<string, string> = { buyer_receipt: "R", org_invoice: "INV", talent_statement: "ST", credit_note: "CN" };

async function issueInvoice(input: {
  kind: "buyer_receipt" | "org_invoice" | "talent_statement" | "credit_note";
  bookingId: string;
  accountId?: string | null;
  orgId?: string | null;
  currency: string;
  lines: InvoiceLine[];
  taxMinor?: number;
  billedTo: Record<string, unknown>;
  sourceKey: string;
  relatedInvoiceId?: string | null;
}): Promise<string | null> {
  const subtotal = input.lines.reduce((sum, l) => sum + l.amount_minor, 0);
  const tax = input.taxMinor ?? 0;
  const row = await maybeOne<{ id: string }>(
    `INSERT INTO invoices (number, kind, booking_id, account_id, org_id, related_invoice_id, currency, lines, subtotal_minor, tax_minor,
                           total_minor, billed_to, source_key)
     VALUES ($1 || '-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('invoice_number_seq')::text, 6, '0'),
             $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     ON CONFLICT (source_key) DO NOTHING RETURNING id`,
    [
      INVOICE_PREFIX[input.kind],
      input.kind,
      input.bookingId,
      input.orgId ? null : (input.accountId ?? null),
      input.orgId ?? null,
      input.relatedInvoiceId ?? null,
      input.currency,
      JSON.stringify(input.lines),
      subtotal,
      tax,
      subtotal + tax,
      JSON.stringify(input.billedTo),
      input.sourceKey,
    ],
  );
  return row?.id ?? null;
}

/* ───────────── Checkout ───────────── */

interface BookingMoneyRow {
  id: string;
  request_id: string;
  proposal_id: string;
  talent_id: string;
  buyer_id: string;
  org_id: string | null;
  state: string;
  state_before_dispute: string | null;
  currency: string;
  base_minor: number;
  buyer_fee_minor: number;
  talent_fee_minor: number;
  tax_minor: number;
  total_minor: number;
  talent_net_minor: number;
  fee_rates: Required<FeeRates>;
  delivered_at: string | null;
  completed_at: string | null;
  title: string;
}

const BOOKING_MONEY_SELECT = `SELECT b.id, b.request_id, b.proposal_id, b.talent_id, b.buyer_id, b.org_id, b.state, b.state_before_dispute,
    b.currency, b.base_minor, b.buyer_fee_minor, b.talent_fee_minor, b.tax_minor, b.total_minor, b.talent_net_minor, b.fee_rates,
    b.delivered_at, b.completed_at, (b.scope_snapshot ->> 'title') AS title
  FROM bookings b`;

async function lockBooking(bookingId: string): Promise<BookingMoneyRow | null> {
  return maybeOne<BookingMoneyRow>(`${BOOKING_MONEY_SELECT} WHERE b.id = $1 FOR UPDATE OF b`, [bookingId]);
}

export interface CheckoutStart {
  checkoutUrl: string;
  attemptId: string;
  simulated: boolean;
  totalMinor: number;
  currency: string;
}

/**
 * Creates — or returns the still-open — provider checkout session for a
 * booking. Amounts come from the booking's frozen fee snapshot and are
 * re-derived here; nothing the browser sends can influence them (PAY-02).
 */
export async function startCheckout(actor: Actor, bookingId: string): Promise<CheckoutStart> {
  requireMember(actor);
  requireVerified(actor);
  const provider = paymentProvider();
  return tx(async () => {
    const booking = await lockBooking(bookingId);
    if (!booking) throw notFound();
    assertBuyerScope(actor, booking, "org.pay", { approvedOnly: true });
    if (booking.state !== "awaiting_payment") {
      throw conflict(booking.state === "cancelled" ? "This booking was cancelled." : "This booking has already been paid for.");
    }
    const derived = calculateFees(booking.base_minor, booking.fee_rates);
    if (derived.totalMinor !== booking.total_minor || derived.talentNetMinor !== booking.talent_net_minor) {
      await raiseException("amount_mismatch", { bookingId, detail: { stage: "checkout", expected: derived.totalMinor, stored: booking.total_minor }, dedupeKey: `snapshot:${bookingId}` });
      throw new AppError("INTERNAL", "We could not prepare this payment. Our team has been alerted.");
    }

    const pending = await maybeOne<{ id: string; provider_session_ref: string | null }>(
      "SELECT id, provider_session_ref FROM payment_attempts WHERE booking_id = $1 AND state = 'pending' FOR UPDATE",
      [bookingId],
    );
    if (pending?.provider_session_ref) {
      const status = await provider.getCheckoutStatus(pending.provider_session_ref);
      if (status === "open") {
        return {
          checkoutUrl: `${loadConfig().appUrl}/sandbox/checkout/${pending.provider_session_ref}`,
          attemptId: pending.id,
          simulated: provider.simulated,
          totalMinor: booking.total_minor,
          currency: booking.currency,
        };
      }
      if (status === "paid") {
        // The provider has the money; the confirming webhook is on its way. Never start a second charge.
        throw new AppError("PAYMENT_PENDING", "Your payment is being confirmed. This page will update in a moment.");
      }
      await exec("UPDATE payment_attempts SET state = $2, failure_reason = $3, updated_at = now() WHERE id = $1", [
        pending.id,
        status === "failed" ? "failed" : "cancelled",
        status === "failed" ? "Payment was declined" : "Checkout session expired",
      ]);
      await recordTransition({ objectType: "payment", objectId: pending.id, from: "pending", to: status === "failed" ? "failed" : "cancelled", actor: null, actorKind: "provider" });
    }

    const sequence = await one<{ n: number }>("SELECT count(*)::int + 1 AS n FROM payment_attempts WHERE booking_id = $1", [bookingId]);
    const idempotencyKey = `checkout:${bookingId}:${sequence.n}`;
    let attempt: { id: string };
    try {
      attempt = await one<{ id: string }>(
        `INSERT INTO payment_attempts (booking_id, provider, idempotency_key, amount_minor, currency, state, created_by)
         VALUES ($1, $2, $3, $4, $5, 'pending', $6) RETURNING id`,
        [bookingId, provider.name, idempotencyKey, booking.total_minor, booking.currency, actor.accountId],
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw new AppError("PAYMENT_PENDING", "A payment for this booking is already in progress.");
      throw error;
    }
    const session = await provider.createCheckout({
      idempotencyKey,
      amountMinor: booking.total_minor,
      currency: booking.currency,
      bookingId,
      description: booking.title,
      returnUrl: booking.org_id ? `/app/partner/${booking.org_id}/bookings/${bookingId}` : `/app/student/bookings/${bookingId}`,
    });
    await exec("UPDATE payment_attempts SET provider_session_ref = $2, updated_at = now() WHERE id = $1", [attempt.id, session.sessionRef]);
    await recordTransition({ objectType: "payment", objectId: attempt.id, from: null, to: "pending", actor });
    await audit({ actor, action: "payment.checkout_started", objectType: "booking", objectId: bookingId, orgId: booking.org_id, metadata: { attempt_id: attempt.id, provider: provider.name } });
    return { checkoutUrl: session.checkoutUrl, attemptId: attempt.id, simulated: provider.simulated, totalMinor: booking.total_minor, currency: booking.currency };
  });
}

/* ───────────── Webhooks ───────────── */

export type WebhookResult = { status: "processed" | "duplicate"; outcome?: string };

/**
 * Entry point for provider webhooks. Verifies the signature over the raw
 * body, de-duplicates durably on the provider's event id, then applies the
 * event in one transaction with its ledger posting.
 */
export async function processPaymentWebhook(providerName: string, rawBody: string, signatureHeader: string | null): Promise<WebhookResult> {
  const provider = paymentProvider();
  if (providerName !== provider.name) throw notFound();
  let event: ProviderEvent;
  try {
    event = provider.verifyWebhook(rawBody, signatureHeader);
  } catch (error) {
    // Anyone can post to this address. Record rejections for finance, but cap them so a flood of
    // forged requests cannot bury the exceptions queue.
    if (!(await rateLimitExceeded(`webhook-rejected:${providerName}`, 20, 3600))) {
      await rateLimit(`webhook-rejected:${providerName}`, 20, 3600).catch(() => undefined);
      await raiseException("webhook_rejected", { detail: { provider: providerName, reason: (error as Error).message } });
    }
    throw forbidden("Webhook signature could not be verified.");
  }
  return tx(async () => {
    const fresh = await maybeOne<{ event_id: string }>(
      `INSERT INTO payment_events (provider, event_id, event_type, object_ref, payload)
       VALUES ($1, $2, $3, $4, $5) ON CONFLICT (provider, event_id) DO NOTHING RETURNING event_id`,
      [provider.name, event.id, event.type, event.objectRef, rawBody],
    );
    if (!fresh) return { status: "duplicate" as const };
    const outcome = await applyProviderEvent(provider, event);
    await exec("UPDATE payment_events SET processed_at = now(), outcome = $3 WHERE provider = $1 AND event_id = $2", [
      provider.name,
      event.id,
      outcome,
    ]);
    return { status: "processed" as const, outcome };
  });
}

async function applyProviderEvent(provider: PaymentProvider, event: ProviderEvent): Promise<string> {
  switch (event.type) {
    case "checkout.paid":
      return onCheckoutPaid(provider, event);
    case "checkout.failed":
      return onCheckoutFailed(provider, event);
    case "refund.succeeded":
      return onRefundSucceeded(event);
    case "refund.failed":
      return onRefundFailed(event);
    case "transfer.paid":
      return onTransferPaid(event);
    case "transfer.failed":
      return onTransferFailed(event);
    case "payment.chargeback":
      return onChargeback(provider, event);
    default:
      return "ignored";
  }
}

interface AttemptRow {
  id: string;
  booking_id: string;
  amount_minor: number;
  refunded_minor: number;
  currency: string;
  state: string;
  provider_payment_ref: string | null;
}

async function onCheckoutPaid(provider: PaymentProvider, event: ProviderEvent): Promise<string> {
  const attempt = await maybeOne<AttemptRow>(
    "SELECT id, booking_id, amount_minor, refunded_minor, currency, state, provider_payment_ref FROM payment_attempts WHERE provider = $1 AND provider_session_ref = $2 FOR UPDATE",
    [provider.name, event.objectRef],
  );
  if (!attempt) {
    await raiseException("unknown_reference", { reference: event.objectRef, detail: { event: event.id, type: event.type }, dedupeKey: `unknown:${event.id}` });
    return "exception:unknown_reference";
  }
  if (attempt.state !== "pending") {
    if (attempt.state === "failed" || attempt.state === "cancelled") {
      await raiseException("late_capture", { bookingId: attempt.booking_id, reference: event.paymentRef ?? event.objectRef, detail: { attempt_state: attempt.state }, dedupeKey: `late:${attempt.id}` });
      return "exception:late_capture";
    }
    return "already_captured";
  }
  if (event.amountMinor !== attempt.amount_minor || event.currency !== attempt.currency) {
    // Never confirm a booking on an amount we did not ask for.
    await raiseException("amount_mismatch", {
      bookingId: attempt.booking_id,
      reference: event.paymentRef ?? event.objectRef,
      detail: { expected_minor: attempt.amount_minor, received_minor: event.amountMinor, expected_currency: attempt.currency, received_currency: event.currency },
      dedupeKey: `amount:${attempt.id}`,
    });
    return "exception:amount_mismatch";
  }
  const booking = await lockBooking(attempt.booking_id);
  if (!booking) return "exception:missing_booking";

  await exec(
    "UPDATE payment_attempts SET state = 'captured', provider_payment_ref = $2, captured_at = now(), updated_at = now() WHERE id = $1",
    [attempt.id, event.paymentRef ?? null],
  );
  await recordTransition({ objectType: "payment", objectId: attempt.id, from: "pending", to: "captured", actor: null, actorKind: "provider" });

  // TAD-001 §06: Dr PSP clearing (buyer total) / Cr specialist payable (net) + Cr platform fees.
  await postJournal({
    externalKey: `capture:${attempt.id}`,
    bookingId: booking.id,
    kind: "capture",
    currency: booking.currency,
    memo: "Verified payment capture",
    lines: [
      { account: "psp_clearing", debit: booking.total_minor },
      { account: "talent_payable", credit: booking.talent_net_minor },
      { account: "platform_fees", credit: booking.buyer_fee_minor + booking.talent_fee_minor },
      { account: "tax_collected", credit: booking.tax_minor },
    ],
  });
  await exec(
    `INSERT INTO transfers (booking_id, talent_id, amount_minor, currency, idempotency_key, state)
     VALUES ($1, $2, $3, $4, $5, 'not_eligible') ON CONFLICT (booking_id) DO NOTHING`,
    [booking.id, booking.talent_id, booking.talent_net_minor, booking.currency, `transfer:${booking.id}:1`],
  );

  if (booking.state !== "awaiting_payment") {
    // Money arrived for a booking that is no longer waiting for it. Keep the books right and hand it to finance.
    await exec(
      `INSERT INTO financial_cases (booking_id, kind, state, category, detail, requested_minor, policy_version)
       VALUES ($1, 'refund', 'open', 'late_capture', 'Payment captured after the booking was no longer awaiting payment. Refund required.', $2, $3)
       ON CONFLICT DO NOTHING`,
      [booking.id, booking.total_minor, CURRENT_POLICY_VERSIONS.terms],
    );
    await raiseException("late_capture", { bookingId: booking.id, reference: event.paymentRef ?? null, detail: { booking_state: booking.state }, dedupeKey: `late:${attempt.id}` });
    return "exception:late_capture";
  }

  await exec("UPDATE bookings SET state = 'confirmed', updated_at = now() WHERE id = $1", [booking.id]);
  await recordTransition({ objectType: "booking", objectId: booking.id, from: "awaiting_payment", to: "confirmed", actor: null, actorKind: "provider", reason: "Payment confirmed by provider" });

  // Competing proposals close only now that payment has succeeded (PRD-001 §03).
  const declined = await q<{ id: string; talent_id: string }>(
    "UPDATE proposals SET state = 'declined', updated_at = now() WHERE request_id = $1 AND state = 'submitted' RETURNING id, talent_id",
    [booking.request_id],
  );
  for (const proposal of declined) {
    await recordTransition({ objectType: "proposal", objectId: proposal.id, from: "submitted", to: "declined", actor: null, actorKind: "system", reason: "Another proposal was booked" });
  }
  await notifyMany(
    declined.map((p) => p.talent_id),
    {
      category: "proposals",
      title: "A request you proposed on has been booked",
      body: "The buyer chose another specialist this time. Your proposal has been closed.",
      link: "/app/talent/proposals",
      dedupeKey: `request-booked:${booking.request_id}`,
    },
  );

  const parties = await one<{ talent_name: string; buyer_name: string; org_name: string | null; billing_email: string | null; billing_address: string | null; vat_number: string | null }>(
    `SELECT t.display_name AS talent_name, a.display_name AS buyer_name, coalesce(o.trading_name, o.legal_name) AS org_name,
            o.billing_email, o.billing_address, o.vat_number
       FROM bookings b JOIN talent_profiles t ON t.account_id = b.talent_id JOIN accounts a ON a.id = b.buyer_id
       LEFT JOIN organisations o ON o.id = b.org_id WHERE b.id = $1`,
    [booking.id],
  );
  const lines: InvoiceLine[] = [
    { description: `Learning support: ${booking.title} — with ${parties.talent_name}`, amount_minor: booking.base_minor },
    { description: `AfterClass service fee (${formatBps(booking.fee_rates.buyerFeeBps)})`, amount_minor: booking.buyer_fee_minor },
  ];
  // PAY-05: the organisation is invoiced for the platform amount only; its own retail price is never recorded here.
  await issueInvoice({
    kind: booking.org_id ? "org_invoice" : "buyer_receipt",
    bookingId: booking.id,
    accountId: booking.buyer_id,
    orgId: booking.org_id,
    currency: booking.currency,
    lines,
    taxMinor: booking.tax_minor,
    billedTo: booking.org_id
      ? { name: parties.org_name, email: parties.billing_email, address: parties.billing_address, vat_number: parties.vat_number }
      : { name: parties.buyer_name },
    sourceKey: `capture:${attempt.id}`,
  });

  const buyerLink = booking.org_id ? `/app/partner/${booking.org_id}/bookings/${booking.id}` : `/app/student/bookings/${booking.id}`;
  await notify({
    accountId: booking.buyer_id,
    category: "payments",
    title: "Payment confirmed — your booking is set",
    body: "Your receipt is ready. Next, agree a session time with your specialist.",
    link: buyerLink,
    dedupeKey: `booking:${booking.id}:confirmed:buyer`,
  });
  await notify({
    accountId: booking.talent_id,
    category: "bookings",
    title: "You have a confirmed booking",
    body: "The buyer has paid. Propose a session time to get started.",
    link: `/app/talent/bookings/${booking.id}`,
    dedupeKey: `booking:${booking.id}:confirmed:talent`,
  });
  await emit("payment.captured", { type: "booking", id: booking.id }, { booking_id: booking.id, payment_id: attempt.id, amount_minor: booking.total_minor, currency: booking.currency }, { dedupeKey: `payment.captured:${attempt.id}` });
  await emit("booking.confirmed", { type: "booking", id: booking.id }, { booking_id: booking.id, buyer_type: booking.org_id ? "partner" : "student", total_minor: booking.total_minor, currency: booking.currency });
  await audit({ actor: null, actorKind: "provider", action: "payment.captured", objectType: "booking", objectId: booking.id, orgId: booking.org_id, metadata: { attempt_id: attempt.id, amount_minor: booking.total_minor } });
  return "confirmed";
}

async function onCheckoutFailed(provider: PaymentProvider, event: ProviderEvent): Promise<string> {
  const attempt = await maybeOne<AttemptRow & { buyer_id: string; org_id: string | null }>(
    `SELECT p.id, p.booking_id, p.amount_minor, p.refunded_minor, p.currency, p.state, p.provider_payment_ref, b.buyer_id, b.org_id
       FROM payment_attempts p JOIN bookings b ON b.id = p.booking_id
      WHERE p.provider = $1 AND p.provider_session_ref = $2 FOR UPDATE OF p`,
    [provider.name, event.objectRef],
  );
  if (!attempt) {
    await raiseException("unknown_reference", { reference: event.objectRef, detail: { event: event.id, type: event.type }, dedupeKey: `unknown:${event.id}` });
    return "exception:unknown_reference";
  }
  if (attempt.state !== "pending") return "ignored";
  // A failed payment never confirms anything: the booking simply stays awaiting payment.
  await exec("UPDATE payment_attempts SET state = 'failed', failure_reason = $2, updated_at = now() WHERE id = $1", [
    attempt.id,
    event.reason ?? "Payment was declined",
  ]);
  await recordTransition({ objectType: "payment", objectId: attempt.id, from: "pending", to: "failed", actor: null, actorKind: "provider", reason: event.reason ?? null });
  await notify({
    accountId: attempt.buyer_id,
    category: "payments",
    title: "Your payment did not go through",
    body: "Nothing was charged and your booking is not confirmed yet. You can try again from the booking page.",
    link: attempt.org_id ? `/app/partner/${attempt.org_id}/bookings/${attempt.booking_id}` : `/app/student/bookings/${attempt.booking_id}`,
    dedupeKey: `payment:${attempt.id}:failed`,
  });
  await emit("payment.failed", { type: "booking", id: attempt.booking_id }, { booking_id: attempt.booking_id, payment_id: attempt.id }, { dedupeKey: `payment.failed:${attempt.id}` });
  return "failed";
}

async function onRefundSucceeded(event: ProviderEvent): Promise<string> {
  const refund = await maybeOne<{ id: string; payment_id: string; case_id: string; amount_minor: number; from_talent_minor: number; from_platform_minor: number; talent_side_account: LedgerAccount; currency: string; state: string }>(
    "SELECT id, payment_id, case_id, amount_minor, from_talent_minor, from_platform_minor, talent_side_account, currency, state FROM refunds WHERE provider_ref = $1 FOR UPDATE",
    [event.objectRef],
  );
  if (!refund) {
    await raiseException("unknown_reference", { reference: event.objectRef, detail: { event: event.id, type: event.type }, dedupeKey: `unknown:${event.id}` });
    return "exception:unknown_reference";
  }
  if (refund.state === "succeeded") return "already_refunded";
  if (event.amountMinor !== refund.amount_minor) {
    await raiseException("amount_mismatch", { reference: event.objectRef, detail: { expected_minor: refund.amount_minor, received_minor: event.amountMinor }, dedupeKey: `amount:refund:${refund.id}` });
    return "exception:amount_mismatch";
  }
  const attempt = await one<AttemptRow & { buyer_id: string; org_id: string | null }>(
    `SELECT p.id, p.booking_id, p.amount_minor, p.refunded_minor, p.currency, p.state, p.provider_payment_ref, b.buyer_id, b.org_id
       FROM payment_attempts p JOIN bookings b ON b.id = p.booking_id WHERE p.id = $1 FOR UPDATE OF p`,
    [refund.payment_id],
  );
  await exec("UPDATE refunds SET state = 'succeeded', updated_at = now() WHERE id = $1", [refund.id]);
  const refundedTotal = attempt.refunded_minor + refund.amount_minor;
  const nextState = refundedTotal >= attempt.amount_minor ? "refunded" : "partially_refunded";
  await exec("UPDATE payment_attempts SET refunded_minor = $2, state = $3, updated_at = now() WHERE id = $1", [attempt.id, refundedTotal, nextState]);
  if (nextState !== attempt.state) {
    await recordTransition({ objectType: "payment", objectId: attempt.id, from: attempt.state, to: nextState, actor: null, actorKind: "provider" });
  }
  // Compensating entry: reverses the specialist and platform shares that were credited at capture.
  await postJournal({
    externalKey: `refund:${refund.id}`,
    bookingId: attempt.booking_id,
    kind: "refund",
    currency: refund.currency,
    memo: "Refund confirmed by provider",
    lines: [
      { account: refund.talent_side_account, debit: refund.from_talent_minor },
      { account: "platform_fees", debit: refund.from_platform_minor },
      { account: "psp_clearing", credit: refund.amount_minor },
    ],
  });
  const original = await maybeOne<{ id: string; billed_to: Record<string, unknown> }>(
    "SELECT id, billed_to FROM invoices WHERE booking_id = $1 AND kind IN ('buyer_receipt', 'org_invoice') ORDER BY issued_at LIMIT 1",
    [attempt.booking_id],
  );
  await issueInvoice({
    kind: "credit_note",
    bookingId: attempt.booking_id,
    accountId: attempt.buyer_id,
    orgId: attempt.org_id,
    currency: refund.currency,
    lines: [{ description: "Refund to original payment method", amount_minor: -refund.amount_minor }],
    billedTo: original?.billed_to ?? {},
    sourceKey: `refund:${refund.id}`,
    relatedInvoiceId: original?.id ?? null,
  });
  await notify({
    accountId: attempt.buyer_id,
    category: "payments",
    title: "Your refund has been processed",
    body: "A refund has been sent to your original payment method. Your credit note is in your payment history.",
    link: attempt.org_id ? `/app/partner/${attempt.org_id}/invoices` : "/app/student/payments",
    dedupeKey: `refund:${refund.id}:succeeded`,
  });
  await emit("payment.refunded", { type: "booking", id: attempt.booking_id }, { booking_id: attempt.booking_id, refund_id: refund.id, amount_minor: refund.amount_minor, currency: refund.currency }, { dedupeKey: `payment.refunded:${refund.id}` });
  await audit({ actor: null, actorKind: "provider", action: "refund.succeeded", objectType: "refund", objectId: refund.id, orgId: attempt.org_id, metadata: { amount_minor: refund.amount_minor } });
  return "refunded";
}

async function onRefundFailed(event: ProviderEvent): Promise<string> {
  const refund = await maybeOne<{ id: string; state: string; payment_id: string }>(
    "SELECT id, state, payment_id FROM refunds WHERE provider_ref = $1 FOR UPDATE",
    [event.objectRef],
  );
  if (!refund) return "exception:unknown_reference";
  if (refund.state === "succeeded" || refund.state === "failed") return "ignored";
  await exec("UPDATE refunds SET state = 'failed', updated_at = now() WHERE id = $1", [refund.id]);
  const attempt = await one<{ booking_id: string }>("SELECT booking_id FROM payment_attempts WHERE id = $1", [refund.payment_id]);
  await raiseException("refund_failed", { bookingId: attempt.booking_id, reference: event.objectRef, detail: { reason: event.reason ?? null }, dedupeKey: `refund-failed:${refund.id}` });
  return "refund_failed";
}

async function onTransferPaid(event: ProviderEvent): Promise<string> {
  const transfer = await maybeOne<{ id: string; booking_id: string; talent_id: string; amount_minor: number; currency: string; state: string }>(
    "SELECT id, booking_id, talent_id, amount_minor, currency, state FROM transfers WHERE provider_ref = $1 FOR UPDATE",
    [event.objectRef],
  );
  if (!transfer) {
    await raiseException("unknown_reference", { reference: event.objectRef, detail: { event: event.id, type: event.type }, dedupeKey: `unknown:${event.id}` });
    return "exception:unknown_reference";
  }
  if (transfer.state === "paid") return "already_paid";
  if (transfer.state !== "pending") return "ignored";
  if (event.amountMinor !== transfer.amount_minor) {
    await raiseException("amount_mismatch", { bookingId: transfer.booking_id, reference: event.objectRef, detail: { expected_minor: transfer.amount_minor, received_minor: event.amountMinor }, dedupeKey: `amount:transfer:${transfer.id}` });
    return "exception:amount_mismatch";
  }
  await exec("UPDATE transfers SET state = 'paid', paid_at = now(), updated_at = now() WHERE id = $1", [transfer.id]);
  await recordTransition({ objectType: "transfer", objectId: transfer.id, from: "pending", to: "paid", actor: null, actorKind: "provider" });
  await postJournal({
    externalKey: `transfer:${transfer.id}:${event.objectRef}`,
    bookingId: transfer.booking_id,
    kind: "transfer",
    currency: transfer.currency,
    memo: "Provider transfer to specialist",
    lines: [
      { account: "talent_payable", debit: transfer.amount_minor },
      { account: "psp_clearing", credit: transfer.amount_minor },
    ],
  });
  const booking = await one<BookingMoneyRow>(`${BOOKING_MONEY_SELECT} WHERE b.id = $1`, [transfer.booking_id]);
  const talent = await one<{ display_name: string }>("SELECT display_name FROM talent_profiles WHERE account_id = $1", [transfer.talent_id]);
  const adjustment = transfer.amount_minor - booking.talent_net_minor;
  const lines: InvoiceLine[] = [
    { description: `Service value: ${booking.title}`, amount_minor: booking.base_minor },
    { description: `AfterClass commission (${formatBps(booking.fee_rates.talentFeeBps)})`, amount_minor: -booking.talent_fee_minor },
  ];
  if (adjustment !== 0) lines.push({ description: "Refund adjustment", amount_minor: adjustment });
  await issueInvoice({
    kind: "talent_statement",
    bookingId: booking.id,
    accountId: transfer.talent_id,
    currency: transfer.currency,
    lines,
    billedTo: { name: talent.display_name },
    sourceKey: `transfer:${transfer.id}:${event.objectRef}`,
  });
  await notify({
    accountId: transfer.talent_id,
    category: "payments",
    title: "A payout is on its way",
    body: "Your earnings for a completed booking have been paid out. See the statement in Earnings.",
    link: "/app/talent/earnings",
    dedupeKey: `transfer:${transfer.id}:paid`,
  });
  await emit("payout.paid", { type: "transfer", id: transfer.id }, { transfer_id: transfer.id, booking_id: transfer.booking_id, amount_minor: transfer.amount_minor, currency: transfer.currency }, { dedupeKey: `payout.paid:${transfer.id}:${event.objectRef}` });
  await audit({ actor: null, actorKind: "provider", action: "payout.paid", objectType: "transfer", objectId: transfer.id, metadata: { amount_minor: transfer.amount_minor } });
  return "paid";
}

async function onTransferFailed(event: ProviderEvent): Promise<string> {
  const transfer = await maybeOne<{ id: string; booking_id: string; talent_id: string; state: string }>(
    "SELECT id, booking_id, talent_id, state FROM transfers WHERE provider_ref = $1 FOR UPDATE",
    [event.objectRef],
  );
  if (!transfer) return "exception:unknown_reference";
  if (transfer.state !== "pending") return "ignored";
  // PAY-07: a failed payout is visible to the specialist and queued for finance. No silent state change.
  await exec("UPDATE transfers SET state = 'failed', failure_reason = $2, updated_at = now() WHERE id = $1", [
    transfer.id,
    event.reason ?? "The provider could not complete the transfer",
  ]);
  await recordTransition({ objectType: "transfer", objectId: transfer.id, from: "pending", to: "failed", actor: null, actorKind: "provider", reason: event.reason ?? null });
  await raiseException("payout_failed", { bookingId: transfer.booking_id, reference: event.objectRef, detail: { reason: event.reason ?? null }, dedupeKey: `payout-failed:${event.objectRef}` });
  await notify({
    accountId: transfer.talent_id,
    category: "payments",
    title: "A payout could not be completed",
    body: "Your earnings are safe. Our finance team has been alerted and will retry once the issue is resolved.",
    link: "/app/talent/earnings",
    dedupeKey: `transfer:${transfer.id}:failed:${event.objectRef}`,
  });
  await emit("payout.failed", { type: "transfer", id: transfer.id }, { transfer_id: transfer.id, booking_id: transfer.booking_id }, { dedupeKey: `payout.failed:${event.objectRef}` });
  return "payout_failed";
}

async function onChargeback(provider: PaymentProvider, event: ProviderEvent): Promise<string> {
  const attempt = await maybeOne<AttemptRow>(
    "SELECT id, booking_id, amount_minor, refunded_minor, currency, state, provider_payment_ref FROM payment_attempts WHERE provider = $1 AND provider_payment_ref = $2 FOR UPDATE",
    [provider.name, event.objectRef],
  );
  if (!attempt) {
    await raiseException("unknown_reference", { reference: event.objectRef, detail: { event: event.id, type: event.type }, dedupeKey: `unknown:${event.id}` });
    return "exception:unknown_reference";
  }
  if (attempt.state === "chargeback") return "ignored";
  if (!["captured", "partially_refunded"].includes(attempt.state)) return "ignored";
  // The provider states how much it took back; never more than what is still unrefunded on our side.
  const disputed = Math.min(event.amountMinor, attempt.amount_minor - attempt.refunded_minor);
  if (disputed <= 0) return "ignored";
  await exec("UPDATE payment_attempts SET state = 'chargeback', updated_at = now() WHERE id = $1", [attempt.id]);
  await recordTransition({ objectType: "payment", objectId: attempt.id, from: attempt.state, to: "chargeback", actor: null, actorKind: "provider", reason: event.reason ?? null });
  // The provider has taken the funds back. Recorded as a loss until finance resolves the case with compensating entries.
  await postJournal({
    externalKey: `chargeback:${attempt.id}`,
    bookingId: attempt.booking_id,
    kind: "chargeback",
    currency: attempt.currency,
    memo: "Chargeback raised by provider",
    lines: [
      { account: "chargeback_loss", debit: disputed },
      { account: "psp_clearing", credit: disputed },
    ],
  });
  await exec(
    `INSERT INTO financial_cases (booking_id, kind, state, category, detail, requested_minor, policy_version)
     VALUES ($1, 'chargeback', 'open', 'chargeback', $2, $3, $4) ON CONFLICT DO NOTHING`,
    [attempt.booking_id, event.reason ?? "Chargeback raised with the payment provider", disputed, CURRENT_POLICY_VERSIONS.terms],
  );
  const held = await q<{ id: string; state: string }>(
    "SELECT id, state FROM transfers WHERE booking_id = $1 AND state IN ('eligible', 'failed') FOR UPDATE",
    [attempt.booking_id],
  );
  for (const transfer of held) {
    await exec("UPDATE transfers SET state = 'held', hold_reason = 'Chargeback under review', updated_at = now() WHERE id = $1", [transfer.id]);
    await recordTransition({ objectType: "transfer", objectId: transfer.id, from: transfer.state, to: "held", actor: null, actorKind: "provider", reason: "Chargeback under review" });
  }
  await raiseException("chargeback", { bookingId: attempt.booking_id, reference: event.objectRef, detail: { amount_minor: disputed }, dedupeKey: `chargeback:${attempt.id}` });
  return "chargeback";
}

/* ───────────── Delivering the simulated provider's webhooks ───────────── */

type WebhookDispatcher = (providerName: string, body: string, signature: string) => Promise<void>;

let dispatcher: WebhookDispatcher = async (providerName, body, signature) => {
  await processPaymentWebhook(providerName, body, signature);
};

/** The web app points this at its real HTTP webhook route so the whole path is exercised. */
export function setWebhookDispatcher(next: WebhookDispatcher): void {
  dispatcher = next;
}

/**
 * Plays the role of the provider's webhook sender for the simulated provider.
 * Called after commits that produced provider activity, and by the worker.
 */
export async function deliverProviderWebhooks(): Promise<number> {
  const provider = paymentProvider();
  if (!provider.simulated) return 0;
  const events = await takeUndeliveredSimulatedEvents();
  let delivered = 0;
  for (const event of events) {
    try {
      await dispatcher(provider.name, event.body, event.signature);
      await markSimulatedEventDelivered(event.id);
      delivered += 1;
    } catch (error) {
      console.error("[payments] simulated webhook delivery failed; it will be retried", (error as Error).message);
    }
  }
  return delivered;
}

/* ───────────── Payouts ───────────── */

/** Called when a booking completes: the specialist's earnings become payable, or are held with a reason. */
export async function markTransferEligible(bookingId: string, actor: Actor | null): Promise<void> {
  const transfer = await maybeOne<{ id: string; state: string; amount_minor: number; verification_status: string; payout_ready: boolean }>(
    `SELECT x.id, x.state, x.amount_minor, t.verification_status, t.payout_ready
       FROM transfers x JOIN talent_profiles t ON t.account_id = x.talent_id WHERE x.booking_id = $1 FOR UPDATE OF x`,
    [bookingId],
  );
  if (!transfer || !["not_eligible", "held"].includes(transfer.state)) return;
  if (transfer.amount_minor <= 0) {
    await exec("UPDATE transfers SET state = 'cancelled', updated_at = now() WHERE id = $1", [transfer.id]);
    await recordTransition({ objectType: "transfer", objectId: transfer.id, from: transfer.state, to: "cancelled", actor, reason: "Nothing payable after refunds" });
    return;
  }
  const ready = transfer.verification_status === "approved" && transfer.payout_ready;
  const next = ready ? "eligible" : "held";
  if (next === transfer.state) return;
  const reason = ready ? null : transfer.verification_status !== "approved" ? "Specialist verification is not current" : "Payout details have not been set up";
  await exec("UPDATE transfers SET state = $2, hold_reason = $3, updated_at = now() WHERE id = $1", [transfer.id, next, reason]);
  await recordTransition({ objectType: "transfer", objectId: transfer.id, from: transfer.state, to: next, actor, actorKind: actor ? undefined : "system", reason });
}

/** Simulated payout onboarding. With a real provider this is where its hosted KYC flow would start. */
export async function completePayoutOnboarding(actor: Actor): Promise<{ accountRef: string; simulated: boolean }> {
  requireMember(actor);
  requireVerified(actor);
  if (actor.talentStatus !== "approved") throw forbidden("Your talent profile must be verified before you set up payouts.");
  const provider = paymentProvider();
  const result = await provider.onboardPayee(actor.accountId);
  await tx(async () => {
    await exec("UPDATE talent_profiles SET provider_account_ref = $2, payout_ready = $3, updated_at = now() WHERE account_id = $1", [
      actor.accountId,
      result.accountRef,
      result.ready,
    ]);
    await audit({ actor, action: "payout.onboarding_completed", objectType: "talent", objectId: actor.accountId, metadata: { provider: provider.name } });
    if (result.ready) {
      const waiting = await q<{ booking_id: string }>(
        `SELECT x.booking_id FROM transfers x JOIN bookings b ON b.id = x.booking_id
          WHERE x.talent_id = $1 AND x.state = 'held' AND b.state = 'completed'
            AND NOT EXISTS (SELECT 1 FROM financial_cases c WHERE c.booking_id = b.id AND c.state IN ('open', 'investigating'))`,
        [actor.accountId],
      );
      for (const row of waiting) await markTransferEligible(row.booking_id, null);
    }
  });
  return { accountRef: result.accountRef, simulated: provider.simulated };
}

/**
 * Releases one eligible payout to the provider. `actor` is a finance staff
 * member, or null only when the administrator-controlled `payments.payout_release`
 * setting is "auto" and the worker performs the release.
 */
export async function releaseTransfer(actor: Actor | null, transferId: string): Promise<void> {
  if (actor) requireStaff(actor, "finance.payout");
  const provider = paymentProvider();
  await tx(async () => {
    const transfer = await maybeOne<{ id: string; booking_id: string; talent_id: string; amount_minor: number; currency: string; state: string; idempotency_key: string }>(
      "SELECT id, booking_id, talent_id, amount_minor, currency, state, idempotency_key FROM transfers WHERE id = $1 FOR UPDATE",
      [transferId],
    );
    if (!transfer) throw notFound();
    if (transfer.state !== "eligible") throw conflict("This payout is not eligible for release.");
    if (actor && transfer.talent_id === actor.accountId) throw forbidden("You cannot release a payout to yourself.");

    // PAY-04, re-checked at the moment of release. The same conditions are enforced by a database trigger.
    const check = await one<{ booking_state: string; verification_status: string; payout_ready: boolean; provider_account_ref: string | null; open_cases: number; captured: number }>(
      `SELECT b.state AS booking_state, t.verification_status, t.payout_ready, t.provider_account_ref,
              (SELECT count(*)::int FROM financial_cases c WHERE c.booking_id = b.id AND c.state IN ('open', 'investigating')) AS open_cases,
              (SELECT count(*)::int FROM payment_attempts p WHERE p.booking_id = b.id AND p.state IN ('captured', 'partially_refunded')) AS captured
         FROM bookings b JOIN talent_profiles t ON t.account_id = b.talent_id WHERE b.id = $1 FOR UPDATE OF b`,
      [transfer.booking_id],
    );
    if (check.open_cases > 0) throw conflict("This booking has an open dispute or refund case. The payout cannot be released until it is resolved.");
    if (check.booking_state !== "completed") throw conflict("Completion has not been confirmed for this booking.");
    if (check.captured === 0) throw conflict("There is no captured payment for this booking.");
    if (check.verification_status !== "approved" || !check.payout_ready || !check.provider_account_ref) {
      throw conflict("The specialist is not verified and payout-ready.");
    }

    await exec("UPDATE transfers SET state = 'pending', released_by = $2, released_at = now(), failure_reason = NULL, updated_at = now() WHERE id = $1", [
      transfer.id,
      actor?.accountId ?? null,
    ]);
    await recordTransition({ objectType: "transfer", objectId: transfer.id, from: "eligible", to: "pending", actor, actorKind: actor ? undefined : "system", reason: actor ? null : "Automatic release (payments.payout_release = auto)" });
    const result = await provider.transfer({
      idempotencyKey: transfer.idempotency_key,
      destinationRef: check.provider_account_ref,
      amountMinor: transfer.amount_minor,
      currency: transfer.currency,
      bookingId: transfer.booking_id,
    });
    await exec("UPDATE transfers SET provider_ref = $2 WHERE id = $1", [transfer.id, result.transferRef]);
    await audit({ actor, actorKind: actor ? "staff" : "system", action: "payout.released", objectType: "transfer", objectId: transfer.id, metadata: { amount_minor: transfer.amount_minor, booking_id: transfer.booking_id } });
    afterCommit(async () => {
      await deliverProviderWebhooks();
    });
  });
}

/** After a failed payout is investigated, finance makes it eligible again with a fresh provider idempotency key. */
export async function retryFailedTransfer(actor: Actor, transferId: string, reason: string): Promise<void> {
  requireStaff(actor, "finance.payout");
  await tx(async () => {
    const transfer = await maybeOne<{ id: string; booking_id: string; state: string; idempotency_key: string }>(
      "SELECT id, booking_id, state, idempotency_key FROM transfers WHERE id = $1 FOR UPDATE",
      [transferId],
    );
    if (!transfer) throw notFound();
    if (transfer.state !== "failed") throw conflict("Only a failed payout can be retried.");
    const parts = transfer.idempotency_key.split(":");
    const next = Number(parts[2] ?? 1) + 1;
    await exec(
      "UPDATE transfers SET state = 'eligible', idempotency_key = $2, provider_ref = NULL, failure_reason = NULL, updated_at = now() WHERE id = $1",
      [transfer.id, `transfer:${transfer.booking_id}:${next}`],
    );
    await recordTransition({ objectType: "transfer", objectId: transfer.id, from: "failed", to: "eligible", actor, reason });
    await audit({ actor, action: "payout.retry_approved", objectType: "transfer", objectId: transfer.id, reason });
  });
}

export async function setTransferHold(actor: Actor, transferId: string, hold: boolean, reason: string): Promise<void> {
  requireStaff(actor, "finance.payout");
  await tx(async () => {
    const transfer = await maybeOne<{ id: string; state: string; booking_id: string }>("SELECT id, state, booking_id FROM transfers WHERE id = $1 FOR UPDATE", [transferId]);
    if (!transfer) throw notFound();
    if (hold) {
      if (!["eligible", "not_eligible", "failed"].includes(transfer.state)) throw conflict("This payout cannot be put on hold in its current state.");
      await exec("UPDATE transfers SET state = 'held', hold_reason = $2, updated_at = now() WHERE id = $1", [transfer.id, reason]);
      await recordTransition({ objectType: "transfer", objectId: transfer.id, from: transfer.state, to: "held", actor, reason });
    } else {
      if (transfer.state !== "held") throw conflict("This payout is not on hold.");
      const booking = await one<{ state: string }>("SELECT state FROM bookings WHERE id = $1", [transfer.booking_id]);
      if (booking.state !== "completed") throw conflict("The booking is not completed, so the payout cannot become eligible.");
      await exec("UPDATE transfers SET hold_reason = NULL WHERE id = $1", [transfer.id]);
      await markTransferEligible(transfer.booking_id, actor);
    }
    await audit({ actor, action: hold ? "payout.held" : "payout.hold_released", objectType: "transfer", objectId: transfer.id, reason });
  });
}

/** Worker: releases eligible payouts only when an administrator has switched release to automatic. */
export async function autoReleaseTransfers(): Promise<number> {
  if ((await getSetting("payments.payout_release")) !== "auto") return 0;
  const rows = await q<{ id: string }>("SELECT id FROM transfers WHERE state = 'eligible' ORDER BY updated_at LIMIT 25");
  let released = 0;
  for (const row of rows) {
    try {
      await releaseTransfer(null, row.id);
      released += 1;
    } catch (error) {
      console.error("[payments] automatic payout release skipped", row.id, (error as Error).message);
    }
  }
  return released;
}

/* ───────────── Disputes and refund cases ───────────── */

export interface CaseView {
  id: string;
  booking_id: string;
  kind: string;
  state: string;
  category: string | null;
  detail: string;
  requested_minor: number | null;
  outcome: string | null;
  decision_reason: string | null;
  decided_at: string | null;
  created_at: string;
  booking_title: string;
  booking_state: string;
  total_minor: number;
  currency: string;
}

const CASE_SELECT = `SELECT c.id, c.booking_id, c.kind, c.state, c.category, c.detail, c.requested_minor, c.outcome, c.decision_reason,
    c.decided_at, c.created_at, (b.scope_snapshot ->> 'title') AS booking_title, b.state AS booking_state, b.total_minor, b.currency
  FROM financial_cases c JOIN bookings b ON b.id = c.booking_id`;

/**
 * The finance decision on a dispute, cancellation refund or late capture
 * (PAY-06). Staff with `finance.refund` only; never the person who raised it.
 *
 *   release_to_talent → the request is declined; a delivered booking completes and its payout becomes eligible
 *   full_refund       → everything still refundable goes back to the buyer; the booking is cancelled
 *   partial_refund    → part goes back to the buyer; the booking completes for the remainder
 */
export async function resolveCase(actor: Actor, caseId: string, input: DisputeResolutionInput): Promise<void> {
  requireStaff(actor, "finance.refund");
  const provider = paymentProvider();
  await tx(async () => {
    const record = await maybeOne<{ id: string; booking_id: string; kind: string; state: string; opened_by: string | null }>(
      "SELECT id, booking_id, kind, state, opened_by FROM financial_cases WHERE id = $1 FOR UPDATE",
      [caseId],
    );
    if (!record) throw notFound();
    if (!["open", "investigating"].includes(record.state)) throw conflict("This case has already been decided.");
    if (record.opened_by === actor.accountId) throw forbidden("You cannot decide a case you raised.");
    if (record.kind === "chargeback") throw conflict("Chargebacks are resolved with the payment provider and recorded as ledger adjustments.");

    const booking = await lockBooking(record.booking_id);
    if (!booking) throw notFound();
    if (booking.buyer_id === actor.accountId || booking.talent_id === actor.accountId) throw forbidden("You are a party to this booking.");
    const attempt = await maybeOne<AttemptRow>(
      "SELECT id, booking_id, amount_minor, refunded_minor, currency, state, provider_payment_ref FROM payment_attempts WHERE booking_id = $1 AND state IN ('captured', 'partially_refunded') FOR UPDATE",
      [booking.id],
    );
    const transfer = await maybeOne<{ id: string; state: string; amount_minor: number }>(
      "SELECT id, state, amount_minor FROM transfers WHERE booking_id = $1 FOR UPDATE",
      [booking.id],
    );
    const inFlight = attempt
      ? (await one<{ n: number }>("SELECT coalesce(sum(amount_minor), 0)::bigint AS n FROM refunds WHERE payment_id = $1 AND state IN ('requested', 'pending')", [attempt.id])).n
      : 0;
    const refundable = attempt ? attempt.amount_minor - attempt.refunded_minor - inFlight : 0;

    let bookingTarget: string | null = null;
    let refundMinor = 0;

    if (input.outcome === "release_to_talent") {
      if (booking.state === "disputed") {
        const before = booking.state_before_dispute ?? "confirmed";
        bookingTarget = booking.delivered_at || before === "completed" ? "completed" : before;
      }
    } else {
      if (!attempt || !attempt.provider_payment_ref || refundable <= 0) throw conflict("There is nothing left to refund on this booking.");
      if (input.outcome === "full_refund") {
        refundMinor = refundable;
        bookingTarget = booking.state === "cancelled" ? null : "cancelled";
      } else {
        if (!input.refundMinor) throw invalid("Enter the amount to refund.", { refundMinor: "Required" });
        if (input.refundMinor >= refundable) throw invalid("For the whole remaining amount, choose a full refund.", { refundMinor: "Too high" });
        refundMinor = input.refundMinor;
        bookingTarget = booking.state === "cancelled" ? null : "completed";
      }

      const alreadyPaid = !!transfer && ["paid", "pending"].includes(transfer.state);
      const talentRemaining = !transfer ? 0 : alreadyPaid ? transfer.amount_minor : ["cancelled", "reversed"].includes(transfer.state) ? 0 : transfer.amount_minor;
      const allocation = allocateRefund({
        refundMinor,
        remainingTotalMinor: refundable,
        remainingTalentMinor: Math.min(talentRemaining, refundable),
      });
      const refund = await one<{ id: string; idempotency_key: string }>(
        `INSERT INTO refunds (payment_id, case_id, amount_minor, from_talent_minor, from_platform_minor, talent_side_account, currency,
                              idempotency_key, state, approved_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'requested', $9) RETURNING id, idempotency_key`,
        [
          attempt.id,
          caseId,
          refundMinor,
          allocation.fromTalentMinor,
          allocation.fromPlatformMinor,
          alreadyPaid ? "talent_recovery" : "talent_payable",
          attempt.currency,
          `refund:${caseId}`,
          actor.accountId,
        ],
      );
      const result = await provider.refund({
        idempotencyKey: refund.idempotency_key,
        paymentRef: attempt.provider_payment_ref,
        amountMinor: refundMinor,
        currency: attempt.currency,
      });
      await exec("UPDATE refunds SET provider_ref = $2, state = 'pending', updated_at = now() WHERE id = $1", [refund.id, result.refundRef]);

      if (transfer && !alreadyPaid && !["cancelled", "reversed"].includes(transfer.state)) {
        const remaining = transfer.amount_minor - allocation.fromTalentMinor;
        if (remaining <= 0) {
          await exec("UPDATE transfers SET amount_minor = 0, state = 'cancelled', hold_reason = NULL, updated_at = now() WHERE id = $1", [transfer.id]);
          await recordTransition({ objectType: "transfer", objectId: transfer.id, from: transfer.state, to: "cancelled", actor, reason: "Fully refunded to the buyer" });
        } else {
          await exec("UPDATE transfers SET amount_minor = $2, updated_at = now() WHERE id = $1", [transfer.id, remaining]);
        }
      }
      if (alreadyPaid && allocation.fromTalentMinor > 0) {
        // The provider does not claw this back for us (TAD-001 §06): finance must recover it.
        await raiseException("recovery_required", {
          bookingId: booking.id,
          detail: { amount_minor: allocation.fromTalentMinor, refund_id: refund.id },
          dedupeKey: `recovery:${refund.id}`,
        });
      }
    }

    if (bookingTarget && bookingTarget !== booking.state) {
      await exec(
        `UPDATE bookings SET state = $2,
                completed_at = CASE WHEN $2 = 'completed' THEN coalesce(completed_at, now()) ELSE completed_at END,
                completion_confirmed_by = CASE WHEN $2 = 'completed' THEN coalesce(completion_confirmed_by, $3) ELSE completion_confirmed_by END,
                cancelled_at = CASE WHEN $2 = 'cancelled' THEN now() ELSE cancelled_at END,
                cancel_reason = CASE WHEN $2 = 'cancelled' THEN $4 ELSE cancel_reason END,
                state_before_dispute = NULL, updated_at = now()
          WHERE id = $1`,
        [booking.id, bookingTarget, actor.accountId, input.reason],
      );
      await recordTransition({ objectType: "booking", objectId: booking.id, from: booking.state, to: bookingTarget, actor, reason: input.reason });
      if (bookingTarget === "completed" || bookingTarget === "cancelled") {
        await exec("UPDATE requests SET state = 'closed', updated_at = now() WHERE id = $1 AND state = 'awarded'", [booking.request_id]);
      }
    }

    await exec(
      `UPDATE financial_cases SET state = 'resolved', outcome = $2, decided_by = $3, decided_at = now(), decision_reason = $4,
              policy_version = $5, updated_at = now() WHERE id = $1`,
      [caseId, input.outcome === "release_to_talent" && record.kind === "refund" ? "declined" : input.outcome, actor.accountId, input.reason, CURRENT_POLICY_VERSIONS.terms],
    );
    // Only once the case is closed can the remaining payout become eligible.
    if (bookingTarget === "completed") await markTransferEligible(booking.id, actor);

    await audit({
      actor,
      action: `case.${input.outcome}`,
      objectType: "financial_case",
      objectId: caseId,
      orgId: booking.org_id,
      reason: input.reason,
      metadata: { booking_id: booking.id, kind: record.kind, refund_minor: refundMinor, policy_version: CURRENT_POLICY_VERSIONS.terms },
    });
    const buyerLink = booking.org_id ? `/app/partner/${booking.org_id}/bookings/${booking.id}` : `/app/student/bookings/${booking.id}`;
    await notify({
      accountId: booking.buyer_id,
      category: "bookings",
      title: "A decision has been made on your booking",
      body: "Our team has reviewed the case. Open the booking to read the outcome.",
      link: buyerLink,
      dedupeKey: `case:${caseId}:resolved:buyer`,
    });
    await notify({
      accountId: booking.talent_id,
      category: "bookings",
      title: "A decision has been made on a booking",
      body: "Our team has reviewed the case. Open the booking to read the outcome.",
      link: `/app/talent/bookings/${booking.id}`,
      dedupeKey: `case:${caseId}:resolved:talent`,
    });
    await emit("dispute.resolved", { type: "financial_case", id: caseId }, { case_id: caseId, booking_id: booking.id, outcome: input.outcome });
    afterCommit(async () => {
      await deliverProviderWebhooks();
    });
  });
}

export async function assignCase(actor: Actor, caseId: string): Promise<void> {
  requireStaff(actor, "disputes.triage");
  const changed = await exec(
    "UPDATE financial_cases SET state = 'investigating', assigned_to = $2, updated_at = now() WHERE id = $1 AND state IN ('open', 'investigating')",
    [caseId, actor.accountId],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "case.assigned", objectType: "financial_case", objectId: caseId });
}

export async function addCaseNote(actor: Actor, caseId: string, body: string): Promise<void> {
  requireStaff(actor, "disputes.view");
  const exists = await maybeOne("SELECT 1 FROM financial_cases WHERE id = $1", [caseId]);
  if (!exists) throw notFound();
  await exec("INSERT INTO case_notes (object_type, object_id, author_id, body) VALUES ('financial_case', $1, $2, $3)", [caseId, actor.accountId, body]);
}

export async function listCases(actor: Actor, filter: { state?: string; kind?: string } = {}, page?: Partial<Page>): Promise<CaseView[]> {
  requireStaff(actor, "disputes.view");
  const { limit, offset } = clampPage(page);
  return q<CaseView>(
    `${CASE_SELECT}
      WHERE ($1::text IS NULL OR c.state = $1 OR ($1 = 'active' AND c.state IN ('open', 'investigating')))
        AND ($2::text IS NULL OR c.kind = $2)
      ORDER BY CASE WHEN c.state IN ('open', 'investigating') THEN 0 ELSE 1 END, c.created_at DESC LIMIT $3 OFFSET $4`,
    [filter.state ?? null, filter.kind ?? null, limit, offset],
  );
}

export async function getCase(actor: Actor, caseId: string) {
  requireStaff(actor, "disputes.view");
  const record = await maybeOne<CaseView & { opened_by_name: string | null; decided_by_name: string | null; assigned_to_name: string | null; policy_version: string }>(
    `SELECT x.*, o.display_name AS opened_by_name, d.display_name AS decided_by_name, s.display_name AS assigned_to_name, c2.policy_version
       FROM (${CASE_SELECT}) x JOIN financial_cases c2 ON c2.id = x.id
       LEFT JOIN accounts o ON o.id = c2.opened_by LEFT JOIN accounts d ON d.id = c2.decided_by LEFT JOIN accounts s ON s.id = c2.assigned_to
      WHERE x.id = $1`,
    [caseId],
  );
  if (!record) throw notFound();
  const money = await one<{ paid_minor: number; refunded_minor: number; talent_net_minor: number; transfer_state: string | null; transfer_minor: number | null; base_minor: number; buyer_fee_minor: number; talent_fee_minor: number }>(
    `SELECT coalesce((SELECT sum(amount_minor) FROM payment_attempts p WHERE p.booking_id = b.id AND p.captured_at IS NOT NULL), 0)::bigint AS paid_minor,
            coalesce((SELECT sum(refunded_minor) FROM payment_attempts p WHERE p.booking_id = b.id), 0)::bigint AS refunded_minor,
            b.talent_net_minor, b.base_minor, b.buyer_fee_minor, b.talent_fee_minor,
            (SELECT state FROM transfers t WHERE t.booking_id = b.id) AS transfer_state,
            (SELECT amount_minor FROM transfers t WHERE t.booking_id = b.id) AS transfer_minor
       FROM bookings b WHERE b.id = $1`,
    [record.booking_id],
  );
  const notes = await q<{ id: string; body: string; created_at: string; author: string }>(
    `SELECT n.id, n.body, n.created_at, a.display_name AS author FROM case_notes n JOIN accounts a ON a.id = n.author_id
      WHERE n.object_type = 'financial_case' AND n.object_id = $1 ORDER BY n.created_at`,
    [caseId],
  );
  const refunds = await q<{ id: string; amount_minor: number; state: string; created_at: string }>(
    "SELECT id, amount_minor, state, created_at FROM refunds WHERE case_id = $1 ORDER BY created_at",
    [caseId],
  );
  await audit({ actor, action: "case.viewed", objectType: "financial_case", objectId: caseId });
  return { ...record, money, notes, refunds };
}

/* ───────────── Views for buyers and specialists ───────────── */

export interface PaymentHistoryItem {
  id: string;
  booking_id: string;
  booking_title: string;
  amount_minor: number;
  refunded_minor: number;
  currency: string;
  state: string;
  created_at: string;
  captured_at: string | null;
  provider: string;
}

async function listPaymentHistoryUnscoped(actor: Actor, scope: { orgId?: string }, page?: Partial<Page>): Promise<PaymentHistoryItem[]> {
  const { limit, offset } = clampPage(page);
  if (scope.orgId) assertBuyerScope(actor, { buyer_id: "", org_id: scope.orgId }, "org.billing.view");
  return q<PaymentHistoryItem>(
    `SELECT p.id, p.booking_id, (b.scope_snapshot ->> 'title') AS booking_title, p.amount_minor, p.refunded_minor, p.currency, p.state,
            p.created_at, p.captured_at, p.provider
       FROM payment_attempts p JOIN bookings b ON b.id = p.booking_id
      WHERE ${scope.orgId ? "b.org_id = $1" : "b.buyer_id = $1 AND b.org_id IS NULL"}
      ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`,
    [scope.orgId ?? actor.accountId, limit, offset],
  );
}

export interface InvoiceView {
  id: string;
  number: string;
  kind: string;
  booking_id: string;
  currency: string;
  lines: InvoiceLine[];
  subtotal_minor: number;
  tax_minor: number;
  total_minor: number;
  billed_to: Record<string, unknown>;
  issued_at: string;
  booking_title: string;
}

const INVOICE_SELECT = `SELECT i.id, i.number, i.kind, i.booking_id, i.currency, i.lines, i.subtotal_minor, i.tax_minor, i.total_minor,
    i.billed_to, i.issued_at, (b.scope_snapshot ->> 'title') AS booking_title
  FROM invoices i JOIN bookings b ON b.id = i.booking_id`;

async function listInvoicesUnscoped(actor: Actor, scope: { orgId?: string }, page?: Partial<Page>): Promise<InvoiceView[]> {
  const { limit, offset } = clampPage(page);
  if (scope.orgId) {
    assertBuyerScope(actor, { buyer_id: "", org_id: scope.orgId }, "org.billing.view");
    return q<InvoiceView>(`${INVOICE_SELECT} WHERE i.org_id = $1 ORDER BY i.issued_at DESC LIMIT $2 OFFSET $3`, [scope.orgId, limit, offset]);
  }
  return q<InvoiceView>(`${INVOICE_SELECT} WHERE i.account_id = $1 ORDER BY i.issued_at DESC LIMIT $2 OFFSET $3`, [actor.accountId, limit, offset]);
}

export async function getInvoice(actor: Actor, invoiceId: string): Promise<InvoiceView> {
  const row = await maybeOne<InvoiceView & { account_id: string | null; org_id: string | null }>(
    `SELECT x.*, i2.account_id, i2.org_id FROM (${INVOICE_SELECT}) x JOIN invoices i2 ON i2.id = x.id WHERE x.id = $1`,
    [invoiceId],
  );
  if (!row) throw notFound();
  if (actor.kind === "staff") {
    requireStaff(actor, "finance.view");
  } else if (row.org_id) {
    assertBuyerScope(actor, { buyer_id: "", org_id: row.org_id }, "org.billing.view");
  } else if (row.account_id !== actor.accountId) {
    throw notFound();
  }
  const { account_id: _a, org_id: _o, ...view } = row;
  return view;
}

export interface EarningView {
  transfer_id: string;
  booking_id: string;
  booking_title: string;
  booking_state: string;
  gross_minor: number;
  commission_minor: number;
  net_minor: number;
  payable_minor: number;
  currency: string;
  state: string;
  hold_reason: string | null;
  failure_reason: string | null;
  provider_ref: string | null;
  paid_at: string | null;
  created_at: string;
}

/** TAL-04: gross, commission, net and payout status, straight from the records the ledger is built on. */
export async function listEarnings(actor: Actor, page?: Partial<Page>): Promise<{ items: EarningView[]; summary: { paidMinor: number; upcomingMinor: number; heldMinor: number; payoutReady: boolean } }> {
  requireMember(actor);
  const { limit, offset } = clampPage(page);
  const items = await q<EarningView>(
    `SELECT x.id AS transfer_id, x.booking_id, (b.scope_snapshot ->> 'title') AS booking_title, b.state AS booking_state,
            b.base_minor AS gross_minor, b.talent_fee_minor AS commission_minor, b.talent_net_minor AS net_minor,
            x.amount_minor AS payable_minor, x.currency, x.state, x.hold_reason, x.failure_reason, x.provider_ref, x.paid_at, x.created_at
       FROM transfers x JOIN bookings b ON b.id = x.booking_id
      WHERE x.talent_id = $1 ORDER BY x.created_at DESC LIMIT $2 OFFSET $3`,
    [actor.accountId, limit, offset],
  );
  const summary = await one<{ paid: number; upcoming: number; held: number; payout_ready: boolean }>(
    `SELECT coalesce(sum(amount_minor) FILTER (WHERE state = 'paid'), 0)::bigint AS paid,
            coalesce(sum(amount_minor) FILTER (WHERE state IN ('not_eligible', 'eligible', 'pending')), 0)::bigint AS upcoming,
            coalesce(sum(amount_minor) FILTER (WHERE state IN ('held', 'failed')), 0)::bigint AS held,
            coalesce((SELECT payout_ready FROM talent_profiles WHERE account_id = $1), false) AS payout_ready
       FROM transfers WHERE talent_id = $1`,
    [actor.accountId],
  );
  return { items, summary: { paidMinor: summary.paid, upcomingMinor: summary.upcoming, heldMinor: summary.held, payoutReady: summary.payout_ready } };
}

/* ───────────── Finance console ───────────── */

export async function listTransactions(actor: Actor, filter: { state?: string } = {}, page?: Partial<Page>) {
  requireStaff(actor, "finance.view");
  const { limit, offset } = clampPage(page);
  return q<{
    id: string;
    booking_id: string;
    booking_title: string;
    buyer_type: string;
    amount_minor: number;
    refunded_minor: number;
    base_minor: number;
    platform_fee_minor: number;
    talent_net_minor: number;
    currency: string;
    state: string;
    provider: string;
    provider_payment_ref: string | null;
    created_at: string;
    captured_at: string | null;
  }>(
    `SELECT p.id, p.booking_id, (b.scope_snapshot ->> 'title') AS booking_title,
            CASE WHEN b.org_id IS NULL THEN 'student' ELSE 'partner' END AS buyer_type,
            p.amount_minor, p.refunded_minor, b.base_minor, (b.buyer_fee_minor + b.talent_fee_minor) AS platform_fee_minor,
            b.talent_net_minor, p.currency, p.state, p.provider, p.provider_payment_ref, p.created_at, p.captured_at
       FROM payment_attempts p JOIN bookings b ON b.id = p.booking_id
      WHERE ($1::text IS NULL OR p.state = $1)
      ORDER BY p.created_at DESC LIMIT $2 OFFSET $3`,
    [filter.state ?? null, limit, offset],
  );
}

export async function listTransfers(actor: Actor, filter: { state?: string } = {}, page?: Partial<Page>) {
  requireStaff(actor, "finance.view");
  const { limit, offset } = clampPage(page);
  return q<{
    id: string;
    booking_id: string;
    booking_title: string;
    booking_state: string;
    talent_name: string;
    amount_minor: number;
    currency: string;
    state: string;
    hold_reason: string | null;
    failure_reason: string | null;
    provider_ref: string | null;
    open_cases: number;
    released_at: string | null;
    paid_at: string | null;
    updated_at: string;
  }>(
    `SELECT x.id, x.booking_id, (b.scope_snapshot ->> 'title') AS booking_title, b.state AS booking_state, t.display_name AS talent_name,
            x.amount_minor, x.currency, x.state, x.hold_reason, x.failure_reason, x.provider_ref,
            (SELECT count(*)::int FROM financial_cases c WHERE c.booking_id = b.id AND c.state IN ('open', 'investigating')) AS open_cases,
            x.released_at, x.paid_at, x.updated_at
       FROM transfers x JOIN bookings b ON b.id = x.booking_id JOIN talent_profiles t ON t.account_id = x.talent_id
      WHERE ($1::text IS NULL OR x.state = $1)
      ORDER BY CASE x.state WHEN 'eligible' THEN 0 WHEN 'failed' THEN 1 WHEN 'held' THEN 2 WHEN 'pending' THEN 3 ELSE 4 END, x.updated_at DESC
      LIMIT $2 OFFSET $3`,
    [filter.state ?? null, limit, offset],
  );
}

export async function listFinanceExceptions(actor: Actor, filter: { state?: string } = {}, page?: Partial<Page>) {
  requireStaff(actor, "finance.view");
  const { limit, offset } = clampPage(page);
  return q<{ id: string; kind: string; booking_id: string | null; reference: string | null; detail: Record<string, unknown>; state: string; resolution_note: string | null; created_at: string; resolved_at: string | null }>(
    `SELECT id, kind, booking_id, reference, detail, state, resolution_note, created_at, resolved_at
       FROM finance_exceptions WHERE ($1::text IS NULL OR state = $1)
      ORDER BY (state = 'open') DESC, created_at DESC LIMIT $2 OFFSET $3`,
    [filter.state ?? null, limit, offset],
  );
}

export async function resolveFinanceException(actor: Actor, exceptionId: string, note: string): Promise<void> {
  requireStaff(actor, "finance.reconcile");
  const changed = await exec(
    "UPDATE finance_exceptions SET state = 'resolved', resolved_by = $2, resolved_at = now(), resolution_note = $3 WHERE id = $1 AND state = 'open'",
    [exceptionId, actor.accountId, note],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "finance.exception_resolved", objectType: "finance_exception", objectId: exceptionId, reason: note });
}

export interface LedgerSummary {
  accounts: Array<{ code: string; name: string; kind: string; debit_minor: number; credit_minor: number; balance_minor: number }>;
  balanced: boolean;
  entries: number;
}

/** Trial balance. Total debits always equal total credits; if they do not, something bypassed the posting procedure. */
export async function getLedgerSummary(actor: Actor): Promise<LedgerSummary> {
  requireStaff(actor, "finance.view");
  const accounts = await q<{ code: string; name: string; kind: string; debit_minor: number; credit_minor: number }>(
    `SELECT a.code, a.name, a.kind, coalesce(sum(l.debit_minor), 0)::bigint AS debit_minor, coalesce(sum(l.credit_minor), 0)::bigint AS credit_minor
       FROM ledger_accounts a LEFT JOIN journal_lines l ON l.account_code = a.code
      GROUP BY a.code, a.name, a.kind ORDER BY a.kind, a.code`,
  );
  const entries = await one<{ n: number }>("SELECT count(*)::int AS n FROM journal_entries");
  const withBalance = accounts.map((a) => ({
    ...a,
    balance_minor: a.kind === "asset" || a.kind === "expense" ? a.debit_minor - a.credit_minor : a.credit_minor - a.debit_minor,
  }));
  const totalDebit = accounts.reduce((sum, a) => sum + a.debit_minor, 0);
  const totalCredit = accounts.reduce((sum, a) => sum + a.credit_minor, 0);
  return { accounts: withBalance, balanced: totalDebit === totalCredit, entries: entries.n };
}

export async function listJournal(actor: Actor, filter: { bookingId?: string } = {}, page?: Partial<Page>) {
  requireStaff(actor, "finance.view");
  const { limit, offset } = clampPage(page);
  return q<{ id: string; booking_id: string | null; external_key: string; kind: string; currency: string; memo: string | null; posted_at: string; lines: Array<{ account: string; debit_minor: number; credit_minor: number }> }>(
    `SELECT e.id, e.booking_id, e.external_key, e.kind, e.currency, e.memo, e.posted_at,
            (SELECT json_agg(json_build_object('account', l.account_code, 'debit_minor', l.debit_minor, 'credit_minor', l.credit_minor) ORDER BY l.line_no)
               FROM journal_lines l WHERE l.entry_id = e.id) AS lines
       FROM journal_entries e
      WHERE ($1::uuid IS NULL OR e.booking_id = $1)
      ORDER BY e.posted_at DESC LIMIT $2 OFFSET $3`,
    [filter.bookingId ?? null, limit, offset],
  );
}

export interface ReconciliationReport {
  runId: string;
  checkedPayments: number;
  checkedRefunds: number;
  checkedTransfers: number;
  mismatches: Array<{ kind: string; reference: string; detail: string }>;
  ledgerClearingMinor: number;
  providerBalanceMinor: number;
}

/**
 * PAY-03: reconciles platform records and the ledger's clearing balance
 * against the provider's own records. Every mismatch becomes a finance
 * exception; nothing is auto-corrected.
 */
export async function runReconciliation(actor: Actor | null): Promise<ReconciliationReport> {
  if (actor) requireStaff(actor, "finance.reconcile");
  const provider = paymentProvider();
  const snapshot = await provider.snapshotForReconciliation();
  const mismatches: ReconciliationReport["mismatches"] = [];

  const payments = await q<{ ref: string | null; amount_minor: number; state: string }>(
    "SELECT provider_payment_ref AS ref, amount_minor, state FROM payment_attempts WHERE provider = $1 AND captured_at IS NOT NULL",
    [provider.name],
  );
  const refunds = await q<{ ref: string | null; amount_minor: number }>(
    "SELECT r.provider_ref AS ref, r.amount_minor FROM refunds r WHERE r.state = 'succeeded'",
  );
  const transfers = await q<{ ref: string | null; amount_minor: number }>("SELECT provider_ref AS ref, amount_minor FROM transfers WHERE state = 'paid'");

  const compare = (
    label: string,
    ours: Array<{ ref: string | null; amount_minor: number }>,
    theirs: Array<{ ref: string; amountMinor: number; status: string }>,
    settledStatus: string,
  ) => {
    const provided = new Map(theirs.filter((t) => t.status === settledStatus).map((t) => [t.ref, t]));
    for (const item of ours) {
      if (!item.ref) {
        mismatches.push({ kind: label, reference: "(no provider reference)", detail: "Platform record has no provider reference" });
        continue;
      }
      const match = provided.get(item.ref);
      if (!match) mismatches.push({ kind: label, reference: item.ref, detail: "Recorded on the platform but not settled at the provider" });
      else if (match.amountMinor !== item.amount_minor) {
        mismatches.push({ kind: label, reference: item.ref, detail: `Amount differs: platform ${item.amount_minor}, provider ${match.amountMinor}` });
      }
      provided.delete(item.ref);
    }
    for (const ref of provided.keys()) {
      mismatches.push({ kind: label, reference: ref, detail: "Settled at the provider but not recorded on the platform" });
    }
  };
  compare("payment", payments, snapshot.payments, "paid");
  compare("refund", refunds, snapshot.refunds, "succeeded");
  compare("transfer", transfers, snapshot.transfers, "paid");

  const clearing = await one<{ balance: number }>(
    "SELECT coalesce(sum(debit_minor) - sum(credit_minor), 0)::bigint AS balance FROM journal_lines WHERE account_code = 'psp_clearing'",
  );
  const providerBalance = snapshot.balanceMinor;
  if (clearing.balance !== providerBalance) {
    mismatches.push({ kind: "balance", reference: "psp_clearing", detail: `Ledger clearing ${clearing.balance} differs from provider balance ${providerBalance}` });
  }

  const run = await one<{ id: string }>(
    `INSERT INTO reconciliation_runs (provider, run_by, checked_payments, checked_refunds, checked_transfers, mismatches,
                                      ledger_clearing_minor, provider_balance_minor, summary)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [provider.name, actor?.accountId ?? null, payments.length, refunds.length, transfers.length, mismatches.length, clearing.balance, providerBalance, JSON.stringify({ mismatches })],
  );
  for (const mismatch of mismatches) {
    await raiseException("reconciliation_mismatch", {
      reference: mismatch.reference,
      detail: { kind: mismatch.kind, detail: mismatch.detail, run_id: run.id },
      dedupeKey: `recon:${mismatch.kind}:${mismatch.reference}:${mismatch.detail}`,
    });
  }
  if (actor) await audit({ actor, action: "finance.reconciliation_run", objectType: "reconciliation_run", objectId: run.id, metadata: { mismatches: mismatches.length } });
  return {
    runId: run.id,
    checkedPayments: payments.length,
    checkedRefunds: refunds.length,
    checkedTransfers: transfers.length,
    mismatches,
    ledgerClearingMinor: clearing.balance,
    providerBalanceMinor: providerBalance,
  };
}

export async function listReconciliationRuns(actor: Actor) {
  requireStaff(actor, "finance.view");
  return q<{ id: string; provider: string; checked_payments: number; checked_refunds: number; checked_transfers: number; mismatches: number; ledger_clearing_minor: number; provider_balance_minor: number; created_at: string }>(
    `SELECT id, provider, checked_payments, checked_refunds, checked_transfers, mismatches, ledger_clearing_minor, provider_balance_minor, created_at
       FROM reconciliation_runs ORDER BY created_at DESC LIMIT 20`,
  );
}

/** Used by the ops overview and by tests. */
export async function countOpenFinanceWork(): Promise<{ cases: number; exceptions: number; payouts: number }> {
  const row = await one<{ cases: number; exceptions: number; payouts: number }>(
    `SELECT (SELECT count(*)::int FROM financial_cases WHERE state IN ('open', 'investigating')) AS cases,
            (SELECT count(*)::int FROM finance_exceptions WHERE state = 'open') AS exceptions,
            (SELECT count(*)::int FROM transfers WHERE state IN ('eligible', 'failed')) AS payouts`,
  );
  return row;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listPaymentHistory(...args: Parameters<typeof listPaymentHistoryUnscoped>): ReturnType<typeof listPaymentHistoryUnscoped> {
  const orgId = args[1].orgId;
  return (orgId ? withOrgScope(orgId, () => listPaymentHistoryUnscoped(...args)) : listPaymentHistoryUnscoped(...args)) as ReturnType<typeof listPaymentHistoryUnscoped>;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listInvoices(...args: Parameters<typeof listInvoicesUnscoped>): ReturnType<typeof listInvoicesUnscoped> {
  const orgId = args[1].orgId;
  return (orgId ? withOrgScope(orgId, () => listInvoicesUnscoped(...args)) : listInvoicesUnscoped(...args)) as ReturnType<typeof listInvoicesUnscoped>;
}
