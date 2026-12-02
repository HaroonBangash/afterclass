/**
 * Reference data that both the interfaces and the server need to agree on.
 * The database seed (supabase/seed/reference.sql) uses the same slugs.
 */

export const POLICY_KEYS = ["terms", "privacy", "academic_integrity", "community_guidelines"] as const;
export type PolicyKey = (typeof POLICY_KEYS)[number];

/** Versions are recorded with every acceptance (AUTH-01). All four are draft templates pending legal review. */
export const CURRENT_POLICY_VERSIONS: Record<PolicyKey, string> = {
  terms: "draft-2026-12-01",
  privacy: "draft-2026-12-01",
  academic_integrity: "draft-2026-12-01",
  community_guidelines: "draft-2026-12-01",
};

export const POLICY_TITLES: Record<PolicyKey, string> = {
  terms: "Terms of Service",
  privacy: "Privacy Policy",
  academic_integrity: "Academic Integrity Policy",
  community_guidelines: "Community Guidelines",
};

export const MINIMUM_AGE = 18;

/** Launch taxonomy (BRD-001 §04). Further categories follow demand and tutor capacity. */
export const SUBJECT_CATEGORIES = [
  {
    slug: "academic-skills",
    name: "Academic skills",
    description: "Study strategies, writing structure, referencing and confident independent learning.",
    subjects: [
      { slug: "academic-writing", name: "Academic writing" },
      { slug: "study-skills", name: "Study skills & planning" },
      { slug: "referencing", name: "Referencing & citation" },
      { slug: "critical-thinking", name: "Critical thinking" },
      { slug: "presentation-skills", name: "Presentation skills" },
    ],
  },
  {
    slug: "business-quantitative",
    name: "Business & quantitative skills",
    description: "Accounting, finance, management, statistics and spreadsheet skills taught with practice examples.",
    subjects: [
      { slug: "accounting", name: "Accounting" },
      { slug: "finance", name: "Finance" },
      { slug: "economics", name: "Economics" },
      { slug: "statistics", name: "Statistics" },
      { slug: "management", name: "Management" },
      { slug: "excel", name: "Excel & spreadsheets" },
    ],
  },
  {
    slug: "computing-data",
    name: "Computing & data",
    description: "Programming, debugging technique and data tools, from first principles to confident practice.",
    subjects: [
      { slug: "python", name: "Python" },
      { slug: "r", name: "R" },
      { slug: "sql", name: "SQL" },
      { slug: "spss", name: "SPSS" },
      { slug: "power-bi", name: "Power BI" },
      { slug: "web-development", name: "Web development" },
      { slug: "data-analysis", name: "Data analysis" },
    ],
  },
] as const;

export const STUDY_LEVELS = [
  { value: "foundation", label: "Foundation / access" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate_taught", label: "Postgraduate taught" },
  { value: "postgraduate_research", label: "Postgraduate research" },
  { value: "professional", label: "Professional / adult learner" },
] as const;
export type StudyLevel = (typeof STUDY_LEVELS)[number]["value"];
export const STUDY_LEVEL_VALUES = STUDY_LEVELS.map((l) => l.value) as [StudyLevel, ...StudyLevel[]];

export const ORG_TYPES = [
  { value: "tutoring_agency", label: "Tutoring agency" },
  { value: "language_school", label: "Language school" },
  { value: "education_consultancy", label: "Education consultancy" },
  { value: "training_provider", label: "Professional training provider" },
  { value: "independent_professional", label: "Independent educational professional" },
  { value: "other", label: "Other educational organisation" },
] as const;
export type OrgType = (typeof ORG_TYPES)[number]["value"];
export const ORG_TYPE_VALUES = ORG_TYPES.map((t) => t.value) as [OrgType, ...OrgType[]];

export const LANGUAGES = [
  "English",
  "Arabic",
  "Bengali",
  "Cantonese",
  "French",
  "German",
  "Hindi",
  "Italian",
  "Mandarin",
  "Polish",
  "Portuguese",
  "Punjabi",
  "Spanish",
  "Turkish",
  "Urdu",
] as const;

export const NOTIFICATION_CATEGORIES = [
  { value: "requests", label: "Learning requests", description: "Review decisions and updates on your requests." },
  { value: "proposals", label: "Proposals", description: "New proposals and decisions on proposals you sent." },
  { value: "bookings", label: "Bookings & sessions", description: "Confirmations, schedule changes and reminders." },
  { value: "payments", label: "Payments & payouts", description: "Receipts, refunds, invoices and payout status." },
  { value: "messages", label: "Messages", description: "New messages in your conversations." },
  { value: "community", label: "Community", description: "Replies to your posts, office hours and study groups." },
  { value: "account", label: "Account & security", description: "Verification, sign-in and security notices." },
  { value: "marketing", label: "News & offers", description: "Occasional product news. Off unless you opt in." },
] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number]["value"];
export const NOTIFICATION_CATEGORY_VALUES = NOTIFICATION_CATEGORIES.map((c) => c.value) as [
  NotificationCategory,
  ...NotificationCategory[],
];
/** Security and transactional account notices cannot be switched off (AUTH-04). */
export const MANDATORY_NOTIFICATION_CATEGORIES: readonly NotificationCategory[] = ["account"];

export const REPORT_REASONS = [
  { value: "academic_misconduct", label: "Asks for or offers cheating" },
  { value: "harassment", label: "Harassment or abuse" },
  { value: "scam", label: "Scam, spam or off-platform payment" },
  { value: "private_information", label: "Shares private information" },
  { value: "restricted_material", label: "Shares restricted or copyrighted material" },
  { value: "inaccurate", label: "Misleading or false claim" },
  { value: "other", label: "Something else" },
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number]["value"];
export const REPORT_REASON_VALUES = REPORT_REASONS.map((r) => r.value) as [ReportReason, ...ReportReason[]];

export const SUPPORT_CATEGORIES = [
  { value: "account", label: "Account or sign-in" },
  { value: "booking", label: "A booking or session" },
  { value: "payment", label: "Payment, refund or invoice" },
  { value: "payout", label: "Payouts and earnings" },
  { value: "safety", label: "Safety or integrity concern" },
  { value: "privacy", label: "Privacy or my data" },
  { value: "other", label: "Something else" },
] as const;
export type SupportCategory = (typeof SUPPORT_CATEGORIES)[number]["value"];
export const SUPPORT_CATEGORY_VALUES = SUPPORT_CATEGORIES.map((c) => c.value) as [SupportCategory, ...SupportCategory[]];

export const REACTION_KINDS = ["like", "helpful", "celebrate"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const POST_KINDS = ["discussion", "question", "resource", "win"] as const;
export type PostKind = (typeof POST_KINDS)[number];

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

/** Operational defaults. Each is a row in the `settings` table and can be changed by an administrator. */
export const DEFAULT_SETTINGS = {
  "marketplace.proposal_moderation": "manual" as "manual" | "auto_when_clear",
  "marketplace.request_expiry_days": 14,
  "marketplace.proposal_expiry_days": 7,
  "marketplace.max_open_proposals_per_request": 12,
  "booking.completion_window_days": 3,
  "booking.dispute_window_days": 7,
  "booking.full_refund_notice_hours": 24,
  "booking.late_cancel_refund_bps": 5000,
  "payments.payout_release": "manual" as "manual" | "auto",
  "payments.currency": "GBP",
  "community.new_post_hold_for_flags": true,
} as const;
export type SettingKey = keyof typeof DEFAULT_SETTINGS;
