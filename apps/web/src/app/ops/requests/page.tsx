import type { Metadata } from "next";
import Link from "next/link";
import { REQUEST_STATE_LABEL, type RequestState } from "@afterclass/core";
import { requests } from "@afterclass/server";
import { FilterLinks, StatePill, hrefWith, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, Notice, PageHeader, Pagination, StatusPill } from "@/components/ui/primitives";
import { dateTime, money, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Request review" };

const VIEWS = [
  { value: "queue", label: "Awaiting review" },
  { value: "clarification", label: "With the buyer" },
  { value: "open", label: "Approved and open" },
  { value: "rejected", label: "Rejected" },
];

export default async function RequestQueuePage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("requests.moderate");
  const query = await searchParams;
  const view = VIEWS.some((v) => v.value === param(query.view)) ? param(query.view)! : "queue";
  const { page, limit, offset } = paging(query);
  const rows = await requests.listRequestsForReview(actor, { state: view === "queue" ? undefined : view }, { limit, offset });
  const { items, hasMore } = pageSlice(rows);

  return (
    <>
      <PageHeader
        title="Request review"
        lede="Every learning request is checked by a person before any specialist sees it. The same standard applies to students and partner organisations."
      />
      {param(query.decided) ? (
        <Notice tone="positive" title="Decision recorded" className="mb-5">
          The buyer has been notified and the decision is in the audit log.
        </Notice>
      ) : null}
      <div className="mb-5">
        <FilterLinks label="Show" current={view} options={VIEWS.map((v) => ({ ...v, href: hrefWith("/ops/requests", {}, { view: v.value === "queue" ? undefined : v.value }) }))} />
      </div>
      {items.length === 0 ? (
        <EmptyState title={view === "queue" ? "The review queue is clear" : "Nothing in this view"} mark="✓">
          {view === "queue" ? "New requests appear here as soon as they are submitted." : "No requests are in this state."}
        </EmptyState>
      ) : (
        <DataTable caption="Learning requests" columns={[{ label: "Request" }, { label: "Buyer" }, { label: "Screening" }, { label: "Budget", align: "right" }, { label: "State" }, { label: "Submitted" }]}>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link href={`/ops/requests/${item.id}`} className="link">
                  {item.title}
                </Link>
                <p className="mt-0.5 text-sm text-muted-ink">
                  {item.subject} · {item.category}
                  {item.direct_talent_name ? ` · direct to ${item.direct_talent_name}` : ""}
                </p>
              </td>
              <td>
                {item.buyer_type === "partner" ? (
                  <>
                    <StatusPill tone="info">Partner</StatusPill>
                    <p className="mt-1 text-sm text-muted-ink">{item.org_name}</p>
                  </>
                ) : (
                  <StatusPill tone="neutral">Student</StatusPill>
                )}
              </td>
              <td>
                {item.screening ? (
                  <StatePill
                    state={item.screening.verdict}
                    label={item.screening.verdict === "clear" ? "No flags" : item.screening.verdict === "review" ? `${item.screening.flags.length} to review` : "Likely prohibited"}
                  />
                ) : (
                  <span className="text-muted-ink">—</span>
                )}
              </td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.budget_minor, item.currency)}</td>
              <td>
                <StatePill state={item.state} label={REQUEST_STATE_LABEL[item.state as RequestState]} />
              </td>
              <td className="whitespace-nowrap">{dateTime(item.submitted_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/requests", { view: view === "queue" ? undefined : view }, { page: next })} />
    </>
  );
}
