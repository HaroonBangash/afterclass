import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { q } from "../src/db";
import * as bookings from "../src/modules/bookings";
import * as payments from "../src/modules/payments";
import * as requests from "../src/modules/requests";
import { listTransitions } from "../src/platform";
import { runWorkerTick } from "../src/worker";
import {
  approvedProposal,
  closeAll,
  completedBooking,
  createApprovedTalent,
  createMember,
  createStaffTeam,
  expectAppError,
  openRequest,
  ownerQuery,
  paidBooking,
  pay,
  resetDatabase,
  scheduleAndStart,
  type Staff,
} from "./helpers";

let staff: Staff;

beforeAll(async () => {
  await resetDatabase();
  staff = await createStaffTeam();
});
afterAll(closeAll);

const inDays = (days: number, hour = 18) => {
  const date = new Date(Date.now() + days * 86_400_000);
  date.setUTCHours(hour, 0, 0, 0);
  return date.toISOString();
};
const SUMMARY = "We covered regression output, model assumptions and how to interpret coefficients, using a practice dataset.";

describe("scheduling (BOOK-02)", () => {
  it("a session cannot be scheduled before payment is confirmed", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    const { bookingId } = await bookings.selectProposal(student.actor, proposalId);
    await expectAppError(bookings.proposeSession(specialist.actor, bookingId, { startsAt: inDays(3), durationMinutes: 60, timezone: "Europe/London" }), "CONFLICT");
    await expectAppError(bookings.markDelivered(specialist.actor, bookingId, { summary: SUMMARY, attended: true }), "CONFLICT");
  });

  it("needs both sides: the proposer cannot accept their own suggestion", async () => {
    const booking = await paidBooking(staff);
    const { sessionId } = await bookings.proposeSession(booking.talent.actor, booking.bookingId, {
      startsAt: inDays(4),
      durationMinutes: 60,
      timezone: "Europe/London",
      meetingUrl: "https://meet.example.test/abc",
    });
    await expectAppError(bookings.respondToSession(booking.talent.actor, sessionId, true), "FORBIDDEN");
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("confirmed");
    await bookings.respondToSession(booking.student.actor, sessionId, true);
    const view = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(view.state).toBe("scheduled");
    expect(view.sessions.find((s) => s.id === sessionId)?.status).toBe("scheduled");
    expect(view.meeting_url).toBe("https://meet.example.test/abc");
  });

  it("never double-books a specialist across two bookings", async () => {
    const specialist = await createApprovedTalent(staff.verifier);
    const first = await paidBooking(staff, { talent: specialist });
    const second = await paidBooking(staff, { talent: specialist });
    const slot = inDays(6, 15);
    const a = await bookings.proposeSession(first.student.actor, first.bookingId, { startsAt: slot, durationMinutes: 60, timezone: "Europe/London" });
    await bookings.respondToSession(specialist.actor, a.sessionId, true);
    const overlapping = new Date(Date.parse(slot) + 30 * 60_000).toISOString();
    await expectAppError(bookings.proposeSession(second.student.actor, second.bookingId, { startsAt: overlapping, durationMinutes: 60, timezone: "Europe/London" }), "CONFLICT");
    const adjacent = new Date(Date.parse(slot) + 60 * 60_000).toISOString();
    const b = await bookings.proposeSession(second.student.actor, second.bookingId, { startsAt: adjacent, durationMinutes: 60, timezone: "Europe/London" });
    await bookings.respondToSession(specialist.actor, b.sessionId, true);
  });

  it("reschedules by mutual consent and keeps the history", async () => {
    const booking = await paidBooking(staff);
    const original = await bookings.proposeSession(booking.talent.actor, booking.bookingId, { startsAt: inDays(8, 10), durationMinutes: 60, timezone: "Europe/London" });
    await bookings.respondToSession(booking.student.actor, original.sessionId, true);
    const moved = await bookings.proposeSession(booking.student.actor, booking.bookingId, {
      startsAt: inDays(9, 10),
      durationMinutes: 60,
      timezone: "Europe/London",
      replacesSessionId: original.sessionId,
    });
    // Until the specialist agrees, the original time stands.
    let view = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(view.sessions.find((s) => s.id === original.sessionId)?.status).toBe("scheduled");
    await bookings.respondToSession(booking.talent.actor, moved.sessionId, true);
    view = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(view.sessions.find((s) => s.id === original.sessionId)?.status).toBe("cancelled");
    expect(view.sessions.find((s) => s.id === moved.sessionId)?.status).toBe("scheduled");
    expect(view.sessions).toHaveLength(2);
  });

  it("a stranger can neither see nor schedule someone else's booking", async () => {
    const booking = await paidBooking(staff);
    const stranger = await createMember();
    const otherSpecialist = await createApprovedTalent(staff.verifier);
    for (const outsider of [stranger, otherSpecialist]) {
      await expectAppError(bookings.getBooking(outsider.actor, booking.bookingId), "NOT_FOUND");
      await expectAppError(bookings.proposeSession(outsider.actor, booking.bookingId, { startsAt: inDays(5), durationMinutes: 60, timezone: "Europe/London" }), "NOT_FOUND");
      await expectAppError(bookings.cancelBooking(outsider.actor, booking.bookingId, "Cancelling a booking that is not mine."), "NOT_FOUND");
    }
  });
});

