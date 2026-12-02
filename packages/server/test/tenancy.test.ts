import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { q } from "../src/db";
import * as bookings from "../src/modules/bookings";
import * as files from "../src/modules/files";
import * as messaging from "../src/modules/messaging";
import * as moderation from "../src/modules/moderation";
import * as organisations from "../src/modules/organisations";
import * as payments from "../src/modules/payments";
import * as requests from "../src/modules/requests";
import * as support from "../src/modules/support";
import * as community from "../src/modules/community";
import {
  REQUEST_INPUT,
  addOrgMember,
  approvedProposal,
  closeAll,
  createApprovedOrg,
  createApprovedTalent,
  createLearner,
  createMember,
  createStaffTeam,
  expectAppError,
  openRequest,
  ownerQuery,
  pay,
  refresh,
  resetDatabase,
  type Session,
  type Staff,
} from "./helpers";

let staff: Staff;
let alpha: { owner: Session; orgId: string };
let beta: { owner: Session; orgId: string };
let alphaCoordinator: Session;
let specialist: Session;
let alphaLearnerId: string;
let alphaRequestId: string;
let alphaProposalId: string;
let alphaBookingId: string;
let alphaConversationId: string;

beforeAll(async () => {
  await resetDatabase();
  staff = await createStaffTeam();
  alpha = await createApprovedOrg(staff.verifier, { name: "Alpha Tutoring" });
  beta = await createApprovedOrg(staff.verifier, { name: "Beta Learning" });
  alphaCoordinator = await addOrgMember(alpha.owner, alpha.orgId, "coordinator");
  specialist = await createApprovedTalent(staff.verifier);
  alphaLearnerId = (await createLearner(alphaCoordinator, alpha.orgId)).id;
  alphaRequestId = await openRequest(alphaCoordinator, staff.moderator, { orgId: alpha.orgId, learnerRefId: alphaLearnerId });
  alphaProposalId = await approvedProposal(specialist, staff.moderator, alphaRequestId);
  alphaBookingId = (await bookings.selectProposal(alphaCoordinator.actor, alphaProposalId)).bookingId;
  await pay(alphaCoordinator, alphaBookingId);
  alphaConversationId = (await q<{ id: string }>("SELECT id FROM conversations WHERE booking_id = $1", [alphaBookingId]))[0]!.id;
  await messaging.sendMessage(alphaCoordinator.actor, alphaConversationId, { body: "Hello, our learner is available on Tuesday evenings." });
});
afterAll(closeAll);

