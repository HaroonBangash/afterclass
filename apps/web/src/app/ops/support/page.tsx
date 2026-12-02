import type { Metadata } from "next";
import Link from "next/link";
import { SUPPORT_CATEGORIES } from "@afterclass/core";
import { support } from "@afterclass/server";
import { FilterLinks, StatePill, hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, PageHeader, Pagination } from "@/components/ui/primitives";
import { dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Support tickets" };

const VIEWS = [
  { value: "active", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "closed", label: "Closed" },
];

export default async function SupportQueuePage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("support.handle");
  const query = await searchParams;
  const view = VIEWS.some((v) => v.value === param(query.view)) ? param(query.view)! : "active";
  const { page, limit, offset } = paging(query);
  const { items, hasMore } = pageSlice(await support.listTickets(actor, { status: view }, { limit, offset }));

  return (
    <>
      <PageHeader title="Support tickets" lede="Questions from members and partner staff. Urgent and waiting-on-us tickets come first." />
      <div className="mb-5">
        <FilterLinks label="Show" current={view} options={VIEWS.map((v) => ({ ...v, href: hrefWith("/ops/support", {}, { view: v.value === "active" ? undefined : v.value }) }))} />
      </div>
      {items.length === 0 ? (
        <EmptyState title="No tickets in this view" mark="✓" />
      ) : (
        <DataTable caption="Support tickets" columns={[{ label: "Ticket" }, { label: "From" }, { label: "Topic" }, { label: "Priority" }, { label: "Status" }, { label: "Owner" }, { label: "Updated" }]}>
          {items.map((ticket) => (
            <tr key={ticket.id}>
              <td>
                <Link href={`/ops/support/${ticket.id}`} className="link">
                  {ticket.subject}
                </Link>
                <span className="block text-xs text-muted-ink">{ticket.reference}</span>
              </td>
              <td>{ticket.requester_name}</td>
              <td>{SUPPORT_CATEGORIES.find((c) => c.value === ticket.category)?.label ?? ticket.category}</td>
              <td>{ticket.priority === "normal" ? <span className="text-muted-ink">Normal</span> : <StatePill state={ticket.priority} />}</td>
              <td>
                <StatePill state={ticket.status === "open" ? "pending" : ticket.status} label={ticket.status === "open" ? "Waiting on us" : humanise(ticket.status)} />
              </td>
              <td>{ticket.assigned_to_name ?? <span className="text-muted-ink">Unassigned</span>}</td>
              <td className="whitespace-nowrap">{dateTime(ticket.updated_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/support", { view: view === "active" ? undefined : view }, { page: next })} />
    </>
  );
}
