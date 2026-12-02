"use server";

/**
 * Server actions shared by the student, talent and partner workspaces.
 *
 * Each action resolves the member from the session cookie and calls a domain
 * service with that actor. The service decides whether this person may do
 * this to this record — hidden form fields (ids, return paths) are treated as
 * untrusted input and never as proof of anything.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  cancelBookingSchema,
  commentSchema,
  deliverySchema,
  disputeSchema,
  idSchema,
  messageSchema,
  postSchema,
  reasonSchema,
  reportSchema,
  requestSchema,
  reviewSchema,
  scheduleSessionSchema,
  supportTicketSchema,
  ticketReplySchema,
  type ReactionKind,
} from "@afterclass/core";
import { bookings, community, messaging, moderation, payments, requests, support, talent } from "@afterclass/server";
import { z } from "zod";
import { checked, int, optional, pounds, run, str, type ActionState } from "@/lib/actions";
import { requireMember, safeNext } from "@/lib/session";

const id = (formData: FormData, key: string): string => idSchema.parse(str(formData, key));
const back = (formData: FormData, fallback: string): string => safeNext(formData.get("returnTo"), fallback);
const refreshApp = () => revalidatePath("/app", "layout");

/** "2026-12-08T18:30" entered in the person's time zone → an absolute ISO instant. */
function zonedToIso(local: string, timeZone: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return "";
  const [, y, mo, d, h, mi] = match.map(Number) as [number, number, number, number, number, number];
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  // Find the zone's offset at that wall-clock time by formatting the UTC guess in the zone.
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(asUtc));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const shown = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"));
  return new Date(asUtc - (shown - asUtc)).toISOString();
}

/* ── Requests ─────────────────────────────────────────────────────────── */

function requestInput(formData: FormData) {
  return requestSchema.parse({
    subjectSlug: str(formData, "subjectSlug"),
    title: str(formData, "title"),
    learningGoal: str(formData, "learningGoal"),
    level: str(formData, "level"),
    institutionalRules: str(formData, "institutionalRules"),
    preferredTimes: str(formData, "preferredTimes"),
    timezone: str(formData, "timezone") || "Europe/London",
    budgetMinor: pounds(formData, "budget"),
    sessionCount: int(formData, "sessionCount") || 1,
    integrityAck: checked(formData, "integrityAck"),
    orgId: optional(formData, "orgId"),
    learnerRefId: optional(formData, "learnerRefId"),
    directTalentId: optional(formData, "directTalentId"),
    listingId: optional(formData, "listingId"),
  });
}

const requestBase = (orgId: string | undefined | null) => (orgId ? `/app/partner/${orgId}/requests` : "/app/student/requests");

export async function createRequestAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = requestInput(formData);
    const created = await requests.createRequest(actor, input, { submit: formData.get("intent") !== "draft" });
    refreshApp();
    redirect(`${requestBase(input.orgId)}/${created.id}?created=${created.state}`);
  });
}

export async function updateRequestAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const requestId = id(formData, "requestId");
    const input = requestInput(formData);
    await requests.updateRequest(actor, requestId, input);
    if (formData.get("intent") === "submit") await requests.submitRequest(actor, requestId).catch(() => undefined);
    refreshApp();
    redirect(`${requestBase(input.orgId)}/${requestId}?updated=1`);
  });
}

export async function submitRequestAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    await requests.submitRequest(actor, id(formData, "requestId"));
    refreshApp();
    return { ok: true, message: "Sent for review. We will let you know as soon as it has been checked." };
  });
}

export async function cancelRequestAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { reason } = reasonSchema.parse({ reason: str(formData, "reason") });
    await requests.cancelRequest(actor, id(formData, "requestId"), reason);
    refreshApp();
    return { ok: true, message: "Request cancelled." };
  });
}

/* ── Proposals ────────────────────────────────────────────────────────── */

