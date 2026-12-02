/**
 * SIMULATED payment provider — no money moves, no card details are ever requested.
 *
 * It exists because the real provider, company jurisdiction and payout
 * corridors are not yet approved (BRD-001 D05/D06). It behaves like a real
 * marketplace PSP at the integration boundary:
 *   - hosted checkout sessions addressed by an unguessable reference,
 *   - idempotent operations keyed by the platform's idempotency key,
 *   - asynchronous, HMAC-signed, at-least-once webhooks,
 *   - its own record of payments, refunds and transfers to reconcile against.
 *
 * Its books live in the separate `afterclass_sim` schema. Nothing in the
 * platform schema is ever written from here.
 */
import { loadConfig } from "../config";
import { randomToken, signPayload, verifySignedPayload } from "../crypto";
import { exec, maybeOne, one, q } from "../db";
import type {
  CheckoutRequest,
  CheckoutSession,
  CheckoutStatus,
  PaymentProvider,
  ProviderEvent,
  ProviderEventType,
  ReconciliationSnapshot,
  SignedProviderEvent,
} from "./types";

export const SIMULATED_SIGNATURE_HEADER = "x-simulated-signature";

interface SimObject {
  ref: string;
  kind: "checkout" | "payment" | "refund" | "transfer" | "chargeback";
  status: string;
  amount_minor: number;
  currency: string;
  parent_ref: string | null;
  metadata: Record<string, unknown>;
}

/** Test and demo hooks: force the next transfer or refund to fail, as a real provider sometimes does. */
const behaviour = { nextTransfer: "succeed" as "succeed" | "fail", nextRefund: "succeed" as "succeed" | "fail" };

export function setSimulatedBehaviour(next: Partial<typeof behaviour>): void {
  Object.assign(behaviour, next);
}

async function raise(type: ProviderEventType, object: { ref: string; amount_minor: number; currency: string }, extra: Partial<ProviderEvent> = {}): Promise<void> {
  const event: ProviderEvent = {
    id: `evt_sim_${randomToken(12)}`,
    type,
    objectRef: object.ref,
    amountMinor: object.amount_minor,
    currency: object.currency,
    createdAt: new Date().toISOString(),
    ...extra,
  };
  await exec("INSERT INTO afterclass_sim.provider_events (id, body) VALUES ($1, $2)", [event.id, JSON.stringify(event)]);
}

async function findByIdempotencyKey(key: string): Promise<SimObject | null> {
  return maybeOne<SimObject>(
    "SELECT ref, kind, status, amount_minor, currency, parent_ref, metadata FROM afterclass_sim.provider_objects WHERE idempotency_key = $1",
    [key],
  );
}

