/**
 * One place that turns lifecycle states into words and tones, so a state
 * reads the same in every workspace.
 */
import {
  BOOKING_STATE_LABEL,
  PROPOSAL_STATE_LABEL,
  REQUEST_STATE_LABEL,
  TRANSFER_STATE_LABEL,
  bookingTone,
  calculateFees,
  formatBps,
  requestTone,
  type BookingState,
  type FeeBreakdown,
  type ProposalState,
  type RequestState,
  type StatusTone,
  type TransferState,
} from "@afterclass/core";
import { StatusPill } from "@/components/ui/primitives";
import { money } from "@/lib/format";

export function RequestStatus({ state }: { state: string }) {
  return <StatusPill tone={requestTone(state as RequestState)}>{REQUEST_STATE_LABEL[state as RequestState] ?? state}</StatusPill>;
}

export function BookingStatus({ state, perspective }: { state: string; perspective?: "buyer" | "talent" | "staff" }) {
  const label =
    state === "completion_pending" && perspective !== "buyer" ? "Awaiting buyer confirmation" : (BOOKING_STATE_LABEL[state as BookingState] ?? state);
  return <StatusPill tone={bookingTone(state as BookingState)}>{label}</StatusPill>;
}

export function ProposalStatus({ state, moderation, expired }: { state: string; moderation?: string; expired?: boolean }) {
  if (state === "submitted" && moderation === "pending") return <StatusPill tone="info">In review</StatusPill>;
  if (state === "submitted" && expired) return <StatusPill tone="neutral">Expired</StatusPill>;
  const tone: StatusTone = state === "selected" ? "positive" : state === "submitted" ? "info" : state === "rejected" ? "danger" : "neutral";
  const label = state === "submitted" ? "With the buyer" : (PROPOSAL_STATE_LABEL[state as ProposalState] ?? state);
  return <StatusPill tone={tone}>{label}</StatusPill>;
}

export function PayoutStatus({ state }: { state: string }) {
  const tone: StatusTone = state === "paid" ? "positive" : state === "failed" ? "danger" : state === "held" ? "warning" : state === "cancelled" || state === "reversed" ? "neutral" : "info";
  return <StatusPill tone={tone}>{TRANSFER_STATE_LABEL[state as TransferState] ?? state}</StatusPill>;
}

export function PaymentStatus({ state }: { state: string }) {
  const map: Record<string, [StatusTone, string]> = {
    pending: ["warning", "Awaiting payment"],
    captured: ["positive", "Paid"],
    failed: ["danger", "Payment failed"],
    cancelled: ["neutral", "Cancelled"],
    partially_refunded: ["info", "Partly refunded"],
    refunded: ["neutral", "Refunded"],
    chargeback: ["danger", "Chargeback"],
  };
  const [tone, label] = map[state] ?? ["neutral", state];
  return <StatusPill tone={tone}>{label}</StatusPill>;
}

/** What the buyer pays, itemised before any commitment (PAY-01, STU-03). */
export function BuyerFeeBreakdown({ fees, heading = "Price" }: { fees: FeeBreakdown; heading?: string }) {
  return (
    <div className="rounded-lg border-[1.5px] border-ink bg-canvas p-4">
      <p className="font-display font-bold">{heading}</p>
      <dl className="mt-2 space-y-1.5 text-[0.9375rem]">
        <div className="flex justify-between gap-4">
          <dt>Session price</dt>
          <dd className="font-semibold">{money(fees.baseMinor)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>AfterClass service fee ({formatBps(fees.rates.buyerFeeBps)})</dt>
          <dd className="font-semibold">{money(fees.buyerFeeMinor)}</dd>
        </div>
        {fees.taxMinor > 0 ? (
          <div className="flex justify-between gap-4">
            <dt>Tax</dt>
            <dd className="font-semibold">{money(fees.taxMinor)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-4 border-t-[1.5px] border-ink pt-2 text-base">
          <dt className="font-bold">Total to pay</dt>
          <dd className="font-display font-bold">{money(fees.totalMinor)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-sm text-muted-ink">Before any applicable taxes. Nothing is charged until you choose to pay.</p>
    </div>
  );
}

/** What the specialist earns: gross, commission, net (TAL-04). */
export function TalentFeeBreakdown({ baseMinor, talentFeeMinor, netMinor, rateBps }: { baseMinor: number; talentFeeMinor: number; netMinor: number; rateBps: number }) {
  return (
    <div className="rounded-lg border-[1.5px] border-ink bg-canvas p-4">
      <p className="font-display font-bold">Your earnings</p>
      <dl className="mt-2 space-y-1.5 text-[0.9375rem]">
        <div className="flex justify-between gap-4">
          <dt>Session price</dt>
          <dd className="font-semibold">{money(baseMinor)}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>AfterClass commission ({formatBps(rateBps)})</dt>
          <dd className="font-semibold">−{money(talentFeeMinor)}</dd>
        </div>
        <div className="flex justify-between gap-4 border-t-[1.5px] border-ink pt-2 text-base">
          <dt className="font-bold">You receive</dt>
          <dd className="font-display font-bold">{money(netMinor)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function feesFromBooking(booking: { base_minor: number; fee_rates: { talentFeeBps: number; buyerFeeBps: number; taxBps: number } }): FeeBreakdown {
  return calculateFees(booking.base_minor, booking.fee_rates);
}
