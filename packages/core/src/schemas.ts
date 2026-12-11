/**
 * Input validation shared by the API, the web forms and the mobile app.
 * The server always re-validates; client-side use is for early feedback only.
 */
import { z } from "zod";
import {
  MINIMUM_AGE,
  NOTIFICATION_CATEGORY_VALUES,
  ORG_TYPE_VALUES,
  POST_KINDS,
  REACTION_KINDS,
  REPORT_REASON_VALUES,
  STUDY_LEVEL_VALUES,
  SUPPORT_CATEGORY_VALUES,
} from "./catalog";
import { MAX_BASE_MINOR, MIN_BASE_MINOR } from "./money";
import { ORG_ROLES, STAFF_ROLES } from "./permissions";

/**
 * A schema's parsed output, with keys that may be `undefined` made optional so callers
 * (services, tests, forms) do not have to spell out every absent optional field.
 */
export type Parsed<S extends z.ZodType> = Loose<z.infer<S>>;
type Loose<T> = T extends readonly unknown[]
  ? T
  : T extends object
    ? { [K in keyof T as undefined extends T[K] ? never : K]: Loose<T[K]> } & { [K in keyof T as undefined extends T[K] ? K : never]?: Loose<T[K]> }
    : T;

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined));

export const idSchema = z.uuid();
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email({ message: "Enter a valid email address" }));

/**
 * Passwords: length over composition rules (NIST SP 800-63B). 12+ characters,
 * compared against a small list of the most common passwords on the server.
 */
export const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters")
  .max(128, "Use at most 128 characters");

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat("en-GB", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone");

export function ageOn(dateOfBirth: string, today: Date = new Date()): number {
  const [y, m, d] = dateOfBirth.split("-").map(Number) as [number, number, number];
  let age = today.getUTCFullYear() - y;
  const beforeBirthday =
    today.getUTCMonth() + 1 < m || (today.getUTCMonth() + 1 === m && today.getUTCDate() < d);
  if (beforeBirthday) age -= 1;
  return age;
}

export const dateOfBirthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter your date of birth")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Enter a real date")
  .refine((v) => ageOn(v) >= MINIMUM_AGE, `AfterClass is for adults aged ${MINIMUM_AGE} and over`)
  .refine((v) => ageOn(v) < 120, "Enter a real date");

export const attributionSchema = z
  .object({
    source: optionalText(80),
    medium: optionalText(80),
    campaign: optionalText(120),
    referrer: optionalText(200),
  })
  .optional();

export const registerSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: text(2, 60),
  dateOfBirth: dateOfBirthSchema,
  roleIntent: z.enum(["student", "talent", "partner"]),
  acceptPolicies: z.literal(true, { message: "You need to accept the policies to continue" }),
  marketingConsent: z.boolean().default(false),
  analyticsConsent: z.boolean().default(false),
  attribution: attributionSchema,
});
export type RegisterInput = Parsed<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1).max(128),
  client: z.enum(["web", "mobile"]).default("web"),
  deviceLabel: optionalText(80),
  /** Which door the person used ("Sign in as a client" / "as an expert"). Checked against the account (D-044). */
  as: z.enum(["client", "expert"]).optional(),
});
export type LoginInput = Parsed<typeof loginSchema>;

export const mfaCodeSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^(\d{6}|[a-z0-9]{5}-[a-z0-9]{5})$/i, "Enter the 6-digit code or a recovery code"),
});

export const passwordResetRequestSchema = z.object({ email: emailSchema });
export const passwordResetConfirmSchema = z.object({ token: text(20, 200), password: passwordSchema });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: passwordSchema });
export const tokenSchema = z.object({ token: text(20, 200) });

export const profileUpdateSchema = z.object({
  displayName: text(2, 60),
  bio: optionalText(600),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  timezone: timezoneSchema.optional(),
  studyLevel: z.enum(STUDY_LEVEL_VALUES).optional(),
  institution: optionalText(120),
  interests: z.array(z.string().max(60)).max(12).default([]),
});
export type ProfileUpdateInput = Parsed<typeof profileUpdateSchema>;

