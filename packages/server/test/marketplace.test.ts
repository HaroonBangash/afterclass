import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BOOKING_TRANSITIONS, PAYMENT_TRANSITIONS, PROPOSAL_TRANSITIONS, REQUEST_TRANSITIONS, TRANSFER_TRANSITIONS } from "@afterclass/core";
import { q } from "../src/db";
import * as bookings from "../src/modules/bookings";
import * as organisations from "../src/modules/organisations";
import * as requests from "../src/modules/requests";
import * as talent from "../src/modules/talent";
import * as verification from "../src/modules/verification";
import { listTransitions } from "../src/platform";
import {
  PROPOSAL_INPUT,
  REQUEST_INPUT,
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
  refresh,
  resetDatabase,
  type Staff,
} from "./helpers";

let staff: Staff;

beforeAll(async () => {
  await resetDatabase();
  staff = await createStaffTeam();
});
afterAll(closeAll);

describe("state machines", () => {
  it("the database's allowed transitions are exactly the ones defined in @afterclass/core", async () => {
    const rows = await q<{ machine: string; from_state: string; to_state: string }>("SELECT machine, from_state, to_state FROM allowed_transitions");
    const inDatabase = new Set(rows.map((r) => `${r.machine}:${r.from_state}>${r.to_state}`));
    const inCode = new Set<string>();
    const maps = { request: REQUEST_TRANSITIONS, proposal: PROPOSAL_TRANSITIONS, booking: BOOKING_TRANSITIONS, payment: PAYMENT_TRANSITIONS, transfer: TRANSFER_TRANSITIONS };
    for (const [machine, map] of Object.entries(maps)) {
      for (const [from, targets] of Object.entries(map)) for (const to of targets as string[]) inCode.add(`${machine}:${from}>${to}`);
    }
    expect([...inDatabase].sort()).toEqual([...inCode].sort());
  });

  it("the database itself rejects an illegal transition, even from a privileged connection", async () => {
    const student = await createMember();
    const { id } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: false });
    await expect(ownerQuery("UPDATE requests SET state = 'awarded' WHERE id = $1", [id])).rejects.toThrow(/illegal request transition/);
  });
});

