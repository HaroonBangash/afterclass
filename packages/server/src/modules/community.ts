/**
 * AfterClass Community (COM-01…05): subject communities, the Student Lounge,
 * study groups, posts, threaded replies, reactions, saved posts, expert office
 * hours, shared resources, search, blocking.
 *
 * Community is free and never gated behind a purchase. There are no follower
 * counts, streaks or leaderboards: nothing here rewards compulsive use.
 */
import {
  conflict,
  forbidden,
  invalid,
  notFound,
  screenText,
  type PostInput,
  type ReactionKind,
} from "@afterclass/core";
import { requireActive, requireMember, requireVerified, type Actor } from "../context";
import { exec, isUniqueViolation, maybeOne, one, q, tx } from "../db";
import { notify } from "../notify";
import { audit, clampPage, getSetting, rateLimit, type Page } from "../platform";
import { openScreeningCase } from "./moderation";

/* ───────────── Groups ───────────── */

export interface GroupView {
  id: string;
  slug: string;
  name: string;
  description: string;
  kind: "subject" | "lounge" | "study_group";
  accent: string;
  capacity: number | null;
  meeting_note: string | null;
  member_count: number;
  post_count: number;
  joined: boolean;
  is_host: boolean;
}

const GROUP_SELECT = `SELECT g.id, g.slug, g.name, g.description, g.kind, g.accent, g.capacity, g.meeting_note,
    (SELECT count(*)::int FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
    (SELECT count(*)::int FROM posts p WHERE p.group_id = g.id AND p.status = 'visible') AS post_count,
    EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.account_id = $1) AS joined,
    EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.account_id = $1 AND gm.role = 'host') AS is_host
  FROM community_groups g`;

const NO_ACCOUNT = "00000000-0000-0000-0000-000000000000";

/** Public preview and member view. Anonymous visitors see groups and counts, never posts. */
export async function listGroups(actor: Actor | null, filter: { kind?: "subject" | "lounge" | "study_group"; mine?: boolean } = {}): Promise<GroupView[]> {
  return q<GroupView>(
    `${GROUP_SELECT}
      WHERE g.active AND ($2::text IS NULL OR g.kind = $2)
        AND (NOT $3 OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.account_id = $1))
        AND ($2 = 'study_group' OR g.kind <> 'study_group' OR $3)
      ORDER BY CASE g.kind WHEN 'lounge' THEN 0 WHEN 'subject' THEN 1 ELSE 2 END, g.name`,
    [actor?.accountId ?? NO_ACCOUNT, filter.kind ?? null, filter.mine ?? false],
  );
}

export async function getGroup(actor: Actor | null, slug: string): Promise<GroupView> {
  const group = await maybeOne<GroupView>(`${GROUP_SELECT} WHERE g.slug = $2 AND g.active`, [actor?.accountId ?? NO_ACCOUNT, slug]);
  if (!group) throw notFound();
  return group;
}

