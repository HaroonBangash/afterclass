/**
 * Money and fee arithmetic.
 *
 * Every amount is an integer number of minor currency units (pence for GBP).
 * Rates are integer basis points (1 bps = 0.01%). Nothing here uses floating
 * point for a value that is stored or charged.
 */

export type CurrencyCode = "GBP";

export const SUPPORTED_CURRENCIES: readonly CurrencyCode[] = ["GBP"];
export const DEFAULT_CURRENCY: CurrencyCode = "GBP";

/** Proposed starting fees from BRD-001 v2.0 (D04): 20% talent commission, 5% buyer fee. */
export const DEFAULT_TALENT_FEE_BPS = 2000;
export const DEFAULT_BUYER_FEE_BPS = 500;

export const MIN_BASE_MINOR = 1000; // £10.00
export const MAX_BASE_MINOR = 500_000; // £5,000.00

export interface FeeRates {
  talentFeeBps: number;
  buyerFeeBps: number;
  /** Tax on the buyer fee/service. Zero until tax treatment is approved (open decision D05). */
  taxBps?: number;
}

export interface FeeBreakdown {
  currency: CurrencyCode;
  baseMinor: number;
  buyerFeeMinor: number;
  talentFeeMinor: number;
  taxMinor: number;
  /** What the buyer is charged: base + buyer fee + tax. */
  totalMinor: number;
  /** What the specialist earns: base − talent fee. */
  talentNetMinor: number;
  /** Gross platform fees before processing costs, tax and refunds: buyer fee + talent fee. */
  platformFeeMinor: number;
  rates: Required<FeeRates>;
}

function assertInteger(name: string, value: number): void {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`${name} must be a safe integer, received ${value}`);
  }
}

/** value × bps / 10000, rounded half up, using integer arithmetic only. */
export function applyBps(valueMinor: number, bps: number): number {
  assertInteger("valueMinor", valueMinor);
  assertInteger("bps", bps);
  if (valueMinor < 0) throw new RangeError("valueMinor must not be negative");
  if (bps < 0 || bps > 10_000) throw new RangeError("bps must be between 0 and 10000");
  return Math.floor((valueMinor * bps + 5_000) / 10_000);
}

export function calculateFees(
  baseMinor: number,
  rates: FeeRates,
  currency: CurrencyCode = DEFAULT_CURRENCY,
): FeeBreakdown {
  assertInteger("baseMinor", baseMinor);
  if (baseMinor <= 0) throw new RangeError("baseMinor must be positive");
  const taxBps = rates.taxBps ?? 0;
  const buyerFeeMinor = applyBps(baseMinor, rates.buyerFeeBps);
  const talentFeeMinor = applyBps(baseMinor, rates.talentFeeBps);
  const taxMinor = applyBps(baseMinor + buyerFeeMinor, taxBps);
  return {
    currency,
    baseMinor,
    buyerFeeMinor,
    talentFeeMinor,
    taxMinor,
    totalMinor: baseMinor + buyerFeeMinor + taxMinor,
    talentNetMinor: baseMinor - talentFeeMinor,
    platformFeeMinor: buyerFeeMinor + talentFeeMinor,
    rates: { talentFeeBps: rates.talentFeeBps, buyerFeeBps: rates.buyerFeeBps, taxBps },
  };
}

export interface RefundAllocation {
  refundMinor: number;
  /** Portion of the refund that reduces what the specialist is owed. */
  fromTalentMinor: number;
  /** Portion of the refund that reduces platform fees (and any tax collected). */
  fromPlatformMinor: number;
}

/**
 * Splits a refund between the specialist's payable and the platform's fees in
 * proportion to their share of the original charge. Rounding favours the
 * specialist (the platform absorbs the odd penny). A full refund always
 * returns exactly the remaining balances.
 */
export function allocateRefund(input: {
  refundMinor: number;
  /** Buyer total still refundable. */
  remainingTotalMinor: number;
  /** Specialist payable still outstanding for this booking. */
  remainingTalentMinor: number;
}): RefundAllocation {
  const { refundMinor, remainingTotalMinor, remainingTalentMinor } = input;
  assertInteger("refundMinor", refundMinor);
  assertInteger("remainingTotalMinor", remainingTotalMinor);
  assertInteger("remainingTalentMinor", remainingTalentMinor);
  if (refundMinor <= 0) throw new RangeError("refundMinor must be positive");
  if (refundMinor > remainingTotalMinor) {
    throw new RangeError("refundMinor exceeds the refundable balance");
  }
  if (remainingTalentMinor < 0 || remainingTalentMinor > remainingTotalMinor) {
    throw new RangeError("remainingTalentMinor is out of range");
  }
  if (refundMinor === remainingTotalMinor) {
    return {
      refundMinor,
      fromTalentMinor: remainingTalentMinor,
      fromPlatformMinor: remainingTotalMinor - remainingTalentMinor,
    };
  }
  const fromTalentMinor = Math.floor((refundMinor * remainingTalentMinor) / remainingTotalMinor);
  return { refundMinor, fromTalentMinor, fromPlatformMinor: refundMinor - fromTalentMinor };
}

const CURRENCY_SYMBOL: Record<CurrencyCode, string> = { GBP: "£" };

/** Formats minor units for display, e.g. 5250 → "£52.50". Deterministic across runtimes. */
export function formatMoney(amountMinor: number, currency: CurrencyCode = DEFAULT_CURRENCY): string {
  assertInteger("amountMinor", amountMinor);
  const negative = amountMinor < 0;
  const abs = Math.abs(amountMinor);
  const major = Math.floor(abs / 100);
  const minor = String(abs % 100).padStart(2, "0");
  const grouped = String(major).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "−" : ""}${CURRENCY_SYMBOL[currency]}${grouped}.${minor}`;
}

/** Parses user-entered major units ("52.50", "52") into minor units. Returns null if invalid. */
export function parseMajorToMinor(input: string): number | null {
  const trimmed = input.trim().replace(/^£/, "").replace(/,/g, "");
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export function formatBps(bps: number): string {
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct : pct.toFixed(2)}%`;
}
