import type { Metadata } from "next";
import Link from "next/link";
import { ORGANISATION_STATES, ORG_TYPES } from "@afterclass/core";
import { admin } from "@afterclass/server";
import { FilterLinks, SearchForm, StatePill, hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, PageHeader, Pagination } from "@/components/ui/primitives";
import { date, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Partner organisations" };

export default async function OrganisationsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("users.view");
  const query = await searchParams;
  const status = (ORGANISATION_STATES as readonly string[]).includes(param(query.status) ?? "") ? param(query.status)! : "all";
  const q = param(query.q);
  const { page, limit, offset } = paging(query);
  const { items, hasMore } = pageSlice(await admin.listOrganisations(actor, { status: status === "all" ? undefined : status, query: q }, { limit, offset }));
  const current = { status: status === "all" ? undefined : status, q };
  const options = [{ value: "all", label: "Any" }, ...ORGANISATION_STATES.map((s) => ({ value: s as string, label: humanise(s) }))];

  return (
    <>
      <PageHeader title="Partner organisations" lede="Educational businesses that arrange specialist support for their own authorised learners. Applications are decided in the verification queue." />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <FilterLinks label="Status" current={status} options={options.map((o) => ({ ...o, href: hrefWith("/ops/organisations", current, { status: o.value === "all" ? undefined : o.value, page: 1 }) }))} />
        <SearchForm action="/ops/organisations" defaultValue={q} placeholder="Search by name" hidden={{ status: current.status }} />
      </div>
      {items.length === 0 ? (
        <EmptyState title="No organisations match" />
      ) : (
        <DataTable caption="Partner organisations" columns={[{ label: "Organisation" }, { label: "Type" }, { label: "Country" }, { label: "Status" }, { label: "Team", align: "right" }, { label: "Bookings", align: "right" }, { label: "Applied" }]}>
          {items.map((org) => (
            <tr key={org.id}>
              <td>
                <Link href={`/ops/organisations/${org.id}`} className="link">
                  {org.trading_name ?? org.legal_name}
                </Link>
                {org.trading_name && org.trading_name !== org.legal_name ? <p className="text-sm text-muted-ink">{org.legal_name}</p> : null}
              </td>
              <td>{ORG_TYPES.find((t) => t.value === org.org_type)?.label ?? org.org_type}</td>
              <td>{org.country}</td>
              <td>
                <StatePill state={org.status} />
              </td>
              <td className="text-right tabular-nums">{org.members}</td>
              <td className="text-right tabular-nums">{org.bookings}</td>
              <td className="whitespace-nowrap">{date(org.created_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/organisations", current, { page: next })} />
    </>
  );
}
