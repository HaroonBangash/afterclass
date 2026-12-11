import Link from "next/link";
import type { projects } from "@afterclass/server";
import { Avatar, StatusPill } from "@/components/ui/primitives";
import { cx, dateTime } from "@/lib/format";
import { messagePosterAction } from "./actions";

type Post = Awaited<ReturnType<typeof projects.listProjectBoard>>[number];

export const PROJECT_AREAS = [
  { value: "software", label: "Websites, apps & SaaS" },
  { value: "data-ai", label: "Data, AI & analytics" },
  { value: "security", label: "Cybersecurity" },
  { value: "research", label: "Research & analysis" },
  { value: "business", label: "Business, finance & projects" },
  { value: "creative", label: "3D, design & media" },
  { value: "other", label: "Something else" },
] as const;

export const areaLabel = (value: string | null) => PROJECT_AREAS.find((area) => area.value === value)?.label ?? null;

const AREA_TINT: Record<string, string> = {
  software: "bg-lime",
  "data-ai": "bg-blue",
  security: "bg-lavender",
  research: "bg-peach",
  business: "bg-lime",
  creative: "bg-blue",
  other: "bg-lavender",
};

function statusOf(post: Post) {
  if (post.status === "pending") return <StatusPill tone="warning">With a moderator</StatusPill>;
  if (post.status === "closed") return <StatusPill tone="neutral">Closed</StatusPill>;
  if (post.status === "hidden" || post.status === "removed") return <StatusPill tone="danger">Not shown</StatusPill>;
  return null;
}

/** One post on the board, in the style of a social feed. */
export function ProjectPostCard({ post, canMessage, timezone, linkToPost = true }: { post: Post; canMessage: boolean; timezone: string; linkToPost?: boolean }) {
  const area = areaLabel(post.category);
  return (
    <article className="rounded-xl border border-ink bg-white p-5">
      <header className="flex items-start gap-3">
        <Avatar name={post.author_name} hue={post.author_hue} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="font-bold">
            {post.mine ? "You" : post.author_name}
            <span className="font-normal text-muted-ink"> · {dateTime(post.created_at, timezone)}</span>
          </p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {area ? <span className={cx("rounded-md px-2 py-0.5 text-xs font-bold", AREA_TINT[post.category ?? "other"])}>{area}</span> : null}
            {post.budget ? <span className="rounded-md border border-ink px-2 py-0.5 text-xs font-bold">Budget: {post.budget}</span> : null}
            {statusOf(post)}
          </div>
        </div>
      </header>
      <p className="mt-3 whitespace-pre-line break-words text-[1.0625rem] leading-relaxed">{post.body}</p>
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <span className="text-sm text-muted-ink">
          {post.response_count === 0 ? "No responses yet" : `${post.response_count} specialist${post.response_count === 1 ? "" : "s"} responded`}
        </span>
        <div className="flex flex-wrap gap-2">
          {linkToPost ? (
            <Link href={`/app/projects/${post.id}`} className="btn btn-secondary btn-sm">
              {post.mine ? "Manage" : "View"}
            </Link>
          ) : null}
          {!post.mine && canMessage ? (
            post.my_conversation_id ? (
              <Link href={`/app/talent/messages/${post.my_conversation_id}`} className="btn btn-primary btn-sm">
                Open conversation
              </Link>
            ) : post.status === "open" ? (
              <form action={messagePosterAction}>
                <input type="hidden" name="postId" value={post.id} />
                <button type="submit" className="btn btn-primary btn-sm">
                  Message {post.author_name}
                </button>
              </form>
            ) : null
          ) : null}
        </div>
      </footer>
    </article>
  );
}
