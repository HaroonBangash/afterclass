import type { Metadata } from "next";
import Link from "next/link";
import { bookings, community, requests, talent } from "@afterclass/server";
import { Books, Sticker, Together } from "@/components/brand/brand";
import { ButtonLink, Card, EmptyState, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { BookingList } from "@/features/booking-views";
import { RequestList } from "@/features/request-views";
import { TalentCard } from "@/features/talent-card";
import { dateTime, pluralise } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Home" };

export default async function StudentHomePage() {
  const actor = await requireMember();
  const [myRequests, myBookings, feed, pulse, events, suggested] = await Promise.all([
    requests.listMyRequests(actor, { states: ["draft", "submitted", "in_review", "clarification", "open"] }, { limit: 4 }),
    bookings.listBookings(actor, { as: "student" }, { states: ["awaiting_payment", "confirmed", "scheduled", "in_progress", "completion_pending", "disputed"] }, { limit: 4 }),
    actor.emailVerified ? community.listFeed(actor, {}, { limit: 4 }) : Promise.resolve([]),
    community.getCommunityPulse(actor),
    actor.emailVerified ? community.listEvents(actor, {}) : Promise.resolve([]),
    talent.searchTalent({}, { limit: 2 }),
  ]);
  const needsMe = myBookings.filter((b) => b.state === "awaiting_payment" || b.state === "completion_pending");
  const nextSession = myBookings.filter((b) => b.next_session_at).sort((a, b) => a.next_session_at!.localeCompare(b.next_session_at!))[0];
  const firstName = actor.displayName.split(" ")[0];
  const isNew = myRequests.length === 0 && myBookings.length === 0 && pulse.joinedGroups === 0;

  return (
    <>
      {/* ── Greeting ─────────────────────────────────────────────────── */}
      <section className="relative overflow-hidden rounded-xl border-[1.5px] border-ink bg-grape p-6 text-white sm:p-8">
        <Together className="absolute -right-4 -top-6 hidden h-28 w-auto opacity-95 sm:block" />
        <Sticker color="lime" tilt={-3}>
          Your space, your pace
        </Sticker>
        <h1 className="mt-4 max-w-xl text-[1.9rem] font-bold leading-tight sm:text-[2.4rem]">Hey {firstName}. You&rsquo;ve got this.</h1>
        <p className="mt-2 max-w-xl text-white/90">
          {isNew
            ? "Start wherever feels easiest: say hello in the community, or tell us what you would like to understand better."
            : "Whatever you are learning, you do not have to figure it all out alone."}
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <ButtonLink href="/app/student/requests/new" variant="lime">
            Find support
          </ButtonLink>
          <Link href="/app/community" className="btn border-white bg-transparent text-white hover:bg-white/10">
            Go to the community
          </Link>
        </div>
      </section>

      {/* ── What needs you ───────────────────────────────────────────── */}
      {needsMe.length > 0 || nextSession ? (
        <section className="mt-8 grid gap-4 md:grid-cols-2" aria-label="Needs your attention">
          {needsMe.map((booking) => (
            <Card key={booking.id} tone="lime">
              <p className="eyebrow">{booking.state === "awaiting_payment" ? "Ready to pay" : "Please confirm"}</p>
              <h2 className="mt-1.5 text-xl font-bold">{booking.title}</h2>
              <p className="mt-1">{booking.state === "awaiting_payment" ? `Pay to confirm your booking with ${booking.talent_name}.` : `${booking.talent_name} recorded your session. Did it go ahead as agreed?`}</p>
              <div className="mt-4">
                <ButtonLink href={`/app/student/bookings/${booking.id}`}>{booking.state === "awaiting_payment" ? "Review and pay" : "Confirm session"}</ButtonLink>
              </div>
            </Card>
          ))}
          {nextSession ? (
            <Card tone="blue">
              <p className="eyebrow">Next session</p>
              <h2 className="mt-1.5 text-xl font-bold">{dateTime(nextSession.next_session_at, actor.timezone)}</h2>
              <p className="mt-1">
                {nextSession.title} with {nextSession.talent_name}
              </p>
              <div className="mt-4">
                <ButtonLink href={`/app/student/bookings/${nextSession.id}`} variant="secondary">
                  Open booking
                </ButtonLink>
              </div>
            </Card>
          ) : null}
        </section>
      ) : null}

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-10">
          <section aria-labelledby="my-requests">
            <SectionHeading id="my-requests" action={<Link href="/app/student/requests" className="link text-sm">All requests</Link>}>
              Your learning requests
            </SectionHeading>
            <RequestList
              items={myRequests}
              basePath="/app/student/requests"
              empty={
                <EmptyState title="What would you like to understand better?" action={<ButtonLink href="/app/student/requests/new">Post a learning request</ButtonLink>}>
                  Describe a topic you are stuck on. Verified specialists send proposals, and you choose the one that suits you. Posting is free.
                </EmptyState>
              }
            />
          </section>

          <section aria-labelledby="my-bookings">
            <SectionHeading id="my-bookings" action={<Link href="/app/student/bookings" className="link text-sm">All bookings</Link>}>
              Active bookings
            </SectionHeading>
            <BookingList
              items={myBookings}
              basePath="/app/student/bookings"
              perspective="buyer"
              empty={<p className="rounded-lg border border-dashed border-line-strong bg-white p-5 text-muted-ink">Bookings appear here once you choose a proposal.</p>}
            />
          </section>

          <section aria-labelledby="suggested">
            <SectionHeading id="suggested" action={<Link href="/app/student/experts" className="link text-sm">Browse all experts</Link>}>
              People who can help
            </SectionHeading>
            {suggested.items.length === 0 ? (
              <p className="text-muted-ink">Verified specialists will appear here as they join.</p>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2">
                {suggested.items.map((card) => (
                  <li key={card.account_id}>
                    <TalentCard card={card} />
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* ── Community column ───────────────────────────────────────── */}
        <aside className="space-y-8">
          <section aria-labelledby="community-feed">
            <SectionHeading id="community-feed" action={<Link href="/app/community" className="link text-sm">Open community</Link>}>
              From your communities
            </SectionHeading>
            {feed.length === 0 ? (
              <Card tone="peach">
                <Books className="h-14 w-auto" />
                <h3 className="mt-3 text-lg font-bold">Find your people</h3>
                <p className="mt-1">Join a subject community or the Student Lounge. It is free and you never have to buy anything to take part.</p>
                <div className="mt-4">
                  <ButtonLink href="/app/community/groups" variant="secondary">
                    Choose your communities
                  </ButtonLink>
                </div>
              </Card>
            ) : (
              <ul className="space-y-3">
                {feed.map((post) => (
                  <li key={post.id}>
                    <Link href={`/app/community/post/${post.id}`} className="card block p-4 no-underline hover:border-ink">
                      <p className="text-xs font-bold uppercase tracking-wide text-muted-ink">{post.group_name}</p>
                      <h3 className="mt-1 font-bold leading-snug">{post.title}</h3>
                      <p className="mt-1 text-sm text-muted-ink">
                        {post.author_name.split(" ")[0]} · {pluralise(post.comment_count, "reply", "replies")}
                      </p>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {events.length > 0 ? (
            <section aria-labelledby="events">
              <SectionHeading id="events" action={<Link href="/app/community/events" className="link text-sm">All sessions</Link>}>
                Coming up
              </SectionHeading>
              <ul className="space-y-3">
                {events.slice(0, 2).map((event) => (
                  <li key={event.id} className="card p-4">
                    <StatusPill tone="info">{event.kind === "office_hours" ? "Office hours" : "Study session"}</StatusPill>
                    <h3 className="mt-2 font-bold leading-snug">{event.title}</h3>
                    <p className="mt-1 text-sm text-muted-ink">
                      {dateTime(event.starts_at, actor.timezone)} · hosted by {event.host_name}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
