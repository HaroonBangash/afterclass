import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { community } from "@afterclass/server";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, EmptyState, Notice, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { rsvpAction } from "@/features/actions";
import { ACCENT_BG, JoinButton, PostCard } from "@/features/community-views";
import { cx, dateTime, param, pluralise } from "@/lib/format";
import { loadOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";
import { cancelEventAction, closeStudyGroupAction, createEventAction } from "../../actions";

export const metadata: Metadata = { title: "Community" };

export default async function GroupPage({ params, searchParams }: PageProps<"/app/community/g/[slug]">) {
  const actor = await requireMember();
  const slug = (await params).slug;
  const query = await searchParams;
  if (!/^[a-z0-9-]{2,64}$/.test(slug)) notFound();
  const group = await loadOr404(() => community.getGroup(actor, slug));
  const memberOnly = group.kind === "study_group" && !group.joined;
  const [posts, events] = memberOnly ? [[], []] : await Promise.all([community.listFeed(actor, { groupSlug: slug }, { limit: 30 }), community.listEvents(actor, { groupSlug: slug })]);
  const canHostOfficeHours = group.kind !== "study_group" && actor.talentStatus === "approved";
  const canSchedule = canHostOfficeHours || group.is_host;

  return (
    <>
      {/* Grape text on the accent colours falls below 4.5:1, so links and the eyebrow use ink here. */}
      <div className={cx("mb-6 rounded-xl border-[1.5px] border-ink p-6 sm:p-8 [&_.eyebrow]:text-ink [&_a.link]:text-ink", ACCENT_BG[group.accent] ?? "bg-lavender")}>
        <PageHeader
          back={{ href: "/app/community/groups", label: "All communities" }}
          eyebrow={group.kind === "lounge" ? "Open to everyone" : group.kind === "study_group" ? "Study group" : "Subject community"}
          title={group.name}
          lede={<span className="text-ink">{group.description}</span>}
          actions={
            <>
              <JoinButton group={group} />
              {!memberOnly ? (
                <ButtonLink href={`/app/community/new?group=${group.slug}`} variant="secondary">
                  New post
                </ButtonLink>
              ) : null}
            </>
          }
        />
        <p className="text-sm font-semibold">
          {pluralise(group.member_count, "member")}
          {group.capacity ? ` of ${group.capacity}` : ""}
          {group.meeting_note ? ` · meets ${group.meeting_note}` : ""}
        </p>
      </div>

      {param(query.created) ? (
        <Notice tone="positive" title="Your study group is ready" className="mb-6">
          Share its name with the people you study with. They can find it under Communities and study groups.
        </Notice>
      ) : null}

      {memberOnly ? (
        <EmptyState title="Join to see this group's posts" mark="✳">
          Study group discussions are visible to members only.
        </EmptyState>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <section aria-labelledby="posts">
            <SectionHeading id="posts">Discussions</SectionHeading>
            {posts.length === 0 ? (
              <EmptyState title="Start the first conversation" mark="✎" action={<ButtonLink href={`/app/community/new?group=${group.slug}`}>Write a post</ButtonLink>}>
                Ask a question, share a resource or say what you are working on this week.
              </EmptyState>
            ) : (
              <ul className="space-y-4">
                {posts.map((post) => (
                  <li key={post.id}>
                    <PostCard post={post} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside className="space-y-6">
            <section aria-labelledby="group-events">
              <SectionHeading id="group-events">{group.kind === "study_group" ? "Study sessions" : "Office hours"}</SectionHeading>
              {events.length === 0 ? (
                <p className="text-sm text-muted-ink">
                  {group.kind === "study_group" ? "No sessions scheduled yet." : "No office hours scheduled yet. Verified experts host these for free, to answer questions live."}
                </p>
              ) : (
                <ul className="space-y-3">
                  {events.map((event) => (
                    <li key={event.id} className="card p-4">
                      <StatusPill tone="info">{event.kind === "office_hours" ? "Office hours" : "Study session"}</StatusPill>
                      <h3 className="mt-2 font-bold leading-snug">{event.title}</h3>
                      <p className="mt-1 text-sm text-muted-ink">
                        {dateTime(event.starts_at, actor.timezone)} · {event.host_name} · {event.attending} of {event.capacity} places
                      </p>
                      {event.meeting_url ? (
                        <p className="mt-2 text-sm">
                          <a href={event.meeting_url} className="link break-all" target="_blank" rel="noreferrer noopener">
                            Join link
                          </a>
                        </p>
                      ) : null}
                      <div className="mt-3 flex flex-wrap gap-2">
                        {event.is_host ? (
                          <form action={cancelEventAction}>
                            <input type="hidden" name="eventId" value={event.id} />
                            <button type="submit" className="btn btn-danger btn-sm">
                              Cancel session
                            </button>
                          </form>
                        ) : (
                          <form action={rsvpAction}>
                            <input type="hidden" name="eventId" value={event.id} />
                            <input type="hidden" name="going" value={String(event.going)} />
                            <button type="submit" className={cx("btn btn-sm", event.going ? "btn-secondary" : "btn-primary")}>
                              {event.going ? "I can no longer come" : "I am coming"}
                            </button>
                          </form>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {canSchedule ? (
              <details className="card p-4">
                <summary className="cursor-pointer font-bold">{group.kind === "study_group" ? "Schedule a study session" : "Host office hours"}</summary>
                <ActionForm action={createEventAction} className="mt-4 space-y-4" resetOnSuccess>
                  <input type="hidden" name="groupSlug" value={group.slug} />
                  <Field name="title" label="Title" required maxLength={140} />
                  <TextArea name="description" label="What will you cover?" required rows={3} hint={group.kind === "study_group" ? undefined : "Office hours are a free community service, not a place to sell sessions."} />
                  <Field name="startsAtLocal" label={`Date and time (${actor.timezone})`} type="datetime-local" required />
                  <div className="grid grid-cols-2 gap-3">
                    <Select name="durationMinutes" label="Length" required defaultValue="45" options={[30, 45, 60, 90].map((v) => ({ value: String(v), label: `${v} min` }))} />
                    <Field name="capacity" label="Places" type="number" min={2} max={500} required defaultValue={group.capacity ?? 40} />
                  </div>
                  <Field name="meetingUrl" label="Meeting link" type="url" placeholder="https://…" hint="Shown only to people who say they are coming." />
                  <SubmitButton size="sm" pendingLabel="Scheduling…">
                    Schedule
                  </SubmitButton>
                </ActionForm>
              </details>
            ) : null}

            {group.is_host ? (
              <form action={closeStudyGroupAction}>
                <input type="hidden" name="slug" value={group.slug} />
                <button type="submit" className="btn btn-danger btn-sm">
                  Close this study group
                </button>
              </form>
            ) : null}
          </aside>
        </div>
      )}
    </>
  );
}
