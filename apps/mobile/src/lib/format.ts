import {
  BOOKING_STATE_LABEL,
  PROPOSAL_STATE_LABEL,
  REQUEST_STATE_LABEL,
  TRANSFER_STATE_LABEL,
  bookingTone,
  formatDateTime,
  formatMoney,
  formatRelative,
  requestTone,
  type BookingState,
  type ProposalState,
  type RequestState,
  type StatusTone,
  type TransferState,
} from "@afterclass/core";

export { formatDateTime, formatMoney, formatRelative };
export type { StatusTone };

/** The device's IANA time zone, with a safe fallback for engines that do not report one. */
export function deviceTimezone(fallback = "Europe/London"): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || fallback;
  } catch {
    return fallback;
  }
}

export const money = (minor: number | null | undefined, currency = "GBP"): string =>
  minor === null || minor === undefined ? "—" : formatMoney(minor, currency as "GBP");

export function when(iso: string | null | undefined, timezone?: string): string {
  if (!iso) return "—";
  try {
    return formatDateTime(iso, timezone ?? deviceTimezone());
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export const ago = (iso: string | null | undefined): string => (iso ? formatRelative(iso, new Date()) : "");

export const labelise = (value: string): string => value.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export interface Status {
  label: string;
  tone: StatusTone;
}

export const requestStatus = (state: string): Status => ({
  label: REQUEST_STATE_LABEL[state as RequestState] ?? labelise(state),
  tone: state in REQUEST_STATE_LABEL ? requestTone(state as RequestState) : "neutral",
});

export const bookingStatus = (state: string, perspective: "buyer" | "talent" | "staff" = "buyer"): Status => ({
  label: state === "completion_pending" && perspective === "talent" ? "Awaiting buyer confirmation" : (BOOKING_STATE_LABEL[state as BookingState] ?? labelise(state)),
  tone: state in BOOKING_STATE_LABEL ? bookingTone(state as BookingState) : "neutral",
});

export function proposalStatus(state: string, moderation: string): Status {
  if (state === "submitted" && moderation === "pending") return { label: "In review", tone: "info" };
  if (state === "submitted") return { label: "With the buyer", tone: "positive" };
  const tone: StatusTone = state === "selected" ? "positive" : state === "rejected" ? "danger" : "neutral";
  return { label: PROPOSAL_STATE_LABEL[state as ProposalState] ?? labelise(state), tone };
}

export function payoutStatus(state: string): Status {
  const tone: StatusTone =
    state === "paid" ? "positive" : state === "failed" ? "danger" : state === "held" ? "warning" : state === "cancelled" || state === "reversed" ? "neutral" : "info";
  return { label: TRANSFER_STATE_LABEL[state as TransferState] ?? labelise(state), tone };
}

export function verificationStatus(state: string | null): Status {
  switch (state) {
    case "approved":
      return { label: "Verified", tone: "positive" };
    case "pending":
      return { label: "In review", tone: "info" };
    case "clarification":
      return { label: "More information needed", tone: "warning" };
    case "rejected":
      return { label: "Not approved", tone: "danger" };
    case "suspended":
      return { label: "Suspended", tone: "danger" };
    default:
      return { label: "Not submitted", tone: "neutral" };
  }
}

/** Parses "52.50" / "£52" into pence. Returns null when it is not a valid amount. */
export function parsePounds(input: string): number | null {
  const trimmed = input.trim().replace(/^£/, "").replace(/,/g, "");
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
