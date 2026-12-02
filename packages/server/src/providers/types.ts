/**
 * Payment provider port. The platform never holds funds or card details: a
 * provider hosts checkout, moves money and reports what happened through
 * signed webhooks. Swapping providers means implementing this interface.
 */

export interface CheckoutRequest {
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  bookingId: string;
  description: string;
  returnUrl: string;
}

export interface CheckoutSession {
  sessionRef: string;
  /** Where the buyer completes payment. Hosted by the provider. */
  checkoutUrl: string;
}

export type CheckoutStatus = "open" | "paid" | "failed" | "expired";

export type ProviderEventType =
  | "checkout.paid"
  | "checkout.failed"
  | "refund.succeeded"
  | "refund.failed"
  | "transfer.paid"
  | "transfer.failed"
  | "payment.chargeback";

export interface ProviderEvent {
  id: string;
  type: ProviderEventType;
  /** The provider's reference for the object the event is about. */
  objectRef: string;
  /** For checkout events: the payment created by the session. */
  paymentRef?: string;
  amountMinor: number;
  currency: string;
  reason?: string;
  createdAt: string;
}

export interface SignedProviderEvent {
  body: string;
  signature: string;
}

export interface ReconciliationSnapshot {
  payments: Array<{ ref: string; amountMinor: number; currency: string; status: string }>;
  refunds: Array<{ ref: string; amountMinor: number; currency: string; status: string }>;
  transfers: Array<{ ref: string; amountMinor: number; currency: string; status: string }>;
  /** Funds the provider reports holding for the platform: payments − refunds − transfers. */
  balanceMinor: number;
}

export interface PaymentProvider {
  readonly name: string;
  /** True for providers that do not move real money. Interfaces must label these clearly. */
  readonly simulated: boolean;
  createCheckout(request: CheckoutRequest): Promise<CheckoutSession>;
  getCheckoutStatus(sessionRef: string): Promise<CheckoutStatus>;
  refund(request: { idempotencyKey: string; paymentRef: string; amountMinor: number; currency: string }): Promise<{ refundRef: string }>;
  transfer(request: {
    idempotencyKey: string;
    destinationRef: string;
    amountMinor: number;
    currency: string;
    bookingId: string;
  }): Promise<{ transferRef: string }>;
  /** Starts payout onboarding (KYC is the provider's responsibility). */
  onboardPayee(accountId: string): Promise<{ accountRef: string; ready: boolean }>;
  /** Verifies the signature over the raw body and parses the event. Throws if it does not verify. */
  verifyWebhook(rawBody: string, signatureHeader: string | null): ProviderEvent;
  snapshotForReconciliation(): Promise<ReconciliationSnapshot>;
}