export const consentSchema = z.object({ marketingConsent: z.boolean(), analyticsConsent: z.boolean() });

export const notificationPreferencesSchema = z.object({
  preferences: z
    .array(
      z.object({
        category: z.enum(NOTIFICATION_CATEGORY_VALUES),
        inApp: z.boolean(),
        email: z.boolean(),
        push: z.boolean(),
      }),
    )
    .max(NOTIFICATION_CATEGORY_VALUES.length),
});

export const accountDeletionSchema = z.object({
  password: z.string().min(1).max(128),
  confirm: z.literal("DELETE", { message: "Type DELETE to confirm" }),
  reason: optionalText(500),
});

/* ───────────── Talent ───────────── */

export const talentProfileSchema = z.object({
  displayName: text(2, 60),
  headline: text(10, 120),
  bio: text(80, 2000),
  qualifications: text(10, 1500),
  teachingExperience: text(10, 1500),
  languages: z.array(z.string().max(40)).min(1).max(8),
  hourlyRateMinor: z.number().int().min(MIN_BASE_MINOR).max(50_000),
  timezone: timezoneSchema,
  skills: z.array(z.string().max(60)).min(1).max(10),
});
export type TalentProfileInput = Parsed<typeof talentProfileSchema>;

export const talentApplicationSubmitSchema = z.object({
  statement: text(40, 2000),
  integrityAgreement: z.literal(true, { message: "You must agree to the integrity standards" }),
  rightToWorkConfirmed: z.literal(true, { message: "Confirm you are entitled to provide these services" }),
});

export const portfolioItemSchema = z.object({
  kind: z.enum(["qualification", "experience", "portfolio"]),
  title: text(3, 140),
  organisation: optionalText(140),
  description: optionalText(800),
  startYear: z.number().int().min(1960).max(2100).optional(),
  endYear: z.number().int().min(1960).max(2100).optional(),
});

export const availabilitySchema = z.object({
  slots: z
    .array(
      z
        .object({
          weekday: z.number().int().min(0).max(6),
          startMinute: z.number().int().min(0).max(1439),
          endMinute: z.number().int().min(1).max(1440),
        })
        .refine((s) => s.endMinute > s.startMinute, "End must be after start"),
    )
    .max(42),
});

export const serviceListingSchema = z.object({
  subjectSlug: text(1, 60),
  title: text(8, 120),
  description: text(60, 2000),
  outcomes: text(20, 1000),
  format: z.enum(["one_to_one", "small_group"]),
  sessionMinutes: z.number().int().min(30).max(180),
  priceMinor: z.number().int().min(MIN_BASE_MINOR).max(MAX_BASE_MINOR),
  cancellationTerms: optionalText(600),
});
export type ServiceListingInput = Parsed<typeof serviceListingSchema>;

/* ───────────── Partner organisations ───────────── */

export const orgApplicationSchema = z.object({
  legalName: text(2, 160),
  tradingName: optionalText(160),
  country: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Use a two-letter country code"),
  orgType: z.enum(ORG_TYPE_VALUES),
  website: z
    .string()
    .trim()
    .max(200)
    .refine((v) => v === "" || /^https?:\/\/[^\s]+\.[^\s]+$/i.test(v), "Enter a full web address starting with https://")
    .optional()
    .transform((v) => (v ? v : undefined)),
  registrationNumber: optionalText(60),
  serviceDescription: text(80, 2000),
  learnerAuthorisationProcess: text(40, 1500),
  representativeRole: text(2, 100),
  billingEmail: emailSchema,
  authorityConfirmed: z.literal(true, { message: "Confirm you are authorised to act for this organisation" }),
  integrityConfirmed: z.literal(true, { message: "Confirm the organisation does not provide prohibited services" }),
});
export type OrgApplicationInput = Parsed<typeof orgApplicationSchema>;

