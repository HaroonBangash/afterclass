/**
 * Response and request shapes of the AfterClass v1 API.
 *
 * The server is the source of truth. `packages/server/test/api-contract.ts`
 * asserts at compile time that every server view type is assignable to the
 * type declared here, so a server change that would break a client fails
 * `npm run typecheck` rather than failing at runtime on someone's phone.
 *
 * All timestamps are ISO-8601 strings; all amounts are integer minor units.
 */
import type {
  BookingState,
  FeeBreakdown,
  NotificationCategory,
  OrgRole,
  OrganisationState,
  ReactionKind,
  ReportReason,
  ScreeningResult,
  StaffRole,
  StudyLevel,
  SupportCategory,
  VerificationState,
  Workspace,
} from "@afterclass/core";

export type { FeeBreakdown, ScreeningResult, Workspace };

/* ───────────── Session and account ───────────── */

export interface Membership {
  orgId: string;
  orgName: string;
  role: OrgRole;
  orgStatus: OrganisationState;
}

export interface WorkspaceOption {
  workspace: Workspace;
  label: string;
  path: string;
  status: string;
}

export interface SessionSummary {
  accountId: string;
  kind: "member" | "staff";
  email: string;
  displayName: string;
  status: "active" | "suspended" | "closed";
  emailVerified: boolean;
  timezone: string;
  isStudent: boolean;
  talentStatus: VerificationState | null;
  staffRoles: StaffRole[];
  memberships: Membership[];
  mfaEnrolled: boolean;
  mfaVerified: boolean;
  workspaces: WorkspaceOption[];
}

export interface LoginResult {
  accountId: string;
  kind: "member" | "staff";
  expiresAt: string;
  mfaRequired: boolean;
  mfaEnrolmentRequired: boolean;
  /** Present for native clients only; browsers receive an HttpOnly cookie instead. */
  token?: string;
}

export interface ProfileView {
  id: string;
  email: string;
  display_name: string;
  bio: string;
  country: string | null;
  timezone: string;
  study_level: string | null;
  institution: string | null;
  avatar_hue: number;
  marketing_consent: boolean;
  analytics_consent: boolean;
  email_verified_at: string | null;
  created_at: string;
  interests: string[];
  mfa_enabled: boolean;
}

export interface MeResponse {
  session: SessionSummary;
  profile: ProfileView;
  unreadNotifications: number;
  unreadMessages: number;
}

export interface AuthSessionView {
  id: string;
  client: string;
  device_label: string | null;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
}