describe("delivery and completion (BOOK-03, BOOK-04)", () => {
  it("delivery can only be recorded by the assigned specialist once the session has started", async () => {
    const booking = await paidBooking(staff);
    const { sessionId } = await bookings.proposeSession(booking.talent.actor, booking.bookingId, { startsAt: inDays(10), durationMinutes: 60, timezone: "Europe/London" });
    await bookings.respondToSession(booking.student.actor, sessionId, true);
    await expectAppError(bookings.markDelivered(booking.talent.actor, booking.bookingId, { summary: SUMMARY, attended: true }), "CONFLICT");
    await ownerQuery("UPDATE booking_sessions SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' WHERE id = $1", [sessionId]);
    await expectAppError(bookings.markDelivered(booking.student.actor, booking.bookingId, { summary: SUMMARY, attended: true }), "NOT_FOUND");
    await bookings.markDelivered(booking.talent.actor, booking.bookingId, { summary: SUMMARY, attended: true });
    const view = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(view.state).toBe("completion_pending");
    expect(view.delivery_summary).toBe(SUMMARY);
    expect(view.can.confirmCompletion).toBe(true);
  });

  it("only the buyer confirms completion; the specialist cannot confirm their own work", async () => {
    const booking = await paidBooking(staff);
    await scheduleAndStart(booking.student, booking.talent, booking.bookingId);
    await bookings.markDelivered(booking.talent.actor, booking.bookingId, { summary: SUMMARY, attended: true });
    await expectAppError(bookings.confirmCompletion(booking.talent.actor, booking.bookingId), "FORBIDDEN");
    await bookings.confirmCompletion(booking.student.actor, booking.bookingId);
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("completed");
    expect((await requests.getRequest(booking.student.actor, booking.requestId)).state).toBe("closed");
    await expectAppError(bookings.confirmCompletion(booking.student.actor, booking.bookingId), "CONFLICT");
  });

  it("the history explains every status change and who made it (FLOW-02)", async () => {
    const booking = await completedBooking(staff);
    const history = await listTransitions("booking", booking.bookingId);
    expect(history.map((h) => `${h.from_state ?? "∅"}→${h.to_state}`)).toEqual([
      "∅→awaiting_payment",
      "awaiting_payment→confirmed",
      "confirmed→scheduled",
      "scheduled→completion_pending",
      "completion_pending→completed",
    ]);
    expect(history[1]!.actor_kind).toBe("provider");
    expect(history[4]!.actor_name).toBe(booking.student.actor.displayName);
  });

  it("if the buyer goes quiet, staff — not a timer — may confirm, and only after the review window", async () => {
    const booking = await paidBooking(staff);
    await scheduleAndStart(booking.student, booking.talent, booking.bookingId);
    await bookings.markDelivered(booking.talent.actor, booking.bookingId, { summary: SUMMARY, attended: true });
    await expectAppError(bookings.confirmCompletionByStaff(staff.support.actor, booking.bookingId, "Buyer has not responded yet."), "CONFLICT");
    await runWorkerTick();
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("completion_pending");

    await ownerQuery("UPDATE bookings SET delivered_at = now() - interval '4 days' WHERE id = $1", [booking.bookingId]);
    expect((await bookings.listCompletionReviewQueue(staff.support.actor)).map((b) => b.id)).toContain(booking.bookingId);
    await expectAppError(bookings.confirmCompletionByStaff(staff.moderator.actor, booking.bookingId, "Moderators cannot confirm completion."), "FORBIDDEN");
    await bookings.confirmCompletionByStaff(staff.support.actor, booking.bookingId, "Session summary and attendance recorded; buyer did not respond within the window.");
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("completed");
    const [transfer] = await q<{ state: string }>("SELECT state FROM transfers WHERE booking_id = $1", [booking.bookingId]);
    expect(transfer!.state).toBe("eligible");
  });
});

