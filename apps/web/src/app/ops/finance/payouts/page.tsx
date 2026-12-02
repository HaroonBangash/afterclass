import type { Metadata } from "next";
import Link from "next/link";
import { TRANSFER_STATES, TRANSFER_STATE_LABEL, staffCan, type TransferState } from "@afterclass/core";
import { getSetting, payments } from "@afterclass/server";
import { FinanceHeader } from "@/components/ops/finance";
import { FilterLinks, ReasonAction, StatePill, bookingLabel, hrefWith, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { EmptyState, Notice, Pagination, StatusPill } from "@/components/ui/primitives";
import { dateTime, money, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { holdTransferAction, releaseTransferAction, retryTransferAction } from "../../actions";

export const metadata: Metadata = { title: "Finance · Payouts" };

export default async function PayoutsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("finance.view");
  const query = await searchParams;
  const state = (TRANSFER_STATES as readonly string[]).includes(param(query.state) ?? "") ? param(query.state)! : "all";
  const { page, limit, offset } = paging(query);
  const [rows, mode] = await Promise.all([payments.listTransfers(actor, { state: state === "all" ? undefined : state }, { limit, offset }), getSetting("payments.payout_release")]);
  const { items, hasMore } = pageSlice(rows);
  const canAct = staffCan(actor.staffRoles, "finance.payout");
  const options = [{ value: "all", label: "All" }, ...(["eligible", "failed", "held", "pending", "paid", "not_eligible"] as const).map((s) => ({ value: s, label: TRANSFER_STATE_LABEL[s] }))];

  return (
    <>
      <FinanceHeader current="payouts" lede="What each specialist is owed per booking, and where it is in the payout process." />
      <Notice tone="info" className="mb-5" title={mode === "auto" ? "Payout release is automatic" : "Payout release is manual"}>
        {mode === "auto"
          ? "Eligible payouts are released by the worker. You can still hold one here."
          : "A payout becomes eligible when the buyer (or staff, after the review window) confirms completion and no case is open. A finance user then releases it."}{" "}
        A payout can never be released on an unfinished or contested booking: the service and the database both refuse.
      </Notice>
      <div className="mb-5">
        <FilterLinks label="State" current={state} options={options.map((o) => ({ ...o, href: hrefWith("/ops/finance/payouts", {}, { state: o.value === "all" ? undefined : o.value }) }))} />
      </div>
      {items.length === 0 ? (
        <EmptyState title="No payouts in this view" />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-display text-lg font-bold">
                    {money(item.amount_minor, item.currency)} <span className="font-sans text-base font-normal text-muted-ink">to</span> {item.talent_name}
                  </p>
                  <p className="mt-0.5 text-sm text-muted-ink">
                    <Link href={`/ops/bookings/${item.booking_id}`} className="link">
                      {item.booking_title}
                    </Link>{" "}
                    · booking: {bookingLabel(item.booking_state).toLowerCase()}
                    {item.paid_at ? ` · paid ${dateTime(item.paid_at)}` : item.released_at ? ` · released ${dateTime(item.released_at)}` : ""}
                  </p>
                  {item.hold_reason ? <p className="mt-1 text-sm font-semibold text-warning-ink">On hold: {item.hold_reason}</p> : null}
                  {item.failure_reason ? <p className="mt-1 text-sm font-semibold text-danger-ink">Failed: {item.failure_reason}</p> : null}
                  {item.provider_ref ? <p className="mt-1 break-all text-xs text-muted-ink">Provider reference {item.provider_ref}</p> : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatePill state={item.state} label={TRANSFER_STATE_LABEL[item.state as TransferState]} />
                  {item.open_cases > 0 ? <StatusPill tone="danger">Case open</StatusPill> : null}
                </div>
              </div>
              {canAct && ["eligible", "failed", "held", "not_eligible"].includes(item.state) ? (
                <div className="mt-4 flex flex-wrap items-start gap-2.5 border-t border-line pt-3.5">
                  {item.state === "eligible" ? (
                    <ActionForm action={releaseTransferAction}>
                      <input type="hidden" name="id" value={item.id} />
                      <SubmitButton size="sm" pendingLabel="Releasing…">
                        Release payout
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                  {item.state === "failed" ? (
                    <ReasonAction
                      label="Make eligible again"
                      title="Retry this failed payout"
                      description="Use this once the cause of the failure is fixed. It becomes eligible again with a fresh provider operation key, so it cannot be paid twice."
                      action={retryTransferAction}
                      hidden={{ id: item.id }}
                      variant="primary"
                    />
                  ) : null}
                  {item.state === "held" ? (
                    <ReasonAction
                      label="Release hold"
                      title="Release this hold"
                      description="The payout becomes eligible again if the booking is completed and the specialist is payout-ready."
                      action={holdTransferAction}
                      hidden={{ id: item.id, hold: "false" }}
                    />
                  ) : (
                    <ReasonAction label="Put on hold" title="Put this payout on hold" action={holdTransferAction} hidden={{ id: item.id, hold: "true" }} variant="secondary" />
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/finance/payouts", { state: state === "all" ? undefined : state }, { page: next })} />
    </>
  );
}
