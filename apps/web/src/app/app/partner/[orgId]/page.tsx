import type { Metadata } from "next";
import Link from "next/link";
import { bookings, organisations, requests } from "@afterclass/server";
import { ButtonLink, Card, Notice, PageHeader, SectionHeading, Stat } from "@/components/ui/primitives";
import { BookingList } from "@/features/booking-views";
import { OrgStatusPill, RolePill, can, getOrg, isApproved, orgName } from "@/features/partner/org";
import { RequestList } from "@/features/request-views";
import { money, param, pluralise } from "@/lib/format";
import { tryLoad } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Partner dashboard" };

export default async function PartnerDashboardPage({ params, searchParams }: PageProps<"/app/partner/[orgId]">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}`;
  const applied = param((await searchParams).applied);
  const [overview, activeBookings, openRequests] = await Promise.all([
    organisations.getOrgOverview(actor, org.id),
    tryLoad(() => bookings.listBookings(actor, { as: "partner", orgId: org.id }, { states: ["awaiting_payment", "confirmed", "scheduled", "in_progress", "completion_pending", "disputed"] }, { limit: 5 })),
    tryLoad(() => requests.listMyRequests(actor, { orgId: org.id, states: ["draft", "submitted", "in_review", "clarification", "open"] }, { limit: 5 })),
  ]);
  const approved = isApproved(org);
  const canRequest = approved && can(org, "org.requests.manage");
  const showSpend = org.myRole === "owner" || org.myRole === "billing";
  const needsMe = (activeBookings ?? []).filter((b) => b.state === "awaiting_payment" || b.state === "completion_pending");

  return (
    <>
      <PageHeader
        eyebrow="AfterClass Partners"
        title={orgName(org)}
        lede="Arrange verified specialists for your authorised learners, and keep every booking, invoice and conversation in one place."
        actions={
          <>
            <OrgStatusPill org={org} />
            <RolePill role={org.myRole} />
            {canRequest ? <ButtonLink href={`${base}/requests/new`}>New request</ButtonLink> : null}
          </>
        }
      />

      {applied ? (
        <Notice tone="positive" title="Application received" className="mb-6">
          Thank you. A person on our team will review it and we will notify you of the decision.
        </Notice>
      ) : null}

      {needsMe.length > 0 ? (
        <Notice tone="warning" title={`${pluralise(needsMe.length, "booking needs", "bookings need")} your organisation`} className="mb-6">
          <ul className="mt-1 space-y-1">
            {needsMe.map((booking) => (
              <li key={booking.id}>
                <Link href={`${base}/bookings/${booking.id}`} className="link">
                  {booking.title}
                </Link>{" "}
                — {booking.state === "awaiting_payment" ? "pay to confirm the booking" : `confirm the session ${booking.talent_name} recorded`}
              </li>
            ))}
          </ul>
        </Notice>
      ) : null}

      <section aria-label="Organisation figures" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Active bookings" value={overview.activeBookings} tone="blue" />
        <Stat label="Open requests" value={overview.openRequests} hint={`${pluralise(overview.proposalsToReview, "proposal")} to compare`} tone="lime" />
        <Stat label="Completed sessions" value={overview.completedBookings} tone="lavender" />
        {showSpend ? <Stat label="Spend to date" value={money(overview.spendMinor)} hint="Platform amount, net of refunds" tone="peach" /> : <Stat label="Learner references" value={overview.learnerRefs} tone="peach" />}
      </section>
      <p className="mt-2 text-sm text-muted-ink">
        {pluralise(overview.learnerRefs, "active learner reference")} · {pluralise(overview.teamSize, "team member")}. Every figure is for {orgName(org)} only.
      </p>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-10">
          {openRequests ? (
            <section aria-labelledby="requests">
              <SectionHeading id="requests" action={<Link href={`${base}/requests`} className="link text-sm">All requests</Link>}>
                Requests in progress
              </SectionHeading>
              <RequestList
                items={openRequests}
                basePath={`${base}/requests`}
                empty={
                  <p className="rounded-lg border border-dashed border-line-strong bg-white p-5 text-muted-ink">
                    {canRequest
                      ? "No requests in progress. Post a learning request for one of your authorised learners and compare proposals from verified specialists."
                      : approved
                        ? "No requests in progress."
                        : "Requests can be posted once the organisation has been verified."}
                  </p>
                }
              />
            </section>
          ) : null}

          {activeBookings ? (
            <section aria-labelledby="bookings">
              <SectionHeading id="bookings" action={<Link href={`${base}/bookings`} className="link text-sm">All bookings</Link>}>
                Active bookings
              </SectionHeading>
              <BookingList
                items={activeBookings}
                basePath={`${base}/bookings`}
                perspective="buyer"
                empty={<p className="rounded-lg border border-dashed border-line-strong bg-white p-5 text-muted-ink">Bookings appear here when a proposal is chosen.</p>}
              />
            </section>
          ) : null}

          {!openRequests && !activeBookings ? (
            <Notice tone="info" title="Your role covers billing">
              Requests and bookings are handled by the organisation&rsquo;s owner and coordinators. You can see invoices and spending.
            </Notice>
          ) : null}
        </div>

        <aside className="space-y-4">
          <Card>
            <h2 className="text-lg font-bold">Quick actions</h2>
            <ul className="mt-3 space-y-2">
              {can(org, "org.learners.view") ? (
                <li>
                  <Link href={`${base}/learners`} className="link">
                    Learner references
                  </Link>
                  <span className="block text-sm text-muted-ink">Record authority before requesting support for a learner.</span>
                </li>
              ) : null}
              {can(org, "org.requests.view") ? (
                <li>
                  <Link href={`${base}/talent`} className="link">
                    Talent network
                  </Link>
                  <span className="block text-sm text-muted-ink">Your preferred specialists, and others to discover.</span>
                </li>
              ) : null}
              {can(org, "org.billing.view") ? (
                <li>
                  <Link href={`${base}/invoices`} className="link">
                    Invoices and spending
                  </Link>
                  <span className="block text-sm text-muted-ink">Organisation invoices for the platform amount.</span>
                </li>
              ) : null}
              <li>
                <Link href={`${base}/team`} className="link">
                  Team
                </Link>
                <span className="block text-sm text-muted-ink">Who can do what in this workspace.</span>
              </li>
              <li>
                <Link href={`/app/support/new?org=${org.id}`} className="link">
                  Contact support
                </Link>
              </li>
            </ul>
          </Card>
          <Card tone="blue">
            <h2 className="text-lg font-bold">How procurement works</h2>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[0.9375rem]">
              <li>Record a learner reference with their authority. No names or documents.</li>
              <li>Post a learning request. A person on our team reviews it, exactly as for students.</li>
              <li>Compare proposals and choose one. The organisation pays the platform amount.</li>
              <li>The specialist teaches your learner; you confirm, and receive an invoice.</li>
            </ol>
          </Card>
        </aside>
      </div>
    </>
  );
}