describe("cancellation (BOOK-05)", () => {
  it("cancelling before payment reopens the request and returns the proposal to the pool", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    const { bookingId } = await bookings.selectProposal(student.actor, proposalId);
    const result = await bookings.cancelBooking(student.actor, bookingId, "I chose the wrong proposal by mistake.");
    expect(result.refundCaseId).toBeNull();
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("cancelled");
    expect((await requests.getRequest(student.actor, requestId)).state).toBe("open");
    expect((await requests.getProposal(specialist.actor, proposalId)).state).toBe("submitted");
    // The request is free again: the same proposal can be selected into a fresh booking.
    const again = await bookings.selectProposal(student.actor, proposalId);
    expect(again.bookingId).not.toBe(bookingId);
  });

  it("cancelling after payment opens a refund case for finance; nothing is refunded automatically", async () => {
    const booking = await paidBooking(staff);
    const { refundCaseId } = await bookings.cancelBooking(booking.student.actor, booking.bookingId, "My timetable changed and I can no longer attend any session.");
    expect(refundCaseId).not.toBeNull();
    const view = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(view.state).toBe("disputed");
    expect(view.payment?.refunded_minor).toBe(0);
    expect(view.open_case).toMatchObject({ kind: "refund", state: "open", category: "cancelled_by_buyer" });
    const [financialCase] = await q<{ requested_minor: number }>("SELECT requested_minor FROM financial_cases WHERE id = $1", [refundCaseId]);
    expect(financialCase!.requested_minor).toBe(5250);

    await payments.resolveCase(staff.finance.actor, refundCaseId!, { outcome: "full_refund", reason: "Cancelled with notice before any session was scheduled." });
    const after = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(after.state).toBe("cancelled");
    expect(after.payment).toMatchObject({ state: "refunded", refunded_minor: 5250 });
  });

  it("recommends a reduced refund for a late buyer cancellation, per the configured policy", async () => {
    const booking = await paidBooking(staff);
    const { sessionId } = await bookings.proposeSession(booking.talent.actor, booking.bookingId, { startsAt: inDays(12), durationMinutes: 60, timezone: "Europe/London" });
    await bookings.respondToSession(booking.student.actor, sessionId, true);
    await ownerQuery("UPDATE booking_sessions SET starts_at = now() + interval '3 hours', ends_at = now() + interval '4 hours' WHERE id = $1", [sessionId]);
    const { refundCaseId } = await bookings.cancelBooking(booking.student.actor, booking.bookingId, "Something came up at the last minute, sorry.");
    const [financialCase] = await q<{ requested_minor: number; category: string }>("SELECT requested_minor, category FROM financial_cases WHERE id = $1", [refundCaseId]);
    expect(financialCase).toEqual({ requested_minor: 2625, category: "late_cancellation" });
  });

  it("declining a cancellation returns the booking to where it was", async () => {
    const booking = await paidBooking(staff);
    const { sessionId } = await bookings.proposeSession(booking.talent.actor, booking.bookingId, { startsAt: inDays(14), durationMinutes: 60, timezone: "Europe/London" });
    await bookings.respondToSession(booking.student.actor, sessionId, true);
    const { refundCaseId } = await bookings.cancelBooking(booking.talent.actor, booking.bookingId, "I would like to withdraw from this booking for personal reasons.");
    await payments.resolveCase(staff.finance.actor, refundCaseId!, { outcome: "release_to_talent", reason: "Both parties confirmed by support that they wish to continue." });
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("scheduled");
  });

  it("releases an abandoned unpaid booking after 48 hours", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    const { bookingId } = await bookings.selectProposal(student.actor, proposalId);
    expect(await bookings.releaseAbandonedBookings()).toBe(0);
    await ownerQuery("ALTER TABLE bookings DISABLE TRIGGER bookings_freeze");
    await ownerQuery("UPDATE bookings SET created_at = now() - interval '3 days' WHERE id = $1", [bookingId]);
    await ownerQuery("ALTER TABLE bookings ENABLE TRIGGER bookings_freeze");
    expect(await bookings.releaseAbandonedBookings()).toBe(1);
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("cancelled");
    expect((await requests.getRequest(student.actor, requestId)).state).toBe("open");
  });
});

