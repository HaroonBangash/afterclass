/**
 * Private messaging between a buyer and a specialist (MSG-01…04).
 *
 * A conversation belongs to a proposal (and later its booking), or to a project-board post
 * that a verified specialist answered (D-043). Nobody else can be contacted cold. Access is
 * decided on every call:
 *   - the specialist who wrote the proposal, or who answered the project post;
 *   - for a project post, the member who posted it;
 *   - for a student request, the student who owns it;
 *   - for a partner request, any current owner/coordinator of that organisation —
 *     a revoked member loses access on their next request.
 * Staff never read conversations here; a reported message reaches moderators
 * only as evidence inside its moderation case.
 */
import { conflict, forbidden, invalid, notFound, screenText } from "@afterclass/core";
import { requireActive, requireMember, requireOrg, requireVerified, type Actor } from "../context";
import { exec, maybeOne, one, q, tx, withOrgScope } from "../db";
import { notifyMany } from "../notify";
import { clampPage, rateLimit, type Page } from "../platform";
import { openScreeningCase } from "./moderation";

interface ConversationRow {
  id: string;
  proposal_id: string | null;
  project_post_id: string | null;
  booking_id: string | null;
  org_id: string | null;
  subject: string;
  talent_id: string;
  buyer_id: string;
  talent_name: string;
  buyer_name: string;
  org_name: string | null;
  request_state: string;
  booking_state: string | null;
}

/**
 * Both kinds of thread resolve to the same two sides: the specialist (`talent_id`) and the buyer
 * (`buyer_id`, or an organisation). Project threads take them from the post and its responder.
 */
const CONVERSATION_SELECT = `SELECT c.id, c.proposal_id, c.project_post_id, c.booking_id, c.org_id, c.subject,
    coalesce(p.talent_id, c.started_by) AS talent_id, coalesce(r.buyer_id, pp.author_id) AS buyer_id,
    t.display_name AS talent_name, a.display_name AS buyer_name, coalesce(o.trading_name, o.legal_name) AS org_name,
    coalesce(r.state, 'open') AS request_state, b.state AS booking_state
  FROM conversations c
  LEFT JOIN proposals p ON p.id = c.proposal_id
  LEFT JOIN requests r ON r.id = p.request_id
  LEFT JOIN project_posts pp ON pp.id = c.project_post_id
  JOIN talent_profiles t ON t.account_id = coalesce(p.talent_id, c.started_by)
  JOIN accounts a ON a.id = coalesce(r.buyer_id, pp.author_id)
  LEFT JOIN organisations o ON o.id = c.org_id
  LEFT JOIN bookings b ON b.id = c.booking_id`;

type Side = "talent" | "buyer";

function sideOf(actor: Actor, conversation: ConversationRow): Side {
  if (actor.kind !== "member") throw notFound();
  if (conversation.talent_id === actor.accountId) return "talent";
  if (conversation.org_id) {
    requireOrg(actor, conversation.org_id, "org.messages");
    return "buyer";
  }
  if (conversation.buyer_id === actor.accountId) return "buyer";
  throw notFound();
}

async function loadConversation(actor: Actor, conversationId: string): Promise<{ conversation: ConversationRow; side: Side }> {
  const conversation = await maybeOne<ConversationRow>(`${CONVERSATION_SELECT} WHERE c.id = $1`, [conversationId]);
  if (!conversation) throw notFound();
  return { conversation, side: sideOf(actor, conversation) };
}