export async function selectProposalAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { bookingId } = await bookings.selectProposal(actor, id(formData, "proposalId"));
    refreshApp();
    const orgId = optional(formData, "orgId");
    redirect(orgId ? `/app/partner/${idSchema.parse(orgId)}/bookings/${bookingId}?selected=1` : `/app/student/bookings/${bookingId}?selected=1`);
  });
}

export async function openProposalConversationAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const conversation = await messaging.openProposalConversation(actor, id(formData, "proposalId"));
  redirect(`${back(formData, "/app/student/messages")}/${conversation.id}`);
}

export async function withdrawProposalAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    await requests.withdrawProposal(actor, id(formData, "proposalId"));
    refreshApp();
    return { ok: true, message: "Proposal withdrawn." };
  });
}

/* ── Bookings ─────────────────────────────────────────────────────────── */

export async function startCheckoutAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const checkout = await payments.startCheckout(actor, id(formData, "bookingId"));
    // Hand over to the payment provider's hosted page. Only its verified webhook can confirm the booking.
    redirect(new URL(checkout.checkoutUrl).pathname);
  });
}

export async function proposeSessionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const timezone = str(formData, "timezone") || actor.timezone;
    const input = scheduleSessionSchema.extend({ replacesSessionId: idSchema.optional() }).parse({
      startsAt: zonedToIso(str(formData, "startsAtLocal"), timezone),
      durationMinutes: int(formData, "durationMinutes") || 60,
      timezone,
      meetingUrl: optional(formData, "meetingUrl"),
      replacesSessionId: optional(formData, "replacesSessionId"),
    });
    await bookings.proposeSession(actor, id(formData, "bookingId"), input);
    refreshApp();
    return { ok: true, message: "Time suggested. The other side has been asked to confirm." };
  });
}

export async function respondToSessionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const accept = formData.get("response") === "accept";
    await bookings.respondToSession(actor, id(formData, "sessionId"), accept);
    refreshApp();
    return { ok: true, message: accept ? "Session confirmed." : "Declined. Suggest a time that works for you." };
  });
}

export async function setMeetingLinkAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    await bookings.setMeetingLink(actor, id(formData, "bookingId"), str(formData, "meetingUrl"));
    refreshApp();
    return { ok: true, message: "Meeting link saved." };
  });
}

export async function markDeliveredAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = deliverySchema.parse({ summary: str(formData, "summary"), attended: formData.get("attended") !== "no" });
    await bookings.markDelivered(actor, id(formData, "bookingId"), input);
    refreshApp();
    return { ok: true, message: "Recorded. The buyer has been asked to confirm." };
  });
}

export async function confirmCompletionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    await bookings.confirmCompletion(actor, id(formData, "bookingId"));
    refreshApp();
    return { ok: true, message: "Thank you. The session is confirmed as complete." };
  });
}

export async function cancelBookingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { reason } = cancelBookingSchema.parse({ reason: str(formData, "reason") });
    const result = await bookings.cancelBooking(actor, id(formData, "bookingId"), reason);
    refreshApp();
    return {
      ok: true,
      message: result.refundCaseId ? "Cancellation requested. Our team will review the refund under the cancellation policy." : "Booking cancelled. Nothing was charged.",
    };
  });
}

export async function openDisputeAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = disputeSchema.parse({ category: str(formData, "category"), detail: str(formData, "detail") });
    await bookings.openDispute(actor, id(formData, "bookingId"), input);
    refreshApp();
    return { ok: true, message: "We have paused this booking and a member of our team will review it." };
  });
}

export async function submitReviewAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = reviewSchema.parse({ rating: int(formData, "rating"), body: optional(formData, "body") });
    await bookings.submitReview(actor, id(formData, "bookingId"), input);
    refreshApp();
    return { ok: true, message: "Thank you for your review." };
  });
}

/* ── Messages ─────────────────────────────────────────────────────────── */

