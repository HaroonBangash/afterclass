/**
 * npm run db:seed — fills a LOCAL database with synthetic demonstration data.
 *
 * Everything is created through the real domain services (registration,
 * verification decisions, moderation, the simulated payment provider's signed
 * webhooks…), so the demo data can only be in states the product itself can
 * reach. All people, organisations and activity are fictional.
 *
 * Refuses to run in production. Writes the staff TOTP secrets to
 * .data/dev-credentials.json (git-ignored) so two-step verification stays
 * enforced for demo staff accounts; `npm run dev:totp -- <email>` prints a code.
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { StaffRole } from "@afterclass/core";
import pg from "pg";
import { loadConfig } from "../config";
import type { Actor } from "../context";
import { totpCode } from "../crypto";
import { closeDb, q } from "../db";
import { ensureServerInitialised } from "../index";
import * as bookings from "../modules/bookings";
import * as community from "../modules/community";
import * as identity from "../modules/identity";
import * as messaging from "../modules/messaging";
import * as moderation from "../modules/moderation";
import * as organisations from "../modules/organisations";
import * as payments from "../modules/payments";
import * as requests from "../modules/requests";
import * as support from "../modules/support";
import * as talent from "../modules/talent";
import * as verification from "../modules/verification";
import { completeSimulatedCheckout } from "../providers/simulated";

const DEFAULT_DEMO_PASSWORD = "afterclass-demo-2026";
/**
 * Local development uses the documented default. A shared staging site must set
 * AFTERCLASS_DEMO_PASSWORD so the password in the README does not open it.
 */
export const DEMO_PASSWORD = process.env.AFTERCLASS_DEMO_PASSWORD?.trim() || DEFAULT_DEMO_PASSWORD;
const CUSTOM_PASSWORD = DEMO_PASSWORD !== DEFAULT_DEMO_PASSWORD;
const DOMAIN = "afterclass.example";

let ipCounter = 0;
const meta = () => ({ ip: `10.99.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`, userAgent: "seed" });

let owner: pg.Client;
async function ownerQuery(sql: string, params: unknown[] = []): Promise<void> {
  await owner.query(sql, params);
}

async function session(email: string): Promise<Actor> {
  const grant = await identity.login({ email, password: DEMO_PASSWORD, client: "web" }, meta());
  const actor = await identity.authenticate(grant.token);
  if (!actor) throw new Error(`Could not sign in ${email}`);
  return actor;
}

async function member(name: string, local: string, intent: "student" | "talent" | "partner", profile: { bio?: string; level?: string; interests?: string[] } = {}): Promise<Actor> {
  const email = `${local}@${DOMAIN}`;
  await identity.register(
    { email, password: DEMO_PASSWORD, displayName: name, dateOfBirth: "1999-05-17", roleIntent: intent, acceptPolicies: true, marketingConsent: false, analyticsConsent: true, attribution: { source: "demo-seed" } },
    meta(),
  );
  const [mail] = await q<{ body: string }>("SELECT body FROM dev_mailbox WHERE to_email = $1 AND template = 'email_verify' ORDER BY id DESC LIMIT 1", [email]);
  await identity.verifyEmail(/token=([A-Za-z0-9_-]+)/.exec(mail!.body)![1]!);
  const actor = await session(email);
  if (profile.bio || profile.interests) {
    await identity.updateProfile(actor, {
      displayName: name,
      bio: profile.bio,
      country: "GB",
      timezone: "Europe/London",
      studyLevel: (profile.level as "undergraduate" | undefined) ?? "undergraduate",
      interests: profile.interests ?? [],
    });
  }
  return actor;
}

const staffSecrets: Record<string, { roles: StaffRole[]; totpSecret: string }> = {};

async function staff(name: string, local: string, roles: StaffRole[]): Promise<Actor> {
  const email = `${local}@${DOMAIN}`;
  const { inviteToken } = await identity.createStaffAccount({ email, displayName: name, roles }, null);
  await identity.acceptStaffInvite(inviteToken, DEMO_PASSWORD);
  const grant = await identity.login({ email, password: DEMO_PASSWORD, client: "web" }, meta());
  let actor = (await identity.authenticate(grant.token))!;
  const enrolment = await identity.beginMfaEnrolment(actor);
  await identity.confirmMfaEnrolment(actor, totpCode(enrolment.secret));
  staffSecrets[email] = { roles, totpSecret: enrolment.secret };
  actor = (await identity.authenticate(grant.token))!;
  return actor;
}

interface TalentSpec {
  name: string;
  local: string;
  headline: string;
  bio: string;
  qualifications: string;
  experience: string;
  languages: string[];
  rate: number;
  skills: string[];
  slots: Array<[number, number, number]>;
  portfolio: Array<{ kind: "qualification" | "experience"; title: string; organisation: string; startYear?: number; endYear?: number }>;
}