export const simulatedProvider: PaymentProvider = {
  name: "simulated",
  simulated: true,

  async createCheckout(request: CheckoutRequest): Promise<CheckoutSession> {
    const existing = await findByIdempotencyKey(request.idempotencyKey);
    const ref =
      existing?.ref ??
      (
        await one<{ ref: string }>(
          `INSERT INTO afterclass_sim.provider_objects (ref, kind, status, amount_minor, currency, idempotency_key, metadata)
           VALUES ($1, 'checkout', 'open', $2, $3, $4, $5) RETURNING ref`,
          [
            `cs_sim_${randomToken(24)}`,
            request.amountMinor,
            request.currency,
            request.idempotencyKey,
            JSON.stringify({ booking_id: request.bookingId, description: request.description, return_url: request.returnUrl }),
          ],
        )
      ).ref;
    return { sessionRef: ref, checkoutUrl: `${loadConfig().appUrl}/sandbox/checkout/${ref}` };
  },

  async getCheckoutStatus(sessionRef: string): Promise<CheckoutStatus> {
    const row = await maybeOne<{ status: CheckoutStatus }>(
      "SELECT status FROM afterclass_sim.provider_objects WHERE ref = $1 AND kind = 'checkout'",
      [sessionRef],
    );
    return row?.status ?? "expired";
  },

  async refund(request): Promise<{ refundRef: string }> {
    const existing = await findByIdempotencyKey(request.idempotencyKey);
    if (existing) return { refundRef: existing.ref };
    const payment = await maybeOne<SimObject>(
      "SELECT ref, kind, status, amount_minor, currency, parent_ref, metadata FROM afterclass_sim.provider_objects WHERE ref = $1 AND kind = 'payment'",
      [request.paymentRef],
    );
    if (!payment) throw new Error(`Simulated provider: unknown payment ${request.paymentRef}`);
    const fail = behaviour.nextRefund === "fail";
    behaviour.nextRefund = "succeed";
    const refund = await one<{ ref: string; amount_minor: number; currency: string }>(
      `INSERT INTO afterclass_sim.provider_objects (ref, kind, status, amount_minor, currency, idempotency_key, parent_ref)
       VALUES ($1, 'refund', $2, $3, $4, $5, $6) RETURNING ref, amount_minor, currency`,
      [`re_sim_${randomToken(18)}`, fail ? "failed" : "succeeded", request.amountMinor, request.currency, request.idempotencyKey, payment.ref],
    );
    await raise(fail ? "refund.failed" : "refund.succeeded", refund, fail ? { reason: "Simulated refund failure" } : {});
    return { refundRef: refund.ref };
  },

  async transfer(request): Promise<{ transferRef: string }> {
    const existing = await findByIdempotencyKey(request.idempotencyKey);
    if (existing) return { transferRef: existing.ref };
    const fail = behaviour.nextTransfer === "fail";
    behaviour.nextTransfer = "succeed";
    const transfer = await one<{ ref: string; amount_minor: number; currency: string }>(
      `INSERT INTO afterclass_sim.provider_objects (ref, kind, status, amount_minor, currency, idempotency_key, metadata)
       VALUES ($1, 'transfer', $2, $3, $4, $5, $6) RETURNING ref, amount_minor, currency`,
      [
        `tr_sim_${randomToken(18)}`,
        fail ? "failed" : "paid",
        request.amountMinor,
        request.currency,
        request.idempotencyKey,
        JSON.stringify({ destination: request.destinationRef, booking_id: request.bookingId }),
      ],
    );
    await raise(fail ? "transfer.failed" : "transfer.paid", transfer, fail ? { reason: "Simulated payout failure: destination account rejected the transfer" } : {});
    return { transferRef: transfer.ref };
  },

  async onboardPayee(accountId: string): Promise<{ accountRef: string; ready: boolean }> {
    return { accountRef: `acct_sim_${accountId.replace(/-/g, "").slice(0, 20)}`, ready: true };
  },

  verifyWebhook(rawBody: string, signatureHeader: string | null): ProviderEvent {
    const check = verifySignedPayload(loadConfig().payments.simulatedWebhookSecret, rawBody, signatureHeader);
    if (!check.ok) throw new Error(`signature ${check.reason}`);
    const event = JSON.parse(rawBody) as ProviderEvent;
    if (!event.id || !event.type || !event.objectRef || !Number.isSafeInteger(event.amountMinor)) {
      throw new Error("malformed event");
    }
    return event;
  },

  async snapshotForReconciliation(): Promise<ReconciliationSnapshot> {
    const rows = await q<{ ref: string; kind: string; status: string; amount_minor: number; currency: string }>(
      "SELECT ref, kind, status, amount_minor, currency FROM afterclass_sim.provider_objects WHERE kind IN ('payment', 'refund', 'transfer', 'chargeback')",
    );
    const pick = (kind: string) =>
      rows.filter((r) => r.kind === kind).map((r) => ({ ref: r.ref, amountMinor: r.amount_minor, currency: r.currency, status: r.status }));
    const sum = (kind: string, status: string) =>
      rows.filter((r) => r.kind === kind && r.status === status).reduce((total, r) => total + r.amount_minor, 0);
    return {
      payments: pick("payment"),
      refunds: pick("refund"),
      transfers: pick("transfer"),
      balanceMinor: sum("payment", "paid") - sum("refund", "succeeded") - sum("transfer", "paid") - sum("chargeback", "lost"),
    };
  },
};

/* ───────────── The simulated provider's own hosted checkout ───────────── */

export interface SimulatedCheckoutView {
  sessionRef: string;
  status: CheckoutStatus;
  amountMinor: number;
  currency: string;
  description: string;
  returnUrl: string;
}

