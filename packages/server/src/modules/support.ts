/**
 * Support tickets (ADM-04). Members and partner staff raise them; support
 * staff answer. Internal notes never reach the requester.
 */
import { conflict, invalid, notFound, screenText, type SupportCategory } from "@afterclass/core";
import { loadConfig } from "../config";
import { hmacHex } from "../crypto";
import { sendMail } from "../mail";
import { membershipOf, requireMember, requireStaff, type Actor } from "../context";
import { exec, maybeOne, one, q, tx, withOrgScope } from "../db";
import { notify } from "../notify";
import { audit, clampPage, emit, rateLimit, type Page } from "../platform";

export interface TicketView {
  id: string;
  reference: string;
  category: string;
  subject: string;
  status: string;
  priority: string;
  org_id: string | null;
  booking_id: string | null;
  requester_name: string;
  assigned_to_name: string | null;
  created_at: string;
  updated_at: string;
}

const TICKET_SELECT = `SELECT t.id, t.reference, t.category, t.subject, t.status, t.priority, t.org_id, t.booking_id,
    r.display_name AS requester_name, s.display_name AS assigned_to_name, t.created_at, t.updated_at
  FROM support_tickets t JOIN accounts r ON r.id = t.requester_id LEFT JOIN accounts s ON s.id = t.assigned_to`;

export async function createTicket(
  actor: Actor,
  input: { category: SupportCategory; subject: string; body: string; bookingId?: string; orgId?: string },
): Promise<{ id: string; reference: string }> {
  requireMember(actor);
  await rateLimit(`ticket:${actor.accountId}`, 10, 86_400);
  if (input.orgId && !membershipOf(actor, input.orgId)) throw notFound();
  if (input.bookingId) {
    // A ticket can only reference a booking the requester is part of.
    const linked = await maybeOne(
      `SELECT 1 FROM bookings b WHERE b.id = $1 AND (b.buyer_id = $2 OR b.talent_id = $2
          OR b.org_id IN (SELECT org_id FROM memberships WHERE account_id = $2 AND status = 'active'))`,
      [input.bookingId, actor.accountId],
    );
    if (!linked) throw notFound();
  }
  const priority = input.category === "safety" ? "urgent" : input.category === "payment" || input.category === "payout" ? "high" : "normal";
  return tx(async () => {
    const ticket = await one<{ id: string; reference: string }>(
      `INSERT INTO support_tickets (reference, requester_id, org_id, booking_id, category, subject, priority)
       VALUES ('AC-' || nextval('support_ticket_seq')::text, $1, $2, $3, $4, $5, $6) RETURNING id, reference`,
      [actor.accountId, input.orgId ?? null, input.bookingId ?? null, input.category, input.subject, priority],
    );
    await exec("INSERT INTO ticket_messages (ticket_id, author_id, body) VALUES ($1, $2, $3)", [ticket.id, actor.accountId, input.body]);
    await emit("support.ticket_opened", { type: "support_ticket", id: ticket.id }, { ticket_id: ticket.id, category: input.category, priority });
    return ticket;
  });
}

async function listMyTicketsUnscoped(actor: Actor, scope: { orgId?: string } = {}): Promise<TicketView[]> {
  requireMember(actor);
  if (scope.orgId) {
    const membership = membershipOf(actor, scope.orgId);
    if (!membership) throw notFound();
    return q<TicketView>(`${TICKET_SELECT} WHERE t.org_id = $1 ORDER BY t.updated_at DESC LIMIT 100`, [scope.orgId]);
  }
  return q<TicketView>(`${TICKET_SELECT} WHERE t.requester_id = $1 AND t.org_id IS NULL ORDER BY t.updated_at DESC LIMIT 100`, [actor.accountId]);
}

export interface TicketDetail extends TicketView {
  messages: Array<{ id: string; author_name: string; from_staff: boolean; internal: boolean; body: string; created_at: string }>;
  requester_id: string;
}

async function loadTicket(actor: Actor, ticketId: string): Promise<{ ticket: TicketView & { requester_id: string }; staff: boolean }> {
  const ticket = await maybeOne<TicketView & { requester_id: string }>(
    `SELECT x.*, t2.requester_id FROM (${TICKET_SELECT}) x JOIN support_tickets t2 ON t2.id = x.id WHERE x.id = $1`,
    [ticketId],
  );
  if (!ticket) throw notFound();
  if (actor.kind === "staff") {
    requireStaff(actor, "support.handle");
    return { ticket, staff: true };
  }
  const allowed = ticket.requester_id === actor.accountId || (ticket.org_id !== null && membershipOf(actor, ticket.org_id) !== null);
  if (!allowed) throw notFound();
  return { ticket, staff: false };
}

