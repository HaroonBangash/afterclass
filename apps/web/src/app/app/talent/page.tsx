import type { Metadata } from "next";
import Link from "next/link";
import { bookings, projects, requests, talent } from "@afterclass/server";
import { ProjectPostCard } from "@/features/projects/views";
import { ButtonLink, Card, EmptyState, Notice, PageHeader, SectionHeading, Stat, StatusPill } from "@/components/ui/primitives";
import { BookingList } from "@/features/booking-views";
import { TalentStatusBanner, TalentStatusPill, ensureTalentProfile } from "@/features/talent/gate";
import { date, money, pluralise } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Talent dashboard" };

export default async function TalentDashboardPage() {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  const approved = status === "approved";
  const [overview, profile, active, opportunities, clientPosts] = await Promise.all([
    talent.getTalentOverview(actor),
    talent.getMyTalentProfile(actor),
    bookings.listBookings(actor, { as: "talent" }, { states: ["confirmed", "scheduled", "in_progress", "completion_pending", "disputed"] }, { limit: 5 }),
    approved ? requests.listOpportunities(actor, { unanswered: true }, { limit: 4 }) : Promise.resolve([]),
    approved ? projects.listProjectBoard(actor, {}, { limit: 3 }) : Promise.resolve([]),
  ]);
  const needsMe = active.filter((b) => b.state === "confirmed" || b.state === "in_progress" || (b.state === "scheduled" && !b.next_session_at));
  const firstName = actor.displayName.split(" ")[0];

  return (
    <>
      <PageHeader
        eyebrow="AfterClass Talent"
        title={`Good to see you, ${firstName}.`}
        lede="Help people learn, on your terms. Here is where things stand."
        actions={
          <>
            <TalentStatusPill status={status} />
            {approved ? <ButtonLink href="/app/talent/opportunities">Find opportunities</ButtonLink> : null}
          </>
        }
      />

      <TalentStatusBanner status={status} className="mb-6" />

      {approved && profile && !profile.payout_ready ? (
        <Notice
          tone="warning"
          title="Set up payouts so you can be paid"
          className="mb-6"
          action={
            <ButtonLink href="/app/talent/earnings" size="sm" variant="secondary">
              Set up payouts
            </ButtonLink>
          }
        >
          Earnings for completed bookings are held until your payout details are in place. It takes a moment.
        </Notice>
      ) : null}

      <section aria-label="Your numbers" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Opportunities for you" value={approved ? overview.opportunities : "—"} hint={approved ? "Client posts and requests you have not answered" : "Shown once you are verified"} tone="lime" />
        <Stat
          label="Proposals"
          value={overview.proposalsOpen + overview.proposalsAwaitingReview}
          hint={`${overview.proposalsAwaitingReview} in review · ${overview.proposalsOpen} with buyers`}
          tone="lavender"
        />
        <Stat label="Active bookings" value={overview.activeBookings} hint={`${overview.awaitingConfirmation} awaiting buyer confirmation`} tone="blue" />
        <Stat label="Paid out" value={money(overview.earnedMinor)} hint={`${money(overview.pendingMinor)} still to come`} tone="peach" />
      </section>

      {approved ? (
        <section aria-labelledby="client-posts" className="mt-10">
          <SectionHeading id="client-posts" action={<Link href="/app/talent/opportunities" className="link text-sm">All client posts</Link>}>
            New from clients
          </SectionHeading>
          {clientPosts.length === 0 ? (
            <EmptyState title="No client posts right now">When a client posts what they need, it appears here and under Opportunities straight away.</EmptyState>
          ) : (
            <ul className="grid gap-4 lg:grid-cols-3">
              {clientPosts.map((post) => (
                <li key={post.id}>
                  <ProjectPostCard post={post} canMessage timezone={actor.timezone} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-10">
          <section aria-labelledby="needs-you">
            <SectionHeading id="needs-you" action={<Link href="/app/talent/bookings" className="link text-sm">All bookings</Link>}>
              Bookings
            </SectionHeading>
            {needsMe.length > 0 ? (
              <Notice tone="info" className="mb-3">
                {pluralise(needsMe.length, "booking needs", "bookings need")} a step from you: suggest a session time, or record a session that has taken place.
              </Notice>
            ) : null}
            <BookingList
              items={active}
              basePath="/app/talent/bookings"
              perspective="talent"
              empty={
                <p className="rounded-lg border border-dashed border-line-strong bg-white p-5 text-muted-ink">
                  {approved ? "Bookings appear here when a buyer chooses one of your proposals and pays." : "Your bookings will appear here once you are verified and a buyer chooses one of your proposals."}
                </p>
              }
            />
          </section>

          {approved ? (
            <section aria-labelledby="new-opportunities">
              <SectionHeading id="new-opportunities" action={<Link href="/app/talent/opportunities" className="link text-sm">All opportunities</Link>}>
                Newest opportunities you have not answered
              </SectionHeading>
              {opportunities.length === 0 ? (
                <EmptyState title="Nothing new right now" mark="…">
                  New learning requests appear here once our team has reviewed them. We will notify you.
                </EmptyState>
              ) : (
                <ul className="space-y-3">
                  {opportunities.map((opportunity) => (
                    <li key={opportunity.id}>
                      <Link href={`/app/talent/opportunities/${opportunity.id}`} className="card block p-4 no-underline transition-colors hover:border-ink sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-lg font-bold">{opportunity.title}</h3>
                            <p className="mt-0.5 text-sm text-muted-ink">
                              {opportunity.subject} · {opportunity.buyer_type === "partner" ? "Partner organisation" : "Student"} · budget {money(opportunity.budget_minor)}
                              {opportunity.expires_at ? ` · open until ${date(opportunity.expires_at)}` : ""}
                            </p>
                          </div>
                          {opportunity.direct ? <StatusPill tone="positive">Asked for you</StatusPill> : null}
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </div>

        <aside className="space-y-4">
          <Card tone="lavender">
            <h2 className="text-lg font-bold">Your reputation</h2>
            <p className="mt-2">
              {overview.ratingCount > 0 ? (
                <>
                  <span className="font-display text-2xl font-bold">
                    <span aria-hidden>★</span> {overview.ratingAvg}
                  </span>{" "}
                  from {pluralise(overview.ratingCount, "review")}
                </>
              ) : (
                "No reviews yet. They appear after buyers confirm a completed session."
              )}
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              <ButtonLink href="/app/talent/reviews" variant="secondary" size="sm">
                Reviews & performance
              </ButtonLink>
              {approved ? (
                <ButtonLink href={`/experts/${actor.accountId}`} variant="quiet" size="sm">
                  View my public profile
                </ButtonLink>
              ) : null}
            </div>
          </Card>
          <Card>
            <h2 className="text-lg font-bold">How you get paid</h2>
            <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-[0.9375rem] text-muted-ink">
              <li>A buyer chooses your proposal and pays through AfterClass.</li>
              <li>You agree a time and teach the session.</li>
              <li>You record the session; the buyer confirms it.</li>
              <li>Our finance team releases your payout, less the commission shown on each booking.</li>
            </ol>
            <p className="mt-3 text-sm text-muted-ink">Payments are in test mode with a simulated provider until launch. We never promise work or earnings.</p>
          </Card>
        </aside>
      </div>
    </>
  );
}
