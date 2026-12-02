import type { Metadata } from "next";
import Link from "next/link";
import { payments } from "@afterclass/server";
import { FilterLinks, StatePill, hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, PageHeader, Pagination } from "@/components/ui/primitives";
import { dateTime, money, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Disputes and refunds" };

const VIEWS = [
  { value: "active", label: "Open" },
  { value: "resolved", label: "Resolved" },
];
const KINDS = [
  { value: "all", label: "All kinds" },
  { value: "dispute", label: "Disputes" },
  { value: "refund", label: "Cancellations & refunds" },
  { value: "chargeback", label: "Chargebacks" },
];

export default async function CasesPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("disputes.view");
  const query = await searchParams;
  const view = param(query.view) === "resolved" ? "resolved" : "active";
  const kind = KINDS.some((k) => k.value === param(query.kind)) ? param(query.kind)! : "all";
  const { page, limit, offset } = paging(query);
  const { items, hasMore } = pageSlice(await payments.listCases(actor, { state: view, kind: kind === "all" ? undefined : kind }, { limit, offset }));
  const current = { view: view === "active" ? undefined : view, kind: kind === "all" ? undefined : kind };

  return (
    <>
      <PageHeader
        title="Disputes and refunds"
        lede="A booking with an open case is frozen and its payout cannot be released. Support triages; a finance decision moves the money."
      />
      <div className="mb-5 space-y-2.5">
        <FilterLinks label="Show" current={view} options={VIEWS.map((v) => ({ ...v, href: hrefWith("/ops/cases", current, { view: v.value === "active" ? undefined : v.value, page: 1 }) }))} />
        <FilterLinks label="Kind" current={kind} options={KINDS.map((k) => ({ ...k, href: hrefWith("/ops/cases", current, { kind: k.value === "all" ? undefined : k.value, page: 1 }) }))} />
      </div>
      {items.length === 0 ? (
        <EmptyState title={view === "active" ? "No open cases" : "No resolved cases"} mark="✓" />
      ) : (
        <DataTable caption="Financial cases" columns={[{ label: "Booking" }, { label: "Kind" }, { label: "Status" }, { label: "Buyer paid", align: "right" }, { label: "Refund suggested", align: "right" }, { label: "Opened" }]}>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link href={`/ops/cases/${item.id}`} className="link">
                  {item.booking_title}
                </Link>
                {item.category ? <p className="mt-0.5 text-sm text-muted-ink">{humanise(item.category)}</p> : null}
              </td>
              <td>{humanise(item.kind)}</td>
              <td>
                <StatePill work state={item.state} label={item.outcome ? `${humanise(item.state)} · ${humanise(item.outcome)}` : undefined} />
              </td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.total_minor, item.currency)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.requested_minor, item.currency)}</td>
              <td className="whitespace-nowrap">{dateTime(item.created_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/cases", current, { page: next })} />
    </>
  );
}