export const orgSettingsSchema = z.object({
  tradingName: optionalText(160),
  website: orgApplicationSchema.shape.website,
  billingEmail: emailSchema,
  billingAddress: optionalText(400),
  vatNumber: optionalText(40),
});

export const orgInviteSchema = z.object({
  email: emailSchema,
  role: z.enum(ORG_ROLES).refine((r) => r !== "owner", "Ownership is transferred, not invited"),
});

export const orgMemberRoleSchema = z.object({ role: z.enum(ORG_ROLES) });

export const learnerRefSchema = z.object({
  /** Internal label for the partner's own coordination. Must not be a real name. */
  label: optionalText(60),
  purpose: text(10, 600),
  authorityBasis: z.enum(["written_consent", "service_agreement", "enrolment_terms"]),
  authorityReference: text(3, 160),
  institutionalLimits: text(3, 800),
  dataSharingBasis: text(10, 600),
  adultConfirmed: z.literal(true, { message: "The learner must be an adult aged 18 or over" }),
  learnerInformed: z.literal(true, { message: "The learner must know AfterClass specialists are involved" }),
  authorityExpiresAt: z.iso.date().optional(),
});
export type LearnerRefInput = Parsed<typeof learnerRefSchema>;

/* ───────────── Marketplace ───────────── */

export const requestSchema = z.object({
  subjectSlug: text(1, 60),
  title: text(8, 120),
  learningGoal: text(40, 3000),
  level: z.enum(STUDY_LEVEL_VALUES),
  institutionalRules: text(3, 1000),
  preferredTimes: text(3, 300),
  timezone: timezoneSchema,
  budgetMinor: z.number().int().min(MIN_BASE_MINOR).max(MAX_BASE_MINOR),
  sessionCount: z.number().int().min(1).max(20).default(1),
  integrityAck: z.literal(true, { message: "Confirm this is permitted learning support" }),
  orgId: idSchema.optional(),
  learnerRefId: idSchema.optional(),
  directTalentId: idSchema.optional(),
  listingId: idSchema.optional(),
});
export type RequestInput = Parsed<typeof requestSchema>;

export const proposalSchema = z.object({
  learningPlan: text(60, 3000),
  scope: text(20, 1500),
  sessionCount: z.number().int().min(1).max(20),
  sessionMinutes: z.number().int().min(30).max(180),
  availabilityNote: text(3, 300),
  baseMinor: z.number().int().min(MIN_BASE_MINOR).max(MAX_BASE_MINOR),
  expiresInDays: z.number().int().min(1).max(30).default(7),
});
export type ProposalInput = Parsed<typeof proposalSchema>;

export const moderationDecisionSchema = z.object({
  decision: z.enum(["approve", "clarify", "reject"]),
  reason: text(5, 1000),
});
export type ModerationDecisionInput = Parsed<typeof moderationDecisionSchema>;

export const reasonSchema = z.object({ reason: text(5, 1000) });
export const optionalReasonSchema = z.object({ reason: optionalText(1000) });

/* ───────────── Bookings ───────────── */

export const scheduleSessionSchema = z.object({
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int().min(30).max(240),
  timezone: timezoneSchema,
  meetingUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || /^https:\/\/[^\s]+$/i.test(v), "Use a secure https:// meeting link")
    .optional()
    .transform((v) => (v ? v : undefined)),
});
export type ScheduleSessionInput = Parsed<typeof scheduleSessionSchema>;

export const deliverySchema = z.object({
  summary: text(30, 2000),
  attended: z.boolean().default(true),
});

export const disputeSchema = z.object({
  category: z.enum(["not_delivered", "quality", "scope", "conduct", "integrity", "other"]),
  detail: text(30, 3000),
});
export type DisputeInput = Parsed<typeof disputeSchema>;

export const cancelBookingSchema = z.object({ reason: text(5, 1000) });

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: optionalText(1500),
});
export type ReviewInput = Parsed<typeof reviewSchema>;

/* ───────────── Messaging & community ───────────── */

export const messageSchema = z.object({
  body: text(1, 4000),
  attachmentIds: z.array(idSchema).max(5).default([]),
});

