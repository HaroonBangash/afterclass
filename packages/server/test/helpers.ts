/**
 * Test fixtures. Everything here goes through the real domain services, so a
 * fixture can only produce a state the product itself can produce. The owner
 * connection is used solely to reset tables between files and to move clocks.
 */
import { DEFAULT_SETTINGS, type OrgRole, type StaffRole } from "@afterclass/core";
import pg from "pg";
import { loadConfig } from "../src/config";
import type { Actor } from "../src/context";
import { totpCode } from "../src/crypto";
import { closeDb, q } from "../src/db";
import * as bookings from "../src/modules/bookings";
import * as identity from "../src/modules/identity";
import * as organisations from "../src/modules/organisations";
import * as payments from "../src/modules/payments";
import * as requests from "../src/modules/requests";
import * as talent from "../src/modules/talent";
import * as verification from "../src/modules/verification";
import { completeSimulatedCheckout, setSimulatedBehaviour } from "../src/providers/simulated";
import { ensureServerInitialised } from "../src/index";

export const PASSWORD = "correct-horse-battery-staple";
let counter = 0;
const runId = Math.random().toString(36).slice(2, 8);

/** A distinct client address per call, so fixtures do not trip the per-IP rate limits that real traffic is subject to. */
export function meta(): { ip: string; userAgent: string } {
  counter += 1;
  return { ip: `10.${(counter >> 16) & 255}.${(counter >> 8) & 255}.${counter & 255}`, userAgent: "vitest" };
}

export function uniqueEmail(prefix = "user"): string {
  counter += 1;
  return `${prefix}.${runId}.${counter}@example.test`;
}

let owner: pg.Client | null = null;

export async function ownerQuery<T extends pg.QueryResultRow = pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  if (!owner) {
    owner = new pg.Client({ connectionString: loadConfig().databaseOwnerUrl! });
    await owner.connect();
    await owner.query("SET search_path = afterclass, pg_catalog");
  }
  return (await owner.query<T>(sql, params)).rows;
}

const KEEP = new Set(["subject_categories", "subjects", "policy_versions", "ledger_accounts", "allowed_transitions", "community_groups", "settings"]);

/** Empties every table except reference data, then restores default fees and settings. */
export async function resetDatabase(): Promise<void> {
  ensureServerInitialised();
  setSimulatedBehaviour({ nextTransfer: "succeed", nextRefund: "succeed" });
  const tables = await ownerQuery<{ schemaname: string; tablename: string }>(
    "SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('afterclass', 'afterclass_sim')",
  );
  const targets = tables.filter((t) => !KEEP.has(t.tablename)).map((t) => `"${t.schemaname}"."${t.tablename}"`);
  await ownerQuery(`TRUNCATE ${targets.join(", ")} RESTART IDENTITY CASCADE`);
  // TRUNCATE … CASCADE follows the created_by reference and empties community_groups too, so the
  // launch communities from the reference-data migration are restored here.
  await ownerQuery("DELETE FROM afterclass.community_groups");
  await ownerQuery(
    `INSERT INTO community_groups (slug, name, description, kind, subject_category_id, accent)
     SELECT g.slug, g.name, g.description, g.kind, c.id, g.accent
       FROM (VALUES
         ('student-lounge', 'Student Lounge', 'The common room. Small wins, rough weeks, study playlists and everything between lectures.', 'lounge', NULL, 'peach'),
         ('academic-skills', 'Academic skills', 'Planning, writing, referencing and study habits. Ask how, share what works.', 'subject', 'academic-skills', 'lavender'),
         ('business-quantitative', 'Business & quantitative', 'Accounting, finance, statistics and spreadsheets. Bring the concept you are stuck on.', 'subject', 'business-quantitative', 'lime'),
         ('computing-data', 'Computing & data', 'Python, R, SQL, SPSS and friends. Debug your understanding, not your coursework.', 'subject', 'computing-data', 'blue')
       ) AS g (slug, name, description, kind, category_slug, accent)
       LEFT JOIN subject_categories c ON c.slug = g.category_slug`,
  );
  await ownerQuery(
    "INSERT INTO fee_schedules (applies_to, talent_fee_bps, buyer_fee_bps, tax_bps, reason) VALUES ('all', 2000, 500, 0, 'Test default: 20% talent commission, 5% buyer fee')",
  );
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await ownerQuery(
      "INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = NULL",
      [key, JSON.stringify(value)],
    );
  }
}