export async function joinGroup(actor: Actor, slug: string): Promise<void> {
  requireMember(actor);
  requireVerified(actor);
  await tx(async () => {
    const group = await maybeOne<{ id: string; capacity: number | null }>("SELECT id, capacity FROM community_groups WHERE slug = $1 AND active FOR UPDATE", [slug]);
    if (!group) throw notFound();
    if (group.capacity) {
      const members = await one<{ n: number }>("SELECT count(*)::int AS n FROM group_members WHERE group_id = $1", [group.id]);
      if (members.n >= group.capacity) throw conflict("This study group is full.");
    }
    await exec("INSERT INTO group_members (group_id, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [group.id, actor.accountId]);
  });
}

export async function leaveGroup(actor: Actor, slug: string): Promise<void> {
  requireMember(actor);
  const group = await maybeOne<{ id: string }>("SELECT id FROM community_groups WHERE slug = $1", [slug]);
  if (!group) throw notFound();
  const host = await maybeOne(
    "SELECT 1 FROM group_members WHERE group_id = $1 AND account_id = $2 AND role = 'host' AND (SELECT count(*) FROM group_members WHERE group_id = $1) > 1",
    [group.id, actor.accountId],
  );
  if (host) throw conflict("You host this study group. Close it or stay as host while it has members.");
  await exec("DELETE FROM group_members WHERE group_id = $1 AND account_id = $2", [group.id, actor.accountId]);
}

function slugify(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

/** COM-05: peer study groups, created and hosted by members. */
export async function createStudyGroup(
  actor: Actor,
  input: { name: string; description: string; subjectSlug?: string; capacity: number; meetingNote?: string },
): Promise<{ slug: string }> {
  requireMember(actor);
  requireVerified(actor);
  await rateLimit(`study-group:${actor.accountId}`, 3, 86_400);
  const screening = screenText("community", input.name, input.description, input.meetingNote);
  if (screening.verdict === "likely_prohibited") {
    throw invalid("Study groups are for learning together, not for sharing or completing assessed work. Please revise the description.");
  }
  const subject = input.subjectSlug ? await maybeOne<{ id: string }>("SELECT id FROM subjects WHERE slug = $1 AND enabled", [input.subjectSlug]) : null;
  return tx(async () => {
    const base = slugify(input.name) || "study-group";
    const slug = `${base}-${Math.random().toString(36).slice(2, 7)}`;
    const group = await one<{ id: string }>(
      `INSERT INTO community_groups (slug, name, description, kind, subject_id, accent, capacity, meeting_note, created_by)
       VALUES ($1, $2, $3, 'study_group', $4, 'lavender', $5, $6, $7) RETURNING id`,
      [slug, input.name, input.description, subject?.id ?? null, input.capacity, input.meetingNote ?? null, actor.accountId],
    );
    await exec("INSERT INTO group_members (group_id, account_id, role) VALUES ($1, $2, 'host')", [group.id, actor.accountId]);
    if (screening.verdict === "review") {
      await openScreeningCase({ objectType: "profile", objectId: actor.accountId, subjectAccountId: actor.accountId, screening });
    }
    return { slug };
  });
}

export async function closeStudyGroup(actor: Actor, slug: string): Promise<void> {
  const changed = await exec(
    `UPDATE community_groups g SET active = false
      WHERE g.slug = $1 AND g.kind = 'study_group'
        AND EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.account_id = $2 AND gm.role = 'host')`,
    [slug, actor.accountId],
  );
  if (changed === 0) throw notFound();
}

/* ───────────── Posts ───────────── */

export interface PostView {
  id: string;
  group_slug: string;
  group_name: string;
  group_accent: string;
  author_id: string;
  author_name: string;
  author_hue: number;
  author_is_talent: boolean;
  kind: string;
  title: string;
  body: string;
  link_url: string | null;
  status: string;
  comment_count: number;
  reaction_count: number;
  my_reaction: ReactionKind | null;
  saved: boolean;
  mine: boolean;
  created_at: string;
  edited_at: string | null;
}

const POST_SELECT = `SELECT p.id, g.slug AS group_slug, g.name AS group_name, g.accent AS group_accent, p.author_id,
    a.display_name AS author_name, a.avatar_hue AS author_hue,
    EXISTS (SELECT 1 FROM talent_profiles t WHERE t.account_id = p.author_id AND t.verification_status = 'approved') AS author_is_talent,
    p.kind, p.title, p.body, p.link_url, p.status, p.comment_count, p.reaction_count,
    (SELECT r.kind FROM post_reactions r WHERE r.post_id = p.id AND r.account_id = $1) AS my_reaction,
    EXISTS (SELECT 1 FROM saved_posts s WHERE s.post_id = p.id AND s.account_id = $1) AS saved,
    (p.author_id = $1) AS mine, p.created_at, p.edited_at
  FROM posts p
  JOIN community_groups g ON g.id = p.group_id
  JOIN accounts a ON a.id = p.author_id`;

/** Blocking is mutual in effect: neither side sees the other's posts or replies. */
const NOT_BLOCKED = (column: string) =>
  `NOT EXISTS (SELECT 1 FROM blocks bl WHERE (bl.blocker_id = $1 AND bl.blocked_id = ${column}) OR (bl.blocker_id = ${column} AND bl.blocked_id = $1))`;

/** Study-group posts are visible to that group's members only. */
const GROUP_VISIBLE = `(g.kind <> 'study_group' OR EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.account_id = $1))`;

export interface FeedFilter {
  groupSlug?: string;
  kind?: string;
  query?: string;
  saved?: boolean;
  mine?: boolean;
  /** "for_you" = the member's groups, falling back to everything public while they have joined none. */
  scope?: "for_you" | "all";
}

export async function listFeed(actor: Actor, filter: FeedFilter = {}, page?: Partial<Page>): Promise<PostView[]> {
  requireMember(actor);
  const { limit, offset } = clampPage(page);
  const params: unknown[] = [actor.accountId];
  const where: string[] = ["g.active", GROUP_VISIBLE, NOT_BLOCKED("p.author_id"), "(p.status = 'visible' OR (p.author_id = $1 AND p.status = 'pending'))"];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (filter.groupSlug) where.push(`g.slug = ${add(filter.groupSlug)}`);
  if (filter.kind) where.push(`p.kind = ${add(filter.kind)}`);
  if (filter.saved) where.push("EXISTS (SELECT 1 FROM saved_posts s WHERE s.post_id = p.id AND s.account_id = $1)");
  if (filter.mine) where.push("p.author_id = $1");
  if (filter.query) where.push(`p.search @@ websearch_to_tsquery('english', ${add(filter.query)})`);
  if (!filter.groupSlug && !filter.saved && !filter.mine && !filter.query && (filter.scope ?? "for_you") === "for_you") {
    where.push(
      `(EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = g.id AND gm.account_id = $1)
        OR NOT EXISTS (SELECT 1 FROM group_members gm WHERE gm.account_id = $1))`,
    );
  }
  return q<PostView>(
    `${POST_SELECT} WHERE ${where.join(" AND ")} ORDER BY p.created_at DESC LIMIT ${add(limit)} OFFSET ${add(offset)}`,
    params,
  );
}

export interface CommentView {
  id: string;
  parent_id: string | null;
  author_id: string;
  author_name: string;
  author_hue: number;
  author_is_talent: boolean;
  body: string;
  helpful_count: number;
  my_helpful: boolean;
  mine: boolean;
  created_at: string;
  replies: CommentView[];
}

export async function getPost(actor: Actor, postId: string): Promise<{ post: PostView; comments: CommentView[] }> {
  requireMember(actor);
  const post = await maybeOne<PostView>(
    `${POST_SELECT} WHERE p.id = $2 AND g.active AND ${GROUP_VISIBLE} AND ${NOT_BLOCKED("p.author_id")}
       AND (p.status = 'visible' OR (p.author_id = $1 AND p.status IN ('pending', 'hidden')))`,
    [actor.accountId, postId],
  );
  if (!post) throw notFound();
  const rows = await q<Omit<CommentView, "replies">>(
    `SELECT c.id, c.parent_id, c.author_id, a.display_name AS author_name, a.avatar_hue AS author_hue,
            EXISTS (SELECT 1 FROM talent_profiles t WHERE t.account_id = c.author_id AND t.verification_status = 'approved') AS author_is_talent,
            c.body, c.helpful_count,
            EXISTS (SELECT 1 FROM comment_helpful h WHERE h.comment_id = c.id AND h.account_id = $1) AS my_helpful,
            (c.author_id = $1) AS mine, c.created_at
       FROM comments c JOIN accounts a ON a.id = c.author_id
      WHERE c.post_id = $2 AND (c.status = 'visible' OR (c.author_id = $1 AND c.status = 'pending')) AND ${NOT_BLOCKED("c.author_id")}
      ORDER BY c.created_at LIMIT 500`,
    [actor.accountId, postId],
  );
  const top: CommentView[] = [];
  const byId = new Map<string, CommentView>();
  for (const row of rows) {
    const comment: CommentView = { ...row, replies: [] };
    byId.set(comment.id, comment);
    if (!comment.parent_id) top.push(comment);
  }
  for (const comment of byId.values()) {
    if (comment.parent_id) byId.get(comment.parent_id)?.replies.push(comment);
  }
  return { post, comments: top };
}

/**
 * COM-01/03. Posting needs a verified adult account and nothing else. Text that
 * screening marks as likely prohibited is held for a moderator and never shown
 * publicly; borderline text is published and queued for review.
 */
export async function createPost(actor: Actor, groupSlug: string, input: PostInput): Promise<{ id: string; status: string }> {
  requireMember(actor);
  requireVerified(actor);
  await rateLimit(`post:${actor.accountId}`, 10, 3600);
  const screening = screenText("community", input.title, input.body, input.linkUrl);
  const hold = (await getSetting("community.new_post_hold_for_flags")) && screening.verdict === "likely_prohibited";
  return tx(async () => {
    const group = await maybeOne<{ id: string; kind: string }>("SELECT id, kind FROM community_groups WHERE slug = $1 AND active", [groupSlug]);
    if (!group) throw notFound();
    const member = await maybeOne("SELECT 1 FROM group_members WHERE group_id = $1 AND account_id = $2", [group.id, actor.accountId]);
    if (!member) {
      if (group.kind === "study_group") throw forbidden("Join this study group to post in it.");
      // Posting in an open community joins it.
      await exec("INSERT INTO group_members (group_id, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [group.id, actor.accountId]);
    }
    const status = hold ? "pending" : "visible";
    const post = await one<{ id: string }>(
      `INSERT INTO posts (group_id, author_id, kind, title, body, link_url, status, screening)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [group.id, actor.accountId, input.kind, input.title, input.body, input.linkUrl ?? null, status, screening.verdict === "clear" ? null : JSON.stringify(screening)],
    );
    if (screening.verdict !== "clear") {
      await openScreeningCase({ objectType: "post", objectId: post.id, subjectAccountId: actor.accountId, screening });
    }
    return { id: post.id, status };
  });
}

export async function editPost(actor: Actor, postId: string, input: { title: string; body: string }): Promise<void> {
  requireMember(actor);
  requireActive(actor);
  const screening = screenText("community", input.title, input.body);
  if (screening.verdict === "likely_prohibited") throw invalid("That edit includes something our community guidelines do not allow.");
  const changed = await exec(
    "UPDATE posts SET title = $3, body = $4, edited_at = now() WHERE id = $1 AND author_id = $2 AND status = 'visible'",
    [postId, actor.accountId, input.title, input.body],
  );
  if (changed === 0) throw notFound();
}

export async function deleteOwnPost(actor: Actor, postId: string): Promise<void> {
  const changed = await exec("UPDATE posts SET status = 'removed' WHERE id = $1 AND author_id = $2 AND status <> 'removed'", [postId, actor.accountId]);
  if (changed === 0) throw notFound();
}

export async function createComment(actor: Actor, postId: string, input: { body: string; parentId?: string }): Promise<{ id: string; status: string }> {
  requireMember(actor);
  requireVerified(actor);
  await rateLimit(`comment:${actor.accountId}`, 40, 3600);
  const screening = screenText("community", input.body);
  return tx(async () => {
    const post = await maybeOne<{ id: string; author_id: string; title: string; group_id: string; kind: string }>(
      `SELECT p.id, p.author_id, p.title, p.group_id, g.kind FROM posts p JOIN community_groups g ON g.id = p.group_id
        WHERE p.id = $2 AND p.status = 'visible' AND g.active AND ${GROUP_VISIBLE} AND ${NOT_BLOCKED("p.author_id")} FOR UPDATE OF p`,
      [actor.accountId, postId],
    );
    if (!post) throw notFound();
    let parentAuthor: string | null = null;
    if (input.parentId) {
      const parent = await maybeOne<{ author_id: string; parent_id: string | null }>(
        "SELECT author_id, parent_id FROM comments WHERE id = $1 AND post_id = $2 AND status = 'visible'",
        [input.parentId, postId],
      );
      if (!parent) throw notFound();
      if (parent.parent_id) throw invalid("Replies are one level deep. Reply to the original comment instead.");
      parentAuthor = parent.author_id;
    }
    const status = screening.verdict === "likely_prohibited" ? "pending" : "visible";
    const comment = await one<{ id: string }>(
      "INSERT INTO comments (post_id, author_id, parent_id, body, status, screening) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id",
      [postId, actor.accountId, input.parentId ?? null, input.body, status, screening.verdict === "clear" ? null : JSON.stringify(screening)],
    );
    if (status === "visible") {
      await exec("UPDATE posts SET comment_count = comment_count + 1 WHERE id = $1", [postId]);
      const recipients = new Set<string>([post.author_id]);
      if (parentAuthor) recipients.add(parentAuthor);
      recipients.delete(actor.accountId);
      for (const recipient of recipients) {
        const blocked = await maybeOne(
          "SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)",
          [recipient, actor.accountId],
        );
        if (blocked) continue;
        await notify({
          accountId: recipient,
          category: "community",
          title: recipient === parentAuthor ? "Someone replied to your comment" : "Someone replied to your post",
          body: "Open the discussion to read it.",
          link: `/app/community/post/${postId}`,
          dedupeKey: `comment:${comment.id}:${recipient}`,
        });
      }
    }
    if (screening.verdict !== "clear") {
      await openScreeningCase({ objectType: "comment", objectId: comment.id, subjectAccountId: actor.accountId, screening });
    }
    return { id: comment.id, status };
  });
}

export async function deleteOwnComment(actor: Actor, commentId: string): Promise<void> {
  await tx(async () => {
    const comment = await maybeOne<{ post_id: string; status: string }>(
      "SELECT post_id, status FROM comments WHERE id = $1 AND author_id = $2 FOR UPDATE",
      [commentId, actor.accountId],
    );
    if (!comment || comment.status === "removed") throw notFound();
    await exec("UPDATE comments SET status = 'removed' WHERE id = $1", [commentId]);
    if (comment.status === "visible") await exec("UPDATE posts SET comment_count = greatest(comment_count - 1, 0) WHERE id = $1", [comment.post_id]);
  });
}

/** Sets, changes or (with null) clears the member's reaction to a post. */
export async function reactToPost(actor: Actor, postId: string, kind: ReactionKind | null): Promise<void> {
  requireMember(actor);
  requireVerified(actor);
  await tx(async () => {
    const post = await maybeOne("SELECT 1 FROM posts WHERE id = $1 AND status = 'visible' FOR UPDATE", [postId]);
    if (!post) throw notFound();
    const existing = await maybeOne("SELECT 1 FROM post_reactions WHERE post_id = $1 AND account_id = $2", [postId, actor.accountId]);
    if (kind === null) {
      if (existing) {
        await exec("DELETE FROM post_reactions WHERE post_id = $1 AND account_id = $2", [postId, actor.accountId]);
        await exec("UPDATE posts SET reaction_count = greatest(reaction_count - 1, 0) WHERE id = $1", [postId]);
      }
      return;
    }
    await exec(
      "INSERT INTO post_reactions (post_id, account_id, kind) VALUES ($1, $2, $3) ON CONFLICT (post_id, account_id) DO UPDATE SET kind = EXCLUDED.kind",
      [postId, actor.accountId, kind],
    );
    if (!existing) await exec("UPDATE posts SET reaction_count = reaction_count + 1 WHERE id = $1", [postId]);
  });
}

/** REV-03: members can mark a reply as helpful. It is recognition, not a ranking. */
export async function toggleHelpful(actor: Actor, commentId: string): Promise<{ helpful: boolean }> {
  requireMember(actor);
  requireVerified(actor);
  return tx(async () => {
    const comment = await maybeOne<{ author_id: string }>("SELECT author_id FROM comments WHERE id = $1 AND status = 'visible' FOR UPDATE", [commentId]);
    if (!comment) throw notFound();
    if (comment.author_id === actor.accountId) throw invalid("You cannot mark your own reply as helpful.");
    const removed = await exec("DELETE FROM comment_helpful WHERE comment_id = $1 AND account_id = $2", [commentId, actor.accountId]);
    if (removed > 0) {
      await exec("UPDATE comments SET helpful_count = greatest(helpful_count - 1, 0) WHERE id = $1", [commentId]);
      return { helpful: false };
    }
    await exec("INSERT INTO comment_helpful (comment_id, account_id) VALUES ($1, $2)", [commentId, actor.accountId]);
    await exec("UPDATE comments SET helpful_count = helpful_count + 1 WHERE id = $1", [commentId]);
    return { helpful: true };
  });
}

export async function setPostSaved(actor: Actor, postId: string, saved: boolean): Promise<void> {
  requireMember(actor);
  if (!saved) {
    await exec("DELETE FROM saved_posts WHERE account_id = $1 AND post_id = $2", [actor.accountId, postId]);
    return;
  }
  const post = await maybeOne("SELECT 1 FROM posts WHERE id = $1 AND status = 'visible'", [postId]);
  if (!post) throw notFound();
  await exec("INSERT INTO saved_posts (account_id, post_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [actor.accountId, postId]);
}

/* ───────────── Office hours and study sessions ───────────── */

export interface EventView {
  id: string;
  group_slug: string;
  group_name: string;
  kind: "office_hours" | "study_session";
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  host_id: string;
  host_name: string;
  host_is_talent: boolean;
  capacity: number;
  attending: number;
  going: boolean;
  is_host: boolean;
  /** Only shown to people who have said they are coming. */
  meeting_url: string | null;
}

export async function listEvents(actor: Actor, filter: { groupSlug?: string; mine?: boolean } = {}): Promise<EventView[]> {
  requireMember(actor);
  return q<EventView>(
    `SELECT e.id, g.slug AS group_slug, g.name AS group_name, e.kind, e.title, e.description, e.starts_at, e.ends_at, e.host_id,
            a.display_name AS host_name,
            EXISTS (SELECT 1 FROM talent_profiles t WHERE t.account_id = e.host_id AND t.verification_status = 'approved') AS host_is_talent,
            e.capacity, (SELECT count(*)::int FROM event_rsvps r WHERE r.event_id = e.id) AS attending,
            EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.account_id = $1) AS going,
            (e.host_id = $1) AS is_host,
            CASE WHEN e.host_id = $1 OR EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.account_id = $1) THEN e.meeting_url END AS meeting_url
       FROM community_events e JOIN community_groups g ON g.id = e.group_id JOIN accounts a ON a.id = e.host_id
      WHERE e.status = 'scheduled' AND e.ends_at > now() AND g.active AND ${GROUP_VISIBLE} AND ${NOT_BLOCKED("e.host_id")}
        AND ($2::text IS NULL OR g.slug = $2)
        AND (NOT $3 OR e.host_id = $1 OR EXISTS (SELECT 1 FROM event_rsvps r WHERE r.event_id = e.id AND r.account_id = $1))
      ORDER BY e.starts_at LIMIT 50`,
    [actor.accountId, filter.groupSlug ?? null, filter.mine ?? false],
  );
}

/**
 * Office hours are hosted by verified specialists in subject communities;
 * study sessions by the host of a study group. Office hours are a free
 * community service and must not be used to solicit paid work.
 */
export async function createEvent(
  actor: Actor,
  groupSlug: string,
  input: { title: string; description: string; startsAt: string; durationMinutes: number; capacity: number; meetingUrl?: string },
): Promise<{ id: string }> {
  requireMember(actor);
  requireVerified(actor);
  await rateLimit(`event:${actor.accountId}`, 6, 86_400);
  const startsAt = new Date(input.startsAt);
  if (startsAt.getTime() < Date.now() + 15 * 60_000) throw invalid("Choose a time at least 15 minutes from now.", { startsAt: "Too soon" });
  const screening = screenText("community", input.title, input.description);
  if (screening.verdict === "likely_prohibited") throw invalid("That description includes something our community guidelines do not allow.");
  const group = await maybeOne<{ id: string; kind: string }>("SELECT id, kind FROM community_groups WHERE slug = $1 AND active", [groupSlug]);
  if (!group) throw notFound();
  let kind: "office_hours" | "study_session";
  if (group.kind === "study_group") {
    const host = await maybeOne("SELECT 1 FROM group_members WHERE group_id = $1 AND account_id = $2 AND role = 'host'", [group.id, actor.accountId]);
    if (!host) throw forbidden("Only the study group's host can schedule a session.");
    kind = "study_session";
  } else {
    if (actor.talentStatus !== "approved") throw forbidden("Office hours are hosted by verified specialists.");
    kind = "office_hours";
  }
  const event = await one<{ id: string }>(
    `INSERT INTO community_events (group_id, host_id, kind, title, description, starts_at, ends_at, meeting_url, capacity)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [
      group.id,
      actor.accountId,
      kind,
      input.title,
      input.description,
      startsAt.toISOString(),
      new Date(startsAt.getTime() + input.durationMinutes * 60_000).toISOString(),
      input.meetingUrl ?? null,
      input.capacity,
    ],
  );
  return event;
}

export async function setEventRsvp(actor: Actor, eventId: string, going: boolean): Promise<void> {
  requireMember(actor);
  requireVerified(actor);
  await tx(async () => {
    const event = await maybeOne<{ id: string; capacity: number; host_id: string }>(
      `SELECT e.id, e.capacity, e.host_id FROM community_events e JOIN community_groups g ON g.id = e.group_id
        WHERE e.id = $2 AND e.status = 'scheduled' AND e.ends_at > now() AND ${GROUP_VISIBLE} FOR UPDATE OF e`,
      [actor.accountId, eventId],
    );
    if (!event) throw notFound();
    if (!going) {
      await exec("DELETE FROM event_rsvps WHERE event_id = $1 AND account_id = $2", [eventId, actor.accountId]);
      return;
    }
    const attending = await one<{ n: number }>("SELECT count(*)::int AS n FROM event_rsvps WHERE event_id = $1", [eventId]);
    if (attending.n >= event.capacity) throw conflict("This session is full.");
    await exec("INSERT INTO event_rsvps (event_id, account_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [eventId, actor.accountId]);
  });
}

export async function cancelEvent(actor: Actor, eventId: string): Promise<void> {
  const attendees = await tx(async () => {
    const changed = await exec("UPDATE community_events SET status = 'cancelled' WHERE id = $1 AND host_id = $2 AND status = 'scheduled'", [eventId, actor.accountId]);
    if (changed === 0) throw notFound();
    return q<{ account_id: string }>("SELECT account_id FROM event_rsvps WHERE event_id = $1", [eventId]);
  });
  for (const attendee of attendees) {
    await notify({
      accountId: attendee.account_id,
      category: "community",
      title: "A session you planned to join was cancelled",
      body: "The host cancelled it. Check the community for other upcoming sessions.",
      link: "/app/community/events",
      dedupeKey: `event:${eventId}:cancelled`,
    });
  }
}

/* ───────────── Blocking ───────────── */

export async function blockAccount(actor: Actor, accountId: string): Promise<void> {
  requireMember(actor);
  if (accountId === actor.accountId) throw invalid("You cannot block yourself.");
  const target = await maybeOne("SELECT 1 FROM accounts WHERE id = $1 AND kind = 'member' AND deleted_at IS NULL", [accountId]);
  if (!target) throw notFound();
  try {
    await exec("INSERT INTO blocks (blocker_id, blocked_id) VALUES ($1, $2)", [actor.accountId, accountId]);
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }
  await audit({ actor, action: "block.created", objectType: "account", objectId: accountId });
}

export async function unblockAccount(actor: Actor, accountId: string): Promise<void> {
  await exec("DELETE FROM blocks WHERE blocker_id = $1 AND blocked_id = $2", [actor.accountId, accountId]);
}

export async function listBlocked(actor: Actor): Promise<Array<{ account_id: string; display_name: string; created_at: string }>> {
  return q(
    "SELECT b.blocked_id AS account_id, a.display_name, b.created_at FROM blocks b JOIN accounts a ON a.id = b.blocked_id WHERE b.blocker_id = $1 ORDER BY b.created_at DESC",
    [actor.accountId],
  );
}

/* ───────────── Member profile and home summary ───────────── */

export async function getMemberCard(actor: Actor, accountId: string) {
  requireMember(actor);
  const row = await maybeOne<{ id: string; display_name: string; bio: string; avatar_hue: number; study_level: string | null; created_at: string; is_talent: boolean; blocked_by_me: boolean }>(
    `SELECT a.id, a.display_name, a.bio, a.avatar_hue, a.study_level, a.created_at,
            EXISTS (SELECT 1 FROM talent_profiles t WHERE t.account_id = a.id AND t.verification_status = 'approved') AS is_talent,
            EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = $1 AND b.blocked_id = a.id) AS blocked_by_me
       FROM accounts a
      WHERE a.id = $2 AND a.kind = 'member' AND a.status = 'active'
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = a.id AND b.blocked_id = $1)`,
    [actor.accountId, accountId],
  );
  if (!row) throw notFound();
  const groups = await q<{ slug: string; name: string }>(
    `SELECT g.slug, g.name FROM group_members gm JOIN community_groups g ON g.id = gm.group_id
      WHERE gm.account_id = $1 AND g.active AND g.kind <> 'study_group' ORDER BY g.name`,
    [accountId],
  );
  return { ...row, groups };
}

export async function getCommunityPulse(actor: Actor): Promise<{ joinedGroups: number; unreadReplies: number; upcomingEvents: number }> {
  const row = await one<{ joined: number; replies: number; events: number }>(
    `SELECT (SELECT count(*)::int FROM group_members WHERE account_id = $1) AS joined,
            (SELECT count(*)::int FROM notifications WHERE account_id = $1 AND category = 'community' AND read_at IS NULL) AS replies,
            (SELECT count(*)::int FROM event_rsvps r JOIN community_events e ON e.id = r.event_id
              WHERE r.account_id = $1 AND e.status = 'scheduled' AND e.ends_at > now()) AS events`,
    [actor.accountId],
  );
  return { joinedGroups: row.joined, unreadReplies: row.replies, upcomingEvents: row.events };
}