describe("talent verification", () => {
  it("registration never verifies anyone: a new specialist is a draft and is not listed", async () => {
    const applicant = await createMember({ intent: "talent" });
    expect(applicant.actor.talentStatus).toBe("draft");
    const { items } = await talent.searchTalent({});
    expect(items.find((t) => t.account_id === applicant.actor.accountId)).toBeUndefined();
    await expectAppError(requests.listOpportunities(applicant.actor), "FORBIDDEN");
  });

  it("the database refuses to mark a specialist approved without a staff decision", async () => {
    const applicant = await createMember({ intent: "talent" });
    await expect(
      ownerQuery("UPDATE talent_profiles SET verification_status = 'approved' WHERE account_id = $1", [applicant.actor.accountId]),
    ).rejects.toThrow(/decided verification case/);
  });

  it("requires a complete profile and evidence before an application can be submitted", async () => {
    const applicant = await createMember({ intent: "talent" });
    await expectAppError(
      talent.submitTalentApplication(applicant.actor, { statement: "Please verify me, I am a qualified tutor with experience.", evidence: [{ kind: "qualification", description: "Degree certificate" }] }),
      "VALIDATION",
    );
  });

  it("approval by a verifier lists the specialist with verified skills only; other staff roles cannot approve", async () => {
    let applicant = await createMember({ intent: "talent", name: "Priya Nair" });
    await talent.saveTalentProfile(applicant.actor, {
      displayName: "Priya Nair",
      headline: "Accounting and finance tutor, ACA qualified",
      bio: "I teach financial accounting and corporate finance to undergraduate and postgraduate learners using practice questions and clear explanations.",
      qualifications: "ACA, BSc Accounting and Finance",
      teachingExperience: "Four years tutoring university students",
      languages: ["English", "Hindi"],
      hourlyRateMinor: 5000,
      timezone: "Europe/London",
      skills: ["accounting", "finance", "excel"],
    });
    const { caseId } = await talent.submitTalentApplication(applicant.actor, {
      statement: "I would like to offer tutoring in accounting and finance for university learners.",
      evidence: [{ kind: "qualification", description: "ICAEW membership, checkable on the public register", referenceUrl: "https://example.test/register" }],
    });
    applicant = await refresh(applicant);
    expect(applicant.actor.talentStatus).toBe("pending");
    for (const other of [staff.moderator, staff.support, staff.finance]) {
      await expectAppError(verification.decideVerification(other.actor, caseId, { decision: "approve", reason: "Looks fine to me." }), "FORBIDDEN");
    }
    await verification.decideVerification(staff.verifier.actor, caseId, {
      decision: "approve",
      reason: "ICAEW membership confirmed; Excel not evidenced.",
      verifiedSkills: ["accounting", "finance"],
    });
    applicant = await refresh(applicant);
    expect(applicant.actor.talentStatus).toBe("approved");
    const profile = await talent.getPublicTalent(applicant.actor.accountId);
    expect(profile.skills).toEqual(["Accounting", "Finance"]);
    // The unverified skill is neither shown nor matched.
    expect((await talent.searchTalent({ subjectSlug: "excel" })).items.find((t) => t.account_id === applicant.actor.accountId)).toBeUndefined();
    const audit = await q("SELECT 1 FROM audit_events WHERE action = 'verification.approve' AND object_id = $1 AND actor_id = $2 AND reason IS NOT NULL", [caseId, staff.verifier.actor.accountId]);
    expect(audit).toHaveLength(1);
  });

  it("a rejected applicant is told why, stays unlisted and can re-apply", async () => {
    let applicant = await createMember({ intent: "talent" });
    await talent.saveTalentProfile(applicant.actor, {
      displayName: "Sam Hopeful",
      headline: "Python tutor for beginners and beyond",
      bio: "I have been programming for several years and would like to help beginners learn Python through practical exercises and patient explanation.",
      qualifications: "Self-taught developer",
      teachingExperience: "Informal mentoring",
      languages: ["English"],
      hourlyRateMinor: 3000,
      timezone: "Europe/London",
      skills: ["python"],
    });
    const { caseId } = await talent.submitTalentApplication(applicant.actor, {
      statement: "I want to tutor Python and have helped friends learn to code informally.",
      evidence: [{ kind: "other", description: "Personal statement only" }],
    });
    await verification.decideVerification(staff.verifier.actor, caseId, { decision: "reject", reason: "No verifiable evidence of subject expertise was supplied." });
    applicant = await refresh(applicant);
    expect(applicant.actor.talentStatus).toBe("rejected");
    const profile = await talent.getMyTalentProfile(applicant.actor);
    expect(profile!.latestCase!.decision_reason).toContain("verifiable evidence");
    await expectAppError(talent.getPublicTalent(applicant.actor.accountId), "NOT_FOUND");
    const again = await talent.submitTalentApplication(applicant.actor, {
      statement: "I now attach a certificate for the course I completed, issued by the provider.",
      evidence: [{ kind: "qualification", description: "Course certificate", referenceUrl: "https://example.test/cert/123" }],
    });
    expect(again.caseId).not.toBe(caseId);
  });
});