export async function closeAll(): Promise<void> {
  await closeDb();
  if (owner) {
    await owner.end();
    owner = null;
  }
}

export async function latestMail(to: string, template?: string): Promise<{ subject: string; body: string; template: string } | null> {
  const rows = await q<{ subject: string; body: string; template: string }>(
    "SELECT subject, body, template FROM dev_mailbox WHERE to_email = $1 AND ($2::text IS NULL OR template = $2) ORDER BY id DESC LIMIT 1",
    [to, template ?? null],
  );
  return rows[0] ?? null;
}

export function tokenFrom(body: string): string {
  const match = /token=([A-Za-z0-9_-]+)/.exec(body);
  if (!match) throw new Error("No token link found in email body");
  return match[1]!;
}

export interface Session {
  actor: Actor;
  token: string;
  email: string;
}

/** Signs in and resolves the actor fresh from the database, exactly as a request would. */
export async function signIn(email: string, client: "web" | "mobile" = "web"): Promise<Session> {
  const grant = await identity.login({ email, password: PASSWORD, client }, meta());
  const actor = await identity.authenticate(grant.token);
  if (!actor) throw new Error("authenticate() returned null straight after login");
  return { actor, token: grant.token, email };
}

/** Re-reads roles and memberships for an existing session token. */
export async function refresh(session: Session): Promise<Session> {
  const actor = await identity.authenticate(session.token);
  if (!actor) throw new Error("Session is no longer valid");
  return { ...session, actor };
}

export async function createMember(options: { intent?: "student" | "talent" | "partner"; name?: string; verified?: boolean } = {}): Promise<Session> {
  const email = uniqueEmail(options.intent ?? "student");
  await identity.register(
    {
      email,
      password: PASSWORD,
      displayName: options.name ?? `Test ${options.intent ?? "student"} ${counter}`,
      dateOfBirth: "1998-04-12",
      roleIntent: options.intent ?? "student",
      acceptPolicies: true,
      marketingConsent: false,
      analyticsConsent: false,
    },
    meta(),
  );
  if (options.verified !== false) {
    const mail = await latestMail(email, "email_verify");
    await identity.verifyEmail(tokenFrom(mail!.body));
  }
  return signIn(email);
}

export async function createStaff(roles: StaffRole[], options: { mfa?: boolean } = {}): Promise<Session & { totpSecret: string | null }> {
  const email = uniqueEmail(`staff.${roles[0]}`);
  const { inviteToken } = await identity.createStaffAccount({ email, displayName: `Staff ${roles.join("+")}`, roles }, null);
  await identity.acceptStaffInvite(inviteToken, PASSWORD);
  let session = await signIn(email);
  if (options.mfa === false) return { ...session, totpSecret: null };
  const enrolment = await identity.beginMfaEnrolment(session.actor);
  await identity.confirmMfaEnrolment(session.actor, totpCode(enrolment.secret));
  session = await refresh(session);
  return { ...session, totpSecret: enrolment.secret };
}

export interface Staff {
  admin: Session;
  moderator: Session;
  support: Session;
  finance: Session;
  verifier: Session;
}

export async function createStaffTeam(): Promise<Staff> {
  return {
    admin: await createStaff(["admin"]),
    moderator: await createStaff(["moderator"]),
    support: await createStaff(["support"]),
    finance: await createStaff(["finance"]),
    verifier: await createStaff(["verifier"]),
  };
}

const LONG_BIO =
  "I have taught statistics and programming to undergraduate and postgraduate students for six years, focusing on building understanding through worked practice examples.";