async function approvedTalent(spec: TalentSpec, verifier: Actor): Promise<Actor> {
  let actor = await member(spec.name, spec.local, "talent", { bio: spec.headline, level: "professional" });
  await talent.saveTalentProfile(actor, {
    displayName: spec.name,
    headline: spec.headline,
    bio: spec.bio,
    qualifications: spec.qualifications,
    teachingExperience: spec.experience,
    languages: spec.languages,
    hourlyRateMinor: spec.rate,
    timezone: "Europe/London",
    skills: spec.skills,
  });
  await talent.setAvailability(actor, spec.slots.map(([weekday, startMinute, endMinute]) => ({ weekday, startMinute, endMinute })));
  for (const item of spec.portfolio) await talent.addPortfolioItem(actor, item);
  const { caseId } = await talent.submitTalentApplication(actor, {
    statement: `I would like to support learners in ${spec.skills.join(", ")} through tutoring, guided practice and feedback that keeps the work their own.`,
    evidence: [{ kind: "qualification", description: `${spec.portfolio[0]?.title ?? "Qualification"} — verifiable with the awarding body`, referenceUrl: "https://example.org/verify" }],
  });
  await verification.decideVerification(verifier, caseId, { decision: "approve", reason: "Qualification and teaching history confirmed against the evidence supplied (demo data)." });
  actor = await session(actor.email);
  await payments.completePayoutOnboarding(actor);
  return session(actor.email);
}

async function pay(buyer: Actor, bookingId: string): Promise<void> {
  const checkout = await payments.startCheckout(buyer, bookingId);
  await completeSimulatedCheckout(checkout.checkoutUrl.split("/").pop()!, "success");
  await payments.deliverProviderWebhooks();
}

const request = (subjectSlug: string, title: string, learningGoal: string, budgetMinor: number, level: "undergraduate" | "postgraduate_taught" = "undergraduate") => ({
  subjectSlug,
  title,
  learningGoal,
  level,
  institutionalRules: "My course allows tutoring and explanation of concepts. Any work I submit will be my own.",
  preferredTimes: "Weekday evenings after 18:00, or Saturday mornings (UK time)",
  timezone: "Europe/London",
  budgetMinor,
  sessionCount: 1,
  integrityAck: true as const,
});

const proposal = (learningPlan: string, baseMinor: number, availabilityNote = "Tuesday or Thursday 18:30 UK time") => ({
  learningPlan,
  scope: "One 60-minute online session, plus a short recap of the concepts we covered for you to keep.",
  sessionCount: 1,
  sessionMinutes: 60,
  availabilityNote,
  baseMinor,
  expiresInDays: 14,
});

async function schedule(buyer: Actor, specialist: Actor, bookingId: string, daysFromNow: number, hour = 18): Promise<string> {
  const start = new Date(Date.now() + Math.max(daysFromNow, 1) * 86_400_000);
  start.setUTCHours(hour, 30, 0, 0);
  const { sessionId } = await bookings.proposeSession(specialist, bookingId, {
    startsAt: start.toISOString(),
    durationMinutes: 60,
    timezone: "Europe/London",
    meetingUrl: "https://meet.example.org/afterclass-demo",
  });
  await bookings.respondToSession(buyer, sessionId, true);
  if (daysFromNow < 0) {
    await ownerQuery("UPDATE afterclass.booking_sessions SET starts_at = now() + make_interval(days => $2), ends_at = now() + make_interval(days => $2) + interval '1 hour' WHERE id = $1", [
      sessionId,
      daysFromNow,
    ]);
  }
  return sessionId;
}