describe("partner organisation verification (AUTH-06)", () => {
  it("an unapproved organisation cannot add learners, post requests or reach other tenants", async () => {
    let owner = await createMember({ intent: "partner" });
    const { orgId, caseId } = await organisations.applyAsOrganisation(owner.actor, {
      legalName: "Brightpath Tutors Ltd",
      country: "GB",
      orgType: "tutoring_agency",
      serviceDescription: "One-to-one tutoring for adult university learners in quantitative subjects, delivered by qualified tutors.",
      learnerAuthorisationProcess: "Learners sign our service agreement before any session is arranged.",
      representativeRole: "Founder",
      billingEmail: "accounts@brightpath.example.test",
      authorityConfirmed: true,
      integrityConfirmed: true,
    });
    owner = await refresh(owner);
    expect(owner.actor.memberships[0]!.orgStatus).toBe("pending");
    await expectAppError(createLearner(owner, orgId), "FORBIDDEN");
    await expect(ownerQuery("UPDATE organisations SET status = 'approved' WHERE id = $1", [orgId])).rejects.toThrow(/decided verification case/);

    await verification.decideVerification(staff.verifier.actor, caseId, { decision: "reject", reason: "The public site advertises essay-writing services, which AfterClass does not support." });
    owner = await refresh(owner);
    expect(owner.actor.memberships[0]!.orgStatus).toBe("rejected");
    const org = await organisations.getOrganisation(owner.actor, orgId);
    expect(org.status_reason).toContain("essay-writing");
    await expectAppError(createLearner(owner, orgId), "FORBIDDEN");
  });

  it("an approved organisation can record learner authority and post a request for that learner", async () => {
    const { owner, orgId } = await createApprovedOrg(staff.verifier);
    const learner = await createLearner(owner, orgId);
    expect(learner.pseudonym).toBe("AC-L001");
    const { id } = await requests.createRequest(owner.actor, { ...REQUEST_INPUT, orgId, learnerRefId: learner.id }, { submit: true });
    const request = await requests.getRequest(owner.actor, id);
    expect(request.buyer_type).toBe("partner");
    expect(request.learner_pseudonym).toBe("AC-L001");
  });

  it("blocks a partner request when learner authority is missing or withdrawn (PAR-03)", async () => {
    const { owner, orgId } = await createApprovedOrg(staff.verifier);
    await expectAppError(requests.createRequest(owner.actor, { ...REQUEST_INPUT, orgId }, { submit: true }), "VALIDATION");
    const learner = await createLearner(owner, orgId);
    await organisations.revokeLearnerRef(owner.actor, orgId, learner.id, "Learner withdrew consent.");
    await expectAppError(requests.createRequest(owner.actor, { ...REQUEST_INPUT, orgId, learnerRefId: learner.id }, { submit: true }), "POLICY_REVIEW");
  });
});