export const postSchema = z.object({
  kind: z.enum(POST_KINDS).default("discussion"),
  title: text(6, 140),
  body: text(10, 6000),
  linkUrl: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || /^https:\/\/[^\s]+$/i.test(v), "Use a full https:// link")
    .optional()
    .transform((v) => (v ? v : undefined)),
  rulesAck: z.literal(true, { message: "Confirm your post follows the community guidelines" }),
});
export type PostInput = Parsed<typeof postSchema>;

export const commentSchema = z.object({
  body: text(1, 3000),
  parentId: idSchema.optional(),
});

export const reactionSchema = z.object({ kind: z.enum(REACTION_KINDS) });

export const studyGroupSchema = z.object({
  name: text(4, 80),
  description: text(20, 800),
  subjectSlug: optionalText(60),
  capacity: z.number().int().min(2).max(50).default(12),
  meetingNote: optionalText(200),
});

export const eventSchema = z.object({
  title: text(6, 140),
  description: text(20, 1500),
  startsAt: z.iso.datetime({ offset: true }),
  durationMinutes: z.number().int().min(15).max(180),
  capacity: z.number().int().min(2).max(500).default(50),
  meetingUrl: scheduleSessionSchema.shape.meetingUrl,
});

/** Project board (D-043): one plain-language box, an optional area and an optional budget note. */
export const PROJECT_CATEGORIES = ["data-ai", "software", "security", "research", "business", "creative", "other"] as const;
export const projectPostSchema = z.object({
  body: text(15, 2000),
  category: z.enum(PROJECT_CATEGORIES).optional().or(z.literal("").transform(() => undefined)),
  budget: optionalText(80),
});
export type ProjectPostInput = Parsed<typeof projectPostSchema>;

export const reportSchema = z.object({
  objectType: z.enum(["post", "comment", "message", "review", "profile", "listing", "project_post"]),
  objectId: idSchema,
  reason: z.enum(REPORT_REASON_VALUES),
  detail: optionalText(1000),
});
export type ReportInput = Parsed<typeof reportSchema>;

export const supportTicketSchema = z.object({
  category: z.enum(SUPPORT_CATEGORY_VALUES),
  subject: text(5, 140),
  body: text(20, 4000),
  bookingId: idSchema.optional(),
  orgId: idSchema.optional(),
});

export const ticketReplySchema = z.object({ body: text(1, 4000), internal: z.boolean().default(false) });

/* ───────────── Staff / operations ───────────── */

export const verificationDecisionSchema = z.object({
  decision: z.enum(["approve", "clarify", "reject"]),
  reason: text(5, 1500),
});

export const disputeResolutionSchema = z.object({
  outcome: z.enum(["release_to_talent", "full_refund", "partial_refund"]),
  refundMinor: z.number().int().positive().optional(),
  reason: text(10, 2000),
});
export type DisputeResolutionInput = Parsed<typeof disputeResolutionSchema>;

export const refundDecisionSchema = z.object({
  approve: z.boolean(),
  refundMinor: z.number().int().positive().optional(),
  reason: text(10, 2000),
});

export const feeScheduleSchema = z.object({
  talentFeeBps: z.number().int().min(0).max(5000),
  buyerFeeBps: z.number().int().min(0).max(2000),
  appliesTo: z.enum(["all", "student", "partner"]).default("all"),
  reason: text(10, 1000),
});

export const suspendSchema = z.object({ reason: text(10, 1000) });

export const staffInviteSchema = z.object({
  email: emailSchema,
  displayName: text(2, 60),
  roles: z.array(z.enum(STAFF_ROLES)).min(1),
});

export const moderationActionSchema = z.object({
  action: z.enum(["dismiss", "hide", "remove", "restore", "warn", "escalate"]),
  reason: text(5, 1000),
});

export const settingUpdateSchema = z.object({
  key: text(3, 80),
  value: z.union([z.string().max(200), z.number(), z.boolean()]),
  reason: text(5, 500),
});

export const pageSchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(100_000).default(0),
});