export async function createApprovedTalent(verifier: Session, options: { skills?: string[]; name?: string; rateMinor?: number; payoutReady?: boolean } = {}): Promise<Session> {
  let session = await createMember({ intent: "talent", name: options.name });
  await talent.saveTalentProfile(session.actor, {
    displayName: options.name ?? session.actor.displayName,
    headline: "Statistics and Python tutor with six years of teaching",
    bio: LONG_BIO,
    qualifications: "MSc Statistics, University of Example (2019)",
    teachingExperience: "Graduate teaching assistant and private tutor since 2019",
    languages: ["English"],
    hourlyRateMinor: options.rateMinor ?? 4500,
    timezone: "Europe/London",
    skills: options.skills ?? ["statistics", "python"],
  });
  await talent.setAvailability(session.actor, [
    { weekday: 1, startMinute: 600, endMinute: 900 },
    { weekday: 3, startMinute: 600, endMinute: 900 },
  ]);
  const { caseId } = await talent.submitTalentApplication(session.actor, {
    statement: "I would like to support learners with statistics and programming through tutoring and guided practice.",
    evidence: [{ kind: "qualification", description: "MSc certificate, verifiable with the awarding institution", referenceUrl: "https://example.test/verify/msc" }],
  });
  await verification.decideVerification(verifier.actor, caseId, { decision: "approve", reason: "Qualification and teaching history confirmed." });
  session = await refresh(session);
  if (options.payoutReady !== false) await payments.completePayoutOnboarding(session.actor);
  return refresh(session);
}

export async function createApprovedOrg(verifier: Session, options: { name?: string } = {}): Promise<{ owner: Session; orgId: string }> {
  let ownerSession = await createMember({ intent: "partner", name: options.name ? `${options.name} Owner` : undefined });
  const { orgId, caseId } = await organisations.applyAsOrganisation(ownerSession.actor, {
    legalName: options.name ?? `Test Tutoring ${counter} Ltd`,
    country: "GB",
    orgType: "tutoring_agency",
    website: "https://example.test/agency",
    registrationNumber: "01234567",
    serviceDescription: "We provide one-to-one tutoring for adult university learners in business and computing subjects, taught by qualified tutors.",
    learnerAuthorisationProcess: "Every learner signs our service agreement, which names AfterClass specialists as possible tutors.",
    representativeRole: "Director",
    billingEmail: uniqueEmail("billing"),
    authorityConfirmed: true,
    integrityConfirmed: true,
  });
  await verification.decideVerification(verifier.actor, caseId, { decision: "approve", reason: "Company registration and service catalogue checked." });
  ownerSession = await refresh(ownerSession);
  return { owner: ownerSession, orgId };
}

export async function addOrgMember(ownerSession: Session, orgId: string, role: Exclude<OrgRole, "owner">): Promise<Session> {
  let member = await createMember({ intent: "partner" });
  const { token } = await organisations.inviteMember(ownerSession.actor, orgId, { email: member.email, role });
  await organisations.acceptInvitation(member.actor, token);
  member = await refresh(member);
  return member;
}

export async function createLearner(coordinator: Session, orgId: string) {
  return organisations.createLearnerRef(coordinator.actor, orgId, {
    purpose: "Weekly statistics tutoring to build confidence with regression.",
    authorityBasis: "service_agreement",
    authorityReference: "Service agreement SA-1042, signed 2026-11-02",
    institutionalLimits: "Tutoring and explanation only; no work on assessed submissions.",
    dataSharingBasis: "Learner consented to sharing subject, level and availability with the assigned tutor.",
    adultConfirmed: true,
    learnerInformed: true,
  });
}

export const REQUEST_INPUT = {
  subjectSlug: "statistics",
  title: "Understand multiple regression output in SPSS",
  learningGoal:
    "I want to understand how to read and interpret multiple regression output, including coefficients and assumptions, using practice datasets.",
  level: "postgraduate_taught" as const,
  institutionalRules: "My course allows tutoring and explanation of concepts. I will do my own analysis.",
  preferredTimes: "Weekday evenings after 18:00 UK time",
  timezone: "Europe/London",
  budgetMinor: 5000,
  sessionCount: 1,
  integrityAck: true as const,
};

/** A request that has passed moderation and is open for proposals. */
export async function openRequest(buyer: Session, moderator: Session, overrides: Partial<typeof REQUEST_INPUT> & { orgId?: string; learnerRefId?: string; directTalentId?: string } = {}): Promise<string> {
  const { id } = await requests.createRequest(buyer.actor, { ...REQUEST_INPUT, ...overrides }, { submit: true });
  await requests.decideRequest(moderator.actor, id, { decision: "approve", reason: "Eligible tutoring request." });
  return id;
}

export const PROPOSAL_INPUT = {
  learningPlan:
    "We will work through a practice dataset together: I will explain each part of the regression output, then you will interpret a second example yourself with my feedback.",
  scope: "One 60-minute online tutoring session with a short recap document of the concepts covered.",
  sessionCount: 1,
  sessionMinutes: 60,
  availabilityNote: "Tuesday or Thursday 18:30 UK time",
  baseMinor: 5000,
  expiresInDays: 7,
};

