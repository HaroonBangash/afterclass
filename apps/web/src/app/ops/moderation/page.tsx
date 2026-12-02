import type { Metadata } from "next";
import Link from "next/link";
import { REPORT_REASONS } from "@afterclass/core";
import { moderation } from "@afterclass/server";
import { FilterLinks, StatePill, hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, PageHeader, Pagination } from "@/components/ui/primitives";
import { dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Reports and moderation" };

const VIEWS = [
  { value: "active", label: "Open" },
  { value: "resolved", label: "Resolved" },
];
const TYPES = [
  { value: "all", label: "Everything" },
  { value: "post", label: "Posts" },
  { value: "comment", label: "Replies" },
  { value: "message", label: "Messages" },
  { value: "review", label: "Reviews" },
  { value: "listing", label: "Listings" },
  { value: "profile", label: "Profiles" },
];

const reasonLabel = (reason: string) =>
  reason
    .split(", ")
    .map((part) => REPORT_REASONS.find((r) => r.value === part)?.label ?? humanise(part))
    .join(", ");

export default async function ModerationQueuePage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("reports.handle");
  const query = await searchParams;
  const view = param(query.view) === "resolved" ? "resolved" : "active";
  const type = TYPES.some((t) => t.value === param(query.type)) ? param(query.type)! : "all";
  const { page, limit, offset } = paging(query);
  const rows = await moderation.listModerationCases(actor, { status: view, objectType: type === "all" ? undefined : type }, { limit, offset });
  const { items, hasMore } = pageSlice(rows);
  const current = { view: view === "active" ? undefined : view, type: type === "all" ? undefined : type };

  return (
    <>
      <PageHeader
        title="Reports and moderation"
        lede="Member reports and content flagged by screening. You see the reported item only, plus how often earlier cases about the same member were upheld."
      />
      <div className="mb-5 space-y-2.5">
        <FilterLinks label="Show" current={view} options={VIEWS.map((v) => ({ ...v, href: hrefWith("/ops/moderation", current, { view: v.value === "active" ? undefined : v.value, page: 1 }) }))} />
        <FilterLinks label="Type" current={type} options={TYPES.map((t) => ({ ...t, href: hrefWith("/ops/moderation", current, { type: t.value === "all" ? undefined : t.value, page: 1 }) }))} />
      </div>
      {items.length === 0 ? (
        <EmptyState title={view === "active" ? "No open cases" : "No resolved cases"} mark="✓">
          {view === "active" ? "Reports and flagged content will appear here." : "Decided cases are listed here."}
        </EmptyState>
      ) : (
        <DataTable caption="Moderation cases" columns={[{ label: "Case" }, { label: "Source" }, { label: "Severity" }, { label: "About" }, { label: "Status" }, { label: "Opened" }]}>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link href={`/ops/moderation/${item.id}`} className="link">
                  {humanise(item.object_type)}: {reasonLabel(item.reason)}
                </Link>
              </td>
              <td>{item.source === "report" ? `${item.report_count} report${item.report_count === 1 ? "" : "s"}` : "Screening"}</td>
              <td>
                <StatePill state={item.severity} />
              </td>
              <td>{item.subject_name ?? "—"}</td>
              <td>
                <StatePill work state={item.status} label={item.action ? `${humanise(item.status)} · ${item.action}` : undefined} />
              </td>
              <td className="whitespace-nowrap">{dateTime(item.created_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/moderation", current, { page: next })} />
    </>
  );
}
