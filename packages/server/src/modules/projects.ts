/**
 * Project board (D-043).
 *
 * A customer describes what they need in one plain-language post ("I need a web developer for…").
 * Verified specialists browse the board and message the poster directly; each specialist gets one
 * private thread per post. It works like a public "looking for" feed, with these rules:
 *   - posting needs a verified email address and is rate-limited;
 *   - every post is screened: anything that looks like completing assessed academic work is held
 *     for a moderator and never shown on the board;
 *   - only approved (verified) specialists can start a conversation, so customers are not
 *     contacted by anonymous accounts;
 *   - blocks are respected both ways; the poster can close the post at any time;
 *   - staff see held and reported posts in the moderation queue, not the conversations.
 */
import { conflict, forbidden, notFound, screenText, type ProjectPostInput } from "@afterclass/core";
import { requireActive, requireApprovedTalent, requireMember, requireStudent, requireVerified, type Actor } from "../context";
import { exec, maybeOne, one, q, tx } from "../db";
import { notify } from "../notify";
import { audit, clampPage, rateLimit, type Page } from "../platform";
import { openScreeningCase } from "./moderation";

export interface ProjectPostView {
  id: string;
  body: string;
  category: string | null;
  budget: string | null;
  status: string;
  response_count: number;
  created_at: string;
  author_id: string;
  author_name: string;
  author_hue: number;
  mine: boolean;
  /** For a specialist: the thread they already started on this post, if any. */
  my_conversation_id: string | null;
}

const POST_SELECT = `SELECT pp.id, pp.body, pp.category, pp.budget, pp.status, pp.response_count, pp.created_at, pp.author_id,
    split_part(a.display_name, ' ', 1) AS author_name, a.avatar_hue AS author_hue,
    (pp.author_id = $1) AS mine,
    (SELECT c.id FROM conversations c WHERE c.project_post_id = pp.id AND c.started_by = $1) AS my_conversation_id
  FROM project_posts pp JOIN accounts a ON a.id = pp.author_id`;

