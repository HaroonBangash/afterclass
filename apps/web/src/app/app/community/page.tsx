import type { Metadata } from "next";
import Link from "next/link";
import { community } from "@afterclass/server";
import { Chat } from "@/components/brand/brand";
import { ButtonLink, EmptyState, Notice, PageHeader, Pagination } from "@/components/ui/primitives";
import { COMMUNITY_PROMISES, CommunityNav, PostCard } from "@/features/community-views";
import { cx, param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Community" };

const PAGE_SIZE = 15;
const VIEWS = [
  { key: "for-you", label: "For you" },
  { key: "all", label: "Everything" },
  { key: "questions", label: "Questions" },
  { key: "resources", label: "Resources" },
  { key: "saved", label: "Saved" },
  { key: "mine", label: "My posts" },
];

export default async function CommunityFeedPage({ searchParams }: PageProps<"/app/community">) {
  const actor = await requireMember();
  const query = await searchParams;
  const view = VIEWS.some((v) => v.key === param(query.view)) ? param(query.view)! : "for-you";
  const text = param(query.q);
  const page = Math.max(1, Number(param(query.page)) || 1);

  const [posts, groups] = await Promise.all([
    community.listFeed(
      actor,
      {
        query: text,
        scope: view === "for-you" ? "for_you" : "all",
        kind: view === "questions" ? "question" : view === "resources" ? "resource" : undefined,
        saved: view === "saved",
        mine: view === "mine",
      },
      { limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE },
    ),
    community.listGroups(actor, { mine: true }),
  ]);
  const hasMore = posts.length > PAGE_SIZE;
  const hrefFor = (target: number, nextView = view) => {
    const next = new URLSearchParams();
    if (nextView !== "for-you") next.set("view", nextView);
    if (text) next.set("q", text);
    if (target > 1) next.set("page", String(target));
    const qs = next.toString();
    return `/app/community${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Community"
        lede="Ask, answer, share a small win. This space is free and yours, whether or not you ever book a session."
        actions={<ButtonLink href="/app/community/new">Start a discussion</ButtonLink>}
      />
      <CommunityNav current="feed" />

      {!actor.emailVerified ? (
        <Notice tone="warning" className="mb-6">
          Confirm your email to post and reply. You can read along in the meantime.
        </Notice>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <div>
          <form method="get" role="search" className="mb-4 flex gap-2">
            {view !== "for-you" ? <input type="hidden" name="view" value={view} /> : null}
            <label htmlFor="community-search" className="sr-only">
              Search the community
            </label>
            <input id="community-search" name="q" type="search" defaultValue={text} placeholder="Search discussions" className="input" />
            <button type="submit" className="btn btn-secondary">
              Search
            </button>
          </form>
          <nav aria-label="Feed views" className="mb-5 flex flex-wrap gap-2">
            {VIEWS.map((item) => (
              <Link
                key={item.key}
                href={hrefFor(1, item.key)}
                aria-current={item.key === view ? "page" : undefined}
                className={cx("rounded-md border-[1.5px] px-3 py-1.5 text-sm font-bold no-underline", item.key === view ? "border-ink bg-lime" : "border-line-strong bg-white hover:border-ink")}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {posts.length === 0 ? (
            <EmptyState
              title={text ? "Nothing matches that search" : view === "saved" ? "No saved posts yet" : view === "mine" ? "You have not posted yet" : "It is quiet in here"}
              mark="✎"
              action={<ButtonLink href="/app/community/new">Start a discussion</ButtonLink>}
            >
              {text ? "Try different words, or ask the question yourself." : "Introduce yourself, ask what you are stuck on, or share something that helped you this week."}
            </EmptyState>
          ) : (
            <ul className="space-y-4">
              {posts.slice(0, PAGE_SIZE).map((post) => (
                <li key={post.id}>
                  <PostCard post={post} />
                </li>
              ))}
            </ul>
          )}
          <Pagination page={page} hasMore={hasMore} hrefFor={(target) => hrefFor(target)} />
        </div>

        <aside className="space-y-5">
          <div className="rounded-lg border-[1.5px] border-ink bg-peach p-5">
            <Chat className="h-14 w-auto" />
            <h2 className="mt-3 font-display text-lg font-bold">How we look after this space</h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {COMMUNITY_PROMISES.map((promise) => (
                <li key={promise} className="flex gap-2">
                  <span aria-hidden>·</span>
                  {promise}
                </li>
              ))}
            </ul>
            <Link href="/community-guidelines" className="mt-3 inline-block text-sm font-bold underline">
              Community Guidelines
            </Link>
          </div>
          <div className="card p-5">
            <h2 className="font-display text-lg font-bold">Your communities</h2>
            {groups.length === 0 ? (
              <p className="mt-2 text-sm text-muted-ink">You have not joined any yet. Until you do, your feed shows everything.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {groups.map((group) => (
                  <li key={group.id}>
                    <Link href={`/app/community/g/${group.slug}`} className="link text-[0.9375rem] no-underline hover:underline">
                      {group.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-4">
              <ButtonLink href="/app/community/groups" variant="secondary" size="sm">
                Browse communities
              </ButtonLink>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
