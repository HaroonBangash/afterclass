/**
 * Community building blocks: post cards, reactions, group tiles, the report dialog.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { REPORT_REASONS } from "@afterclass/core";
import type { community } from "@afterclass/server";
import { DialogButton } from "@/components/ui/dialog";
import { ActionForm, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { Avatar, StatusPill } from "@/components/ui/primitives";
import { cx, date, pluralise } from "@/lib/format";
import { joinGroupAction, reactAction, reportAction, toggleSavedPostAction } from "./actions";

type PostView = community.PostView;
type GroupView = community.GroupView;

export const ACCENT_BG: Record<string, string> = {
  peach: "bg-peach",
  lime: "bg-lime",
  blue: "bg-blue",
  lavender: "bg-lavender",
  grape: "bg-grape text-white",
};

const KIND_LABEL: Record<string, string> = { question: "Question", resource: "Resource", win: "Small win", discussion: "Discussion" };

export function CommunityNav({ current }: { current: "feed" | "groups" | "events" }) {
  const tabs = [
    { key: "feed", label: "Feed", href: "/app/community" },
    { key: "groups", label: "Communities & study groups", href: "/app/community/groups" },
    { key: "events", label: "Office hours & sessions", href: "/app/community/events" },
  ];
  return (
    <nav aria-label="Community sections" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
      {tabs.map((tab) => (
        <Link
          key={tab.key}
          href={tab.href}
          aria-current={tab.key === current ? "page" : undefined}
          className={cx(
            "-mb-px inline-flex min-h-[44px] items-center whitespace-nowrap border-b-[3px] px-3.5 text-[0.9375rem] font-bold",
            tab.key === current ? "border-grape text-ink" : "border-transparent text-muted-ink hover:text-ink",
          )}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}

export function AuthorLine({ id, name, hue, isTalent, when, mine }: { id: string; name: string; hue: number; isTalent: boolean; when: string; mine?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Avatar name={name} hue={hue} size="sm" />
      <p className="text-sm">
        {mine ? (
          <span className="font-bold">You</span>
        ) : (
          <Link href={`/app/community/members/${id}`} className="font-bold underline-offset-4 hover:underline">
            {name}
          </Link>
        )}
        {isTalent ? (
          <span className="ml-1.5 rounded-md bg-lime-soft px-1.5 py-0.5 text-xs font-bold text-success-ink" title="Verified AfterClass specialist">
            ✓ Verified expert
          </span>
        ) : null}
        <span className="text-muted-ink"> · {date(when)}</span>
      </p>
    </div>
  );
}

const REACTIONS = [
  { kind: "like", label: "Like", mark: "♥" },
  { kind: "helpful", label: "Helpful", mark: "✓" },
  { kind: "celebrate", label: "Celebrate", mark: "✳" },
] as const;

/** Three plain reactions. No counts per person, no leaderboards. */
export function ReactionBar({ post }: { post: PostView }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {REACTIONS.map((reaction) => {
        const active = post.my_reaction === reaction.kind;
        return (
          <form key={reaction.kind} action={reactAction}>
            <input type="hidden" name="postId" value={post.id} />
            <input type="hidden" name="kind" value={reaction.kind} />
            <input type="hidden" name="current" value={post.my_reaction ?? ""} />
            <button type="submit" aria-pressed={active} className={cx("btn btn-sm", active ? "border-ink bg-lime" : "btn-secondary")}>
              <span aria-hidden>{reaction.mark}</span> {reaction.label}
            </button>
          </form>
        );
      })}
      <form action={toggleSavedPostAction}>
        <input type="hidden" name="postId" value={post.id} />
        <input type="hidden" name="saved" value={String(post.saved)} />
        <button type="submit" aria-pressed={post.saved} className="btn btn-quiet btn-sm">
          {post.saved ? "★ Saved" : "☆ Save"}
        </button>
      </form>
      {post.reaction_count > 0 ? <span className="text-sm text-muted-ink">{pluralise(post.reaction_count, "reaction")}</span> : null}
    </div>
  );
}