export async function createProjectPost(actor: Actor, input: ProjectPostInput): Promise<{ id: string; status: "open" | "pending" }> {
  requireMember(actor);
  requireVerified(actor);
  requireStudent(actor); // clients post; experts reply (D-044)
  requireActive(actor);
  await rateLimit(`project-post:${actor.accountId}`, 6, 86_400);
  const screening = screenText("project", input.body, input.budget);
  const held = screening.verdict === "likely_prohibited";
  return tx(async () => {
    const post = await one<{ id: string }>(
      `INSERT INTO project_posts (author_id, body, category, budget, status, screening)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [actor.accountId, input.body, input.category ?? null, input.budget ?? null, held ? "pending" : "open", screening.verdict === "clear" ? null : JSON.stringify(screening)],
    );
    if (screening.verdict !== "clear") {
      await openScreeningCase({ objectType: "project_post", objectId: post.id, subjectAccountId: actor.accountId, screening });
    }
    await audit({ actor, action: "project_post.created", objectType: "project_post", objectId: post.id, metadata: { held, category: input.category ?? null } });
    return { id: post.id, status: held ? "pending" : "open" };
  });
}

/** The board: open posts, newest first. Members see it; blocked authors are left out. */
export async function listProjectBoard(
  actor: Actor,
  filter: { category?: string; search?: string; mine?: boolean } = {},
  page?: Partial<Page>,
): Promise<ProjectPostView[]> {
  requireMember(actor);
  const { limit, offset } = clampPage(page);
  return q<ProjectPostView>(
    `${POST_SELECT}
      WHERE (CASE WHEN $2 THEN pp.author_id = $1 AND pp.status IN ('open', 'pending', 'closed') ELSE pp.status = 'open' END)
        AND ($3::text IS NULL OR pp.category = $3)
        AND ($4::text IS NULL OR pp.search @@ websearch_to_tsquery('english', $4))
        AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $1 AND b.blocked_id = pp.author_id) OR (b.blocker_id = pp.author_id AND b.blocked_id = $1))
      ORDER BY pp.created_at DESC LIMIT $5 OFFSET $6`,
    [actor.accountId, Boolean(filter.mine), filter.category ?? null, filter.search?.trim() || null, limit, offset],
  );
}

export interface ProjectResponse {
  conversation_id: string;
  specialist_id: string;
  specialist_name: string;
  headline: string | null;
  last_message_at: string | null;
}

/** One post. Its author also sees who has responded. Held or hidden posts are visible to their author only. */
export async function getProjectPost(actor: Actor, postId: string): Promise<{ post: ProjectPostView; responses: ProjectResponse[] }> {
  requireMember(actor);
  const post = await maybeOne<ProjectPostView>(`${POST_SELECT} WHERE pp.id = $2 AND pp.status <> 'removed'`, [actor.accountId, postId]);
  if (!post) throw notFound();
  if (!post.mine && post.status !== "open" && !post.my_conversation_id) throw notFound();
  const blocked = await maybeOne("SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)", [actor.accountId, post.author_id]);
  if (blocked && !post.mine) throw notFound();
  const responses = post.mine
    ? await q<ProjectResponse>(
        `SELECT c.id AS conversation_id, c.started_by AS specialist_id, t.display_name AS specialist_name, t.headline, c.last_message_at
           FROM conversations c JOIN talent_profiles t ON t.account_id = c.started_by
          WHERE c.project_post_id = $1 ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC`,
        [postId],
      )
    : [];
  return { post, responses };
}

/** A verified specialist opens a private thread with the poster (or returns the one they already have). */
export async function messageProjectPoster(actor: Actor, postId: string): Promise<{ conversationId: string }> {
  requireMember(actor);
  requireVerified(actor);
  requireActive(actor);
  requireApprovedTalent(actor);
  await rateLimit(`project-contact:${actor.accountId}`, 30, 86_400);
  return tx(async () => {
    const post = await maybeOne<{ id: string; author_id: string; status: string; body: string }>(
      "SELECT id, author_id, status, body FROM project_posts WHERE id = $1 FOR UPDATE",
      [postId],
    );
    if (!post || post.status === "removed" || post.status === "hidden" || post.status === "pending") throw notFound();
    if (post.author_id === actor.accountId) throw conflict("This is your own post.");
    const existing = await maybeOne<{ id: string }>("SELECT id FROM conversations WHERE project_post_id = $1 AND started_by = $2", [postId, actor.accountId]);
    if (existing) return { conversationId: existing.id };
    if (post.status !== "open") throw conflict("The poster has closed this project.");
    const blocked = await maybeOne("SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)", [actor.accountId, post.author_id]);
    if (blocked) throw forbidden("You cannot message this person.");
    const subject = post.body.length > 90 ? `${post.body.slice(0, 87).trimEnd()}…` : post.body;
    const created = await one<{ id: string }>(
      "INSERT INTO conversations (project_post_id, started_by, subject) VALUES ($1, $2, $3) RETURNING id",
      [postId, actor.accountId, subject],
    );
    await exec("INSERT INTO conversation_members (conversation_id, account_id) VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING", [
      created.id,
      actor.accountId,
      post.author_id,
    ]);
    await exec("UPDATE project_posts SET response_count = response_count + 1 WHERE id = $1", [postId]);
    await notify({
      accountId: post.author_id,
      category: "messages",
      title: "A specialist wants to help with your project",
      body: "Open your inbox to see their message and reply.",
      link: `/app/projects/${postId}`,
      dedupeKey: `project-response:${created.id}`,
    });
    await audit({ actor, action: "project_post.contacted", objectType: "project_post", objectId: postId });
    return { conversationId: created.id };
  });
}

/** The poster closes (or reopens) their own post. Existing conversations continue. */
export async function setProjectPostOpen(actor: Actor, postId: string, open: boolean): Promise<void> {
  requireMember(actor);
  const post = await maybeOne<{ author_id: string; status: string }>("SELECT author_id, status FROM project_posts WHERE id = $1", [postId]);
  if (!post || post.author_id !== actor.accountId || !["open", "closed"].includes(post.status)) throw notFound();
  await exec("UPDATE project_posts SET status = $2, closed_at = CASE WHEN $2 = 'closed' THEN now() ELSE NULL END WHERE id = $1", [postId, open ? "open" : "closed"]);
  await audit({ actor, action: open ? "project_post.reopened" : "project_post.closed", objectType: "project_post", objectId: postId });
}