/** Opens (or returns) the thread for an approved proposal so the buyer can ask a clarifying question (STU-03). */
export async function openProposalConversation(actor: Actor, proposalId: string): Promise<{ id: string }> {
  requireMember(actor);
  requireVerified(actor);
  return tx(async () => {
    const proposal = await maybeOne<{ id: string; talent_id: string; moderation_state: string; state: string; buyer_id: string; org_id: string | null; title: string }>(
      `SELECT p.id, p.talent_id, p.moderation_state, p.state, r.buyer_id, r.org_id, r.title
         FROM proposals p JOIN requests r ON r.id = p.request_id WHERE p.id = $1 FOR UPDATE OF p`,
      [proposalId],
    );
    if (!proposal) throw notFound();
    const isTalent = proposal.talent_id === actor.accountId;
    if (!isTalent) {
      if (proposal.org_id) requireOrg(actor, proposal.org_id, "org.messages");
      else if (proposal.buyer_id !== actor.accountId) throw notFound();
    }
    // A buyer never sees, and so can never message about, a proposal that has not passed review.
    if (proposal.moderation_state !== "approved") throw isTalent ? conflict("Messaging opens once your proposal is approved.") : notFound();
    const existing = await maybeOne<{ id: string }>("SELECT id FROM conversations WHERE proposal_id = $1", [proposalId]);
    if (existing) return existing;
    if (!["submitted", "selected"].includes(proposal.state)) throw conflict("This proposal is closed.");
    const created = await one<{ id: string }>(
      "INSERT INTO conversations (proposal_id, org_id, subject) VALUES ($1, $2, $3) RETURNING id",
      [proposalId, proposal.org_id, proposal.title],
    );
    await exec("INSERT INTO conversation_members (conversation_id, account_id) VALUES ($1, $2), ($1, $3) ON CONFLICT DO NOTHING", [
      created.id,
      proposal.talent_id,
      proposal.org_id ? actor.accountId : proposal.buyer_id,
    ]);
    return created;
  });
}

export interface ConversationSummary {
  id: string;
  subject: string;
  counterpart: string;
  booking_id: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread: number;
}

async function listConversationsUnscoped(actor: Actor, scope: { orgId?: string }, page?: Partial<Page>): Promise<ConversationSummary[]> {
  requireMember(actor);
  const { limit, offset } = clampPage(page);
  let where: string;
  let scopeId: string;
  if (scope.orgId) {
    requireOrg(actor, scope.orgId, "org.messages");
    where = "c.org_id = $2";
    scopeId = scope.orgId;
  } else {
    // Personal inbox: threads where I am the specialist, or the student buyer.
    where = "(coalesce(p.talent_id, c.started_by) = $2 OR (c.org_id IS NULL AND coalesce(r.buyer_id, pp.author_id) = $2))";
    scopeId = actor.accountId;
  }
  return q<ConversationSummary>(
    `SELECT c.id, c.subject, c.booking_id, c.last_message_at,
            CASE WHEN coalesce(p.talent_id, c.started_by) = $1 THEN coalesce(o.trading_name, o.legal_name, split_part(a.display_name, ' ', 1)) ELSE t.display_name END AS counterpart,
            (SELECT left(m.body, 120) FROM messages m WHERE m.conversation_id = c.id AND m.removed_at IS NULL ORDER BY m.created_at DESC LIMIT 1) AS last_message_preview,
            (SELECT count(*)::int FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> $1 AND m.removed_at IS NULL
                AND m.created_at > coalesce((SELECT cm.last_read_at FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.account_id = $1), 'epoch')) AS unread
       FROM conversations c
       LEFT JOIN proposals p ON p.id = c.proposal_id
       LEFT JOIN requests r ON r.id = p.request_id
       LEFT JOIN project_posts pp ON pp.id = c.project_post_id
       JOIN talent_profiles t ON t.account_id = coalesce(p.talent_id, c.started_by)
       JOIN accounts a ON a.id = coalesce(r.buyer_id, pp.author_id)
       LEFT JOIN organisations o ON o.id = c.org_id
      WHERE ${where}
      ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC LIMIT $3 OFFSET $4`,
    [actor.accountId, scopeId, limit, offset],
  );
}

export interface MessageView {
  id: string;
  sender_id: string;
  sender_name: string;
  mine: boolean;
  body: string;
  created_at: string;
  attachments: Array<{ id: string; name: string; mime_type: string; size_bytes: number }>;
}

