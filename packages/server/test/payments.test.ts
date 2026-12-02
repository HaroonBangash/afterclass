import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadConfig } from "../src/config";
import { signPayload } from "../src/crypto";
import { exec, q } from "../src/db";
import * as bookings from "../src/modules/bookings";
import * as fees from "../src/modules/fees";
import * as payments from "../src/modules/payments";
import * as requests from "../src/modules/requests";
import { completeSimulatedCheckout, raiseSimulatedChargeback, setSimulatedBehaviour, takeUndeliveredSimulatedEvents } from "../src/providers/simulated";
import {
  approvedProposal,
  closeAll,
  completedBooking,
  createApprovedOrg,
  createApprovedTalent,
  createLearner,
  createMember,
  createStaffTeam,
  expectAppError,
  ledgerBalance,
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

async function selected(baseMinor = 5000) {
  const student = await createMember();
  const specialist = await createApprovedTalent(staff.verifier);
  const requestId = await openRequest(student, staff.moderator);
  const proposalId = await approvedProposal(specialist, staff.moderator, requestId, baseMinor);
  const { bookingId } = await bookings.selectProposal(student.actor, proposalId);
  return { student, specialist, requestId, proposalId, bookingId };
}

async function transferOf(bookingId: string) {
  const [row] = await q<{ id: string; state: string; amount_minor: number; hold_reason: string | null; provider_ref: string | null }>(
    "SELECT id, state, amount_minor, hold_reason, provider_ref FROM transfers WHERE booking_id = $1",
    [bookingId],
  );
  return row!;
}

async function journalFor(bookingId: string) {
  return q<{ kind: string; account_code: string; debit_minor: number; credit_minor: number }>(
    `SELECT e.kind, l.account_code, l.debit_minor, l.credit_minor
       FROM journal_entries e JOIN journal_lines l ON l.entry_id = e.id WHERE e.booking_id = $1 ORDER BY e.posted_at, l.line_no`,
    [bookingId],
  );
}

describe("commission calculations (PAY-01)", () => {
  it("a £50 booking is charged £52.50, pays the specialist £40 and earns £12.50 in platform fees", async () => {
    const { student, specialist, bookingId } = await selected(5000);
    await pay(student, bookingId);
    const asBuyer = await bookings.getBooking(student.actor, bookingId);
    expect(asBuyer.state).toBe("confirmed");
    expect([asBuyer.base_minor, asBuyer.buyer_fee_minor, asBuyer.total_minor]).toEqual([5000, 250, 5250]);
    // The buyer is not shown the specialist's commission; the specialist is not shown the buyer's fee.
    expect(asBuyer.talent_net_minor).toBeNull();
    const asTalent = await bookings.getBooking(specialist.actor, bookingId);
    expect([asTalent.base_minor, asTalent.talent_fee_minor, asTalent.talent_net_minor]).toEqual([5000, 1000, 4000]);
    expect(asTalent.total_minor).toBeNull();

    expect(await journalFor(bookingId)).toEqual([
      { kind: "capture", account_code: "psp_clearing", debit_minor: 5250, credit_minor: 0 },
      { kind: "capture", account_code: "talent_payable", debit_minor: 0, credit_minor: 4000 },
      { kind: "capture", account_code: "platform_fees", debit_minor: 0, credit_minor: 1250 },
    ]);
  });

  it("commission is configurable; a new schedule prices new bookings and leaves agreed ones untouched", async () => {
    const before = await selected(10_000);
    await expectAppError(fees.createFeeSchedule(staff.moderator.actor, { talentFeeBps: 1500, buyerFeeBps: 300, appliesTo: "all", reason: "Trying to change fees without permission." }), "FORBIDDEN");
    await fees.createFeeSchedule(staff.finance.actor, { talentFeeBps: 1500, buyerFeeBps: 300, appliesTo: "all", reason: "Pilot test of a lower fee structure." });
    const after = await selected(10_000);
    const oldBooking = await bookings.getBooking(before.student.actor, before.bookingId);
    const newBooking = await bookings.getBooking(after.student.actor, after.bookingId);
    expect(oldBooking.total_minor).toBe(10_500);
    expect(newBooking.total_minor).toBe(10_300);
    expect((await bookings.getBooking(after.specialist.actor, after.bookingId)).talent_net_minor).toBe(8500);
    await fees.createFeeSchedule(staff.finance.actor, { talentFeeBps: 2000, buyerFeeBps: 500, appliesTo: "all", reason: "Restoring the proposed launch fees." });
    await expect(ownerQuery("UPDATE fee_schedules SET talent_fee_bps = 0")).rejects.toThrow(/append-only/);
  });

  it("issues a receipt that matches the amount charged", async () => {
    const { student, bookingId } = await selected(5000);
    await pay(student, bookingId);
    const invoices = await payments.listInvoices(student.actor, {});
    const receipt = invoices.find((i) => i.booking_id === bookingId)!;
    expect(receipt.kind).toBe("buyer_receipt");
    expect(receipt.total_minor).toBe(5250);
    expect(receipt.lines.map((l) => l.amount_minor)).toEqual([5000, 250]);
    expect(receipt.number).toMatch(/^R-\d{4}-\d{6}$/);
    const stranger = await createMember();
    await expectAppError(payments.getInvoice(stranger.actor, receipt.id), "NOT_FOUND");
  });
});

describe("checkout and webhooks (PAY-02)", () => {
  it("a booking is never confirmed by anything except a verified provider event", async () => {
    const { student, bookingId } = await selected();
    const checkout = await payments.startCheckout(student.actor, bookingId);
    expect(checkout.simulated).toBe(true);
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("awaiting_payment");
    // Completing checkout at the provider is not enough: the webhook has to arrive.
    await completeSimulatedCheckout(checkout.checkoutUrl.split("/").pop()!, "success");
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("awaiting_payment");
    await payments.deliverProviderWebhooks();
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("confirmed");
  });

  it("starting checkout twice reuses the same provider session instead of creating a second charge", async () => {
    const { student, bookingId } = await selected();
    const first = await payments.startCheckout(student.actor, bookingId);
    const second = await payments.startCheckout(student.actor, bookingId);
    expect(second.checkoutUrl).toBe(first.checkoutUrl);
    expect(second.attemptId).toBe(first.attemptId);
    expect(await q("SELECT 1 FROM payment_attempts WHERE booking_id = $1", [bookingId])).toHaveLength(1);
  });

  it("refuses a second charge while the provider is still confirming the first", async () => {
    const { student, bookingId } = await selected();
    const checkout = await payments.startCheckout(student.actor, bookingId);
    await completeSimulatedCheckout(checkout.checkoutUrl.split("/").pop()!, "success");
    await expectAppError(payments.startCheckout(student.actor, bookingId), "PAYMENT_PENDING");
    await payments.deliverProviderWebhooks();
    await expectAppError(payments.startCheckout(student.actor, bookingId), "CONFLICT");
  });

  it("the database allows only one live payment per booking", async () => {
    const { student, bookingId } = await selected();
    await payments.startCheckout(student.actor, bookingId);
    await expect(
      ownerQuery(
        "INSERT INTO payment_attempts (booking_id, provider, idempotency_key, amount_minor, currency, state, created_by) VALUES ($1, 'simulated', $2, 5250, 'GBP', 'pending', $3)",
        [bookingId, `dupe:${bookingId}`, student.actor.accountId],
      ),
    ).rejects.toThrow(/payment_attempts_one_live/);
  });

  it("a duplicate webhook is acknowledged but changes nothing: no double booking, no double ledger entry", async () => {
    const { student, bookingId } = await selected();
    const checkout = await payments.startCheckout(student.actor, bookingId);
    await completeSimulatedCheckout(checkout.checkoutUrl.split("/").pop()!, "success");
    const [event] = await takeUndeliveredSimulatedEvents();
    const first = await payments.processPaymentWebhook("simulated", event!.body, event!.signature);
    expect(first).toEqual({ status: "processed", outcome: "confirmed" });
    for (let i = 0; i < 3; i += 1) {
      expect(await payments.processPaymentWebhook("simulated", event!.body, event!.signature)).toEqual({ status: "duplicate" });
    }
    await exec("UPDATE afterclass_sim.provider_events SET delivered_at = now() WHERE id = $1", [event!.id]);
    expect(await q("SELECT 1 FROM journal_entries WHERE booking_id = $1", [bookingId])).toHaveLength(1);
    expect(await q("SELECT 1 FROM transfers WHERE booking_id = $1", [bookingId])).toHaveLength(1);
    expect(await q("SELECT 1 FROM invoices WHERE booking_id = $1", [bookingId])).toHaveLength(1);
  });

  it("the same event delivered concurrently is still applied exactly once", async () => {
    const { student, bookingId } = await selected();
    const checkout = await payments.startCheckout(student.actor, bookingId);
    await completeSimulatedCheckout(checkout.checkoutUrl.split("/").pop()!, "success");
    const [event] = await takeUndeliveredSimulatedEvents();
    const results = await Promise.all(Array.from({ length: 5 }, () => payments.processPaymentWebhook("simulated", event!.body, event!.signature)));
    await exec("UPDATE afterclass_sim.provider_events SET delivered_at = now() WHERE id = $1", [event!.id]);
    expect(results.filter((r) => r.status === "processed")).toHaveLength(1);
    expect(await q("SELECT 1 FROM journal_entries WHERE booking_id = $1", [bookingId])).toHaveLength(1);
  });

  it("rejects a webhook with a missing, forged or stale signature and raises a finance exception", async () => {
    const { student, bookingId } = await selected();
    const checkout = await payments.startCheckout(student.actor, bookingId);
    const sessionRef = checkout.checkoutUrl.split("/").pop()!;
    const forged = JSON.stringify({ id: "evt_forged_1", type: "checkout.paid", objectRef: sessionRef, paymentRef: "pay_forged", amountMinor: 5250, currency: "GBP", createdAt: new Date().toISOString() });
    await expectAppError(payments.processPaymentWebhook("simulated", forged, null), "FORBIDDEN");
    await expectAppError(payments.processPaymentWebhook("simulated", forged, signPayload("not-the-real-secret", forged)), "FORBIDDEN");
    const stale = signPayload(loadConfig().payments.simulatedWebhookSecret, forged, Math.floor(Date.now() / 1000) - 3600);
    await expectAppError(payments.processPaymentWebhook("simulated", forged, stale), "FORBIDDEN");
    // A valid signature over a different body does not verify either.
    const other = signPayload(loadConfig().payments.simulatedWebhookSecret, `${forged} `);
    await expectAppError(payments.processPaymentWebhook("simulated", forged, other), "FORBIDDEN");
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("awaiting_payment");
    expect((await q("SELECT 1 FROM finance_exceptions WHERE kind = 'webhook_rejected'")).length).toBeGreaterThanOrEqual(4);
    expect(await q("SELECT 1 FROM payment_events WHERE event_id = 'evt_forged_1'")).toHaveLength(0);
  });

  it("does not confirm a booking when the amount paid differs from the amount asked", async () => {
    const { student, bookingId } = await selected();
    const checkout = await payments.startCheckout(student.actor, bookingId);
    const sessionRef = checkout.checkoutUrl.split("/").pop()!;
    const body = JSON.stringify({ id: "evt_short_1", type: "checkout.paid", objectRef: sessionRef, paymentRef: "pay_short_1", amountMinor: 100, currency: "GBP", createdAt: new Date().toISOString() });
    const result = await payments.processPaymentWebhook("simulated", body, signPayload(loadConfig().payments.simulatedWebhookSecret, body));
    expect(result.outcome).toBe("exception:amount_mismatch");
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("awaiting_payment");
    expect(await q("SELECT 1 FROM journal_entries WHERE booking_id = $1", [bookingId])).toHaveLength(0);
    expect(await q("SELECT 1 FROM finance_exceptions WHERE kind = 'amount_mismatch' AND booking_id = $1", [bookingId])).toHaveLength(1);
  });

  it("a failed payment never confirms the booking, and the buyer can try again", async () => {
    const { student, bookingId } = await selected();
    await pay(student, bookingId, "failure");
    const failed = await bookings.getBooking(student.actor, bookingId);
    expect(failed.state).toBe("awaiting_payment");
    expect(failed.payment?.state).toBe("failed");
    expect(await q("SELECT 1 FROM journal_entries WHERE booking_id = $1", [bookingId])).toHaveLength(0);
    await pay(student, bookingId, "success");
    expect((await bookings.getBooking(student.actor, bookingId)).state).toBe("confirmed");
    const attempts = await q<{ state: string }>("SELECT state FROM payment_attempts WHERE booking_id = $1 ORDER BY created_at", [bookingId]);
    expect(attempts.map((a) => a.state)).toEqual(["failed", "captured"]);
  });

  it("competing proposals stay open until payment succeeds, then close", async () => {
    const student = await createMember();
    const [a, b] = await Promise.all([createApprovedTalent(staff.verifier), createApprovedTalent(staff.verifier)]);
    const requestId = await openRequest(student, staff.moderator);
    const chosen = await approvedProposal(a!, staff.moderator, requestId);
    const other = await approvedProposal(b!, staff.moderator, requestId);
    const { bookingId } = await bookings.selectProposal(student.actor, chosen);
    expect((await requests.getProposal(b!.actor, other)).state).toBe("submitted");
    await pay(student, bookingId);
    expect((await requests.getProposal(b!.actor, other)).state).toBe("declined");
  });
});

describe("ledger integrity (PAY-03, NFR-05)", () => {
  it("the application role cannot edit or delete posted entries", async () => {
    const { student, bookingId } = await selected();
    await pay(student, bookingId);
    await expect(exec("UPDATE journal_lines SET debit_minor = 1 WHERE entry_id IN (SELECT id FROM journal_entries WHERE booking_id = $1)", [bookingId])).rejects.toThrow(/permission denied/);
    await expect(exec("DELETE FROM journal_entries WHERE booking_id = $1", [bookingId])).rejects.toThrow(/permission denied/);
    await expect(exec("UPDATE audit_events SET action = 'tampered' WHERE id = 1")).rejects.toThrow(/permission denied/);
    // Even the owner is stopped by the trigger.
    await expect(ownerQuery("UPDATE journal_lines SET debit_minor = 1")).rejects.toThrow(/append-only/);
    await expect(ownerQuery("DELETE FROM audit_events")).rejects.toThrow(/append-only/);
  });

  it("the database refuses an unbalanced journal entry at commit", async () => {
    await expect(
      (async () => {
        const client = await (await import("../src/db")).getPool().connect();
        try {
          await client.query("BEGIN");
          const entry = await client.query("INSERT INTO journal_entries (external_key, currency, kind) VALUES ($1, 'GBP', 'adjustment') RETURNING id", [`unbalanced:${Date.now()}`]);
          await client.query("INSERT INTO journal_lines (entry_id, line_no, account_code, debit_minor) VALUES ($1, 1, 'psp_clearing', 500)", [entry.rows[0].id]);
          await client.query("INSERT INTO journal_lines (entry_id, line_no, account_code, credit_minor) VALUES ($1, 2, 'platform_fees', 400)", [entry.rows[0].id]);
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK").catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
      })(),
    ).rejects.toThrow(/does not balance/);
  });

  it("posting is idempotent on the provider operation key", async () => {
    const key = `test-key:${Date.now()}`;
    const entry = { externalKey: key, bookingId: null, kind: "adjustment" as const, currency: "GBP", memo: "test", lines: [{ account: "psp_clearing" as const, debit: 100 }, { account: "platform_fees" as const, credit: 100 }] };
    expect(await payments.postJournal(entry)).toBe(true);
    expect(await payments.postJournal(entry)).toBe(false);
    // Reverse it so later balance assertions are unaffected.
    await payments.postJournal({ ...entry, externalKey: `${key}:reversal`, lines: [{ account: "platform_fees", debit: 100 }, { account: "psp_clearing", credit: 100 }] });
  });

  it("total debits always equal total credits", async () => {
    const summary = await payments.getLedgerSummary(staff.finance.actor);
    expect(summary.balanced).toBe(true);
    expect(summary.entries).toBeGreaterThan(0);
  });
});

describe("payouts (PAY-04)", () => {
  it("nothing is payable until the buyer confirms completion; then finance releases and the provider pays", async () => {
    const booking = await paidBooking(staff);
    let transfer = await transferOf(booking.bookingId);
    expect(transfer).toMatchObject({ state: "not_eligible", amount_minor: 4000 });
    await expectAppError(payments.releaseTransfer(staff.finance.actor, transfer.id), "CONFLICT");

    await scheduleAndStart(booking.student, booking.talent, booking.bookingId);
    await bookings.markDelivered(booking.talent.actor, booking.bookingId, { summary: "Covered regression output, assumptions and interpretation with a practice dataset.", attended: true });
    expect((await transferOf(booking.bookingId)).state).toBe("not_eligible");
    await bookings.confirmCompletion(booking.student.actor, booking.bookingId);
    transfer = await transferOf(booking.bookingId);
    expect(transfer.state).toBe("eligible");

    await payments.releaseTransfer(staff.finance.actor, transfer.id);
    transfer = await transferOf(booking.bookingId);
    expect(transfer.state).toBe("paid");
    expect(transfer.provider_ref).toMatch(/^tr_sim_/);
    const earnings = await payments.listEarnings(booking.talent.actor);
    expect(earnings.items[0]).toMatchObject({ gross_minor: 5000, commission_minor: 1000, net_minor: 4000, state: "paid" });
    expect(earnings.summary.paidMinor).toBe(4000);
    // Clearing now holds only the platform's fees for this booking.
    const lines = await journalFor(booking.bookingId);
    const clearing = lines.filter((l) => l.account_code === "psp_clearing").reduce((sum, l) => sum + l.debit_minor - l.credit_minor, 0);
    expect(clearing).toBe(1250);
    await expectAppError(payments.releaseTransfer(staff.finance.actor, transfer.id), "CONFLICT");
  });

  it("only finance can release a payout", async () => {
    const booking = await completedBooking(staff);
    const transfer = await transferOf(booking.bookingId);
    for (const other of [staff.moderator, staff.support, staff.verifier]) {
      await expectAppError(payments.releaseTransfer(other.actor, transfer.id), "FORBIDDEN");
    }
    await expectAppError(payments.releaseTransfer(booking.talent.actor, transfer.id), "NOT_FOUND");
    expect((await transferOf(booking.bookingId)).state).toBe("eligible");
  });

  it("the database blocks a payout on an unfinished booking even if the service checks were bypassed", async () => {
    const booking = await paidBooking(staff);
    const transfer = await transferOf(booking.bookingId);
    await ownerQuery("UPDATE transfers SET state = 'eligible' WHERE id = $1", [transfer.id]);
    await expect(ownerQuery("UPDATE transfers SET state = 'pending' WHERE id = $1", [transfer.id])).rejects.toThrow(/payout blocked: booking is confirmed/);
  });

  it("holds earnings for a specialist who has not set up payouts, and frees them when they do", async () => {
    const specialist = await createApprovedTalent(staff.verifier, { payoutReady: false });
    const booking = await completedBooking(staff, { talent: specialist });
    let transfer = await transferOf(booking.bookingId);
    expect(transfer.state).toBe("held");
    expect(transfer.hold_reason).toContain("Payout details");
    await payments.completePayoutOnboarding(specialist.actor);
    transfer = await transferOf(booking.bookingId);
    expect(transfer.state).toBe("eligible");
  });

  it("a failed payout is visible, raises a finance exception and can be retried without paying twice", async () => {
    const booking = await completedBooking(staff);
    let transfer = await transferOf(booking.bookingId);
    setSimulatedBehaviour({ nextTransfer: "fail" });
    await payments.releaseTransfer(staff.finance.actor, transfer.id);
    transfer = await transferOf(booking.bookingId);
    expect(transfer.state).toBe("failed");
    expect((await payments.listEarnings(booking.talent.actor)).items[0]!.failure_reason).toContain("Simulated payout failure");
    expect(await q("SELECT 1 FROM finance_exceptions WHERE kind = 'payout_failed' AND booking_id = $1", [booking.bookingId])).toHaveLength(1);
    expect((await journalFor(booking.bookingId)).filter((l) => l.kind === "transfer")).toHaveLength(0);

    await payments.retryFailedTransfer(staff.finance.actor, transfer.id, "Destination account corrected by the specialist.");
    await payments.releaseTransfer(staff.finance.actor, transfer.id);
    expect((await transferOf(booking.bookingId)).state).toBe("paid");
    expect((await journalFor(booking.bookingId)).filter((l) => l.kind === "transfer" && l.account_code === "talent_payable")).toHaveLength(1);
  });
});

describe("disputes and refunds (PAY-06, BOOK-04)", () => {
  it("opening a dispute freezes the booking and blocks the payout until finance decides", async () => {
    const booking = await completedBooking(staff);
    const transfer = await transferOf(booking.bookingId);
    const { caseId } = await bookings.openDispute(booking.student.actor, booking.bookingId, {
      category: "quality",
      detail: "The session ended after twenty minutes and did not cover the agreed topics.",
    });
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("disputed");
    expect((await transferOf(booking.bookingId)).state).toBe("held");
    await expectAppError(payments.releaseTransfer(staff.finance.actor, transfer.id), "CONFLICT");
    // Even forcing the state back to eligible, the database refuses release while the case is open.
    await ownerQuery("UPDATE transfers SET state = 'eligible' WHERE id = $1", [transfer.id]);
    await expect(ownerQuery("UPDATE transfers SET state = 'pending' WHERE id = $1", [transfer.id])).rejects.toThrow(/payout blocked/);
    await expectAppError(payments.releaseTransfer(staff.finance.actor, transfer.id), "CONFLICT");
    await ownerQuery("UPDATE transfers SET state = 'held' WHERE id = $1", [transfer.id]);
    await expectAppError(bookings.openDispute(booking.student.actor, booking.bookingId, { category: "quality", detail: "Raising the same problem a second time for this booking." }), "CONFLICT");

    // Moderators and support cannot make the financial decision; the buyer cannot decide their own case.
    for (const other of [staff.moderator, staff.support, staff.verifier]) {
      await expectAppError(payments.resolveCase(other.actor, caseId, { outcome: "full_refund", reason: "Attempting a refund without permission." }), "FORBIDDEN");
    }
    await payments.resolveCase(staff.finance.actor, caseId, { outcome: "release_to_talent", reason: "Session recording and summary show the agreed topics were covered." });
    expect((await bookings.getBooking(booking.student.actor, booking.bookingId)).state).toBe("completed");
    expect((await transferOf(booking.bookingId)).state).toBe("eligible");
    await payments.releaseTransfer(staff.finance.actor, transfer.id);
    expect((await transferOf(booking.bookingId)).state).toBe("paid");
  });

  it("a full refund returns every penny, cancels the payout and leaves the ledger at zero for that booking", async () => {
    const booking = await paidBooking(staff);
    const { caseId } = await bookings.openDispute(booking.student.actor, booking.bookingId, {
      category: "not_delivered",
      detail: "The specialist has not responded to any scheduling message for a week.",
    });
    await payments.resolveCase(staff.finance.actor, caseId, { outcome: "full_refund", reason: "No session took place; refund under the non-delivery policy." });
    const view = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(view.state).toBe("cancelled");
    expect(view.payment).toMatchObject({ state: "refunded", amount_minor: 5250, refunded_minor: 5250 });
    expect(await transferOf(booking.bookingId)).toMatchObject({ state: "cancelled", amount_minor: 0 });
    const lines = await journalFor(booking.bookingId);
    for (const account of ["psp_clearing", "talent_payable", "platform_fees"]) {
      const net = lines.filter((l) => l.account_code === account).reduce((sum, l) => sum + l.debit_minor - l.credit_minor, 0);
      expect(net).toBe(0);
    }
    const creditNote = (await payments.listInvoices(booking.student.actor, {})).find((i) => i.booking_id === booking.bookingId && i.kind === "credit_note");
    expect(creditNote?.total_minor).toBe(-5250);
    await expectAppError(payments.resolveCase(staff.finance.actor, caseId, { outcome: "full_refund", reason: "Trying to refund the same case twice." }), "CONFLICT");
    expect(await q("SELECT 1 FROM refunds WHERE case_id = $1", [caseId])).toHaveLength(1);
  });

  it("a partial refund splits fairly, reduces the payout and still pays the specialist the remainder", async () => {
    const booking = await completedBooking(staff);
    const { caseId } = await bookings.openDispute(booking.student.actor, booking.bookingId, {
      category: "scope",
      detail: "Only half of the agreed session length was delivered before the specialist had to leave.",
    });
    await expectAppError(payments.resolveCase(staff.finance.actor, caseId, { outcome: "partial_refund", refundMinor: 5250, reason: "Entering the full amount as a partial refund." }), "VALIDATION");
    await payments.resolveCase(staff.finance.actor, caseId, { outcome: "partial_refund", refundMinor: 2625, reason: "Half the session was delivered; refunding half under the partial-delivery policy." });
    const view = await bookings.getBooking(booking.student.actor, booking.bookingId);
    expect(view.state).toBe("completed");
    expect(view.payment).toMatchObject({ state: "partially_refunded", refunded_minor: 2625 });
    const [refund] = await q<{ from_talent_minor: number; from_platform_minor: number; state: string }>("SELECT from_talent_minor, from_platform_minor, state FROM refunds WHERE case_id = $1", [caseId]);
    expect(refund).toEqual({ from_talent_minor: 2000, from_platform_minor: 625, state: "succeeded" });
    const transfer = await transferOf(booking.bookingId);
    expect(transfer).toMatchObject({ state: "eligible", amount_minor: 2000 });
    await payments.releaseTransfer(staff.finance.actor, transfer.id);
    const lines = await journalFor(booking.bookingId);
    const net = (account: string) => lines.filter((l) => l.account_code === account).reduce((sum, l) => sum + l.credit_minor - l.debit_minor, 0);
    expect(net("talent_payable")).toBe(0);
    expect(net("platform_fees")).toBe(625);
    expect(-net("psp_clearing")).toBe(625);
  });

  it("a refund after the specialist was paid posts a recovery receivable and alerts finance", async () => {
    const booking = await completedBooking(staff);
    const transfer = await transferOf(booking.bookingId);
    await payments.releaseTransfer(staff.finance.actor, transfer.id);
    const { caseId } = await bookings.openDispute(booking.student.actor, booking.bookingId, {
      category: "integrity",
      detail: "The specialist offered to complete my coursework for an extra fee, which I reported and declined.",
    });
    await payments.resolveCase(staff.finance.actor, caseId, { outcome: "full_refund", reason: "Integrity breach upheld; buyer refunded in full." });
    expect((await transferOf(booking.bookingId)).state).toBe("paid");
    const lines = await journalFor(booking.bookingId);
    expect(lines.find((l) => l.kind === "refund" && l.account_code === "talent_recovery")?.debit_minor).toBe(4000);
    expect(await q("SELECT 1 FROM finance_exceptions WHERE kind = 'recovery_required' AND booking_id = $1", [booking.bookingId])).toHaveLength(1);
  });

  it("a failed refund is surfaced to finance and the payment is not marked refunded", async () => {
    const booking = await paidBooking(staff);
    const { caseId } = await bookings.openDispute(booking.student.actor, booking.bookingId, { category: "other", detail: "I booked this by mistake and would like to cancel the whole thing please." });
    setSimulatedBehaviour({ nextRefund: "fail" });
    await payments.resolveCase(staff.finance.actor, caseId, { outcome: "full_refund", reason: "Refund approved; provider call expected to fail in this test." });
    const [attempt] = await q<{ state: string; refunded_minor: number }>("SELECT state, refunded_minor FROM payment_attempts WHERE booking_id = $1", [booking.bookingId]);
    expect(attempt).toEqual({ state: "captured", refunded_minor: 0 });
    expect(await q("SELECT 1 FROM finance_exceptions WHERE kind = 'refund_failed' AND booking_id = $1", [booking.bookingId])).toHaveLength(1);
    expect((await journalFor(booking.bookingId)).filter((l) => l.kind === "refund")).toHaveLength(0);
  });

  it("a chargeback is recorded, holds the payout and opens a case", async () => {
    const booking = await completedBooking(staff);
    const [attempt] = await q<{ provider_payment_ref: string }>("SELECT provider_payment_ref FROM payment_attempts WHERE booking_id = $1", [booking.bookingId]);
    await raiseSimulatedChargeback(attempt!.provider_payment_ref, "Cardholder dispute: transaction not recognised");
    await payments.deliverProviderWebhooks();
    const [state] = await q<{ state: string }>("SELECT state FROM payment_attempts WHERE booking_id = $1", [booking.bookingId]);
    expect(state!.state).toBe("chargeback");
    expect((await transferOf(booking.bookingId)).state).toBe("held");
    expect(await q("SELECT 1 FROM financial_cases WHERE booking_id = $1 AND kind = 'chargeback' AND state = 'open'", [booking.bookingId])).toHaveLength(1);
    await expectAppError(payments.releaseTransfer(staff.finance.actor, (await transferOf(booking.bookingId)).id), "CONFLICT");
  });
});

describe("partner payments (PAR-05)", () => {
  it("the organisation pays the platform amount and receives an organisation invoice; another organisation cannot pay or see it", async () => {
    const { owner, orgId } = await createApprovedOrg(staff.verifier, { name: "Northfield Tutors" });
    const rival = await createApprovedOrg(staff.verifier, { name: "Rival Academy" });
    const learner = await createLearner(owner, orgId);
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(owner, staff.moderator, { orgId, learnerRefId: learner.id, budgetMinor: 7000 });
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId, 7000);
    const { bookingId } = await bookings.selectProposal(owner.actor, proposalId);

    await expectAppError(payments.startCheckout(rival.owner.actor, bookingId), "NOT_FOUND");
    await expectAppError(bookings.getBooking(rival.owner.actor, bookingId), "NOT_FOUND");
    await pay(owner, bookingId);

    const invoices = await payments.listInvoices(owner.actor, { orgId });
    expect(invoices).toHaveLength(1);
    // Blueprint example: £70 base → organisation pays £73.50, specialist receives £56, platform £17.50.
    expect(invoices[0]).toMatchObject({ kind: "org_invoice", total_minor: 7350 });
    expect(invoices[0]!.billed_to.name).toBe("Northfield Tutors");
    expect((await bookings.getBooking(specialist.actor, bookingId)).talent_net_minor).toBe(5600);
    await expectAppError(payments.listInvoices(rival.owner.actor, { orgId }), "NOT_FOUND");
    await expectAppError(payments.getInvoice(rival.owner.actor, invoices[0]!.id), "NOT_FOUND");
    expect(await payments.listInvoices(rival.owner.actor, { orgId: rival.orgId })).toHaveLength(0);
  });
});

describe("reconciliation (PAY-03, PAY-07)", () => {
  it("platform records and the ledger agree with the provider's books after everything above", async () => {
    await payments.deliverProviderWebhooks();
    const report = await payments.runReconciliation(staff.finance.actor);
    expect(report.mismatches).toEqual([]);
    expect(report.ledgerClearingMinor).toBe(report.providerBalanceMinor);
    expect(report.ledgerClearingMinor).toBe(await ledgerBalance("psp_clearing"));
    expect(report.checkedPayments).toBeGreaterThan(5);
    await expectAppError(payments.runReconciliation(staff.moderator.actor), "FORBIDDEN");
  });

  it("detects money the provider reports that the platform has no record of, and flags it without changing anything", async () => {
    await ownerQuery("INSERT INTO afterclass_sim.provider_objects (ref, kind, status, amount_minor, currency) VALUES ('pay_sim_orphan_1', 'payment', 'paid', 999, 'GBP')");
    const report = await payments.runReconciliation(staff.finance.actor);
    expect(report.mismatches.some((m) => m.kind === "payment" && m.reference === "pay_sim_orphan_1")).toBe(true);
    expect(report.mismatches.some((m) => m.kind === "balance")).toBe(true);
    expect((await q("SELECT 1 FROM finance_exceptions WHERE kind = 'reconciliation_mismatch' AND state = 'open'")).length).toBeGreaterThanOrEqual(2);
    await ownerQuery("DELETE FROM afterclass_sim.provider_objects WHERE ref = 'pay_sim_orphan_1'");
    expect((await payments.runReconciliation(staff.finance.actor)).mismatches).toEqual([]);
  });
});
