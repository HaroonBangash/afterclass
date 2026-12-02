/**
 * Configurable marketplace commissions. Fee schedules are append-only rows;
 * the newest applicable one wins, and every booking snapshots the rates it was
 * priced with so later changes never alter an agreed price (PAY-01).
 */
import { DEFAULT_BUYER_FEE_BPS, DEFAULT_TALENT_FEE_BPS, type FeeRates } from "@afterclass/core";
import { requireStaff, type Actor } from "../context";
import { maybeOne, one, q } from "../db";
import { audit } from "../platform";

export async function currentFeeRates(buyerType: "student" | "partner"): Promise<Required<FeeRates>> {
  const row = await maybeOne<{ talent_fee_bps: number; buyer_fee_bps: number; tax_bps: number }>(
    `SELECT talent_fee_bps, buyer_fee_bps, tax_bps FROM fee_schedules
      WHERE applies_to IN ($1, 'all') AND active_from <= now()
      ORDER BY active_from DESC, (applies_to = $1) DESC, created_at DESC
      LIMIT 1`,
    [buyerType],
  );
  return {
    talentFeeBps: row?.talent_fee_bps ?? DEFAULT_TALENT_FEE_BPS,
    buyerFeeBps: row?.buyer_fee_bps ?? DEFAULT_BUYER_FEE_BPS,
    taxBps: row?.tax_bps ?? 0,
  };
}

export interface FeeScheduleView {
  id: string;
  applies_to: string;
  talent_fee_bps: number;
  buyer_fee_bps: number;
  tax_bps: number;
  active_from: string;
  reason: string;
  created_by_name: string | null;
  created_at: string;
}

export async function listFeeSchedules(actor: Actor): Promise<FeeScheduleView[]> {
  requireStaff(actor, "finance.view");
  return q<FeeScheduleView>(
    `SELECT f.id, f.applies_to, f.talent_fee_bps, f.buyer_fee_bps, f.tax_bps, f.active_from, f.reason, f.created_at,
            a.display_name AS created_by_name
       FROM fee_schedules f LEFT JOIN accounts a ON a.id = f.created_by
      ORDER BY f.active_from DESC, f.created_at DESC LIMIT 50`,
  );
}

/** Commission management: a new schedule applies to bookings created from now on. Existing bookings keep their snapshot. */
export async function createFeeSchedule(
  actor: Actor,
  input: { talentFeeBps: number; buyerFeeBps: number; appliesTo: "all" | "student" | "partner"; reason: string },
): Promise<{ id: string }> {
  requireStaff(actor, "finance.commission");
  const row = await one<{ id: string }>(
    `INSERT INTO fee_schedules (applies_to, talent_fee_bps, buyer_fee_bps, tax_bps, reason, created_by)
     VALUES ($1, $2, $3, 0, $4, $5) RETURNING id`,
    [input.appliesTo, input.talentFeeBps, input.buyerFeeBps, input.reason, actor.accountId],
  );
  await audit({
    actor,
    action: "fees.schedule_created",
    objectType: "fee_schedule",
    objectId: row.id,
    reason: input.reason,
    metadata: { applies_to: input.appliesTo, talent_fee_bps: input.talentFeeBps, buyer_fee_bps: input.buyerFeeBps },
  });
  return row;
}
