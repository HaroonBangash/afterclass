import type { Metadata } from "next";
import Link from "next/link";
import { community } from "@afterclass/server";
import { ActionForm, SubmitButton, TextArea } from "@/components/ui/form";
import { Notice, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { createCommentAction, deleteCommentAction, deletePostAction, toggleHelpfulAction } from "@/features/actions";
import { ACCENT_BG, AuthorLine, ReactionBar, ReportDialog } from "@/features/community-views";
import { cx, param, pluralise } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Discussion" };

type Comment = community.CommentView;

function CommentItem({ comment, postId, canReply, isReply }: { comment: Comment; postId: string; canReply: boolean; isReply?: boolean }) {
  return (
    <li className={cx(isReply ? "border-l-2 border-line pl-4" : "card p-4 sm:p-5")}>
      <AuthorLine id={comment.author_id} name={comment.author_name} hue={comment.author_hue} isTalent={comment.author_is_talent} when={comment.created_at} mine={comment.mine} />
      <p className="mt-2 whitespace-pre-line break-words">{comment.body}</p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {comment.mine ? (
          <>
            {comment.helpful_count > 0 ? <span className="text-sm font-semibold text-success-ink">✓ {pluralise(comment.helpful_count, "person", "people")} found this helpful</span> : null}
            <form action={deleteCommentAction}>
              <input type="hidden" name="commentId" value={comment.id} />
              <button type="submit" className="btn btn-quiet btn-sm">
                Delete
              </button>
            </form>
          </>
        ) : (
          <>
            <form action={toggleHelpfulAction}>
              <input type="hidden" name="commentId" value={comment.id} />
              <button type="submit" aria-pressed={comment.my_helpful} className={cx("btn btn-sm", comment.my_helpful ? "border-ink bg-lime" : "btn-secondary")}>
                ✓ Helpful{comment.helpful_count > 0 ? ` · ${comment.helpful_count}` : ""}
              </button>
            </form>
            <ReportDialog objectType="comment" objectId={comment.id} />
          </>
        )}
      </div>
      {!isReply ? (
        <>
          {comment.replies.length > 0 ? (
            <ul className="mt-4 space-y-4">
              {comment.replies.map((reply) => (
                <CommentItem key={reply.id} comment={reply} postId={postId} canReply={false} isReply />
              ))}
            </ul>
          ) : null}
          {canReply ? (
            <details className="mt-3">
              <summary className="link cursor-pointer text-sm">Reply to {comment.mine ? "your comment" : comment.author_name.split(" ")[0]}</summary>
              <ActionForm action={createCommentAction} className="mt-3 space-y-3" resetOnSuccess>
                <input type="hidden" name="postId" value={postId} />
                <input type="hidden" name="parentId" value={comment.id} />
                <TextArea name="body" label="Your reply" labelHidden required rows={2} maxLength={3000} />
                <SubmitButton size="sm" pendingLabel="Replying…">
                  Reply
                </SubmitButton>
              </ActionForm>
            </details>
          ) : null}
        </>
      ) : null}
    </li>
  );
}

export default async function PostPage({ params, searchParams }: PageProps<"/app/community/post/[id]">) {
  const actor = await requireMember();
  const postId = uuidOr404((await params).id);
  const held = param((await searchParams).held);
  const { post, comments } = await loadOr404(() => community.getPost(actor, postId));
  const canTakePart = actor.emailVerified && actor.status === "active" && post.status === "visible";

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={{ href: `/app/community/g/${post.group_slug}`, label: post.group_name }} title={post.title} />

      {held || post.status === "pending" ? (
        <Notice tone="warning" title="A moderator is checking this post" className="mb-5">
          Something in the wording matched our integrity or safety rules, so it is not visible to others yet. If it is fine it will appear shortly; you can also edit your approach and post again.
        </Notice>
      ) : null}
      {post.status === "hidden" ? (
        <Notice tone="warning" title="This post is hidden while a moderator reviews it" className="mb-5" />
      ) : null}

      <article className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <AuthorLine id={post.author_id} name={post.author_name} hue={post.author_hue} isTalent={post.author_is_talent} when={post.created_at} mine={post.mine} />
          <Link href={`/app/community/g/${post.group_slug}`} className={cx("rounded-md border border-ink px-2 py-0.5 text-xs font-bold no-underline", ACCENT_BG[post.group_accent] ?? "bg-lavender")}>
            {post.group_name}
          </Link>
        </div>
        <p className="mt-4 whitespace-pre-line break-words text-[1.0625rem] leading-relaxed">{post.body}</p>
        {post.link_url ? (
          <p className="mt-4">
            <a href={post.link_url} className="link break-all" target="_blank" rel="noreferrer noopener nofollow ugc">
              {post.link_url}
            </a>
          </p>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          {post.status === "visible" ? <ReactionBar post={post} /> : <span />}
          {post.mine ? (
            <form action={deletePostAction}>
              <input type="hidden" name="postId" value={post.id} />
              <button type="submit" className="btn btn-danger btn-sm">
                Delete post
              </button>
            </form>
          ) : (
            <ReportDialog objectType="post" objectId={post.id} />
          )}
        </div>
      </article>

      <section aria-labelledby="replies" className="mt-8">
        <SectionHeading id="replies">{comments.length === 0 ? "Replies" : pluralise(post.comment_count, "reply", "replies")}</SectionHeading>
        {canTakePart ? (
          <ActionForm action={createCommentAction} className="card mb-5 space-y-3 p-4" resetOnSuccess>
            <input type="hidden" name="postId" value={post.id} />
            <TextArea name="body" label="Add a reply" required rows={3} maxLength={3000} hint="Explain your thinking rather than giving a finished answer. That is what helps people learn." />
            <SubmitButton pendingLabel="Replying…">Reply</SubmitButton>
          </ActionForm>
        ) : !actor.emailVerified ? (
          <Notice tone="warning" className="mb-5">
            Confirm your email to reply.
          </Notice>
        ) : null}
        {comments.length === 0 ? (
          <p className="text-muted-ink">No replies yet. If you know something that might help, say so.</p>
        ) : (
          <ul className="space-y-4">
            {comments.map((comment) => (
              <CommentItem key={comment.id} comment={comment} postId={post.id} canReply={canTakePart} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