/** A proposal that has passed moderation and is visible to the buyer. */
export async function approvedProposal(talentSession: Session, moderator: Session, requestId: string, baseMinor = 5000): Promise<string> {
  const { id } = await requests.submitProposal(talentSession.actor, requestId, { ...PROPOSAL_INPUT, baseMinor });
  await requests.decideProposal(moderator.actor, id, { decision: "approve", reason: "Teaching plan is within policy." });
  return id;
}

/** Pays for a booking through the simulated provider and delivers its webhook. */
export async function pay(buyer: Session, bookingId: string, outcome: "success" | "failure" = "success"): Promise<string> {
  const checkout = await payments.startCheckout(buyer.actor, bookingId);
  const sessionRef = checkout.checkoutUrl.split("/").pop()!;
  await completeSimulatedCheckout(sessionRef, outcome);
  await payments.deliverProviderWebhooks();
  return sessionRef;
}

/** Agrees a session and moves its start into the past so delivery can be recorded. */
export async function scheduleAndStart(buyer: Session, talentSession: Session, bookingId: string): Promise<string> {
  const startsAt = new Date(Date.now() + 3 * 86_400_000 + counter++ * 7_200_000).toISOString();
  const { sessionId } = await bookings.proposeSession(talentSession.actor, bookingId, {
    startsAt,
    durationMinutes: 60,
    timezone: "Europe/London",
    meetingUrl: "https://meet.example.test/room-1",
  });
  await bookings.respondToSession(buyer.actor, sessionId, true);
  await ownerQuery("UPDATE booking_sessions SET starts_at = now() - interval '90 minutes', ends_at = now() - interval '30 minutes' WHERE id = $1", [sessionId]);
  return sessionId;
}

export interface PaidBooking {
  student: Session;
  talent: Session;
  requestId: string;
  proposalId: string;
  bookingId: string;
}

/** Student request → approved proposal → selection → verified payment. */
export async function paidBooking(staff: Staff, options: { baseMinor?: number; student?: Session; talent?: Session } = {}): Promise<PaidBooking> {
  const student = options.student ?? (await createMember());
  const talentSession = options.talent ?? (await createApprovedTalent(staff.verifier));
  const requestId = await openRequest(student, staff.moderator);
  const proposalId = await approvedProposal(talentSession, staff.moderator, requestId, options.baseMinor ?? 5000);
  const { bookingId } = await bookings.selectProposal(student.actor, proposalId);
  await pay(student, bookingId);
  return { student, talent: talentSession, requestId, proposalId, bookingId };
}

/** …then scheduled, delivered and confirmed complete by the buyer. */
export async function completedBooking(staff: Staff, options: { baseMinor?: number; student?: Session; talent?: Session } = {}): Promise<PaidBooking> {
  const booking = await paidBooking(staff, options);
  await scheduleAndStart(booking.student, booking.talent, booking.bookingId);
  await bookings.markDelivered(booking.talent.actor, booking.bookingId, {
    summary: "We covered reading coefficient tables, checking assumptions and interpreting R-squared using a practice dataset.",
    attended: true,
  });
  await bookings.confirmCompletion(booking.student.actor, booking.bookingId);
  return booking;
}

export async function ledgerBalance(account: string): Promise<number> {
  const rows = await q<{ debit: number; credit: number }>(
    "SELECT coalesce(sum(debit_minor), 0)::bigint AS debit, coalesce(sum(credit_minor), 0)::bigint AS credit FROM journal_lines WHERE account_code = $1",
    [account],
  );
  const row = rows[0]!;
  return ["psp_clearing", "talent_recovery", "chargeback_loss", "processing_fees"].includes(account) ? row.debit - row.credit : row.credit - row.debit;
}

export async function expectAppError(promise: Promise<unknown>, code: string): Promise<void> {
  let caught: unknown = null;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  if (!caught) throw new Error(`Expected an AppError with code ${code}, but the call succeeded`);
  const actual = (caught as { code?: string }).code;
  if (actual !== code) {
    throw new Error(`Expected AppError ${code}, received ${actual ?? "a non-AppError"}: ${(caught as Error).message}`);
  }
}