export interface ConversationView {
  id: string;
  subject: string;
  side: Side;
  counterpart: string;
  booking_id: string | null;
  proposal_id: string | null;
  project_post_id: string | null;
  org_id: string | null;
  can_send: boolean;
  messages: MessageView[];
}

/** Reads a thread and marks it read. `after` returns only newer messages (used for polling). */
export async function getConversation(actor: Actor, conversationId: string, options: { after?: string } = {}): Promise<ConversationView> {
  const { conversation, side } = await loadConversation(actor, conversationId);
  const messages = await q<Omit<MessageView, "mine" | "attachments"> & { attachments: MessageView["attachments"] | null }>(
    `SELECT m.id, m.sender_id, m.body, m.created_at,
            CASE WHEN m.sender_id = $3 THEN 'You'
                 WHEN m.sender_id = $4 THEN $5
                 ELSE split_part(s.display_name, ' ', 1) END AS sender_name,
            (SELECT json_agg(json_build_object('id', f.id, 'name', f.original_name, 'mime_type', f.mime_type, 'size_bytes', f.size_bytes))
               FROM message_attachments ma JOIN files f ON f.id = ma.file_id AND f.scan_state = 'clean' AND f.deleted_at IS NULL
              WHERE ma.message_id = m.id) AS attachments
       FROM messages m JOIN accounts s ON s.id = m.sender_id
      WHERE m.conversation_id = $1 AND m.removed_at IS NULL AND ($2::timestamptz IS NULL OR m.created_at > $2)
      ORDER BY m.created_at LIMIT 300`,
    [conversationId, options.after ?? null, actor.accountId, conversation.talent_id, conversation.talent_name],
  );
  await exec(
    `INSERT INTO conversation_members (conversation_id, account_id, last_read_at) VALUES ($1, $2, now())
     ON CONFLICT (conversation_id, account_id) DO UPDATE SET last_read_at = now()`,
    [conversationId, actor.accountId],
  );
  const closed = ["cancelled", "rejected", "expired"].includes(conversation.request_state) && !conversation.booking_id;
  return {
    id: conversation.id,
    subject: conversation.subject,
    side,
    counterpart: side === "talent" ? (conversation.org_name ?? conversation.buyer_name.split(" ")[0] ?? "Buyer") : conversation.talent_name,
    booking_id: conversation.booking_id,
    proposal_id: conversation.proposal_id,
    project_post_id: conversation.project_post_id,
    org_id: side === "buyer" ? conversation.org_id : null,
    can_send: actor.status === "active" && !closed,
    messages: messages.map((m) => ({ ...m, mine: m.sender_id === actor.accountId, attachments: m.attachments ?? [] })),
  };
}

