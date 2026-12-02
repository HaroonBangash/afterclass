import type { Metadata } from "next";
import Link from "next/link";
import { BOOKING_STATES, staffCan } from "@afterclass/core";
import { admin, bookings } from "@afterclass/server";
import { ReasonAction, SearchForm, StatePill, bookingLabel as label, hrefWith, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, EmptyState, Notice, PageHeader, Pagination, StatusPill, TabLinks } from "@/components/ui/primitives";
import { dateTime, money, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { confirmCompletionAction } from "../actions";

export const metadata: Metadata = { title: "Bookings" };


export default async function BookingsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("bookings.view");
  const query = await searchParams;
  const canConfirm = staffCan(actor.staffRoles, "bookings.confirm_completion");
  const queue = param(query.queue) === "completion" && canConfirm ? "completion" : "all";
  const tabs = [
    { key: "all", label: "All bookings", href: "/ops/bookings" },
    ...(canConfirm ? [{ key: "completion", label: "Completion review", href: "/ops/bookings?queue=completion" }] : []),
  ];

  if (queue === "completion") {
    const waiting = await bookings.listCompletionReviewQueue(actor);
    return (
      <>
        <PageHeader title="Bookings" lede="Sessions the specialist recorded as delivered where the buyer has neither confirmed nor raised a problem inside the review window." />
        <TabLinks tabs={tabs} current="completion" label="Booking views" />
        <Notice tone="info" className="mb-5" title="A person confirms, not a timer">
          Check the delivery summary and attendance before confirming on the buyer&rsquo;s behalf. Confirming makes the specialist&rsquo;s payout eligible for finance to release.
        </Notice>
        {waiting.length === 0 ? (
          <EmptyState title="Nothing is past the review window" mark="✓" />
        ) : (
          <ul className="space-y-4">
            {waiting.map((item) => (
              <li key={item.id} className="card p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold">
                      <Link href={`/ops/bookings/${item.id}`} className="link">
                        {item.title}
                      </Link>
                    </h2>
                    <p className="text-sm text-muted-ink">
                      {item.talent_name} · {item.buyer_type === "partner" ? "Partner booking" : "Student booking"} · delivered {dateTime(item.delivered_at)}
                    </p>
                  </div>
                  <ReasonAction
                    label="Confirm completion"
                    title="Confirm completion for the buyer"
                    description="Use this only after checking the record. The buyer is told the booking was closed and how to contact support."
                    action={confirmCompletionAction}
                    hidden={{ id: item.id }}
                    variant="primary"
                    reasonHint="Say what you checked. Recorded in the audit log and the booking history."
                  />
                </div>
                {item.delivery_summary ? <p className="mt-3 whitespace-pre-line break-words rounded-md bg-grape-wash px-4 py-3 text-[0.9375rem]">{item.delivery_summary}</p> : null}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  const state = (BOOKING_STATES as readonly string[]).includes(param(query.state) ?? "") ? param(query.state)! : undefined;
  const q = param(query.q);
  const { page, limit, offset } = paging(query);
  const { items, hasMore } = pageSlice(await admin.listAllBookings(actor, { state, query: q }, { limit, offset }));
  const current = { state, q };

  return (
    <>
      <PageHeader title="Bookings" lede="Every booking on the marketplace, with its state and whether a case is open on it." />
      {tabs.length > 1 ? <TabLinks tabs={tabs} current="all" label="Booking views" /> : null}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <form action="/ops/bookings" method="get" className="flex items-end gap-2">
          {q ? <input type="hidden" name="q" value={q} /> : null}
          <div>
            <label htmlFor="state" className="field-label">
              State
            </label>
            <select id="state" name="state" defaultValue={state ?? ""} className="input min-w-[14rem]">
              <option value="">Any state</option>
              {BOOKING_STATES.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
          </div>
          <button type="submit" className="btn btn-secondary">
            Filter
          </button>
        </form>
        <SearchForm action="/ops/bookings" defaultValue={q} placeholder="Search by title or specialist" hidden={{ state }} />
      </div>
      {items.length === 0 ? (
        <EmptyState title="No bookings match">Try a different state or search.</EmptyState>
      ) : (
        <DataTable caption="Bookings" columns={[{ label: "Booking" }, { label: "Buyer" }, { label: "Specialist" }, { label: "Session value", align: "right" }, { label: "Buyer paid", align: "right" }, { label: "State" }, { label: "Created" }]}>
          {items.map((item) => (
            <tr key={item.id}>
              <td>
                <Link href={`/ops/bookings/${item.id}`} className="link">
                  {item.title}
                </Link>
              </td>
              <td>{item.buyer_type === "partner" ? "Partner" : "Student"}</td>
              <td>{item.talent_name}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.base_minor, item.currency)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(item.total_minor, item.currency)}</td>
              <td>
                <StatePill state={item.state} label={label(item.state)} />
                {item.open_case ? (
                  <span className="ml-1.5">
                    <StatusPill tone="danger">Case open</StatusPill>
                  </span>
                ) : null}
              </td>
              <td className="whitespace-nowrap">{dateTime(item.created_at)}</td>
            </tr>
          ))}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/bookings", current, { page: next })} />
    </>
  );
}