export interface NotificationView {
  id: string;
  category: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationPreferenceView {
  category: NotificationCategory;
  label: string;
  description: string;
  mandatory: boolean;
  inApp: boolean;
  email: boolean;
  push: boolean;
}

export interface ModerationDecisionView {
  id: string;
  object_type: string;
  action: string;
  decision_reason: string | null;
  decided_at: string;
  appeal_status: string | null;
}

/* ───────────── Catalogue and talent ───────────── */

export interface SubjectCategory {
  slug: string;
  name: string;
  description: string;
  subjects: ReadonlyArray<{ slug: string; name: string }>;
}

export interface TalentCard {
  account_id: string;
  display_name: string;
  headline: string;
  hourly_rate_minor: number;
  currency: string;
  timezone: string;
  languages: string[];
  avatar_hue: number;
  verified_at: string | null;
  skills: string[];
  rating_avg: number | null;
  rating_count: number;
  completed_bookings: number;
  has_availability: boolean;
  is_new: boolean;
  score: number;
}

export interface TalentSkillView {
  slug: string;
  name: string;
  category: string;
  verified: boolean;
}

export interface PortfolioItemView {
  id: string;
  kind: string;
  title: string;
  organisation: string | null;
  description: string | null;
  start_year: number | null;
  end_year: number | null;
  verified: boolean;
}

export interface AvailabilitySlot {
  weekday: number;
  start_minute: number;
  end_minute: number;
}

export interface ListingView {
  id: string;
  talent_id: string;
  talent_name: string;
  subject: string;
  subject_slug: string;
  category: string;
  title: string;
  description: string;
  outcomes: string;
  format: string;
  session_minutes: number;
  price_minor: number;
  currency: string;
  cancellation_terms: string | null;
  state: string;
  moderation_reason: string | null;
  updated_at: string;
}

export interface PublicReview {
  id: string;
  rating: number;
  body: string | null;
  created_at: string;
  author: string;
}

export interface PublicTalentProfile extends TalentCard {
  bio: string;
  qualifications: string;
  teaching_experience: string;
  portfolio: PortfolioItemView[];
  availability: AvailabilitySlot[];
  reviews: PublicReview[];
  listings: ListingView[];
}

export interface MyTalentProfile {
  account_id: string;
  display_name: string;
  headline: string;
  bio: string;
  qualifications: string;
  teaching_experience: string;
  languages: string[];
  hourly_rate_minor: number | null;
  currency: string;
  timezone: string;
  verification_status: string;
  verified_at: string | null;
  payout_ready: boolean;
  skills: TalentSkillView[];
  portfolio: PortfolioItemView[];
  availability: AvailabilitySlot[];
  latestCase: { id: string; status: string; decision_reason: string | null; submitted_at: string; decided_at: string | null } | null;
}

export interface TalentOverview {
  opportunities: number;
  proposalsOpen: number;
  proposalsAwaitingReview: number;
  activeBookings: number;
  awaitingConfirmation: number;
  earnedMinor: number;
  pendingMinor: number;
  ratingAvg: number | null;
  ratingCount: number;
}

export interface TalentPerformance {
  proposalsSent: number;
  proposalsSelected: number;
  winRate: number | null;
  bookingsCompleted: number;
  bookingsCancelled: number;
  disputesUpheld: number;
  completionRate: number | null;
  ratingAvg: number | null;
  ratingCount: number;
  ratingBreakdown: Array<{ rating: number; count: number }>;
  earningsByMonth: Array<{ month: string; net_minor: number; bookings: number }>;
}

export interface PayoutOnboardingResult {
  accountRef: string;
  simulated: boolean;
}

/* ───────────── Requests and proposals ───────────── */

export interface RequestView {
  id: string;
  buyer_id: string;
  buyer_type: "student" | "partner";
  org_id: string | null;
  learner_ref_id: string | null;
  learner_pseudonym: string | null;
  subject: string;
  subject_slug: string;
  category: string;
  title: string;
  learning_goal: string;
  level: string;
  institutional_rules: string;
  preferred_times: string;
  timezone: string;
  session_count: number;
  budget_minor: number;
  currency: string;
  state: string;
  revision: number;
  direct_talent_id: string | null;
  direct_talent_name: string | null;
  moderation_reason: string | null;
  submitted_at: string | null;
  opened_at: string | null;
  expires_at: string | null;
  created_at: string;
  proposal_count: number;
}

export interface OpportunityView {
  id: string;
  buyer_type: "student" | "partner";
  subject: string;
  subject_slug: string;
  category: string;
  title: string;
  learning_goal: string;
  level: string;
  institutional_rules: string;
  preferred_times: string;
  timezone: string;
  session_count: number;
  budget_minor: number;
  currency: string;
  revision: number;
  direct: boolean;
  opened_at: string | null;
  expires_at: string | null;
  competing_proposals: number;
  my_proposal_id: string | null;
  my_proposal_state: string | null;
  my_proposal_moderation: string | null;
}

export interface ProposalView {
  id: string;
  request_id: string;
  request_title: string;
  request_state: string;
  subject: string;
  talent_id: string;
  talent_name: string;
  talent_headline: string;
  talent_avatar_hue: number;
  talent_rating_avg: number | null;
  talent_rating_count: number;
  talent_completed: number;
  learning_plan: string;
  scope: string;
  session_count: number;
  session_minutes: number;
  availability_note: string;
  base_minor: number;
  currency: string;
  expires_at: string;
  expired: boolean;
  state: string;
  moderation_state: string;
  moderation_reason: string | null;
  request_revision: number;
  created_at: string;
}

export interface ComparableProposal extends ProposalView {
  fees: FeeBreakdown;
  talent_skills: string[];
  selectable: boolean;
}

/* ───────────── Bookings ───────────── */

export type BookingPerspective = "buyer" | "talent" | "staff";

export interface BookingSessionView {
  id: string;
  starts_at: string;
  ends_at: string;
  timezone: string;
  status: string;
  proposed_by: string;
  proposed_by_me: boolean;
  note: string | null;
  replaces_session_id: string | null;
}

export interface TransitionRecord {
  from_state: string | null;
  to_state: string;
  actor_kind: string;
  actor_name: string | null;
  reason: string | null;
  created_at: string;
}

export interface BookingView {
  id: string;
  request_id: string;
  state: BookingState;
  perspective: BookingPerspective;
  buyer_type: "student" | "partner";
  org_id: string | null;
  title: string;
  subject: string;
  scope: Record<string, unknown>;
  policy_version: string;
  currency: string;
  base_minor: number;
  buyer_fee_minor: number | null;
  total_minor: number | null;
  talent_fee_minor: number | null;
  talent_net_minor: number | null;
  fee_rates: { talentFeeBps: number; buyerFeeBps: number; taxBps: number };
  talent_id: string;
  talent_name: string;
  buyer_label: string;
  learner_pseudonym: string | null;
  meeting_url: string | null;
  delivered_at: string | null;
  delivery_summary: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  conversation_id: string | null;
  payment: { state: string; amount_minor: number; refunded_minor: number } | null;
  payout: { state: string; amount_minor: number; hold_reason: string | null; failure_reason: string | null } | null;
  open_case: { id: string; kind: string; state: string; category: string | null; detail: string; created_at: string } | null;
  last_case: { kind: string; outcome: string | null; decision_reason: string | null; decided_at: string | null } | null;
  sessions: BookingSessionView[];
  history: TransitionRecord[];
  my_review: { rating: number; body: string | null } | null;
  can: {
    pay: boolean;
    proposeSession: boolean;
    markDelivered: boolean;
    confirmCompletion: boolean;
    cancel: boolean;
    dispute: boolean;
    review: boolean;
  };
}

export interface BookingListItem {
  id: string;
  state: BookingState;
  title: string;
  subject: string;
  talent_name: string;
  buyer_label: string;
  learner_pseudonym: string | null;
  currency: string;
  base_minor: number;
  total_minor: number;
  talent_net_minor: number;
  next_session_at: string | null;
  created_at: string;
  open_case: boolean;
}

export interface CheckoutStart {
  checkoutUrl: string;
  attemptId: string;
  /** True while only the simulated provider exists: no real money moves. */
  simulated: boolean;
  totalMinor: number;
  currency: string;
}

export interface ReviewView {
  id: string;
  booking_id: string;
  rating: number;
  body: string | null;
  created_at: string;
  booking_title: string;
  author_label: string;
  direction: string;
}

/* ───────────── Payments ───────────── */

export interface PaymentHistoryItem {
  id: string;
  booking_id: string;
  booking_title: string;
  amount_minor: number;
  refunded_minor: number;
  currency: string;
  state: string;
  created_at: string;
  captured_at: string | null;
  provider: string;
}

export interface InvoiceLine {
  description: string;
  amount_minor: number;
}

export interface InvoiceView {
  id: string;
  number: string;
  kind: string;
  booking_id: string;
  currency: string;
  lines: InvoiceLine[];
  subtotal_minor: number;
  tax_minor: number;
  total_minor: number;
  billed_to: Record<string, unknown>;
  issued_at: string;
  booking_title: string;
}

export interface EarningView {
  transfer_id: string;
  booking_id: string;
  booking_title: string;
  booking_state: string;
  gross_minor: number;
  commission_minor: number;
  net_minor: number;
  payable_minor: number;
  currency: string;
  state: string;
  hold_reason: string | null;
  failure_reason: string | null;
  provider_ref: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface EarningsResponse {
  items: EarningView[];
  summary: { paidMinor: number; upcomingMinor: number; heldMinor: number; payoutReady: boolean };
}

/* ───────────── Partner organisations ───────────── */

export interface OrganisationView {
  id: string;
  legal_name: string;
  trading_name: string | null;
  country: string;
  org_type: string;
  website: string | null;
  registration_number: string | null;
  service_description: string;
  learner_authorisation_process: string;
  representative_role: string;
  billing_email: string;
  billing_address: string | null;
  vat_number: string | null;
  status: string;
  status_reason: string | null;
  approved_at: string | null;
  created_at: string;
  myRole: OrgRole;
}

export interface OrgOverview {
  activeBookings: number;
  openRequests: number;
  proposalsToReview: number;
  completedBookings: number;
  spendMinor: number;
  learnerRefs: number;
  teamSize: number;
}

export interface OrgSpending {
  byMonth: Array<{ month: string; spend_minor: number; bookings: number }>;
  bySubject: Array<{ subject: string; spend_minor: number; bookings: number }>;
}

export interface MemberView {
  account_id: string;
  display_name: string;
  email: string;
  role: OrgRole;
  status: string;
  created_at: string;
}

export interface InvitationView {
  id: string;
  email: string;
  role: string;
  expires_at: string;
  created_at: string;
  state: "pending" | "accepted" | "revoked" | "expired";
}

export interface TeamResponse {
  members: MemberView[];
  invitations: InvitationView[];
}

export interface LearnerRefView {
  id: string;
  pseudonym: string;
  label: string | null;
  purpose: string;
  authority_basis: string;
  authority_reference: string;
  institutional_limits: string;
  data_sharing_basis: string;
  authority_expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
  usable: boolean;
}

export interface PreferredTalentCard extends TalentCard {
  note: string | null;
}

/* ───────────── Messaging ───────────── */

export interface ConversationSummary {
  id: string;
  subject: string;
  counterpart: string;
  booking_id: string | null;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread: number;
}

export interface MessageAttachment {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
}

export interface MessageView {
  id: string;
  sender_id: string;
  sender_name: string;
  mine: boolean;
  body: string;
  created_at: string;
  attachments: MessageAttachment[];
}

export interface ConversationView {
  id: string;
  subject: string;
  side: "talent" | "buyer";
  counterpart: string;
  booking_id: string | null;
  /** Set for a thread about a proposal; null for a project-board thread. */
  proposal_id: string | null;
  /** Set for a thread a specialist opened from a project-board post (D-043). */
  project_post_id: string | null;
  org_id: string | null;
  can_send: boolean;
  messages: MessageView[];
}

/** Project board (D-043). */
export interface ProjectPostView {
  id: string;
  body: string;
  category: string | null;
  budget: string | null;
  status: string;
  response_count: number;
  created_at: string;
  author_id: string;
  author_name: string;
  author_hue: number;
  mine: boolean;
  my_conversation_id: string | null;
}

export interface ProjectResponse {
  conversation_id: string;
  specialist_id: string;
  specialist_name: string;
  headline: string | null;
  last_message_at: string | null;
}

export interface StoredFile {
  id: string;
  name: string;
  /** Only "clean" files can be attached or downloaded. */
  scanState: "clean" | "pending" | "infected" | "failed" | "rejected";
  reason?: string;
}

export interface DownloadLink {
  url: string;
  expiresAt: string;
}

/* ───────────── Community ───────────── */

export interface GroupView {
  id: string;
  slug: string;
  name: string;
  description: string;
  kind: "subject" | "lounge" | "study_group";
  accent: string;
  capacity: number | null;
  meeting_note: string | null;
  member_count: number;
  post_count: number;
  joined: boolean;
  is_host: boolean;
}

export interface PostView {
  id: string;
  group_slug: string;
  group_name: string;
  group_accent: string;
  author_id: string;
  author_name: string;
  author_hue: number;
  author_is_talent: boolean;
  kind: string;
  title: string;
  body: string;
  link_url: string | null;
  status: string;
  comment_count: number;
  reaction_count: number;
  my_reaction: ReactionKind | null;
  saved: boolean;
  mine: boolean;
  created_at: string;
  edited_at: string | null;
}

export interface CommentView {
  id: string;
  parent_id: string | null;
  author_id: string;
  author_name: string;
  author_hue: number;
  author_is_talent: boolean;
  body: string;
  helpful_count: number;
  my_helpful: boolean;
  mine: boolean;
  created_at: string;
  replies: CommentView[];
}

export interface PostDetail {
  post: PostView;
  comments: CommentView[];
}

export interface EventView {
  id: string;
  group_slug: string;
  group_name: string;
  kind: "office_hours" | "study_session";
  title: string;
  description: string;
  starts_at: string;
  ends_at: string;
  host_id: string;
  host_name: string;
  host_is_talent: boolean;
  capacity: number;
  attending: number;
  going: boolean;
  is_host: boolean;
  meeting_url: string | null;
}

export interface MemberCard {
  id: string;
  display_name: string;
  bio: string;
  avatar_hue: number;
  study_level: string | null;
  created_at: string;
  is_talent: boolean;
  blocked_by_me: boolean;
  groups: Array<{ slug: string; name: string }>;
}

export interface CommunityPulse {
  joinedGroups: number;
  unreadReplies: number;
  upcomingEvents: number;
}

export interface BlockedAccount {
  account_id: string;
  display_name: string;
  created_at: string;
}

/* ───────────── Support ───────────── */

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

export interface TicketMessage {
  id: string;
  author_name: string;
  from_staff: boolean;
  internal: boolean;
  body: string;
  created_at: string;
}

export interface TicketDetail extends TicketView {
  messages: TicketMessage[];
  requester_id: string;
}

/* ───────────── Request bodies ─────────────
 * Shapes the client sends. The server validates everything again with the
 * zod schemas in @afterclass/core; these exist for editor help only.
 */

export interface RegisterBody {
  email: string;
  password: string;
  displayName: string;
  /** YYYY-MM-DD */
  dateOfBirth: string;
  roleIntent: "student" | "talent" | "partner";
  acceptPolicies: true;
  marketingConsent?: boolean;
  analyticsConsent?: boolean;
}

export interface ProfileBody {
  displayName: string;
  bio?: string;
  country?: string;
  timezone?: string;
  studyLevel?: StudyLevel;
  institution?: string;
  interests?: string[];
}

export interface NotificationPreferenceBody {
  category: NotificationCategory;
  inApp: boolean;
  email: boolean;
  push: boolean;
}

export interface RequestBody {
  subjectSlug: string;
  title: string;
  learningGoal: string;
  level: StudyLevel;
  institutionalRules: string;
  preferredTimes: string;
  timezone: string;
  budgetMinor: number;
  sessionCount?: number;
  integrityAck: true;
  orgId?: string;
  learnerRefId?: string;
  directTalentId?: string;
  listingId?: string;
}

export interface ProposalBody {
  learningPlan: string;
  scope: string;
  sessionCount: number;
  sessionMinutes: number;
  availabilityNote: string;
  baseMinor: number;
  expiresInDays?: number;
}

export interface TalentProfileBody {
  displayName: string;
  headline: string;
  bio: string;
  qualifications: string;
  teachingExperience: string;
  languages: string[];
  hourlyRateMinor: number;
  timezone: string;
  skills: string[];
}

export interface PortfolioItemBody {
  kind: "qualification" | "experience" | "portfolio";
  title: string;
  organisation?: string;
  description?: string;
  startYear?: number;
  endYear?: number;
}

export interface EvidenceBody {
  kind: "identity" | "qualification" | "teaching" | "other";
  description: string;
  referenceUrl?: string;
  fileId?: string;
}

export interface TalentApplicationBody {
  statement: string;
  integrityAgreement: true;
  rightToWorkConfirmed: true;
  evidence: EvidenceBody[];
}

export interface SessionProposalBody {
  /** ISO-8601 with offset. */
  startsAt: string;
  durationMinutes: number;
  timezone: string;
  meetingUrl?: string;
  replacesSessionId?: string;
}

export interface DisputeBody {
  category: "not_delivered" | "quality" | "scope" | "conduct" | "integrity" | "other";
  detail: string;
}

export interface OrgApplicationBody {
  legalName: string;
  tradingName?: string;
  country: string;
  orgType: string;
  website?: string;
  registrationNumber?: string;
  serviceDescription: string;
  learnerAuthorisationProcess: string;
  representativeRole: string;
  billingEmail: string;
  authorityConfirmed: true;
  integrityConfirmed: true;
}

export interface OrgSettingsBody {
  tradingName?: string;
  website?: string;
  billingEmail: string;
  billingAddress?: string;
  vatNumber?: string;
}

export interface LearnerRefBody {
  label?: string;
  purpose: string;
  authorityBasis: "written_consent" | "service_agreement" | "enrolment_terms";
  authorityReference: string;
  institutionalLimits: string;
  dataSharingBasis: string;
  adultConfirmed: true;
  learnerInformed: true;
  /** YYYY-MM-DD */
  authorityExpiresAt?: string;
}

export interface PostBody {
  kind?: "discussion" | "question" | "resource" | "win";
  title: string;
  body: string;
  linkUrl?: string;
  rulesAck: true;
}

export interface StudyGroupBody {
  name: string;
  description: string;
  subjectSlug?: string;
  capacity?: number;
  meetingNote?: string;
}

export interface ReportBody {
  objectType: "post" | "comment" | "message" | "review" | "profile" | "listing";
  objectId: string;
  reason: ReportReason;
  detail?: string;
}

export interface TicketBody {
  category: SupportCategory;
  subject: string;
  body: string;
  bookingId?: string;
  orgId?: string;
}

/** A file to upload. In React Native pass `{ uri, name, type }`; in a browser pass a `File`/`Blob`. */
export type UploadSource = { uri: string; name: string; type: string } | Blob;

export interface TalentSearchQuery {
  subject?: string;
  category?: string;
  q?: string;
  maxRateMinor?: number;
  language?: string;
  weekday?: number;
  sort?: "recommended" | "rate_low" | "rating" | "newest";
  limit?: number;
  offset?: number;
}

export interface FeedQuery {
  group?: string;
  kind?: string;
  q?: string;
  saved?: boolean;
  mine?: boolean;
  scope?: "for_you" | "all";
  limit?: number;
  offset?: number;
}

export interface OpportunityQuery {
  subject?: string;
  category?: string;
  q?: string;
  minBudgetMinor?: number;
  maxBudgetMinor?: number;
  unanswered?: boolean;
  limit?: number;
  offset?: number;
}

export interface PageQuery {
  limit?: number;
  offset?: number;
}