export function PostCard({ post }: { post: PostView }) {
  return (
    <article className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <AuthorLine id={post.author_id} name={post.author_name} hue={post.author_hue} isTalent={post.author_is_talent} when={post.created_at} mine={post.mine} />
        <div className="flex items-center gap-1.5">
          {post.status === "pending" ? <StatusPill tone="warning">Being checked</StatusPill> : null}
          <Link href={`/app/community/g/${post.group_slug}`} className={cx("rounded-md border border-ink px-2 py-0.5 text-xs font-bold no-underline", ACCENT_BG[post.group_accent] ?? "bg-lavender")}>
            {post.group_name}
          </Link>
        </div>
      </div>
      <h3 className="mt-3 text-lg font-bold leading-snug">
        <Link href={`/app/community/post/${post.id}`} className="underline-offset-4 hover:underline">
          {post.title}
        </Link>
      </h3>
      <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-[0.9375rem]">{post.body}</p>
      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-ink">
        <span className="font-semibold text-ink">{KIND_LABEL[post.kind] ?? post.kind}</span>
        <Link href={`/app/community/post/${post.id}`} className="link">
          {post.comment_count === 0 ? "Be the first to reply" : pluralise(post.comment_count, "reply", "replies")}
        </Link>
        {post.reaction_count > 0 ? <span>{pluralise(post.reaction_count, "reaction")}</span> : null}
        {post.saved ? <span>★ Saved</span> : null}
      </p>
    </article>
  );
}

export function GroupTile({ group, action }: { group: GroupView; action?: ReactNode }) {
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-lg border-[1.5px] border-ink bg-white">
      <div className={cx("border-b-[1.5px] border-ink px-5 py-4", ACCENT_BG[group.accent] ?? "bg-lavender")}>
        <p className="eyebrow">{group.kind === "lounge" ? "Open to everyone" : group.kind === "study_group" ? "Study group" : "Subject community"}</p>
        <h3 className="mt-1 text-xl font-bold">
          <Link href={`/app/community/g/${group.slug}`} className="underline-offset-4 hover:underline">
            {group.name}
          </Link>
        </h3>
      </div>
      <div className="flex flex-1 flex-col p-5">
        <p className="text-[0.9375rem]">{group.description}</p>
        {group.meeting_note ? <p className="mt-2 text-sm font-semibold">Meets: {group.meeting_note}</p> : null}
        <p className="mt-3 text-sm text-muted-ink">
          {pluralise(group.member_count, "member")}
          {group.capacity ? ` of ${group.capacity}` : ""} · {pluralise(group.post_count, "post")}
        </p>
        <div className="mt-auto flex items-center gap-2 pt-4">
          {action ?? <JoinButton group={group} />}
          <Link href={`/app/community/g/${group.slug}`} className="btn btn-quiet btn-sm">
            Open
          </Link>
        </div>
      </div>
    </article>
  );
}

export function JoinButton({ group }: { group: GroupView }) {
  if (group.is_host) return <StatusPill tone="info">You host this group</StatusPill>;
  const full = !group.joined && group.capacity !== null && group.member_count >= group.capacity;
  return (
    <form action={joinGroupAction}>
      <input type="hidden" name="slug" value={group.slug} />
      <input type="hidden" name="joined" value={String(group.joined)} />
      <button type="submit" disabled={full} className={cx("btn btn-sm", group.joined ? "btn-secondary" : "btn-primary")}>
        {group.joined ? "Leave" : full ? "Full" : "Join"}
      </button>
    </form>
  );
}

export function ReportDialog({ objectType, objectId, label = "Report" }: { objectType: "post" | "comment" | "profile"; objectId: string; label?: string }) {
  return (
    <DialogButton label={label} title="Report to our moderators" size="sm" variant="quiet">
      <ActionForm action={reportAction} className="space-y-4">
        <input type="hidden" name="objectType" value={objectType} />
        <input type="hidden" name="objectId" value={objectId} />
        <p className="text-muted-ink">A moderator reviews every report. The other person is not told who reported them.</p>
        <Select name="reason" label="What is wrong?" required placeholder="Choose a reason" options={REPORT_REASONS.map((reason) => ({ value: reason.value, label: reason.label }))} />
        <TextArea name="detail" label="Anything else we should know?" rows={3} />
        <SubmitButton pendingLabel="Sending…">Send report</SubmitButton>
      </ActionForm>
    </DialogButton>
  );
}

export const COMMUNITY_PROMISES = [
  "Free to take part. You never need to buy anything.",
  "Moderated by people. Report anything that feels off.",
  "No follower counts, streaks or leaderboards.",
  "No requests for, or offers of, assessed work.",
];