export async function sendMessage(
  actor: Actor,
  conversationId: string,
  input: { body: string; attachmentIds?: string[] },
): Promise<{ id: string; created_at: string }> {
  requireMember(actor);
  requireVerified(actor);
  requireActive(actor);
  await rateLimit(`message:${actor.accountId}`, 60, 300);
  const { conversation, side } = await loadConversation(actor, conversationId);
  if (["cancelled", "rejected", "expired"].includes(conversation.request_state) && !conversation.booking_id) {
    throw conflict("This conversation is closed because the request is no longer active.");
  }
  // MSG-04: a blocked person cannot initiate contact. Applies to the two individuals involved.
  const other = side === "talent" ? conversation.buyer_id : conversation.talent_id;
  const blocked = await maybeOne(
    "SELECT 1 FROM blocks WHERE (blocker_id = $1 AND blocked_id = $2) OR (blocker_id = $2 AND blocked_id = $1)",
    [actor.accountId, other],
  );
  if (blocked) throw forbidden("You cannot message this person.");

  const attachmentIds = [...new Set(input.attachmentIds ?? [])];
  const screening = screenText("message", input.body);
  return tx(async () => {
    if (attachmentIds.length > 0) {
      const usable = await q<{ id: string }>(
        `SELECT id FROM files WHERE id = ANY($1::uuid[]) AND owner_id = $2 AND purpose = 'message_attachment'
            AND scan_state = 'clean' AND deleted_at IS NULL`,
        [attachmentIds, actor.accountId],
      );
      if (usable.length !== attachmentIds.length) throw invalid("One of the attachments is not available or did not pass the safety check.");
    }
    const message = await one<{ id: string; created_at: string }>(
      "INSERT INTO messages (conversation_id, sender_id, body, screening) VALUES ($1, $2, $3, $4) RETURNING id, created_at",
      [conversationId, actor.accountId, input.body, screening.verdict === "clear" ? null : JSON.stringify(screening)],
    );
    for (const fileId of attachmentIds) {
      await exec("INSERT INTO message_attachments (message_id, file_id) VALUES ($1, $2)", [message.id, fileId]);
    }
    await exec("UPDATE conversations SET last_message_at = now() WHERE id = $1", [conversationId]);
    await exec(
      `INSERT INTO conversation_members (conversation_id, account_id, last_read_at) VALUES ($1, $2, now())
       ON CONFLICT (conversation_id, account_id) DO UPDATE SET last_read_at = now()`,
      [conversationId, actor.accountId],
    );
    if (screening.verdict !== "clear") {
      // Delivered, but put in front of a moderator with only this message as evidence.
      await openScreeningCase({ objectType: "message", objectId: message.id, subjectAccountId: actor.accountId, screening });
    }

    const recipients =
      side === "talent"
        ? conversation.org_id
          ? (
              await q<{ account_id: string }>(
                "SELECT account_id FROM memberships WHERE org_id = $1 AND status = 'active' AND role IN ('owner', 'coordinator')",
                [conversation.org_id],
              )
            ).map((m) => m.account_id)
          : [conversation.buyer_id]
        : [conversation.talent_id];
    const link = (recipient: string) =>
      recipient === conversation.talent_id
        ? `/app/talent/messages/${conversationId}`
        : conversation.org_id
          ? `/app/partner/${conversation.org_id}/messages/${conversationId}`
          : `/app/student/messages/${conversationId}`;
    // One notification per recipient per conversation per 15 minutes, with no message content in it.
    const bucket = Math.floor(Date.now() / 900_000);
    for (const recipient of recipients.filter((id) => id !== actor.accountId)) {
      await notifyMany([recipient], {
        category: "messages",
        title: "You have a new message",
        body: "Open your inbox to read and reply.",
        link: link(recipient),
        dedupeKey: `message:${conversationId}:${bucket}`,
      });
    }
    return message;
  });
}

export async function unreadMessageCount(actor: Actor): Promise<number> {
  const row = await one<{ n: number }>(
    `SELECT count(*)::int AS n
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       LEFT JOIN proposals p ON p.id = c.proposal_id LEFT JOIN requests r ON r.id = p.request_id
       LEFT JOIN project_posts pp ON pp.id = c.project_post_id
      WHERE m.sender_id <> $1 AND m.removed_at IS NULL
        AND (coalesce(p.talent_id, c.started_by) = $1 OR (c.org_id IS NULL AND coalesce(r.buyer_id, pp.author_id) = $1)
             OR c.org_id IN (SELECT org_id FROM memberships WHERE account_id = $1 AND status = 'active' AND role IN ('owner', 'coordinator')))
        AND m.created_at > coalesce((SELECT cm.last_read_at FROM conversation_members cm WHERE cm.conversation_id = c.id AND cm.account_id = $1), 'epoch')`,
    [actor.accountId],
  );
  return row.n;
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listConversations(...args: Parameters<typeof listConversationsUnscoped>): ReturnType<typeof listConversationsUnscoped> {
  const orgId = args[1].orgId;
  return (orgId ? withOrgScope(orgId, () => listConversationsUnscoped(...args)) : listConversationsUnscoped(...args)) as ReturnType<typeof listConversationsUnscoped>;
}
