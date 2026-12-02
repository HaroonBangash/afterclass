import type { Metadata } from "next";
import Link from "next/link";
import { verification } from "@afterclass/server";
import { FilterLinks, StatePill, hrefWith, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, Notice, PageHeader, Pagination } from "@/components/ui/primitives";
import { dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Verification" };

const STATUSES = [
  { value: "pending", label: "Awaiting decision" },
  { value: "clarification", label: "Waiting on applicant" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];
const KINDS = [
  { value: "all", label: "Everyone" },
  { value: "talent", label: "Specialists" },
  { value: "organisation", label: "Organisations" },
];

export default async function VerificationQueuePage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("verification.review");
  const query = await searchParams;
  const status = STATUSES.some((s) => s.value === param(query.status)) ? param(query.status)! : "pending";
  const kind = KINDS.some((k) => k.value === param(query.kind)) ? param(query.kind)! : "all";
  const { page, limit, offset } = paging(query);
  const rows = await verification.listVerificationCases(actor, { status: status === "all" ? undefined : status, kind: kind === "all" ? undefined : kind }, { limit, offset });
  const { items, hasMore } = pageSlice(rows);
  const current = { status, kind };

  return (
    <>
      <PageHeader
        title="Verification"
        lede="Specialists and partner organisations are verified by a person, on evidence. Nobody is marked as verified by registering."
      />
      {param(query.decided) ? (
        <Notice tone="positive" title="Decision recorded" className="mb-5">
          The applicant has been notified and the decision is in the audit log.
        </Notice>
      ) : null}
      <div className="mb-5 space-y-2.5">
        <FilterLinks label="Status" current={status} options={STATUSES.map((s) => ({ ...s, href: hrefWith("/ops/verification", current, { status: s.value, page: 1 }) }))} />
        <FilterLinks label="Type" current={kind} options={KINDS.map((k) => ({ ...k, href: hrefWith("/ops/verification", current, { kind: k.value, page: 1 }) }))} />
      </div>
      {items.length === 0 ? (
        <EmptyState title="Nothing in this view" mark="✓">
          No verification cases match these filters.
        </EmptyState>
      ) : (
        <DataTable caption="Verification cases" columns={[{ label: "Applicant" }, { label: "Type" }, { label: "Status" }, { label: "Evidence" }, { label: "Submitted" }]}>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link href={`/ops/verification/${item.id}`} className="link">
                  {item.subject_name}
                </Link>
                <p className="mt-0.5 max-w-md text-sm text-muted-ink">{item.subject_detail}</p>
              </td>
              <td>{item.subject_kind === "talent" ? "Specialist" : "Organisation"}</td>
              <td>
                <StatePill state={item.status} />
              </td>
              <td>{item.evidence_count === 0 ? <span className="font-semibold text-danger-ink">None supplied</span> : `${item.evidence_count} item${item.evidence_count === 1 ? "" : "s"}`}</td>
              <td className="whitespace-nowrap">{dateTime(item.submitted_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/verification", current, { page: next })} />
    </>
  );
}