describe("organisation data isolation (ACL-01)", () => {
  it("one partner cannot read another partner's organisation, team, learners, requests, proposals, bookings, invoices or messages", async () => {
    const outsider = beta.owner.actor;
    const attempts: Array<[string, () => Promise<unknown>]> = [
      ["organisation", () => organisations.getOrganisation(outsider, alpha.orgId)],
      ["overview", () => organisations.getOrgOverview(outsider, alpha.orgId)],
      ["spending", () => organisations.getOrgSpending(outsider, alpha.orgId)],
      ["team", () => organisations.listTeam(outsider, alpha.orgId)],
      ["learner list", () => organisations.listLearnerRefs(outsider, alpha.orgId)],
      ["preferred talent", () => organisations.listPreferredTalentIds(outsider, alpha.orgId)],
      ["request list", () => requests.listMyRequests(outsider, { orgId: alpha.orgId })],
      ["request", () => requests.getRequest(outsider, alphaRequestId)],
      ["proposal list", () => requests.listProposalsForRequest(outsider, alphaRequestId)],
      ["proposal", () => requests.getProposal(outsider, alphaProposalId)],
      ["booking list", () => bookings.listBookings(outsider, { as: "partner", orgId: alpha.orgId })],
      ["booking", () => bookings.getBooking(outsider, alphaBookingId)],
      ["payments", () => payments.listPaymentHistory(outsider, { orgId: alpha.orgId })],
      ["invoices", () => payments.listInvoices(outsider, { orgId: alpha.orgId })],
      ["conversation list", () => messaging.listConversations(outsider, { orgId: alpha.orgId })],
      ["conversation", () => messaging.getConversation(outsider, alphaConversationId)],
      ["tickets", () => support.listMyTickets(outsider, { orgId: alpha.orgId })],
    ];
    for (const [label, attempt] of attempts) {
      // NOT_FOUND, not FORBIDDEN: the other tenant's records are indistinguishable from records that do not exist.
      await expectAppError(attempt(), "NOT_FOUND").catch((error) => {
        throw new Error(`${label}: ${(error as Error).message}`);
      });
    }
  });

  it("one partner cannot change anything belonging to another", async () => {
    const outsider = beta.owner.actor;
    const attempts: Array<[string, () => Promise<unknown>]> = [
      ["invite", () => organisations.inviteMember(outsider, alpha.orgId, { email: "intruder@example.test", role: "coordinator" })],
      ["revoke member", () => organisations.revokeMember(outsider, alpha.orgId, alphaCoordinator.actor.accountId)],
      ["create learner", () => createLearner(beta.owner, alpha.orgId)],
      ["revoke learner", () => organisations.revokeLearnerRef(outsider, alpha.orgId, alphaLearnerId, "Not mine to revoke.")],
      ["settings", () => organisations.updateOrganisationSettings(outsider, alpha.orgId, { billingEmail: "steal@example.test" })],
      ["cancel request", () => requests.cancelRequest(outsider, alphaRequestId, "Cancelling a competitor's request.")],
      ["select proposal", () => bookings.selectProposal(outsider, alphaProposalId)],
      ["checkout", () => payments.startCheckout(outsider, alphaBookingId)],
      ["cancel booking", () => bookings.cancelBooking(outsider, alphaBookingId, "Cancelling a competitor's booking.")],
      ["dispute", () => bookings.openDispute(outsider, alphaBookingId, { category: "other", detail: "Raising a dispute on a booking that is not mine at all." })],
      ["message", () => messaging.sendMessage(outsider, alphaConversationId, { body: "Reading your mail." })],
      ["post request for their org", () => requests.createRequest(outsider, { ...REQUEST_INPUT, orgId: alpha.orgId, learnerRefId: alphaLearnerId }, { submit: true })],
    ];
    for (const [label, attempt] of attempts) {
      await expectAppError(attempt(), "NOT_FOUND").catch((error) => {
        throw new Error(`${label}: ${(error as Error).message}`);
      });
    }
  });

  it("cannot attach another organisation's learner to its own request (application check and composite foreign key)", async () => {
    await expectAppError(requests.createRequest(beta.owner.actor, { ...REQUEST_INPUT, orgId: beta.orgId, learnerRefId: alphaLearnerId }, { submit: true }), "VALIDATION");
    await expect(
      ownerQuery(
        `INSERT INTO requests (buyer_id, org_id, learner_ref_id, subject_id, title, learning_goal, level, institutional_rules, preferred_times, timezone, budget_minor)
         SELECT $1, $2, $3, id, 'x', 'y', 'undergraduate', 'r', 't', 'UTC', 5000 FROM subjects LIMIT 1`,
        [beta.owner.actor.accountId, beta.orgId, alphaLearnerId],
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("a new organisation's workspace shows only its own (empty) figures", async () => {
    const overview = await organisations.getOrgOverview(beta.owner.actor, beta.orgId);
    expect(overview).toEqual({ activeBookings: 0, openRequests: 0, proposalsToReview: 0, completedBookings: 0, spendMinor: 0, learnerRefs: 0, teamSize: 1 });
    const mine = await organisations.getOrgOverview(alpha.owner.actor, alpha.orgId);
    expect(mine.activeBookings).toBe(1);
    expect(mine.spendMinor).toBe(5250);
  });

  it("the specialist sees the partner's request without the organisation's identity or the learner reference", async () => {
    const view = await bookings.getBooking(specialist.actor, alphaBookingId);
    expect(view.org_id).toBeNull();
    expect(view.buyer_label).toBe("Alpha Tutoring");
    expect(view.learner_pseudonym).toBe("AC-L001");
    expect(JSON.stringify(view)).not.toContain("Service agreement SA-1042");
    expect(JSON.stringify(view)).not.toContain(alphaCoordinator.email);
  });
});

describe("team roles and invitations (PAR-02)", () => {
  it("a coordinator can procure but cannot manage the team or billing settings", async () => {
    await expectAppError(organisations.inviteMember(alphaCoordinator.actor, alpha.orgId, { email: "new@example.test", role: "viewer" }), "FORBIDDEN");
    await expectAppError(organisations.listTeam(alphaCoordinator.actor, alpha.orgId), "FORBIDDEN");
    await expectAppError(organisations.updateOrganisationSettings(alphaCoordinator.actor, alpha.orgId, { billingEmail: "x@example.test" }), "FORBIDDEN");
    expect((await organisations.getOrganisation(alphaCoordinator.actor, alpha.orgId)).vat_number).toBeNull();
    expect((await organisations.getOrgOverview(alphaCoordinator.actor, alpha.orgId)).spendMinor).toBe(0);
  });

  it("a billing member sees invoices and can pay, but not learners, requests or messages", async () => {
    const billing = await addOrgMember(alpha.owner, alpha.orgId, "billing");
    expect(await payments.listInvoices(billing.actor, { orgId: alpha.orgId })).toHaveLength(1);
    await expectAppError(organisations.listLearnerRefs(billing.actor, alpha.orgId), "FORBIDDEN");
    await expectAppError(requests.listMyRequests(billing.actor, { orgId: alpha.orgId }), "FORBIDDEN");
    await expectAppError(messaging.getConversation(billing.actor, alphaConversationId), "FORBIDDEN");
  });

  it("a viewer can read operations but change nothing, and never sees the meeting link", async () => {
    const viewer = await addOrgMember(alpha.owner, alpha.orgId, "viewer");
    expect((await requests.listMyRequests(viewer.actor, { orgId: alpha.orgId })).length).toBeGreaterThan(0);
    const booking = await bookings.getBooking(viewer.actor, alphaBookingId);
    expect(booking.can).toMatchObject({ pay: false, proposeSession: false, cancel: false, dispute: false });
    expect(booking.conversation_id).toBeNull();
    await expectAppError(bookings.cancelBooking(viewer.actor, alphaBookingId, "A viewer trying to cancel."), "FORBIDDEN");
    await expectAppError(createLearner(viewer, alpha.orgId), "FORBIDDEN");
    await expectAppError(payments.listInvoices(viewer.actor, { orgId: alpha.orgId }), "FORBIDDEN");
  });

  it("an invitation is tied to its email address, works once and can be revoked", async () => {
    const invited = await createMember({ intent: "partner" });
    const wrongPerson = await createMember({ intent: "partner" });
    const { token, invitationId } = await organisations.inviteMember(alpha.owner.actor, alpha.orgId, { email: invited.email, role: "coordinator" });
    await expectAppError(organisations.acceptInvitation(wrongPerson.actor, token), "FORBIDDEN");
    await organisations.acceptInvitation(invited.actor, token);
    await expectAppError(organisations.acceptInvitation(invited.actor, token), "VALIDATION");
    expect((await refresh(invited)).actor.memberships.map((m) => m.orgId)).toContain(alpha.orgId);
    const [row] = await q<{ token_hash: string }>("SELECT token_hash FROM org_invitations WHERE id = $1", [invitationId]);
    expect(row!.token_hash).not.toBe(token);

    const second = await createMember({ intent: "partner" });
    const pending = await organisations.inviteMember(alpha.owner.actor, alpha.orgId, { email: second.email, role: "viewer" });
    await organisations.revokeInvitation(alpha.owner.actor, alpha.orgId, pending.invitationId);
    await expectAppError(organisations.acceptInvitation(second.actor, pending.token), "VALIDATION");
  });

  it("a revoked member loses access on their very next request, including to conversations", async () => {
    const leaver = await addOrgMember(alpha.owner, alpha.orgId, "coordinator");
    expect((await messaging.getConversation(leaver.actor, alphaConversationId)).messages.length).toBeGreaterThan(0);
    await organisations.revokeMember(alpha.owner.actor, alpha.orgId, leaver.actor.accountId);
    // The same session token, re-resolved exactly as the next HTTP request would.
    const after = await refresh(leaver);
    expect(after.actor.memberships).toHaveLength(0);
    await expectAppError(messaging.getConversation(after.actor, alphaConversationId), "NOT_FOUND");
    await expectAppError(bookings.getBooking(after.actor, alphaBookingId), "NOT_FOUND");
    await expectAppError(requests.listMyRequests(after.actor, { orgId: alpha.orgId }), "NOT_FOUND");
    await expectAppError(messaging.sendMessage(after.actor, alphaConversationId, { body: "Am I still here?" }), "NOT_FOUND");
  });

  it("the owner cannot be removed or demoted through team management", async () => {
    await expectAppError(organisations.revokeMember(alpha.owner.actor, alpha.orgId, alpha.owner.actor.accountId), "VALIDATION");
    const coordinator = await addOrgMember(alpha.owner, alpha.orgId, "coordinator");
    await expectAppError(organisations.revokeMember(coordinator.actor, alpha.orgId, alpha.owner.actor.accountId), "FORBIDDEN");
  });

  it("a personal talent or student role never grants organisation access", async () => {
    const student = await createMember();
    await expectAppError(organisations.getOrganisation(student.actor, alpha.orgId), "NOT_FOUND");
    await expectAppError(organisations.getOrganisation(specialist.actor, alpha.orgId), "NOT_FOUND");
  });
});

describe("messaging permissions (MSG-01)", () => {
  it("only the two sides of a conversation can read or write it", async () => {
    const stranger = await createMember();
    const otherSpecialist = await createApprovedTalent(staff.verifier);
    for (const outsider of [stranger, otherSpecialist, beta.owner]) {
      await expectAppError(messaging.getConversation(outsider.actor, alphaConversationId), "NOT_FOUND");
      await expectAppError(messaging.sendMessage(outsider.actor, alphaConversationId, { body: "Hello?" }), "NOT_FOUND");
    }
    // Staff do not read member conversations through the messaging API either.
    await expectAppError(messaging.getConversation(staff.admin.actor, alphaConversationId), "NOT_FOUND");
    const reply = await messaging.sendMessage(specialist.actor, alphaConversationId, { body: "Tuesday at 18:30 works for me." });
    expect(reply.id).toBeTruthy();
    const thread = await messaging.getConversation(alpha.owner.actor, alphaConversationId);
    expect(thread.messages.map((m) => m.body)).toEqual(["Hello, our learner is available on Tuesday evenings.", "Tuesday at 18:30 works for me."]);
    expect(thread.counterpart).toBe(specialist.actor.displayName);
  });

  it("a buyer can only open a conversation about a proposal that has passed moderation", async () => {
    const student = await createMember();
    const stranger = await createMember();
    const requestId = await openRequest(student, staff.moderator);
    const pending = await requests.submitProposal(specialist.actor, requestId, {
      learningPlan: "We will work through a practice dataset step by step, with you interpreting a second example yourself.",
      scope: "One 60-minute online tutoring session with a short recap of the concepts covered.",
      sessionCount: 1,
      sessionMinutes: 60,
      availabilityNote: "Thursday 18:30 UK time",
      baseMinor: 5000,
      expiresInDays: 7,
    });
    await expectAppError(messaging.openProposalConversation(student.actor, pending.id), "NOT_FOUND");
    await requests.decideProposal(staff.moderator.actor, pending.id, { decision: "approve", reason: "Within policy." });
    await expectAppError(messaging.openProposalConversation(stranger.actor, pending.id), "NOT_FOUND");
    const { id } = await messaging.openProposalConversation(student.actor, pending.id);
    expect((await messaging.openProposalConversation(specialist.actor, pending.id)).id).toBe(id);
    await messaging.sendMessage(student.actor, id, { body: "Could we focus on interpreting interaction terms?" });
    expect(await messaging.unreadMessageCount(specialist.actor)).toBeGreaterThanOrEqual(1);
    await messaging.getConversation(specialist.actor, id);
    const inbox = await messaging.listConversations(specialist.actor, {});
    expect(inbox.find((c) => c.id === id)?.unread).toBe(0);
  });

  it("a blocked person cannot send a message, and a flagged message reaches moderators as a single item", async () => {
    const student = await createMember();
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    const { id } = await messaging.openProposalConversation(student.actor, proposalId);
    const flagged = await messaging.sendMessage(specialist.actor, id, { body: "It is cheaper off the platform, WhatsApp me and pay me directly." });
    const cases = await moderation.listModerationCases(staff.moderator.actor, { status: "active", objectType: "message" });
    const opened = cases.find((c) => c.object_id === flagged.id);
    expect(opened?.source).toBe("screening");
    const detail = await moderation.getModerationCase(staff.moderator.actor, opened!.id);
    expect(detail.evidence.body).toContain("WhatsApp me");
    expect(detail.evidence.context).toContain("single message");

    await community.blockAccount(student.actor, specialist.actor.accountId);
    await expectAppError(messaging.sendMessage(specialist.actor, id, { body: "Are you still interested?" }), "FORBIDDEN");
    await community.unblockAccount(student.actor, specialist.actor.accountId);
  });

  it("only a participant can report a message", async () => {
    const [message] = await q<{ id: string }>("SELECT id FROM messages WHERE conversation_id = $1 LIMIT 1", [alphaConversationId]);
    await expectAppError(moderation.reportContent(beta.owner.actor, { objectType: "message", objectId: message!.id, reason: "other" }), "NOT_FOUND");
  });
});

describe("private files (MSG-02, NFR-01)", () => {
  const pdf = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.from("1 0 obj << /Type /Catalog >> endobj\n%%EOF")]);

  it("verification evidence is readable only by its owner and verification staff, through a short-lived link bound to the account", async () => {
    const applicant = await createMember({ intent: "talent" });
    const stored = await files.storeFile(applicant.actor, { name: "msc-certificate.pdf", mimeType: "application/pdf", bytes: pdf, purpose: "verification_evidence" });
    expect(stored.scanState).toBe("clean");
    const stranger = await createMember();
    await expectAppError(files.createDownloadLink(stranger.actor, stored.id), "NOT_FOUND");
    await expectAppError(files.createDownloadLink(alpha.owner.actor, stored.id), "NOT_FOUND");
    await expectAppError(files.createDownloadLink(staff.moderator.actor, stored.id), "NOT_FOUND");
    await expectAppError(files.createDownloadLink(staff.finance.actor, stored.id), "NOT_FOUND");

    const link = await files.createDownloadLink(staff.verifier.actor, stored.id);
    const url = new URL(link.url, "http://localhost");
    const exp = Number(url.searchParams.get("exp"));
    const sig = url.searchParams.get("sig")!;
    expect((await files.readFileContent(staff.verifier.actor, stored.id, exp, sig)).bytes.equals(pdf)).toBe(true);
    // The link is useless to anyone else, and useless once expired.
    await expectAppError(files.readFileContent(stranger.actor, stored.id, exp, sig), "NOT_FOUND");
    await expectAppError(files.readFileContent(staff.verifier.actor, stored.id, Math.floor(Date.now() / 1000) - 10, sig), "FORBIDDEN");
    expect(await q("SELECT 1 FROM audit_events WHERE action = 'file.evidence_accessed' AND object_id = $1", [stored.id])).toHaveLength(1);
  });

  it("rejects executables, mismatched types, scripts, macros and the anti-virus test file", async () => {
    const member = await createMember();
    const cases: Array<[string, string, Buffer]> = [
      ["tool.pdf", "application/pdf", Buffer.from("MZ\x90\x00 this is really an executable")],
      ["notes.txt", "text/plain", Buffer.from("<script>alert(1)</script>")],
      ["virus.txt", "text/plain", Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*")],
      ["macro.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("word/vbaProject.bin")])],
      ["active.pdf", "application/pdf", Buffer.from("%PDF-1.4\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>")],
      ["photo.exe", "image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47])],
      ["archive.zip", "application/zip", Buffer.from([0x50, 0x4b, 0x03, 0x04])],
    ];
    for (const [name, mimeType, bytes] of cases) {
      const stored = await files.storeFile(member.actor, { name, mimeType, bytes, purpose: "message_attachment" });
      expect(stored.scanState, name).toBe("rejected");
      await expectAppError(files.createDownloadLink(member.actor, stored.id), "NOT_FOUND");
    }
    await expectAppError(files.storeFile(member.actor, { name: "big.pdf", mimeType: "application/pdf", bytes: Buffer.alloc(files.MAX_FILE_BYTES + 1, 1), purpose: "message_attachment" }), "VALIDATION");
  });

  it("a message attachment is readable by the conversation's participants and nobody else", async () => {
    const stored = await files.storeFile(specialist.actor, { name: "practice-questions.pdf", mimeType: "application/pdf", bytes: pdf, purpose: "message_attachment" });
    await messaging.sendMessage(specialist.actor, alphaConversationId, { body: "Here are some practice questions for our session.", attachmentIds: [stored.id] });
    expect((await files.createDownloadLink(alphaCoordinator.actor, stored.id)).url).toContain("/files/");
    await expectAppError(files.createDownloadLink(beta.owner.actor, stored.id), "NOT_FOUND");
    const stranger = await createMember();
    await expectAppError(files.createDownloadLink(stranger.actor, stored.id), "NOT_FOUND");
    // Someone else's upload cannot be attached to my message.
    await expectAppError(messaging.sendMessage(alphaCoordinator.actor, alphaConversationId, { body: "Re-attaching their file.", attachmentIds: [stored.id] }), "VALIDATION");
  });
});