describe("reviews (REV-01)", () => {
  it("only participants of a completed booking can review, once each", async () => {
    const paid = await paidBooking(staff);
    await expectAppError(bookings.submitReview(paid.student.actor, paid.bookingId, { rating: 5, body: "Reviewing before the session has happened." }), "CONFLICT");

    const booking = await completedBooking(staff);
    const stranger = await createMember();
    await expectAppError(bookings.submitReview(stranger.actor, booking.bookingId, { rating: 1, body: "I was never part of this booking." }), "NOT_FOUND");
    await bookings.submitReview(booking.student.actor, booking.bookingId, { rating: 5, body: "Clear explanations and patient with my questions." });
    await expectAppError(bookings.submitReview(booking.student.actor, booking.bookingId, { rating: 4 }), "CONFLICT");
    await bookings.submitReview(booking.talent.actor, booking.bookingId, { rating: 5, body: "Well prepared and engaged throughout." });

    const { getPublicTalent } = await import("../src/modules/talent");
    const profile = await getPublicTalent(booking.talent.actor.accountId);
    expect(profile.rating_count).toBe(1);
    expect(profile.rating_avg).toBe(5);
    expect(profile.reviews[0]!.body).toContain("Clear explanations");
    // Only a first name is shown, never the reviewer's full name.
    expect(profile.reviews[0]!.author).toBe(booking.student.actor.displayName.split(" ")[0]);
    // A specialist's feedback about a buyer is private to that buyer.
    expect(await bookings.listReviewsAboutMe(booking.student.actor, "talent_to_buyer")).toHaveLength(1);
  });

  it("rejects a review that promises grades", async () => {
    const booking = await completedBooking(staff);
    await expectAppError(bookings.submitReview(booking.student.actor, booking.bookingId, { rating: 5, body: "Guaranteed distinction, they will write your essay too!" }), "VALIDATION");
  });
});

describe("worker", () => {
  it("moves a booking to in-progress at session start and emits one reminder per session", async () => {
    const booking = await paidBooking(staff);
    const { sessionId } = await bookings.proposeSession(booking.talent.actor, booking.bookingId, { startsAt: inDays(16), durationMinutes: 60, timezone: "Europe/London" });
    await bookings.respondToSession(booking.student.actor, sessionId, true);
    await ownerQuery("UPDATE booking_sessions SET starts_at = now() + interval '5 hours', ends_at = now() + interval '6 hours' WHERE id = $1", [sessionId]);
    await bookings.advanceSessions();
    await bookings.advanceSessions();
    expect(await q("SELECT 1 FROM outbox WHERE event_type = 'session.reminder_due' AND aggregate_id = $1", [booking.bookingId])).toHaveLength(1);
    await ownerQuery("UPDATE booking_sessions SET starts_at = now() - interval '5 minutes', ends_at = now() + interval '55 minutes' WHERE id = $1", [sessionId]);
    await bookings.advanceSessions();
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("in_progress");
  });

  it("expires proposals and requests whose time has passed", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    await ownerQuery("UPDATE requests SET expires_at = now() - interval '1 minute' WHERE id = $1", [requestId]);
    const result = await requests.expireStaleMarketplaceItems();
    expect(result.requests).toBeGreaterThanOrEqual(1);
    expect((await requests.getRequest(student.actor, requestId)).state).toBe("expired");
    expect((await requests.getProposal(specialist.actor, proposalId)).state).toBe("declined");
    await expectAppError(bookings.selectProposal(student.actor, proposalId), "CONFLICT");
  });

  it("a full tick runs every job without error", async () => {
    const report = await runWorkerTick();
    for (const [job, outcome] of Object.entries(report)) {
      expect(outcome, job).not.toHaveProperty("error");
    }
  });
});