export async function sendMessageAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = messageSchema.parse({ body: str(formData, "body"), attachmentIds: [] });
    await messaging.sendMessage(actor, id(formData, "conversationId"), input);
    refreshApp();
    return { ok: true };
  });
}

/* ── Saved experts ────────────────────────────────────────────────────── */

export async function toggleSavedTalentAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const talentId = id(formData, "talentId");
  if (formData.get("saved") === "true") await talent.unsaveTalent(actor, talentId);
  else await talent.saveTalent(actor, talentId);
  refreshApp();
}

/* ── Community ────────────────────────────────────────────────────────── */

export async function joinGroupAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const slug = str(formData, "slug");
  if (formData.get("joined") === "true") await community.leaveGroup(actor, slug);
  else await community.joinGroup(actor, slug);
  refreshApp();
}

export async function createPostAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = postSchema.parse({
      kind: str(formData, "kind") || "discussion",
      title: str(formData, "title"),
      body: str(formData, "body"),
      linkUrl: optional(formData, "linkUrl"),
      rulesAck: checked(formData, "rulesAck"),
    });
    const created = await community.createPost(actor, str(formData, "groupSlug"), input);
    refreshApp();
    redirect(`/app/community/post/${created.id}${created.status === "pending" ? "?held=1" : ""}`);
  });
}

export async function createCommentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = commentSchema.parse({ body: str(formData, "body"), parentId: optional(formData, "parentId") });
    const created = await community.createComment(actor, id(formData, "postId"), input);
    refreshApp();
    return { ok: true, message: created.status === "pending" ? "Your reply is being checked by a moderator before it appears." : undefined };
  });
}

export async function reactAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const kind = str(formData, "kind");
  const current = str(formData, "current");
  await community.reactToPost(actor, id(formData, "postId"), kind === current ? null : (z.enum(["like", "helpful", "celebrate"]).parse(kind) as ReactionKind));
  refreshApp();
}

export async function toggleSavedPostAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await community.setPostSaved(actor, id(formData, "postId"), formData.get("saved") !== "true");
  refreshApp();
}

export async function toggleHelpfulAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await community.toggleHelpful(actor, id(formData, "commentId")).catch(() => undefined);
  refreshApp();
}

export async function deletePostAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await community.deleteOwnPost(actor, id(formData, "postId"));
  refreshApp();
  redirect("/app/community");
}

export async function deleteCommentAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await community.deleteOwnComment(actor, id(formData, "commentId"));
  refreshApp();
}

export async function rsvpAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await community.setEventRsvp(actor, id(formData, "eventId"), formData.get("going") !== "true").catch(() => undefined);
  refreshApp();
}

export async function reportAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = reportSchema.parse({
      objectType: str(formData, "objectType"),
      objectId: str(formData, "objectId"),
      reason: str(formData, "reason"),
      detail: optional(formData, "detail"),
    });
    await moderation.reportContent(actor, input);
    return { ok: true, message: "Thank you. A moderator will review this. We do not tell the other person who reported it." };
  });
}

export async function blockAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const accountId = id(formData, "accountId");
  if (formData.get("blocked") === "true") await community.unblockAccount(actor, accountId);
  else await community.blockAccount(actor, accountId);
  refreshApp();
}

/* ── Support ──────────────────────────────────────────────────────────── */

export async function createTicketAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = supportTicketSchema.parse({
      category: str(formData, "category"),
      subject: str(formData, "subject"),
      body: str(formData, "body"),
      bookingId: optional(formData, "bookingId"),
      orgId: optional(formData, "orgId"),
    });
    const ticket = await support.createTicket(actor, input);
    refreshApp();
    redirect(`/app/support/${ticket.id}`);
  });
}

export async function replyToTicketAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = ticketReplySchema.parse({ body: str(formData, "body"), internal: false });
    await support.replyToTicket(actor, id(formData, "ticketId"), input);
    refreshApp();
    return { ok: true };
  });
}