describe("request moderation (MKT-02, MKT-03)", () => {
  it("a submitted request is invisible to specialists until a moderator approves it", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const { id } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
    expect((await requests.listOpportunities(specialist.actor)).find((o) => o.id === id)).toBeUndefined();
    await expectAppError(requests.getOpportunity(specialist.actor, id), "NOT_FOUND");
    await expectAppError(requests.submitProposal(specialist.actor, id, PROPOSAL_INPUT), "NOT_FOUND");

    await requests.decideRequest(staff.moderator.actor, id, { decision: "approve", reason: "Eligible tutoring request." });
    const opportunity = (await requests.listOpportunities(specialist.actor)).find((o) => o.id === id);
    expect(opportunity).toBeDefined();
    // Redacted: nothing identifies the buyer.
    expect(Object.keys(opportunity!)).not.toContain("buyer_id");
    expect(JSON.stringify(opportunity)).not.toContain(student.actor.displayName);
    expect(JSON.stringify(opportunity)).not.toContain(student.email);
  });

  it("only moderators can decide requests, and never their own", async () => {
    const student = await createMember();
    const { id } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
    for (const other of [staff.finance, staff.support, staff.verifier]) {
      await expectAppError(requests.decideRequest(other.actor, id, { decision: "approve", reason: "Approving this." }), "FORBIDDEN");
    }
    await expectAppError(requests.decideRequest(student.actor, id, { decision: "approve", reason: "Approving my own request." }), "NOT_FOUND");
  });

  it("flags prohibited requests for the moderator, and a rejected request can never receive bids", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const cases = [
      "I need someone to write my dissertation chapter on regression and send it back ready to submit.",
      "Please help me during my online exam on Tuesday morning; I will send the questions as they appear.",
      "You would need to log in as me on the university portal and complete the weekly assessed quiz.",
      "I need you to make up the survey responses and results for my research project dataset.",
    ];
    for (const learningGoal of cases) {
      const { id } = await requests.createRequest(student.actor, { ...REQUEST_INPUT, learningGoal }, { submit: true });
      const review = await requests.getRequestForReview(staff.moderator.actor, id);
      expect(review.screening?.verdict).toBe("likely_prohibited");
      await requests.decideRequest(staff.moderator.actor, id, { decision: "reject", reason: "This asks for assessed work to be completed, which AfterClass does not support." });
      expect((await requests.getRequest(student.actor, id)).state).toBe("rejected");
      await expectAppError(requests.submitProposal(specialist.actor, id, PROPOSAL_INPUT), "NOT_FOUND");
    }
  });

  it("applies the same review to a partner's request: an intermediary cannot launder a prohibited one", async () => {
    const { owner, orgId } = await createApprovedOrg(staff.verifier);
    const learner = await createLearner(owner, orgId);
    const { id, state } = await requests.createRequest(
      owner.actor,
      { ...REQUEST_INPUT, orgId, learnerRefId: learner.id, learningGoal: "Our client needs someone to complete my assignment on finance and return it for submission." },
      { submit: true },
    );
    expect(state).toBe("submitted");
    const review = await requests.getRequestForReview(staff.moderator.actor, id);
    expect(review.screening?.verdict).toBe("likely_prohibited");
    expect(review.buyer_type).toBe("partner");
    await requests.decideRequest(staff.moderator.actor, id, { decision: "reject", reason: "Assessed-work completion is prohibited for partners exactly as for students." });
    expect((await requests.getRequest(owner.actor, id)).state).toBe("rejected");
  });

  it("clarification returns the request to the buyer; editing it sends it back to review", async () => {
    const student = await createMember();
    const { id } = await requests.createRequest(student.actor, REQUEST_INPUT, { submit: true });
    await requests.decideRequest(staff.moderator.actor, id, { decision: "clarify", reason: "Please confirm whether this relates to an assessed piece of work." });
    const clarified = await requests.getRequest(student.actor, id);
    expect(clarified.state).toBe("clarification");
    expect(clarified.moderation_reason).toContain("assessed piece of work");
    const updated = await requests.updateRequest(student.actor, id, { ...REQUEST_INPUT, institutionalRules: "This is for my own understanding only; it is not linked to an assessment." });
    expect(updated.state).toBe("submitted");
    expect((await requests.getRequest(student.actor, id)).revision).toBe(2);
  });

  it("records who moved a request through each state and why (FLOW-02)", async () => {
    const student = await createMember();
    const id = await openRequest(student, staff.moderator);
    const history = await listTransitions("request", id);
    expect(history.map((h) => h.to_state)).toEqual(["draft", "submitted", "open"]);
    expect(history[2]!.actor_kind).toBe("staff");
    expect(history[2]!.reason).toBe("Eligible tutoring request.");
  });
});