export async function getSimulatedCheckout(sessionRef: string): Promise<SimulatedCheckoutView | null> {
  const row = await maybeOne<SimObject>(
    "SELECT ref, kind, status, amount_minor, currency, parent_ref, metadata FROM afterclass_sim.provider_objects WHERE ref = $1 AND kind = 'checkout'",
    [sessionRef],
  );
  if (!row) return null;
  return {
    sessionRef: row.ref,
    status: row.status as CheckoutStatus,
    amountMinor: row.amount_minor,
    currency: row.currency,
    description: String(row.metadata.description ?? "AfterClass booking"),
    returnUrl: String(row.metadata.return_url ?? loadConfig().appUrl),
  };
}

/**
 * What happens when the "buyer" presses a button on the simulated checkout
 * page. The provider records the outcome on its side and raises a webhook;
 * the platform only learns about it by receiving and verifying that webhook.
 */
export async function completeSimulatedCheckout(sessionRef: string, outcome: "success" | "failure"): Promise<void> {
  const session = await maybeOne<SimObject>(
    "UPDATE afterclass_sim.provider_objects SET status = $2, updated_at = now() WHERE ref = $1 AND kind = 'checkout' AND status = 'open' RETURNING ref, kind, status, amount_minor, currency, parent_ref, metadata",
    [sessionRef, outcome === "success" ? "paid" : "failed"],
  );
  if (!session) return; // Already completed: pressing the button twice does nothing.
  if (outcome === "failure") {
    await raise("checkout.failed", session, { reason: "Simulated card decline" });
    return;
  }
  const payment = await one<{ ref: string }>(
    `INSERT INTO afterclass_sim.provider_objects (ref, kind, status, amount_minor, currency, parent_ref, metadata)
     VALUES ($1, 'payment', 'paid', $2, $3, $4, $5) RETURNING ref`,
    [`pay_sim_${randomToken(18)}`, session.amount_minor, session.currency, session.ref, JSON.stringify(session.metadata)],
  );
  await raise("checkout.paid", session, { paymentRef: payment.ref });
}

export async function raiseSimulatedChargeback(paymentRef: string, reason: string): Promise<void> {
  const payment = await maybeOne<SimObject>(
    "SELECT ref, kind, status, amount_minor, currency, parent_ref, metadata FROM afterclass_sim.provider_objects WHERE ref = $1 AND kind = 'payment'",
    [paymentRef],
  );
  if (!payment) throw new Error(`Simulated provider: unknown payment ${paymentRef}`);
  const refunded = await one<{ total: number }>(
    "SELECT coalesce(sum(amount_minor), 0)::bigint AS total FROM afterclass_sim.provider_objects WHERE kind = 'refund' AND status = 'succeeded' AND parent_ref = $1",
    [paymentRef],
  );
  const disputed = payment.amount_minor - refunded.total;
  if (disputed <= 0) return;
  // The provider takes back whatever of the payment has not already been refunded.
  await exec(
    `INSERT INTO afterclass_sim.provider_objects (ref, kind, status, amount_minor, currency, parent_ref)
     VALUES ($1, 'chargeback', 'lost', $2, $3, $4)`,
    [`cb_sim_${randomToken(18)}`, disputed, payment.currency, paymentRef],
  );
  await raise("payment.chargeback", { ...payment, amount_minor: disputed }, { reason });
}

/** Events the provider still has to deliver, signed at the moment of delivery. */
export async function takeUndeliveredSimulatedEvents(limit = 25): Promise<Array<SignedProviderEvent & { id: string }>> {
  const rows = await q<{ id: string; body: string }>(
    `UPDATE afterclass_sim.provider_events SET attempts = attempts + 1
      WHERE id IN (SELECT id FROM afterclass_sim.provider_events WHERE delivered_at IS NULL AND attempts < 10 ORDER BY created_at LIMIT $1 FOR UPDATE SKIP LOCKED)
      RETURNING id, body`,
    [limit],
  );
  const secret = loadConfig().payments.simulatedWebhookSecret;
  return rows.map((row) => ({ id: row.id, body: row.body, signature: signPayload(secret, row.body) }));
}

export async function markSimulatedEventDelivered(id: string): Promise<void> {
  await exec("UPDATE afterclass_sim.provider_events SET delivered_at = now() WHERE id = $1", [id]);
}
