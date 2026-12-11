import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { projects } from "@afterclass/server";
import { EmptyState, Notice, PageHeader, TabLinks } from "@/components/ui/primitives";
import { ProjectComposer } from "@/features/projects/composer";
import { PROJECT_AREAS, ProjectPostCard } from "@/features/projects/views";
import { cx, param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Project board" };

/**
 * The project board (D-043): customers post what they need in plain words; verified specialists
 * read the board and message them.
 */
export default async function ProjectBoardPage({ searchParams }: PageProps<"/app/projects">) {
  const actor = await requireMember();
  // Experts find client posts under Opportunities (D-044); this page is where clients post.
  if (actor.accountType === "expert") redirect("/app/talent/opportunities");
  const query = await searchParams;
  const view = param(query.view) === "mine" ? "mine" : "board";
  const area = PROJECT_AREAS.some((option) => option.value === param(query.area)) ? param(query.area) : undefined;
  const search = param(query.q)?.slice(0, 80);
  const posts = await projects.listProjectBoard(actor, { mine: view === "mine", category: view === "board" ? area : undefined, search: view === "board" ? search : undefined }, { limit: 40 });
  const isSpecialist = actor.talentStatus === "approved";
  const firstName = actor.displayName.split(" ")[0] ?? "there";
  const href = (next: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ view: view === "mine" ? "mine" : undefined, area, q: search, ...next })) if (value) params.set(key, value);
    const text = params.toString();
    return `/app/projects${text ? `?${text}` : ""}`;
  };

  return (
    <div className="max-w-3xl">
      <PageHeader
        eyebrow="AfterClass Solutions"
        title="Project board"
        lede={
          isSpecialist
            ? "People and businesses describe what they need. Message them directly to offer your help."
            : "Say what you need in plain words. Verified specialists will message you, and you choose who to work with."
        }
      />

      {actor.emailVerified ? (
        <ProjectComposer name={firstName} />
      ) : (
        <Notice tone="warning">Confirm your email address to post on the board.</Notice>
      )}

      <div className="mt-8">
        <TabLinks
          label="Board views"
          current={view}
          tabs={[
            { key: "board", label: "Open projects", href: "/app/projects" },
            { key: "mine", label: "My posts", href: "/app/projects?view=mine" },
          ]}
        />
      </div>

      {view === "board" ? (
        <div className="mb-6 space-y-3">
          <form action="/app/projects" className="flex gap-2" role="search">
            {area ? <input type="hidden" name="area" value={area} /> : null}
            <label htmlFor="board-search" className="sr-only">
              Search the board
            </label>
            <input id="board-search" name="q" defaultValue={search ?? ""} placeholder="Search: React, Power BI, survey, Blender…" className="input" />
            <button type="submit" className="btn btn-secondary">
              Search
            </button>
          </form>
          <nav aria-label="Filter by area" className="flex flex-wrap gap-2">
            <Link href={href({ area: undefined })} aria-current={!area ? "page" : undefined} className={cx("rounded-lg border px-3 py-1.5 text-sm font-bold no-underline", !area ? "border-transparent bg-grape text-white" : "border-ink bg-white")}>
              All areas
            </Link>
            {PROJECT_AREAS.map((option) => (
              <Link
                key={option.value}
                href={href({ area: option.value })}
                aria-current={area === option.value ? "page" : undefined}
                className={cx("rounded-lg border px-3 py-1.5 text-sm font-bold no-underline", area === option.value ? "border-transparent bg-grape text-white" : "border-ink bg-white")}
              >
                {option.label}
              </Link>
            ))}
          </nav>
        </div>
      ) : null}

      {posts.length === 0 ? (
        <EmptyState title={view === "mine" ? "You have not posted yet" : "Nothing here yet"}>
          {view === "mine" ? "Use the box above to describe what you need. It only takes a minute." : "Try another area or search, or be the first to post what you need."}
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {posts.map((post) => (
            <li key={post.id}>
              <ProjectPostCard post={post} canMessage={isSpecialist} timezone={actor.timezone} />
            </li>
          ))}
        </ul>
      )}

      {!isSpecialist ? (
        <p className="mt-8 text-sm text-muted-ink">
          Only specialists verified by our team can message you about a post. Never share passwords or payment details in messages. AfterClass does not
          accept posts asking for coursework, dissertations or exams to be completed.{" "}
          <Link href="/academic-integrity" className="link">
            Why
          </Link>
        </p>
      ) : null}
    </div>
  );
}
