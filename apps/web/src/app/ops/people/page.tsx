import type { Metadata } from "next";
import Link from "next/link";
import { staffCan } from "@afterclass/core";
import { admin } from "@afterclass/server";
import { FilterLinks, SearchForm, StatePill, hrefWith, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, PageHeader, Pagination, StatusPill, TabLinks } from "@/components/ui/primitives";
import { date, dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Accounts" };

type Segment = "students" | "talent" | "partners" | "staff";

export default async function PeoplePage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("users.view");
  const query = await searchParams;
  const canSeeStaff = staffCan(actor.staffRoles, "staff.manage");
  const requested = param(query.segment);
  const segment: Segment = requested === "talent" || requested === "partners" || (requested === "staff" && canSeeStaff) ? requested : "students";
  const status = ["active", "suspended"].includes(param(query.status) ?? "") ? param(query.status)! : "all";
  const q = param(query.q);
  const { page, limit, offset } = paging(query);
  const { items, hasMore } = pageSlice(await admin.listAccounts(actor, { query: q, segment, status: status === "all" ? undefined : status }, { limit, offset }));
  const current = { segment: segment === "students" ? undefined : segment, status: status === "all" ? undefined : status, q };

  const tabs = [
    { key: "students", label: "All members", href: hrefWith("/ops/people", {}, { q }) },
    { key: "talent", label: "Talent", href: hrefWith("/ops/people", {}, { segment: "talent", q }) },
    { key: "partners", label: "Partner staff", href: hrefWith("/ops/people", {}, { segment: "partners", q }) },
    ...(canSeeStaff ? [{ key: "staff", label: "AfterClass staff", href: hrefWith("/ops/people", {}, { segment: "staff", q }) }] : []),
  ];

  return (
    <>
      <PageHeader title="Accounts" lede="Find a member to support them. You see enough to help: not their messages, verification evidence or payment details." />
      <TabLinks tabs={tabs} current={segment} label="Account segments" />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <FilterLinks
          label="Status"
          current={status}
          options={[
            { value: "all", label: "Any" },
            { value: "active", label: "Active" },
            { value: "suspended", label: "Suspended" },
          ].map((o) => ({ ...o, href: hrefWith("/ops/people", current, { status: o.value === "all" ? undefined : o.value, page: 1 }) }))}
        />
        <SearchForm action="/ops/people" defaultValue={q} placeholder="Search by name or email" hidden={{ segment: current.segment, status: current.status }} />
      </div>
      {items.length === 0 ? (
        <EmptyState title="No accounts match">Try a different search or segment.</EmptyState>
      ) : (
        <DataTable caption="Accounts" columns={[{ label: "Name" }, { label: "Email" }, { label: "Roles" }, { label: "Status" }, { label: "Joined" }, { label: "Last sign-in" }]}>
          {items.map((account) => (
            <tr key={account.id}>
              <td>
                <Link href={`/ops/people/${account.id}`} className="link">
                  {account.display_name}
                </Link>
              </td>
              <td className="min-w-[13rem] [overflow-wrap:anywhere]">
                {account.email}
                {!account.email_verified ? <span className="block text-xs font-semibold text-warning-ink">Email not verified</span> : null}
              </td>
              <td>
                <div className="flex flex-wrap gap-1.5">
                  {account.kind === "staff" ? <StatusPill tone="info">Staff</StatusPill> : null}
                  {account.talent_status ? <StatePill state={account.talent_status} label={`Talent: ${account.talent_status}`} /> : null}
                  {account.orgs > 0 ? <StatusPill tone="neutral">{`${account.orgs} organisation${account.orgs === 1 ? "" : "s"}`}</StatusPill> : null}
                  {account.kind === "member" && !account.talent_status && account.orgs === 0 ? <span className="text-muted-ink">Student</span> : null}
                </div>
              </td>
              <td>
                <StatePill state={account.status} />
              </td>
              <td className="whitespace-nowrap">{date(account.created_at)}</td>
              <td className="whitespace-nowrap">{account.last_login_at ? dateTime(account.last_login_at) : "Never"}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/people", current, { page: next })} />
    </>
  );
}
