import type { Metadata } from "next";
import Link from "next/link";
import { community } from "@afterclass/server";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui/primitives";
import { rsvpAction } from "@/features/actions";
import { CommunityNav } from "@/features/community-views";
import { cx, dateTime } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Office hours and study sessions" };

export default async function CommunityEventsPage() {
  const actor = await requireMember();
  const events = await community.listEvents(actor, {});
  return (
    <>
      <PageHeader
        title="Office hours and study sessions"
        lede="Free live sessions: verified experts answering questions in the open, and study groups meeting to practise together."
      />
      <CommunityNav current="events" />
      {events.length === 0 ? (
        <EmptyState title="Nothing scheduled right now" mark="◷">
          Office hours appear here when a verified expert schedules them in a community. Study-group hosts can schedule sessions from their group page.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {events.map((event) => (
            <li key={event.id} className="card-ink flex flex-col p-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill tone="info">{event.kind === "office_hours" ? "Office hours" : "Study session"}</StatusPill>
                <Link href={`/app/community/g/${event.group_slug}`} className="link text-sm no-underline hover:underline">
                  {event.group_name}
                </Link>
              </div>
              <h2 className="mt-3 text-xl font-bold leading-snug">{event.title}</h2>
              <p className="mt-1 font-semibold">{dateTime(event.starts_at, actor.timezone)}</p>
              <p className="mt-2 text-[0.9375rem]">{event.description}</p>
              <p className="mt-2 text-sm text-muted-ink">
                Hosted by {event.host_name}
                {event.host_is_talent ? " (verified expert)" : ""} · {event.attending} of {event.capacity} places taken
              </p>
              {event.meeting_url ? (
                <p className="mt-3 rounded-md bg-lime-soft p-3 text-sm">
                  You are on the list.{" "}
                  <a href={event.meeting_url} className="link break-all" target="_blank" rel="noreferrer noopener">
                    Join link
                  </a>
                </p>
              ) : null}
              <div className="mt-auto pt-4">
                {event.is_host ? (
                  <Link href={`/app/community/g/${event.group_slug}`} className="btn btn-secondary btn-sm">
                    Manage from the group page
                  </Link>
                ) : (
                  <form action={rsvpAction}>
                    <input type="hidden" name="eventId" value={event.id} />
                    <input type="hidden" name="going" value={String(event.going)} />
                    <button type="submit" disabled={!event.going && event.attending >= event.capacity} className={cx("btn", event.going ? "btn-secondary" : "btn-primary")}>
                      {event.going ? "I can no longer come" : event.attending >= event.capacity ? "Full" : "I am coming"}
                    </button>
                  </form>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
