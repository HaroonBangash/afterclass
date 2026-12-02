import type { Metadata } from "next";
import Link from "next/link";
import { PAYMENT_STATES } from "@afterclass/core";
import { payments } from "@afterclass/server";
import { FinanceHeader } from "@/components/ops/finance";
import { FilterLinks, StatePill, hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, Pagination } from "@/components/ui/primitives";
import { dateTime, money, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Finance · Transactions" };

export default async function TransactionsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("finance.view");
  const query = await searchParams;
  const state = (PAYMENT_STATES as readonly string[]).includes(param(query.state) ?? "") ? param(query.state)! : "all";
  const { page, limit, offset } = paging(query);
  const { items, hasMore } = pageSlice(await payments.listTransactions(actor, { state: state === "all" ? undefined : state }, { limit, offset }));
  const options = [{ value: "all", label: "All" }, ...PAYMENT_STATES.map((s) => ({ value: s, label: humanise(s) }))];

  return (
    <>
      <FinanceHeader current="transactions" lede="Every payment attempt, with the split between the specialist and the platform." />
      <div className="mb-5">
        <FilterLinks label="State" current={state} options={options.map((o) => ({ ...o, href: hrefWith("/ops/finance", {}, { state: o.value === "all" ? undefined : o.value }) }))} />
      </div>
      {items.length === 0 ? (
        <EmptyState title="No transactions in this view" />
      ) : (
        <DataTable
          caption="Payment attempts"
          columns={[
            { label: "Booking" },
            { label: "Channel" },
            { label: "Charged", align: "right" },
            { label: "Refunded", align: "right" },
            { label: "Session value", align: "right" },
            { label: "Platform fees", align: "right" },
            { label: "Specialist net", align: "right" },
            { label: "State" },
            { label: "Captured" },
          ]}
        >
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link href={`/ops/bookings/${item.booking_id}`} className="link">
                  {item.booking_title}
                </Link>
                <p className="mt-0.5 break-all text-xs text-muted-ink">{item.provider_payment_ref ?? `${item.provider} · no provider reference yet`}</p>
              </td>
              <td>{item.buyer_type === "partner" ? "Partner" : "Student"}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.amount_minor, item.currency)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{item.refunded_minor > 0 ? money(item.refunded_minor, item.currency) : "—"}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.base_minor, item.currency)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.platform_fee_minor, item.currency)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.talent_net_minor, item.currency)}</td>
              <td>
                <StatePill state={item.state} />
              </td>
              <td className="whitespace-nowrap">{dateTime(item.captured_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/finance", { state: state === "all" ? undefined : state }, { page: next })} />
    </>
  );
}