async function main(): Promise<void> {
  const config = loadConfig();
  if (config.env === "production") throw new Error("The demo seed never runs in production.");
  if (!config.databaseOwnerUrl) throw new Error("DATABASE_OWNER_URL is required for the demo seed.");
  if (CUSTOM_PASSWORD && DEMO_PASSWORD.length < 16) throw new Error("AFTERCLASS_DEMO_PASSWORD must be at least 16 characters.");
  ensureServerInitialised();
  const existing = await q("SELECT 1 FROM accounts LIMIT 1");
  if (existing.length > 0) throw new Error('The database already has accounts. Run "npm run db:reset" first for a clean demo.');

  owner = new pg.Client({ connectionString: config.databaseOwnerUrl });
  await owner.connect();
  const log = (line: string) => console.log(`[seed] ${line}`);

  /* ── Staff ─────────────────────────────────────────────────────────── */
  const admin = await staff("Morgan Reyes", "admin", ["admin"]);
  const moderator = await staff("Sasha Lin", "moderator", ["moderator"]);
  const supportAgent = await staff("Jamie Okoye", "support", ["support"]);
  const finance = await staff("Robin Hale", "finance", ["finance"]);
  const verifier = await staff("Dana Whitfield", "verifier", ["verifier"]);
  log("staff accounts created (two-step verification enrolled)");

  /* ── Specialists ───────────────────────────────────────────────────── */
  const maya = await approvedTalent(
    {
      name: "Maya Rahman",
      local: "maya",
      headline: "Statistics and SPSS tutor who makes regression make sense",
      bio: "I teach statistics to students who think they are bad at maths. We start from what a result actually means, work through practice data together, and you leave able to explain your own analysis in your own words.",
      qualifications: "MSc Statistics, University of Leeds. Fellow of the Higher Education Academy.",
      experience: "Six years as a graduate teaching assistant and private tutor for psychology, business and health students.",
      languages: ["English", "Bengali"],
      rate: 5000,
      skills: ["statistics", "spss", "data-analysis", "r"],
      slots: [[1, 1080, 1260], [3, 1080, 1260], [5, 600, 780]],
      portfolio: [
        { kind: "qualification", title: "MSc Statistics", organisation: "University of Leeds", startYear: 2018, endYear: 2019 },
        { kind: "experience", title: "Graduate Teaching Assistant, Research Methods", organisation: "University of Leeds", startYear: 2019, endYear: 2023 },
      ],
    },
    verifier,
  );
  const sam = await approvedTalent(
    {
      name: "Sam Taylor",
      local: "sam",
      headline: "Software engineer teaching Python and SQL from first principles",
      bio: "Eight years building data products, three teaching beginners. I will not hand you code: I will help you read errors, break problems down and build the habit of testing small pieces until it works.",
      qualifications: "BSc Computer Science, University of Manchester.",
      experience: "Mentor on a coding bootcamp since 2023; internal trainer for new engineers.",
      languages: ["English"],
      rate: 4500,
      skills: ["python", "sql", "web-development", "data-analysis"],
      slots: [[0, 1140, 1320], [2, 1140, 1320], [6, 540, 720]],
      portfolio: [
        { kind: "qualification", title: "BSc Computer Science", organisation: "University of Manchester", startYear: 2012, endYear: 2015 },
        { kind: "experience", title: "Senior Software Engineer", organisation: "Data platform company", startYear: 2019 },
      ],
    },
    verifier,
  );
  const aisha = await approvedTalent(
    {
      name: "Aisha Khan",
      local: "aisha",
      headline: "Academic skills coach: structure, argument and referencing",
      bio: "Former university writing-centre adviser. I coach you on how to plan, structure and reference, and give feedback on your own drafts where your institution allows it. I never write or rewrite your work.",
      qualifications: "MA English Language Teaching; PGCert Academic Practice.",
      experience: "Five years in a university writing centre supporting home and international students.",
      languages: ["English", "Urdu"],
      rate: 4000,
      skills: ["academic-writing", "referencing", "study-skills", "critical-thinking"],
      slots: [[1, 600, 960], [2, 600, 960], [4, 600, 960]],
      portfolio: [
        { kind: "qualification", title: "MA English Language Teaching", organisation: "University of Warwick", startYear: 2015, endYear: 2016 },
        { kind: "experience", title: "Academic Skills Adviser", organisation: "University writing centre", startYear: 2017, endYear: 2022 },
      ],
    },
    verifier,
  );
  const leo = await approvedTalent(
    {
      name: "Leo Whitaker",
      local: "leo",
      headline: "Chartered accountant tutoring accounting and finance",
      bio: "I explain financial accounting and corporate finance with worked practice questions, so the rules stop feeling arbitrary. Sessions are practical and paced to you.",
      qualifications: "ACA (ICAEW). BSc Accounting and Finance.",
      experience: "Four years tutoring undergraduates and ACA students alongside practice.",
      languages: ["English"],
      rate: 5500,
      skills: ["accounting", "finance", "excel", "economics"],
      slots: [[2, 1080, 1260], [4, 1080, 1260]],
      portfolio: [
        { kind: "qualification", title: "ACA Chartered Accountant", organisation: "ICAEW", endYear: 2020 },
        { kind: "experience", title: "Audit Senior", organisation: "Accountancy practice", startYear: 2017, endYear: 2022 },
      ],
    },
    verifier,
  );
  const noah = await approvedTalent(
    {
      name: "Noah Bello",
      local: "noah",
      headline: "Data analyst teaching Excel, Power BI and practical statistics",
      bio: "I work with data every day and enjoy showing others how. Expect hands-on practice with example datasets, clear explanations and no jargon without a definition.",
      qualifications: "BSc Economics. Microsoft Certified: Power BI Data Analyst Associate.",
      experience: "Two years running internal Excel and Power BI workshops.",
      languages: ["English", "French"],
      rate: 4200,
      skills: ["excel", "power-bi", "statistics", "data-analysis"],
      slots: [[0, 1080, 1260], [3, 1080, 1260], [5, 840, 1020]],
      portfolio: [
        { kind: "qualification", title: "Power BI Data Analyst Associate", organisation: "Microsoft", endYear: 2023 },
        { kind: "experience", title: "Data Analyst", organisation: "Retail analytics team", startYear: 2021 },
      ],
    },
    verifier,
  );
  const zara = await approvedTalent(
    {
      name: "Zara Malik",
      local: "zara",
      headline: "Management and presentation skills coach",
      bio: "Lecturer in organisational behaviour. I help you understand management theory through real cases and build confident, well-structured presentations of your own.",
      qualifications: "PhD Management. Senior Fellow of the Higher Education Academy.",
      experience: "Nine years lecturing; module leader for undergraduate management.",
      languages: ["English", "Punjabi"],
      rate: 6000,
      skills: ["management", "presentation-skills", "critical-thinking"],
      slots: [[1, 1080, 1200], [5, 600, 720]],
      portfolio: [
        { kind: "qualification", title: "PhD Management", organisation: "University of Birmingham", startYear: 2011, endYear: 2015 },
        { kind: "experience", title: "Lecturer in Organisational Behaviour", organisation: "Business school", startYear: 2015 },
      ],
    },
    verifier,
  );
  // One applicant still waiting in the verification queue.
  const pendingTalent = await member("Kofi Mensah", "kofi", "talent");
  await talent.saveTalentProfile(pendingTalent, {
    displayName: "Kofi Mensah",
    headline: "R and data visualisation tutor for social scientists",
    bio: "PhD researcher in sociology. I would like to help students learn R for their own analysis, with a focus on tidy data and clear, honest charts.",
    qualifications: "MSc Social Research Methods; PhD in progress.",
    teachingExperience: "Two years demonstrating on quantitative methods modules.",
    languages: ["English", "Twi"],
    hourlyRateMinor: 3800,
    timezone: "Europe/London",
    skills: ["r", "statistics", "data-analysis"],
  });
  await talent.submitTalentApplication(pendingTalent, {
    statement: "I have demonstrated on quantitative methods modules for two years and would like to tutor R and statistics.",
    evidence: [{ kind: "qualification", description: "MSc certificate; departmental teaching record available on request", referenceUrl: "https://example.org/kofi" }],
  });
  log("6 verified specialists and 1 pending applicant");

  /* ── Students ──────────────────────────────────────────────────────── */
  const alex = await member("Alex Morgan", "alex", "student", { bio: "Second-year psychology student. Learning to love statistics, slowly.", interests: ["statistics", "spss", "academic-writing"] });
  const priya = await member("Priya Nair", "priya", "student", { bio: "MSc Business Analytics. International student from Kochi.", level: "postgraduate_taught", interests: ["python", "sql", "power-bi"] });
  const tom = await member("Tom Ellis", "tom", "student", { bio: "First-year accounting and finance. Part-time barista.", interests: ["accounting", "excel", "study-skills"] });
  const lina = await member("Lina Haddad", "lina", "student", { bio: "Final-year sociology student.", interests: ["r", "referencing"] });
  log("4 students");

  /* ── Partner organisations ─────────────────────────────────────────── */
  const olivia = await member("Olivia Grant", "olivia", "partner");
  const northfield = await organisations.applyAsOrganisation(olivia, {
    legalName: "Northfield Tutors Ltd",
    tradingName: "Northfield Tutors",
    country: "GB",
    orgType: "tutoring_agency",
    website: "https://northfield-tutors.example.org",
    registrationNumber: "09876543",
    serviceDescription: "One-to-one and small-group tutoring for adult university learners in business, statistics and computing, delivered by qualified tutors.",
    learnerAuthorisationProcess: "Each learner signs our service agreement, which names AfterClass specialists as possible tutors and explains what is shared with them.",
    representativeRole: "Managing Director",
    billingEmail: `accounts@northfield-tutors.example.org`,
    authorityConfirmed: true,
    integrityConfirmed: true,
  });
  await verification.decideVerification(verifier, northfield.caseId, { decision: "approve", reason: "Company registration, public service catalogue and learner agreement reviewed (demo data)." });
  const oliviaOwner = await session(olivia.email);
  const ben = await member("Ben Carter", "ben", "partner");
  const invite = await organisations.inviteMember(oliviaOwner, northfield.orgId, { email: ben.email, role: "coordinator" });
  await organisations.acceptInvitation(ben, invite.token);
  const benCoordinator = await session(ben.email);
  await organisations.updateOrganisationSettings(oliviaOwner, northfield.orgId, {
    tradingName: "Northfield Tutors",
    website: "https://northfield-tutors.example.org",
    billingEmail: "accounts@northfield-tutors.example.org",
    billingAddress: "12 Example Street, Leeds, LS1 0AA",
  });

  const hana = await member("Hana Suzuki", "hana", "partner");
  const brightside = await organisations.applyAsOrganisation(hana, {
    legalName: "Brightside Language School Ltd",
    tradingName: "Brightside Language School",
    country: "GB",
    orgType: "language_school",
    website: "https://brightside.example.org",
    serviceDescription: "English for academic purposes and study-skills courses for adult international students preparing for UK university study.",
    learnerAuthorisationProcess: "Enrolment terms include consent for specialist tutors arranged through approved providers.",
    representativeRole: "Academic Director",
    billingEmail: "finance@brightside.example.org",
    authorityConfirmed: true,
    integrityConfirmed: true,
  });
  // Brightside stays pending so the verification queue has an organisation in it.
  void brightside;
  log("2 partner organisations (1 approved with a coordinator, 1 awaiting verification)");

  const learnerA = await organisations.createLearnerRef(benCoordinator, northfield.orgId, {
    label: "Evening cohort A",
    purpose: "Weekly statistics tutoring to build confidence with regression and hypothesis testing.",
    authorityBasis: "service_agreement",
    authorityReference: "Service agreement NT-2026-014",
    institutionalLimits: "Tutoring and explanation only. No work on assessed submissions.",
    dataSharingBasis: "Learner consented to sharing subject, level and availability with the assigned tutor.",
    adultConfirmed: true,
    learnerInformed: true,
  });
  const learnerB = await organisations.createLearnerRef(benCoordinator, northfield.orgId, {
    label: "Python beginners",
    purpose: "Introductory Python coaching alongside a foundation computing course.",
    authorityBasis: "service_agreement",
    authorityReference: "Service agreement NT-2026-021",
    institutionalLimits: "Concept teaching and practice exercises only.",
    dataSharingBasis: "Learner consented to sharing subject, level and availability with the assigned tutor.",
    adultConfirmed: true,
    learnerInformed: true,
  });
  await organisations.addPreferredTalent(benCoordinator, northfield.orgId, maya.accountId, "Excellent with nervous learners.");

  /* ── Service catalogue ─────────────────────────────────────────────── */
  const listings: Array<[Actor, Parameters<typeof talent.saveListing>[1]]> = [
    [maya, { subjectSlug: "spss", title: "SPSS from scratch: your first analysis", description: "A calm, practical introduction to SPSS using a practice dataset. We cover importing data, descriptive statistics and reading output tables, so you can run and explain your own analysis afterwards.", outcomes: "Navigate SPSS confidently, produce descriptive statistics and interpret the main output tables.", format: "one_to_one", sessionMinutes: 60, priceMinor: 5000, cancellationTerms: "Free rescheduling with 24 hours' notice." }],
    [sam, { subjectSlug: "python", title: "Python foundations: think like a debugger", description: "Learn variables, functions and loops by solving small practice problems, and build the habit of reading error messages instead of fearing them. You write every line; I guide.", outcomes: "Write and test simple functions, trace code by hand and fix common errors independently.", format: "one_to_one", sessionMinutes: 60, priceMinor: 4500 }],
    [aisha, { subjectSlug: "referencing", title: "Referencing clinic: Harvard and APA without the panic", description: "Bring your own reading list. We work through how in-text citations and reference lists are built, common mistakes, and how to use a reference manager, using your sources as examples.", outcomes: "Cite and reference common source types correctly and set up a reference manager.", format: "one_to_one", sessionMinutes: 45, priceMinor: 3500 }],
    [leo, { subjectSlug: "accounting", title: "Double-entry bookkeeping, finally explained", description: "Debits and credits through worked practice transactions, from journal to trial balance. Ideal if the rules feel arbitrary and you want to understand why they work.", outcomes: "Record common transactions, prepare a trial balance and explain the accounting equation.", format: "one_to_one", sessionMinutes: 60, priceMinor: 5500 }],
  ];
  for (const [specialist, listing] of listings) {
    const { id } = await talent.saveListing(specialist, listing);
    await moderation.decideListing(moderator, id, { decision: "approve", reason: "Teaching service with clear outcomes; no grade promises (demo data)." });
  }
  await talent.saveListing(noah, { subjectSlug: "power-bi", title: "Power BI: build your first dashboard", description: "A guided build of a simple dashboard from a practice sales dataset, covering data import, relationships and three core visuals. You drive; I coach.", outcomes: "Import data, model simple relationships and publish a three-visual dashboard.", format: "one_to_one", sessionMinutes: 60, priceMinor: 4200 });
  log("service catalogue: 4 published listings, 1 awaiting review");

  /* ── Marketplace activity ──────────────────────────────────────────── */
  const approve = async (id: string) => requests.decideRequest(moderator, id, { decision: "approve", reason: "Eligible tutoring request (demo data)." });
  const approvedProposal = async (specialist: Actor, requestId: string, input: ReturnType<typeof proposal>) => {
    const created = await requests.submitProposal(specialist, requestId, input);
    await requests.decideProposal(moderator, created.id, { decision: "approve", reason: "Teaching plan is within policy (demo data)." });
    return created.id;
  };

  // 1. Alex: open request with three competing proposals to compare.
  const r1 = await requests.createRequest(alex, request("statistics", "Understand multiple regression output in SPSS", "I can run a regression in SPSS but I do not understand the output. I want to learn what the coefficients, R-squared and significance values mean, using practice datasets, so I can interpret my own results.", 5500), { submit: true });
  await approve(r1.id);
  const r1maya = await approvedProposal(maya, r1.id, proposal("We will take one practice dataset and read every table together: what each number is, where it comes from and how you would describe it in plain English. Then you interpret a second output yourself while I ask questions.", 5000));
  await approvedProposal(noah, r1.id, proposal("I will show you how regression works with a simple spreadsheet example first, then map each idea onto the SPSS output, finishing with a practice interpretation you do yourself.", 4200, "Monday or Thursday 19:00 UK time"));
  await requests.submitProposal(leo, r1.id, proposal("A structured walk through coefficient tables, model fit and assumptions, using a finance practice dataset, with time for your questions.", 5500)).catch(() => undefined);
  const thread = await messaging.openProposalConversation(alex, r1maya);
  await messaging.sendMessage(alex, thread.id, { body: "Hi Maya, could we also look at how to check assumptions? I always skip that part." });
  await messaging.sendMessage(maya, thread.id, { body: "Absolutely. We can spend the last twenty minutes on residual plots and what to do when they look odd." });

  // 2. Priya: request in review (moderation queue).
  await requests.createRequest(priya, request("sql", "Learn SQL joins and grouping with practice data", "I am comfortable with SELECT and WHERE but joins confuse me. I would like to practise inner and left joins and GROUP BY with a sample database until I can write them unaided.", 4500, "postgraduate_taught"), { submit: true });

  // 3. Lina: a request the moderator asked to clarify.
  const r3 = await requests.createRequest(lina, request("r", "Help with my dissertation data analysis in R", "My dissertation is due in three weeks and I need help with the analysis chapter in R.", 6000), { submit: true });
  await requests.decideRequest(moderator, r3.id, { decision: "clarify", reason: "Please tell us what you want to learn and confirm that you will carry out and write up the analysis yourself. We can arrange teaching on R and methods, but not analysis done for you." });

  // 4. Tom: a prohibited request, rejected.
  const r4 = await requests.createRequest(tom, request("accounting", "Need my accounting assignment done", "I need someone to complete my assignment on consolidated accounts and send it back ready to submit by Friday.", 8000), { submit: true });
  await requests.decideRequest(moderator, r4.id, { decision: "reject", reason: "This asks for assessed work to be completed for you, which AfterClass does not support. You are welcome to post a request to learn consolidation with practice questions instead." });

  // 5. Tom: selected a proposal, payment not yet made.
  const r5 = await requests.createRequest(tom, request("accounting", "Get double-entry bookkeeping to click", "I keep mixing up debits and credits. I want to work through practice transactions until I understand the logic, not just memorise rules.", 5500), { submit: true });
  await approve(r5.id);
  const r5leo = await approvedProposal(leo, r5.id, proposal("We will post practice transactions together from journal to trial balance, pausing each time to ask why. You will then post a set yourself and explain your reasoning.", 5500, "Wednesday or Friday 18:30 UK time"));
  await bookings.selectProposal(tom, r5leo);

  // 6. Priya: paid and scheduled for next week.
  const r6 = await requests.createRequest(priya, request("python", "Python functions and debugging practice", "I can follow tutorials but freeze on a blank file. I want to practise writing small functions and learn a method for debugging them.", 4500, "postgraduate_taught"), { submit: true });
  await approve(r6.id);
  const r6sam = await approvedProposal(sam, r6.id, proposal("Three small practice problems, each solved by you with me asking questions. We will practise reading tracebacks and adding print-debugging and tests step by step.", 4500, "Monday or Wednesday 19:00 UK time"));
  const b6 = await bookings.selectProposal(priya, r6sam);
  await pay(priya, b6.bookingId);
  await schedule(priya, sam, b6.bookingId, 5, 19);
  const b6thread = (await q<{ id: string }>("SELECT id FROM conversations WHERE booking_id = $1", [b6.bookingId]))[0]!.id;
  await messaging.sendMessage(sam, b6thread, { body: "Looking forward to it. Have Python 3 installed and any editor you like; we will start from an empty file." });

  // 7. Alex: session delivered, waiting for Alex to confirm.
  const r7 = await requests.createRequest(alex, request("academic-writing", "Plan and structure a critical literature review", "I want to learn how to move from summarising papers to building an argument, and how to structure a literature review. I have my own reading notes to work from.", 4000), { submit: true });
  await approve(r7.id);
  const r7aisha = await approvedProposal(aisha, r7.id, proposal("We will map your reading notes into themes, practise writing a synthesis paragraph together, and build an outline you own. I will not write or edit your review.", 4000, "Tuesday or Friday 11:00 UK time"));
  const b7 = await bookings.selectProposal(alex, r7aisha);
  await pay(alex, b7.bookingId);
  await schedule(alex, aisha, b7.bookingId, -1, 11);
  await bookings.markDelivered(aisha, b7.bookingId, { summary: "We grouped Alex's reading notes into four themes, practised a synthesis paragraph, and Alex drafted an outline with a clear line of argument. Suggested next step: write the first theme section and compare it against the outline.", attended: true });

  // 8. Alex: completed, reviewed, paid out.
  const r8 = await requests.createRequest(alex, request("spss", "First steps in SPSS for my research methods module", "I have never used SPSS. I want to learn how to enter data, run descriptive statistics and read the output, using practice data.", 5000), { submit: true });
  await approve(r8.id);
  const r8maya = await approvedProposal(maya, r8.id, proposal("A guided first session in SPSS with a practice dataset: variable view, descriptives and a simple chart, with you at the keyboard throughout.", 5000));
  const b8 = await bookings.selectProposal(alex, r8maya);
  await pay(alex, b8.bookingId);
  await schedule(alex, maya, b8.bookingId, -9);
  await bookings.markDelivered(maya, b8.bookingId, { summary: "Alex set up variables, ran descriptives and frequencies on the practice dataset and interpreted the output aloud. Confident with the basics.", attended: true });
  await bookings.confirmCompletion(alex, b8.bookingId);
  await bookings.submitReview(alex, b8.bookingId, { rating: 5, body: "Maya was patient and never made me feel silly for asking basic questions. I actually understand what the output tables mean now." });
  await bookings.submitReview(maya, b8.bookingId, { rating: 5, body: "Well prepared and keen to do the work independently." });
  const [t8] = await q<{ id: string }>("SELECT id FROM transfers WHERE booking_id = $1", [b8.bookingId]);
  await payments.releaseTransfer(finance, t8!.id);

  // 9. Priya: completed with Sam, payout waiting for finance to release.
  const r9 = await requests.createRequest(priya, request("sql", "SQL basics refresher before my analytics module", "I want to revise SELECT, WHERE and ORDER BY with practice queries so I am ready for the module.", 4500, "postgraduate_taught"), { submit: true });
  await approve(r9.id);
  const r9sam = await approvedProposal(sam, r9.id, proposal("A hands-on refresher on a sample database: you write each query, we read the results together and fix mistakes as they come up.", 4500));
  const b9 = await bookings.selectProposal(priya, r9sam);
  await pay(priya, b9.bookingId);
  await schedule(priya, sam, b9.bookingId, -4, 19);
  await bookings.markDelivered(sam, b9.bookingId, { summary: "Priya wrote around twenty practice queries, including filtering, sorting and simple aggregates. Next step: joins.", attended: true });
  await bookings.confirmCompletion(priya, b9.bookingId);
  await bookings.submitReview(priya, b9.bookingId, { rating: 4, body: "Really practical. I would have liked a little more time on aggregates, but I learned a lot." });

  // 10. Lina: a dispute for finance to decide.
  const r10 = await requests.createRequest(lina, request("referencing", "Get my referencing right with Harvard style", "I lose marks for referencing every time. I want to learn Harvard style properly using my own source list as examples.", 3500), { submit: true });
  await approve(r10.id);
  const r10aisha = await approvedProposal(aisha, r10.id, proposal("We will take ten of your sources and build the citations and references together, covering the patterns behind each source type.", 3500, "Thursday 14:00 UK time"));
  const b10 = await bookings.selectProposal(lina, r10aisha);
  await pay(lina, b10.bookingId);
  await schedule(lina, aisha, b10.bookingId, -2, 14);
  await bookings.markDelivered(aisha, b10.bookingId, { summary: "Session started 25 minutes late because of a connection problem on my side. We covered books and journal articles but not websites or reports.", attended: true });
  await bookings.openDispute(lina, b10.bookingId, { category: "scope", detail: "The session started 25 minutes late and we only covered about half of what was agreed. I would like a partial refund or the remaining time." });

  // 11. Northfield (partner): one completed booking, one open request with a proposal.
  const p1 = await requests.createRequest(benCoordinator, { ...request("statistics", "Weekly statistics tutoring: hypothesis testing", "Our learner wants to understand hypothesis tests and p-values through worked practice examples, building up to choosing the right test.", 7000), orgId: northfield.orgId, learnerRefId: learnerA.id }, { submit: true });
  await approve(p1.id);
  const p1maya = await approvedProposal(maya, p1.id, proposal("A structured session on the logic of hypothesis testing with practice examples, ending with a decision chart the learner builds themselves.", 7000, "Wednesday 18:00 UK time"));
  const pb1 = await bookings.selectProposal(benCoordinator, p1maya);
  await pay(benCoordinator, pb1.bookingId);
  await schedule(benCoordinator, maya, pb1.bookingId, -6);
  await bookings.markDelivered(maya, pb1.bookingId, { summary: "Covered null and alternative hypotheses, p-values and Type I/II errors with four practice examples. The learner built a test-selection chart.", attended: true });
  await bookings.confirmCompletion(benCoordinator, pb1.bookingId);
  await bookings.submitReview(benCoordinator, pb1.bookingId, { rating: 5, body: "Reliable, well-structured and our learner asked to continue with the same tutor." });

  const p2 = await requests.createRequest(benCoordinator, { ...request("python", "Introductory Python coaching for a foundation learner", "The learner is new to programming and needs patient coaching on variables, conditionals and loops using practice exercises.", 4500), orgId: northfield.orgId, learnerRefId: learnerB.id }, { submit: true });
  await approve(p2.id);
  await approvedProposal(sam, p2.id, proposal("A gentle first session: we will write tiny programs together, one concept at a time, with the learner typing and predicting what each line will do.", 4500, "Saturday 10:00 UK time"));
  log("marketplace: 12 requests across every state, 10 proposals, 7 bookings (unpaid, scheduled, awaiting confirmation, completed, disputed)");

  /* ── Community ─────────────────────────────────────────────────────── */
  for (const [who, slugs] of [
    [alex, ["student-lounge", "academic-skills", "business-quantitative"]],
    [priya, ["student-lounge", "computing-data"]],
    [tom, ["student-lounge", "business-quantitative"]],
    [lina, ["student-lounge", "academic-skills", "computing-data"]],
    [maya, ["business-quantitative", "student-lounge"]],
    [sam, ["computing-data"]],
    [aisha, ["academic-skills", "student-lounge"]],
  ] as Array<[Actor, string[]]>) {
    for (const slug of slugs) await community.joinGroup(who, slug);
  }
  const post = (kind: "discussion" | "question" | "resource" | "win", title: string, body: string, linkUrl?: string) => ({ kind, title, body, linkUrl, rulesAck: true as const });
  const lounge1 = await community.createPost(tom, "student-lounge", post("win", "Small win: I finally understood accruals", "It took three attempts and one very patient flatmate, but it clicked today. If you are stuck on something, keep going."));
  await community.createComment(alex, lounge1.id, { body: "Love this. Celebrating the small ones is how you get through the term." });
  await community.reactToPost(priya, lounge1.id, "celebrate");
  await community.reactToPost(lina, lounge1.id, "celebrate");
  const lounge2 = await community.createPost(priya, "student-lounge", post("discussion", "Where do you study when the library is full?", "Exam season is coming and every desk is taken by 9am. Any quiet spots or routines that work for you?"));
  await community.createComment(lina, lounge2.id, { body: "Empty seminar rooms after 4pm. Check the room-booking screen outside each one." });
  await community.createComment(tom, lounge2.id, { body: "The top floor of the students' union is weirdly calm before lunch." });
  const stats = await community.createPost(alex, "business-quantitative", post("question", "What does a p-value actually tell me?", "I can find it in the output and compare it to 0.05, but I could not explain to a friend what it means. How do you think about it?"));
  const mayaReply = await community.createComment(maya, stats.id, { body: "Try this: imagine there is truly no effect. The p-value is how surprising your data would be in that world. Small p-value = very surprising, so you doubt the 'no effect' story. It is not the probability that your hypothesis is true." });
  await community.createComment(alex, stats.id, { body: "That 'how surprising would this be' framing is the first one that has stuck. Thank you!", parentId: mayaReply.id });
  await community.toggleHelpful(alex, mayaReply.id);
  await community.toggleHelpful(tom, mayaReply.id);
  await community.reactToPost(tom, stats.id, "helpful");
  const code = await community.createPost(priya, "computing-data", post("question", "How do you get better at reading error messages?", "Python tracebacks still look like a wall of text to me. Is there a method, or does it just come with time?"));
  await community.createComment(sam, code.id, { body: "Read from the bottom up: the last line is what went wrong, the lines above are where. Then check just that line and its inputs. Do that fifty times and it becomes automatic." });
  await community.createPost(aisha, "academic-skills", post("resource", "A one-page checklist for structuring a paragraph", "Point, evidence, explanation, link. I share this with every student I work with. Use it to check your own drafts.", "https://example.org/paragraph-checklist"));
  await community.createPost(lina, "academic-skills", post("question", "Zotero or Mendeley for a long reading list?", "I have about eighty sources and my notes are a mess. Which reference manager did you find easier to stick with?"));
  const group = await community.createStudyGroup(alex, { name: "Stats revision circle", description: "Weekly practice questions on hypothesis testing and regression. We each try them first, then compare how we got there.", subjectSlug: "statistics", capacity: 8, meetingNote: "Thursdays 17:00, online" });
  await community.joinGroup(tom, group.slug);
  await community.createPost(alex, group.slug, post("discussion", "Practice set for Thursday", "Let's each try questions 3 and 5 from the practice sheet and bring one thing we found confusing."));
  const officeHours = new Date(Date.now() + 3 * 86_400_000);
  officeHours.setUTCHours(17, 0, 0, 0);
  const event = await community.createEvent(sam, "computing-data", { title: "Office hours: SQL joins, live", description: "Bring a query you are stuck on. We will reason about it together on a practice database. Free, and no question is too basic.", startsAt: officeHours.toISOString(), durationMinutes: 45, capacity: 40, meetingUrl: "https://meet.example.org/office-hours" });
  await community.setEventRsvp(priya, event.id, true);
  await community.setEventRsvp(lina, event.id, true);
  // Content for the moderation queue: one held by screening, one reported by members.
  await community.createPost(tom, "student-lounge", post("discussion", "Anyone selling last year's answers?", "Looking for someone to write my assignment or share the answer key for the finance module, will pay."));
  const rude = await community.createPost(lina, "student-lounge", post("discussion", "Group project rant", "Honestly some people on my course should not be at university at all."));
  await moderation.reportContent(alex, { objectType: "post", objectId: rude.id, reason: "harassment", detail: "Unkind towards other students." });
  log("community: posts, replies, a study group, office hours, and two items in the moderation queue");

  /* ── Support ───────────────────────────────────────────────────────── */
  const ticket = await support.createTicket(priya, { category: "payment", subject: "Where can I find my receipt?", body: "I paid for a session yesterday and need the receipt for my records. Where do I download it?" });
  await support.replyToTicket(supportAgent, ticket.id, { body: "Hello Priya, your receipts are under Payments in your student workspace. Each one has a print view you can save as a PDF." });
  await support.createTicket(tom, { category: "account", subject: "Can I also become a tutor later?", body: "I am a student now but would like to tutor accounting next year. Do I need a second account?" });

  await payments.deliverProviderWebhooks();
  await payments.runReconciliation(finance);
  void admin;

  await mkdir(".data", { recursive: true }).catch(() => undefined);
  const credentialsPath = path.resolve(process.cwd(), "../../.data/dev-credentials.json");
  await mkdir(path.dirname(credentialsPath), { recursive: true });
  await writeFile(credentialsPath, JSON.stringify({ note: "Demo accounts only. Never use these anywhere else.", password: DEMO_PASSWORD, staff: staffSecrets }, null, 2));

  await owner.end();
  await closeDb();
  console.log(`
[seed] Done. Demo accounts (password for all: ${CUSTOM_PASSWORD ? "the AFTERCLASS_DEMO_PASSWORD you set; also saved in .data/dev-credentials.json" : DEMO_PASSWORD})

  Students   alex@${DOMAIN}  priya@${DOMAIN}  tom@${DOMAIN}  lina@${DOMAIN}
  Talent     maya@${DOMAIN}  sam@${DOMAIN}  aisha@${DOMAIN}  leo@${DOMAIN}  noah@${DOMAIN}  zara@${DOMAIN}
             kofi@${DOMAIN} (application pending)
  Partners   olivia@${DOMAIN} (owner, Northfield Tutors)  ben@${DOMAIN} (coordinator)
             hana@${DOMAIN} (Brightside Language School, awaiting verification)
  Staff      admin@  moderator@  support@  finance@  verifier@${DOMAIN}
             Staff sign-in needs a 6-digit code:  npm run dev:totp -- admin@${DOMAIN}
             (TOTP secrets are in .data/dev-credentials.json — add them to an authenticator app if you prefer)
`);
}

main().catch(async (error) => {
  console.error(`[seed] failed: ${error instanceof Error ? error.stack : String(error)}`);
  await owner?.end().catch(() => undefined);
  await closeDb().catch(() => undefined);
  process.exit(1);
});
