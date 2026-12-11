import type { Metadata } from "next";
import Link from "next/link";
import { SUBJECT_CATEGORIES, parseMajorToMinor } from "@afterclass/core";
import { projects, requests, talent } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader, Pagination, StatusPill, TabLinks } from "@/components/ui/primitives";
import { PROJECT_AREAS, ProjectPostCard } from "@/features/projects/views";
import { ProposalStatus } from "@/features/status";
import { AvailableOnceVerified, ensureTalentProfile } from "@/features/talent/gate";
import { cx, date, money, param, pluralise } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Opportunities" };

const PAGE_SIZE = 15;

export default async function OpportunitiesPage({ searchParams }: PageProps<"/app/talent/opportunities">) {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  if (status !== "approved") {
    return (
      <>
        <PageHeader title="Opportunities" lede="Client posts and learning requests from every area." />
        <AvailableOnceVerified status={status} feature="Opportunities" />
      </>
    );
  }

  const query = await searchParams;
  // D-044: client posts from the project board come first, from every area; learning requests are the second tab.
  if (param(query.tab) !== "requests") return <ClientPosts actor={actor} area={param(query.area)} search={param(query.q)} />;
  const page = Math.max(1, Number(param(query.page)) || 1);
  const subject = param(query.subject);
  const text = param(query.q);
  const min = param(query.min);
  const max = param(query.max);
  const unanswered = param(query.unanswered) === "1";
  const [items, profile] = await Promise.all([
    requests.listOpportunities(
      actor,
      {
        subjectSlug: subject,
        query: text,
        minBudgetMinor: min ? (parseMajorToMinor(min) ?? undefined) : undefined,
        maxBudgetMinor: max ? (parseMajorToMinor(max) ?? undefined) : undefined,
        unanswered,
      },
      { limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE },
    ),
    talent.getMyTalentProfile(actor),
  ]);
  const visible = items.slice(0, PAGE_SIZE);
  const verified = new Set((profile?.skills ?? []).filter((skill) => skill.verified).map((skill) => skill.slug));
  const filtered = Boolean(subject || text || min || max || unanswered);
  const hrefFor = (target: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ tab: "requests", subject, q: text, min, max, unanswered: unanswered ? "1" : undefined })) if (value) next.set(key, value);
    if (target > 1) next.set("page", String(target));
    const qs = next.toString();
    return `/app/talent/opportunities${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Opportunities"
        lede="Learning requests our team has reviewed, from every subject. Buyers are never identified here."
        actions={
          <ButtonLink href="/app/talent/proposals" variant="secondary">
            My proposals
          </ButtonLink>
        }
      />
      <OpportunityTabs current="requests" />

      <form method="get" className="card mb-6 grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5" role="search" aria-label="Filter opportunities">
        <input type="hidden" name="tab" value="requests" />
        <div className="lg:col-span-2">
          <label htmlFor="q" className="field-label">
            Search
          </label>
          <input id="q" name="q" type="search" defaultValue={text} placeholder="Topic or keyword" className="input" />
        </div>
        <div>
          <label htmlFor="subject" className="field-label">
            Subject
          </label>
          <select id="subject" name="subject" defaultValue={subject ?? ""} className="input">
            <option value="">All subjects</option>
            {SUBJECT_CATEGORIES.flatMap((category): Array<{ slug: string; name: string }> => [...category.subjects]).map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
                {verified.has(item.slug) ? " (verified)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="min" className="field-label">
            Budget from (£)
          </label>
          <input id="min" name="min" inputMode="decimal" defaultValue={min} placeholder="Any" className="input" />
        </div>
        <div>
          <label htmlFor="max" className="field-label">
            Budget up to (£)
          </label>
          <input id="max" name="max" inputMode="decimal" defaultValue={max} placeholder="Any" className="input" />
        </div>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-5">
          <label className="flex items-center gap-2.5">
            <input type="checkbox" name="unanswered" value="1" defaultChecked={unanswered} className="check" />
            Only ones I have not answered
          </label>
          <button type="submit" className="btn btn-primary">
            Show opportunities
          </button>
          {filtered ? (
            <ButtonLink href="/app/talent/opportunities?tab=requests" variant="quiet">
              Clear filters
            </ButtonLink>
          ) : null}
        </div>
      </form>

      {visible.length === 0 ? (
        <EmptyState title={filtered ? "No opportunities match those filters" : "No open opportunities right now"} mark="…" action={filtered ? <ButtonLink href="/app/talent/opportunities?tab=requests">Clear filters</ButtonLink> : undefined}>
          {filtered
            ? "Try widening your search."
            : "New requests appear here after a person on our team has reviewed them. We cannot promise a volume of work."}
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {visible.map((opportunity) => (
            <li key={opportunity.id}>
              <Link href={`/app/talent/opportunities/${opportunity.id}`} className="card block p-4 no-underline transition-colors hover:border-ink sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-bold">{opportunity.title}</h2>
                    <p className="mt-0.5 text-sm text-muted-ink">
                      {opportunity.subject} · {opportunity.buyer_type === "partner" ? "Partner organisation" : "Student"} · {pluralise(opportunity.session_count, "session")} ·{" "}
                      {opportunity.expires_at ? `open until ${date(opportunity.expires_at)}` : "open"}
                    </p>
                    <p className="mt-2 line-clamp-2 text-[0.9375rem]">{opportunity.learning_goal}</p>
                    <p className="mt-2 text-sm text-muted-ink">
                      {opportunity.competing_proposals === 0 ? "No proposals yet" : `${pluralise(opportunity.competing_proposals, "proposal")} so far`}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="font-display text-lg font-bold">{money(opportunity.budget_minor)}</span>
                    <span className="text-xs text-muted-ink">buyer&rsquo;s budget</span>
                    {opportunity.direct ? <StatusPill tone="positive">Asked for you</StatusPill> : null}
                    {opportunity.my_proposal_id ? (
                      <ProposalStatus state={opportunity.my_proposal_state ?? "submitted"} moderation={opportunity.my_proposal_moderation ?? undefined} />
                    ) : (
                      <StatusPill tone="neutral">Not answered</StatusPill>
                    )}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} hasMore={items.length > PAGE_SIZE} hrefFor={hrefFor} />
    </>
  );
}

function OpportunityTabs({ current }: { current: "posts" | "requests" }) {
  return (
    <TabLinks
      label="Kinds of opportunity"
      current={current}
      tabs={[
        { key: "posts", label: "Client posts", href: "/app/talent/opportunities" },
        { key: "requests", label: "Learning requests", href: "/app/talent/opportunities?tab=requests" },
      ]}
    />
  );
}

/** Every open project-board post, from every area. Message the client straight from the card. */
async function ClientPosts({ actor, area, search }: { actor: Awaited<ReturnType<typeof requireMember>>; area?: string; search?: string }) {
  const chosen = PROJECT_AREAS.some((option) => option.value === area) ? area : undefined;
  const posts = await projects.listProjectBoard(actor, { category: chosen, search: search?.slice(0, 80) }, { limit: 50 });
  const href = (next?: string) => {
    const params = new URLSearchParams();
    if (next) params.set("area", next);
    if (search) params.set("q", search);
    const text = params.toString();
    return `/app/talent/opportunities${text ? `?${text}` : ""}`;
  };
  return (
    <>
      <PageHeader
        title="Opportunities"
        lede="What clients need right now, from every area. Message anyone you can help: introduce yourself, share your work and suggest a price."
        actions={
          <ButtonLink href="/app/talent/messages" variant="secondary">
            My conversations
          </ButtonLink>
        }
      />
      <OpportunityTabs current="posts" />
      <div className="mb-6 space-y-3">
        <form action="/app/talent/opportunities" className="flex gap-2" role="search">
          {chosen ? <input type="hidden" name="area" value={chosen} /> : null}
          <label htmlFor="posts-search" className="sr-only">
            Search client posts
          </label>
          <input id="posts-search" name="q" type="search" defaultValue={search ?? ""} placeholder="Search: Power BI, React, Blender, survey…" className="input" />
          <button type="submit" className="btn btn-secondary">
            Search
          </button>
        </form>
        <nav aria-label="Filter by area (optional)" className="flex flex-wrap gap-2">
          <Link href={href()} aria-current={!chosen ? "page" : undefined} className={cx("rounded-lg border px-3 py-1.5 text-sm font-bold no-underline", !chosen ? "border-transparent bg-grape text-white" : "border-ink bg-white")}>
            Everything
          </Link>
          {PROJECT_AREAS.map((option) => (
            <Link
              key={option.value}
              href={href(option.value)}
              aria-current={chosen === option.value ? "page" : undefined}
              className={cx("rounded-lg border px-3 py-1.5 text-sm font-bold no-underline", chosen === option.value ? "border-transparent bg-grape text-white" : "border-ink bg-white")}
            >
              {option.label}
            </Link>
          ))}
        </nav>
      </div>
      {posts.length === 0 ? (
        <EmptyState title={chosen || search ? "No client posts match" : "No client posts right now"} mark="…">
          {chosen || search ? "Try everything, or a different search." : "When a client posts what they need, it appears here straight away."}
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {posts.map((post) => (
            <li key={post.id}>
              <ProjectPostCard post={post} canMessage timezone={actor.timezone} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
