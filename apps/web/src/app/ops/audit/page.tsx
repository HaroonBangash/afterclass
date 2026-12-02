import type { Metadata } from "next";
import Link from "next/link";
import { admin } from "@afterclass/server";
import { hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, PageHeader, Pagination, StatusPill } from "@/components/ui/primitives";
import { dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Audit log" };

const OBJECT_TYPES = [
  "account",
  "request",
  "proposal",
  "booking",
  "verification_case",
  "moderation_case",
  "financial_case",
  "transfer",
  "refund",
  "organisation",
  "talent",
  "listing",
  "support_ticket",
  "setting",
  "fee_schedule",
  "finance_exception",
  "reconciliation_run",
  "automation_key",
  "outbox",
  "file",
  "learner_ref",
  "appeal",
];

const KIND_TONE = { staff: "info", member: "neutral", system: "neutral", provider: "warning", automation: "warning" } as const;

export default async function AuditPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("audit.view");
  const query = await searchParams;
  const action = param(query.action)?.slice(0, 80);
  const objectType = OBJECT_TYPES.includes(param(query.type) ?? "") ? param(query.type) : undefined;
  const objectId = param(query.object)?.slice(0, 80);
  const { page, limit, offset } = paging(query, 50);
  const { items, hasMore } = pageSlice(await admin.listAuditEvents(actor, { action, objectType, objectId }, { limit, offset }), 50);
  const current = { action, type: objectType, object: objectId };

  return (
    <>
      <PageHeader title="Audit log" lede="Who did what, to which record, when and why. Entries are append-only: neither the application nor staff can edit or delete them." />
      <form action="/ops/audit" method="get" className="card mb-5 grid gap-3 p-4 sm:grid-cols-[1fr_1fr_1.4fr_auto] sm:items-end">
        <div>
          <label htmlFor="action" className="field-label">
            Action starts with
          </label>
          <input id="action" name="action" defaultValue={action} placeholder="e.g. request. or payout." className="input" />
        </div>
        <div>
          <label htmlFor="type" className="field-label">
            Record type
          </label>
          <select id="type" name="type" defaultValue={objectType ?? ""} className="input">
            <option value="">Any</option>
            {OBJECT_TYPES.map((type) => (
              <option key={type} value={type}>
                {humanise(type)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="object" className="field-label">
            Record id
          </label>
          <input id="object" name="object" defaultValue={objectId} placeholder="Exact id" className="input" />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn btn-secondary">
            Filter
          </button>
          {action || objectType || objectId ? (
            <Link href="/ops/audit" className="btn btn-quiet">
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      {items.length === 0 ? (
        <EmptyState title="No audit events match">Try a broader filter.</EmptyState>
      ) : (
        <DataTable caption="Audit events" columns={[{ label: "When" }, { label: "Who" }, { label: "Action" }, { label: "Record" }, { label: "Reason and detail" }]}>
          {items.map((event) => {
            const detail = Object.entries(event.metadata ?? {}).filter(([, value]) => value !== null && value !== "");
            return (
              <tr key={event.id}>
                <td className="whitespace-nowrap">{dateTime(event.created_at)}</td>
                <td>
                  {event.actor_name ?? "—"}
                  <span className="mt-0.5 block">
                    <StatusPill tone={KIND_TONE[event.actor_kind as keyof typeof KIND_TONE] ?? "neutral"}>{humanise(event.actor_kind)}</StatusPill>
                  </span>
                </td>
                <td>
                  <code className="whitespace-nowrap text-[0.875rem] font-semibold">{event.action}</code>
                </td>
                <td>
                  {humanise(event.object_type)}
                  <Link href={hrefWith("/ops/audit", {}, { type: OBJECT_TYPES.includes(event.object_type) ? event.object_type : undefined, object: event.object_id })} className="link block break-all text-xs">
                    {event.object_id}
                  </Link>
                </td>
                <td className="max-w-md">
                  {event.reason ? <p className="break-words">“{event.reason}”</p> : null}
                  {detail.length > 0 ? (
                    <p className="break-words text-sm text-muted-ink">
                      {detail.map(([key, value]) => `${humanise(key)}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`).join(" · ")}
                    </p>
                  ) : null}
                  {!event.reason && detail.length === 0 ? <span className="text-muted-ink">—</span> : null}
                </td>
              </tr>
            );
          })}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/audit", current, { page: next })} />
    </>
  );
}
