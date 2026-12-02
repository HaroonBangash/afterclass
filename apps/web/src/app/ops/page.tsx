import type { Metadata } from "next";
import Link from "next/link";
import { STAFF_ROLE_LABEL } from "@afterclass/core";
import { admin } from "@afterclass/server";
import type { SearchParams } from "@/components/ops/ui";
import { EmptyState, Notice, PageHeader, SectionHeading, Stat } from "@/components/ui/primitives";
import { cx, money, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Overview" };

export default async function OpsOverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("ops.overview.view");
  const denied = param((await searchParams).denied);
  const overview = await admin.getOpsOverview(actor);
  const waiting = overview.queues.reduce((sum, queue) => sum + queue.count, 0);

  return (
    <>
      <PageHeader
        eyebrow={actor.staffRoles.map((role) => STAFF_ROLE_LABEL[role]).join(" · ")}
        title={`Hello, ${actor.displayName.split(" ")[0]}`}
        lede={waiting === 0 ? "Nothing is waiting on your role right now." : `${waiting} ${waiting === 1 ? "item is" : "items are"} waiting on the queues your role handles.`}
      />

      {denied ? (
        <Notice tone="warning" title="That area is not part of your role" className="mb-6">
          You were sent back here because your staff role does not include the permission that page needs. If you need access, ask an administrator.
        </Notice>
      ) : null}

      <section aria-labelledby="queues">
        <SectionHeading id="queues">Your queues</SectionHeading>
        {overview.queues.length === 0 ? (
          <EmptyState title="No queues for this role">Your role has no work queues. Use the navigation to reach the areas you can view.</EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {overview.queues.map((queue) => (
              <li key={queue.key}>
                <Link
                  href={queue.href}
                  className={cx(
                    "flex min-h-[5.5rem] items-center justify-between gap-4 rounded-lg border p-4 no-underline hover:border-ink",
                    queue.count > 0 ? "border-ink bg-white" : "border-line bg-white",
                  )}
                >
                  <span className="font-semibold">{queue.label}</span>
                  <span
                    className={cx(
                      "flex h-11 min-w-11 items-center justify-center rounded-md border-[1.5px] px-2 font-display text-xl font-bold tabular-nums",
                      queue.count > 0 ? "border-ink bg-lime" : "border-line text-muted-ink",
                    )}
                  >
                    {queue.count}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {overview.headline ? (
        <section aria-labelledby="headline" className="mt-10">
          <SectionHeading id="headline">Last 30 days</SectionHeading>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Paid bookings" value={overview.headline.paidBookings} />
            <Stat label="GMV (session value, excl. buyer fees)" value={money(overview.headline.gmvMinor)} />
            <Stat label="Gross platform fees, net of refunds" value={money(overview.headline.platformFeesMinor)} />
            <Stat label="Members active" value={overview.headline.activeMembers} hint="Signed in during the period" />
          </div>
          <p className="mt-3 text-sm text-muted-ink">Figures come from the ledger and booking records. Payments are simulated in this environment.</p>
        </section>
      ) : null}
    </>
  );
}
