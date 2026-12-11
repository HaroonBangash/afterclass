import type { Metadata } from "next";
import Link from "next/link";
import { projects } from "@afterclass/server";
import { Avatar, EmptyState, Notice, PageHeader } from "@/components/ui/primitives";
import { setProjectOpenAction } from "@/features/projects/actions";
import { ProjectPostCard } from "@/features/projects/views";
import { dateTime, param } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Project" };

export default async function ProjectPostPage({ params, searchParams }: PageProps<"/app/projects/[id]">) {
  const actor = await requireMember();
  const postId = uuidOr404((await params).id);
  const query = await searchParams;
  const { post, responses } = await loadOr404(() => projects.getProjectPost(actor, postId));
  const isSpecialist = actor.talentStatus === "approved";

  return (
    <div className="max-w-3xl">
      <PageHeader back={{ href: post.mine ? "/app/projects?view=mine" : "/app/projects", label: "Project board" }} title={post.mine ? "Your project post" : `${post.author_name}'s project`} />
      {param(query.posted) ? (
        <Notice tone="positive" className="mb-5" title="Posted to the board">
          Verified specialists can now see it and message you. You will get a notification when someone does.
        </Notice>
      ) : null}
      {param(query.held) || post.status === "pending" ? (
        <Notice tone="warning" className="mb-5" title="A moderator is checking this post">
          It reads like a request to complete assessed academic work, which AfterClass cannot accept. It stays hidden until a moderator has looked at it.
        </Notice>
      ) : null}

      <ProjectPostCard post={post} canMessage={isSpecialist} timezone={actor.timezone} linkToPost={false} />

      {post.mine ? (
        <section aria-labelledby="responses" className="mt-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="responses" className="text-xl font-bold">
              Specialists who messaged you
            </h2>
            {post.status === "open" || post.status === "closed" ? (
              <form action={setProjectOpenAction}>
                <input type="hidden" name="postId" value={post.id} />
                <input type="hidden" name="open" value={post.status === "open" ? "0" : "1"} />
                <button type="submit" className="btn btn-secondary btn-sm">
                  {post.status === "open" ? "Close this post" : "Reopen this post"}
                </button>
              </form>
            ) : null}
          </div>
          {responses.length === 0 ? (
            <div className="mt-4">
              <EmptyState title="No messages yet">Specialists usually respond within a day. We will notify you as soon as someone does.</EmptyState>
            </div>
          ) : (
            <ul className="mt-4 space-y-3">
              {responses.map((response) => (
                <li key={response.conversation_id}>
                  <Link href={`/app/student/messages/${response.conversation_id}`} className="flex items-center gap-3 rounded-xl border border-ink bg-white p-4 no-underline">
                    <Avatar name={response.specialist_name} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block font-bold">{response.specialist_name}</span>
                      {response.headline ? <span className="block truncate text-sm text-muted-ink">{response.headline}</span> : null}
                    </span>
                    <span className="text-sm text-muted-ink">{response.last_message_at ? dateTime(response.last_message_at, actor.timezone) : "New"}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-6 text-sm text-muted-ink">
            Agree the scope, price and timing in your messages before work starts. Project payments through AfterClass are not available yet.
          </p>
        </section>
      ) : !isSpecialist ? (
        <Notice tone="info" className="mt-6">
          Only verified specialists can message posters.{" "}
          <Link href="/app/talent/profile" className="link">
            Apply to become a specialist
          </Link>
        </Notice>
      ) : null}
    </div>
  );
}
