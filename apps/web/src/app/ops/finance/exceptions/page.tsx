import type { Metadata } from "next";
import Link from "next/link";
import { staffCan } from "@afterclass/core";
import { payments } from "@afterclass/server";
import { FinanceHeader } from "@/components/ops/finance";
import { FilterLinks, ReasonAction, StatePill, hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { EmptyState, Pagination } from "@/components/ui/primitives";
import { dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { resolveExceptionAction } from "../../actions";

export const metadata: Metadata = { title: "Finance · Exceptions" };

const EXPLAIN: Record<string, string> = {
  payout_failed: "The provider could not complete a payout. Fix the cause, then make the payout eligible again.",
  chargeback: "The provider reversed a payment. A chargeback case is open and the payout is held.",
  reconciliation_mismatch: "Platform records and the provider's records disagree.",
  late_capture: "Money arrived for a booking that was no longer awaiting payment. A refund case has been opened.",
  amount_mismatch: "The provider reported a different amount from the one requested. Nothing was confirmed.",
  recovery_required: "A refund was made after the specialist had been paid; their share needs to be recovered.",
  webhook_rejected: "A webhook arrived with a missing, invalid or stale signature and was refused.",
  refund_failed: "The provider could not complete a refund. The payment has not been marked refunded.",
  unknown_reference: "The provider referred to an object the platform has no record of.",
};

const render = (value: unknown): string => (value === null || value === undefined ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value));

export default async function ExceptionsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("finance.view");
  const query = await searchParams;
  const view = param(query.view) === "resolved" ? "resolved" : "open";
  const { page, limit, offset } = paging(query);
  const { items, hasMore } = pageSlice(await payments.listFinanceExceptions(actor, { state: view }, { limit, offset }));
  const canResolve = staffCan(actor.staffRoles, "finance.reconcile");

  return (
    <>
      <FinanceHeader current="exceptions" lede="Anything that needs a finance person to look: nothing here is corrected automatically." />
      <div className="mb-5">
        <FilterLinks
          label="Show"
          current={view}
          options={[
            { value: "open", label: "Open", href: "/ops/finance/exceptions" },
            { value: "resolved", label: "Resolved", href: "/ops/finance/exceptions?view=resolved" },
          ]}
        />
      </div>
      {items.length === 0 ? (
        <EmptyState title={view === "open" ? "No open exceptions" : "No resolved exceptions"} mark="✓" />
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">{humanise(item.kind)}</h2>
                  <p className="text-[0.9375rem] text-muted-ink">{EXPLAIN[item.kind] ?? "Needs review."}</p>
                </div>
                <StatePill state={item.state === "open" ? "failed" : "resolved"} label={humanise(item.state)} />
              </div>
              <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                <div>
                  <dt className="inline font-semibold">Raised: </dt>
                  <dd className="inline">{dateTime(item.created_at)}</dd>
                </div>
                {item.reference ? (
                  <div className="min-w-0">
                    <dt className="inline font-semibold">Reference: </dt>
                    <dd className="inline break-all">{item.reference}</dd>
                  </div>
                ) : null}
                {Object.entries(item.detail ?? {}).map(([key, value]) => (
                  <div key={key} className="min-w-0">
                    <dt className="inline font-semibold">{humanise(key)}: </dt>
                    <dd className="inline break-words">{render(value)}</dd>
                  </div>
                ))}
              </dl>
              {item.resolution_note ? (
                <p className="mt-3 text-[0.9375rem]">
                  <span className="font-semibold">Resolution:</span> {item.resolution_note} <span className="text-muted-ink">({dateTime(item.resolved_at)})</span>
                </p>
              ) : null}
              <div className="mt-3.5 flex flex-wrap items-center gap-3 border-t border-line pt-3.5">
                {item.booking_id ? (
                  <Link href={`/ops/bookings/${item.booking_id}`} className="link text-sm">
                    Open the booking
                  </Link>
                ) : null}
                {item.state === "open" && canResolve ? (
                  <ReasonAction
                    label="Mark resolved"
                    title="Resolve this exception"
                    description="Record what you found and what was done. This does not move any money."
                    action={resolveExceptionAction}
                    hidden={{ id: item.id }}
                    reasonLabel="Resolution note"
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/finance/exceptions", { view: view === "open" ? undefined : view }, { page: next })} />
    </>
  );
}