export async function getTicket(actor: Actor, ticketId: string): Promise<TicketDetail> {
  const { ticket, staff } = await loadTicket(actor, ticketId);
  const messages = await q<TicketDetail["messages"][number]>(
    `SELECT m.id, CASE WHEN a.kind = 'staff' THEN 'AfterClass support' ELSE a.display_name END AS author_name,
            (a.kind = 'staff') AS from_staff, m.internal, m.body, m.created_at
       FROM ticket_messages m JOIN accounts a ON a.id = m.author_id
      WHERE m.ticket_id = $1 AND ($2 OR NOT m.internal)
      ORDER BY m.created_at`,
    [ticketId, staff],
  );
  if (staff) await audit({ actor, action: "support.ticket_viewed", objectType: "support_ticket", objectId: ticketId });
  return { ...ticket, messages };
}

export async function replyToTicket(actor: Actor, ticketId: string, input: { body: string; internal?: boolean }): Promise<void> {
  const { ticket, staff } = await loadTicket(actor, ticketId);
  if (ticket.status === "closed") throw conflict("This ticket is closed. Open a new one if you still need help.");
  const internal = staff && input.internal === true;
  await tx(async () => {
    await exec("INSERT INTO ticket_messages (ticket_id, author_id, body, internal) VALUES ($1, $2, $3, $4)", [ticketId, actor.accountId, input.body, internal]);
    if (!internal) {
      await exec("UPDATE support_tickets SET status = $2, updated_at = now() WHERE id = $1", [ticketId, staff ? "waiting_on_member" : "open"]);
    }
    if (staff && !internal) {
      await notify({
        accountId: ticket.requester_id,
        category: "account",
        title: "Support replied to your request",
        body: `There is a new reply on ${ticket.reference}.`,
        link: `/app/support/${ticketId}`,
        dedupeKey: `ticket:${ticketId}:${Date.now()}`,
      });
    }
  });
}

/* ───────────── Staff queue ───────────── */

export async function listTickets(actor: Actor, filter: { status?: string } = {}, page?: Partial<Page>): Promise<TicketView[]> {
  requireStaff(actor, "support.handle");
  const { limit, offset } = clampPage(page);
  return q<TicketView>(
    `${TICKET_SELECT}
      WHERE ($1::text IS NULL OR t.status = $1 OR ($1 = 'active' AND t.status IN ('open', 'waiting_on_member')))
      ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'waiting_on_member' THEN 1 ELSE 2 END,
               CASE t.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, t.updated_at
      LIMIT $2 OFFSET $3`,
    [filter.status ?? null, limit, offset],
  );
}

export async function updateTicket(actor: Actor, ticketId: string, input: { status?: "open" | "waiting_on_member" | "resolved" | "closed"; assignToMe?: boolean; priority?: "normal" | "high" | "urgent" }): Promise<void> {
  requireStaff(actor, "support.handle");
  const changed = await exec(
    `UPDATE support_tickets SET status = coalesce($2, status), priority = coalesce($3, priority),
            assigned_to = CASE WHEN $4 THEN $5 ELSE assigned_to END, updated_at = now() WHERE id = $1`,
    [ticketId, input.status ?? null, input.priority ?? null, input.assignToMe ?? false, actor.accountId],
  );
  if (changed === 0) throw notFound();
  await audit({ actor, action: "support.ticket_updated", objectType: "support_ticket", objectId: ticketId, metadata: { ...input } });
}

/* ───────────── Public contact form ───────────── */

/**
 * A message from someone who is not signed in (press, prospective partners, general questions).
 * It is emailed to the support address; nothing is stored beyond an audit line without the message body.
 * Signed-in members should use support tickets instead, which keep a full thread.
 */
export async function submitContactMessage(
  input: { name: string; email: string; topic: string; message: string },
  meta: { ip?: string | null } = {},
): Promise<void> {
  // Never store a raw address as the bucket key.
  const client = meta.ip ? hmacHex(loadConfig().ipHashSalt, meta.ip).slice(0, 32) : "unknown";
  await rateLimit(`contact:${client}`, 5, 3600);
  if (screenText("message", input.message).verdict === "likely_prohibited") {
    throw invalid("AfterClass cannot help with completing assessed work or exams. If you would like to learn the topic instead, tell us what you want to understand.");
  }
  const to = process.env.SUPPORT_EMAIL?.trim() || "support@afterclass.invalid";
  await sendMail({
    to,
    subject: `Contact form: ${input.topic}`.slice(0, 150),
    text: `From: ${input.name} <${input.email}>
Topic: ${input.topic}

${input.message}`,
    template: "contact_form",
  });
  await audit({ actor: null, actorKind: "system", action: "contact.message_received", objectType: "contact", objectId: "public-form", metadata: { topic: input.topic.slice(0, 80), env: loadConfig().env } });
}

/** Database-pinned to the organisation (see withOrgScope). */
export function listMyTickets(...args: Parameters<typeof listMyTicketsUnscoped>): ReturnType<typeof listMyTicketsUnscoped> {
  const orgId = args[1]?.orgId;
  return (orgId ? withOrgScope(orgId, () => listMyTicketsUnscoped(...args)) : listMyTicketsUnscoped(...args)) as ReturnType<typeof listMyTicketsUnscoped>;
}