describe("competing proposals (MKT-04, MKT-05, FLOW-01)", () => {
  it("several verified specialists can propose on one request, and the buyer compares them with fees disclosed", async () => {
    const student = await createMember();
    const [a, b, c] = await Promise.all([
      createApprovedTalent(staff.verifier, { name: "Maya Rahman" }),
      createApprovedTalent(staff.verifier, { name: "Noah Bello" }),
      createApprovedTalent(staff.verifier, { name: "Zara Malik" }),
    ]);
    const requestId = await openRequest(student, staff.moderator);
    await approvedProposal(a!, staff.moderator, requestId, 5000);
    await approvedProposal(b!, staff.moderator, requestId, 4500);
    const pending = await requests.submitProposal(c!.actor, requestId, { ...PROPOSAL_INPUT, baseMinor: 6000 });
    expect(pending.moderationState).toBe("pending");

    const comparable = await requests.listProposalsForRequest(student.actor, requestId);
    // The third proposal has not been moderated yet, so the buyer cannot see it.
    expect(comparable.map((p) => p.talent_name).sort()).toEqual(["Maya Rahman", "Noah Bello"]);
    expect(comparable[0]!.base_minor).toBe(4500);
    expect(comparable[0]!.fees.totalMinor).toBe(4725);
    expect(comparable[1]!.fees).toMatchObject({ baseMinor: 5000, buyerFeeMinor: 250, totalMinor: 5250 });
    expect(comparable.every((p) => p.selectable)).toBe(true);
    // One specialist cannot see a competitor's proposal.
    await expectAppError(requests.getProposal(a!.actor, comparable.find((p) => p.talent_name === "Noah Bello")!.id), "NOT_FOUND");
  });

  it("one proposal per specialist per request revision", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    await requests.submitProposal(specialist.actor, requestId, PROPOSAL_INPUT);
    await expectAppError(requests.submitProposal(specialist.actor, requestId, PROPOSAL_INPUT), "CONFLICT");
  });

  it("blocks a proposal that offers a prohibited deliverable and records the attempt", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    await expectAppError(
      requests.submitProposal(specialist.actor, requestId, {
        ...PROPOSAL_INPUT,
        learningPlan: "I will write your assignment for you and guarantee a distinction, delivered within two days of payment.",
      }),
      "POLICY_REVIEW",
    );
    const blocked = await q("SELECT 1 FROM audit_events WHERE action = 'proposal.blocked' AND actor_id = $1", [specialist.actor.accountId]);
    expect(blocked).toHaveLength(1);
    expect(await q("SELECT 1 FROM proposals WHERE request_id = $1", [requestId])).toHaveLength(0);
  });

  it("every verified expert can propose on any subject (D-044); a proposal still waits for a moderator", async () => {
    const pythonOnly = await createApprovedTalent(staff.verifier, { skills: ["python"] });
    const student = await createMember();
    const statsRequest = await openRequest(student, staff.moderator, { subjectSlug: "statistics" });
    expect((await requests.listOpportunities(pythonOnly.actor)).some((o) => o.id === statsRequest)).toBe(true);
    const proposal = await requests.submitProposal(pythonOnly.actor, statsRequest, PROPOSAL_INPUT);
    expect(proposal.id).toBeTruthy();
    const [row] = await q<{ moderation_state: string }>("SELECT moderation_state FROM proposals WHERE id = $1", [proposal.id]);
    expect(row!.moderation_state).not.toBe("approved");
  });

  it("selecting a proposal creates exactly one booking, freezes price and scope, and awards the request", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId, 5000);
    const { bookingId } = await bookings.selectProposal(student.actor, proposalId);
    const booking = await bookings.getBooking(student.actor, bookingId);
    expect(booking.state).toBe("awaiting_payment");
    expect(booking.base_minor).toBe(5000);
    expect(booking.total_minor).toBe(5250);
    expect(booking.scope.learning_plan).toBe(PROPOSAL_INPUT.learningPlan);
    expect(booking.fee_rates).toEqual({ talentFeeBps: 2000, buyerFeeBps: 500, taxBps: 0 });
    expect((await requests.getRequest(student.actor, requestId)).state).toBe("awarded");
    await expectAppError(bookings.selectProposal(student.actor, proposalId), "CONFLICT");
    // The frozen terms cannot be edited afterwards, by anyone.
    await expect(ownerQuery("UPDATE bookings SET base_minor = 100 WHERE id = $1", [bookingId])).rejects.toThrow(/immutable/);
  });

  it("only the buyer can select; a stranger cannot even see the proposal", async () => {
    const student = await createMember();
    const stranger = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    await expectAppError(bookings.selectProposal(stranger.actor, proposalId), "NOT_FOUND");
    await expectAppError(bookings.selectProposal(specialist.actor, proposalId), "NOT_FOUND");
  });

  it("cannot select an unmoderated or expired proposal", async () => {
    const student = await createMember();
    const [a, b] = await Promise.all([createApprovedTalent(staff.verifier), createApprovedTalent(staff.verifier)]);
    const requestId = await openRequest(student, staff.moderator);
    const pending = await requests.submitProposal(a!.actor, requestId, PROPOSAL_INPUT);
    await expectAppError(bookings.selectProposal(student.actor, pending.id), "CONFLICT");
    const expired = await approvedProposal(b!, staff.moderator, requestId);
    await ownerQuery("UPDATE proposals SET expires_at = now() - interval '1 minute' WHERE id = $1", [expired]);
    await expectAppError(bookings.selectProposal(student.actor, expired), "CONFLICT");
  });

  it("two simultaneous selections of different proposals produce exactly one booking", async () => {
    const student = await createMember();
    const [a, b, c] = await Promise.all([createApprovedTalent(staff.verifier), createApprovedTalent(staff.verifier), createApprovedTalent(staff.verifier)]);
    const requestId = await openRequest(student, staff.moderator);
    const proposals = [
      await approvedProposal(a!, staff.moderator, requestId, 5000),
      await approvedProposal(b!, staff.moderator, requestId, 4800),
      await approvedProposal(c!, staff.moderator, requestId, 5200),
    ];
    const results = await Promise.allSettled(proposals.map((id) => bookings.selectProposal(student.actor, id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    for (const result of results) {
      if (result.status === "rejected") expect((result.reason as { code?: string }).code).toBe("CONFLICT");
    }
    const live = await q("SELECT 1 FROM bookings WHERE request_id = $1 AND state <> 'cancelled'", [requestId]);
    expect(live).toHaveLength(1);
    expect(await q("SELECT 1 FROM proposals WHERE request_id = $1 AND state = 'selected'", [requestId])).toHaveLength(1);
  });

  it("the unique index is the last line of defence against a second live booking", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    await bookings.selectProposal(student.actor, proposalId);
    await expect(
      ownerQuery(
        `INSERT INTO bookings (request_id, proposal_id, talent_id, buyer_id, scope_snapshot, policy_version, currency, base_minor, buyer_fee_minor, talent_fee_minor, fee_rates)
         SELECT request_id, proposal_id, talent_id, buyer_id, scope_snapshot, policy_version, currency, base_minor, buyer_fee_minor, talent_fee_minor, fee_rates
           FROM bookings WHERE request_id = $1`,
        [requestId],
      ),
    ).rejects.toThrow(/bookings_one_live_per_request/);
  });

  it("editing an open request closes existing proposals and requires a fresh review", async () => {
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    const proposalId = await approvedProposal(specialist, staff.moderator, requestId);
    await requests.updateRequest(student.actor, requestId, { ...REQUEST_INPUT, budgetMinor: 8000, sessionCount: 2 });
    const request = await requests.getRequest(student.actor, requestId);
    expect(request.state).toBe("submitted");
    expect(request.revision).toBe(2);
    expect((await requests.getProposal(specialist.actor, proposalId)).state).toBe("expired");
    await expectAppError(bookings.selectProposal(student.actor, proposalId), "CONFLICT");
  });

  it("a direct booking request reaches only the chosen specialist, after the same moderation (MKT-06)", async () => {
    const student = await createMember();
    const chosen = await createApprovedTalent(staff.verifier);
    const other = await createApprovedTalent(staff.verifier);
    const { id } = await requests.createRequest(student.actor, { ...REQUEST_INPUT, directTalentId: chosen.actor.accountId }, { submit: true });
    expect((await requests.listOpportunities(chosen.actor)).find((o) => o.id === id)).toBeUndefined();
    await requests.decideRequest(staff.moderator.actor, id, { decision: "approve", reason: "Eligible direct tutoring request." });
    expect((await requests.listOpportunities(chosen.actor)).find((o) => o.id === id)?.direct).toBe(true);
    expect((await requests.listOpportunities(other.actor)).find((o) => o.id === id)).toBeUndefined();
    await expectAppError(requests.submitProposal(other.actor, id, PROPOSAL_INPUT), "NOT_FOUND");
  });

  it("a suspended specialist disappears from discovery and cannot propose", async () => {
    const admin = await import("../src/modules/admin");
    const student = await createMember();
    const specialist = await createApprovedTalent(staff.verifier);
    const requestId = await openRequest(student, staff.moderator);
    await admin.suspendAccount(staff.admin.actor, specialist.actor.accountId, "Repeated policy breaches under investigation.");
    expect((await talent.searchTalent({})).items.find((t) => t.account_id === specialist.actor.accountId)).toBeUndefined();
    await expectAppError(talent.getPublicTalent(specialist.actor.accountId), "NOT_FOUND");
    // Their sessions were ended, and a fresh sign-in still cannot act.
    const { signIn } = await import("./helpers");
    const again = await signIn(specialist.email);
    expect(again.actor.status).toBe("suspended");
    await expectAppError(requests.submitProposal(again.actor, requestId, PROPOSAL_INPUT), "FORBIDDEN");
  });
});
