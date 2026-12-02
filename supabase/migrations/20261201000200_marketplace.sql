-- AfterClass 0002 — taxonomy, talent, verification, files, service listings, requests, proposals, bookings.
SET search_path = afterclass, pg_catalog;

CREATE TABLE subject_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  sort_order smallint NOT NULL DEFAULT 0
);

CREATE TABLE subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES subject_categories (id),
  slug text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE account_interests (
  account_id uuid NOT NULL REFERENCES accounts (id),
  subject_id uuid NOT NULL REFERENCES subjects (id),
  PRIMARY KEY (account_id, subject_id)
);

-- Private object storage metadata. The bytes live outside the database under `storage_key`;
-- access is only ever granted through short-lived signed links after a membership check.
CREATE TABLE files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES accounts (id),
  org_id uuid REFERENCES organisations (id),
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes > 0),
  sha256 text NOT NULL,
  scan_state text NOT NULL DEFAULT 'quarantined' CHECK (scan_state IN ('quarantined', 'clean', 'rejected')),
  purpose text NOT NULL CHECK (purpose IN ('verification_evidence', 'message_attachment', 'request_attachment')),
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);
CREATE INDEX files_owner ON files (owner_id);

CREATE TABLE talent_profiles (
  account_id uuid PRIMARY KEY REFERENCES accounts (id),
  display_name text NOT NULL,
  headline text NOT NULL DEFAULT '',
  bio text NOT NULL DEFAULT '',
  qualifications text NOT NULL DEFAULT '',
  teaching_experience text NOT NULL DEFAULT '',
  languages text[] NOT NULL DEFAULT ARRAY['English'],
  hourly_rate_minor bigint CHECK (hourly_rate_minor > 0),
  currency char(3) NOT NULL DEFAULT 'GBP',
  timezone text NOT NULL DEFAULT 'Europe/London',
  -- Registration never sets 'approved'. Only a staff verification decision does (see verification_cases).
  verification_status text NOT NULL DEFAULT 'draft'
    CHECK (verification_status IN ('draft', 'pending', 'clarification', 'approved', 'rejected', 'suspended')),
  verified_at timestamptz,
  -- Whether the payment provider has confirmed this specialist can receive payouts (KYC is the provider's job).
  payout_ready boolean NOT NULL DEFAULT false,
  provider_account_ref text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX talent_profiles_listed ON talent_profiles (verification_status);

CREATE TABLE talent_skills (
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  subject_id uuid NOT NULL REFERENCES subjects (id),
  -- Set by a verifier when evidence supports the claim; unverified skills are never shown as verified.
  verified boolean NOT NULL DEFAULT false,
  PRIMARY KEY (talent_id, subject_id)
);
CREATE INDEX talent_skills_subject ON talent_skills (subject_id) WHERE verified;

CREATE TABLE talent_portfolio_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  kind text NOT NULL CHECK (kind IN ('qualification', 'experience', 'portfolio')),
  title text NOT NULL,
  organisation text,
  description text,
  start_year smallint,
  end_year smallint,
  verified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX talent_portfolio_talent ON talent_portfolio_items (talent_id);

-- Weekly availability in the specialist's own time zone. weekday 0 = Monday.
CREATE TABLE talent_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_minute smallint NOT NULL CHECK (start_minute BETWEEN 0 AND 1439),
  end_minute smallint NOT NULL CHECK (end_minute BETWEEN 1 AND 1440),
  CHECK (end_minute > start_minute)
);
CREATE INDEX talent_availability_talent ON talent_availability (talent_id);

CREATE TABLE saved_talent (
  account_id uuid NOT NULL REFERENCES accounts (id),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, talent_id)
);

CREATE TABLE preferred_talent (
  org_id uuid NOT NULL REFERENCES organisations (id),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  note text,
  added_by uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, talent_id)
);

-- One case per verification attempt, for either a specialist or an organisation.
CREATE TABLE verification_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_kind text NOT NULL CHECK (subject_kind IN ('talent', 'organisation')),
  account_id uuid REFERENCES accounts (id),
  org_id uuid REFERENCES organisations (id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'clarification', 'approved', 'rejected')),
  statement text NOT NULL DEFAULT '',
  submitted_by uuid NOT NULL REFERENCES accounts (id),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_by uuid REFERENCES accounts (id),
  decided_at timestamptz,
  decision_reason text,
  policy_version text,
  CHECK ((subject_kind = 'talent' AND account_id IS NOT NULL AND org_id IS NULL)
      OR (subject_kind = 'organisation' AND org_id IS NOT NULL AND account_id IS NULL)),
  -- Nobody decides their own case.
  CHECK (decided_by IS NULL OR decided_by <> submitted_by)
);
CREATE INDEX verification_cases_queue ON verification_cases (status, submitted_at);
CREATE UNIQUE INDEX verification_one_open_talent ON verification_cases (account_id)
  WHERE status IN ('pending', 'clarification') AND account_id IS NOT NULL;
CREATE UNIQUE INDEX verification_one_open_org ON verification_cases (org_id)
  WHERE status IN ('pending', 'clarification') AND org_id IS NOT NULL;

CREATE TABLE verification_evidence (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES verification_cases (id),
  file_id uuid REFERENCES files (id),
  kind text NOT NULL CHECK (kind IN ('identity', 'qualification', 'teaching', 'business_registration', 'service_offering', 'other')),
  description text NOT NULL,
  -- A reference a verifier can check independently (for example a registry URL) when no file is supplied.
  reference_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verification_evidence_case ON verification_evidence (case_id);

-- Service catalogue (CAT-01). Every published revision has been reviewed.
CREATE TABLE service_listings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  subject_id uuid NOT NULL REFERENCES subjects (id),
  title text NOT NULL,
  description text NOT NULL,
  outcomes text NOT NULL,
  format text NOT NULL CHECK (format IN ('one_to_one', 'small_group')),
  session_minutes smallint NOT NULL CHECK (session_minutes BETWEEN 30 AND 180),
  price_minor bigint NOT NULL CHECK (price_minor > 0),
  currency char(3) NOT NULL DEFAULT 'GBP',
  cancellation_terms text,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'in_review', 'published', 'rejected', 'archived')),
  screening jsonb,
  moderation_reason text,
  moderated_by uuid REFERENCES accounts (id),
  moderated_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX service_listings_public ON service_listings (state, subject_id);
CREATE INDEX service_listings_talent ON service_listings (talent_id);

-- ───────────── Requests → proposals → bookings ─────────────

CREATE TABLE requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id uuid NOT NULL REFERENCES accounts (id),
  org_id uuid REFERENCES organisations (id),
  learner_ref_id uuid,
  subject_id uuid NOT NULL REFERENCES subjects (id),
  title text NOT NULL,
  learning_goal text NOT NULL,
  level text NOT NULL,
  institutional_rules text NOT NULL,
  preferred_times text NOT NULL,
  timezone text NOT NULL,
  session_count smallint NOT NULL DEFAULT 1 CHECK (session_count BETWEEN 1 AND 20),
  budget_minor bigint NOT NULL CHECK (budget_minor > 0),
  currency char(3) NOT NULL DEFAULT 'GBP',
  state text NOT NULL DEFAULT 'draft'
    CHECK (state IN ('draft', 'submitted', 'in_review', 'clarification', 'open', 'rejected', 'awarded', 'closed', 'expired', 'cancelled')),
  -- Material edits increment the revision and send the request back to review.
  revision integer NOT NULL DEFAULT 1 CHECK (revision > 0),
  integrity_ack_at timestamptz,
  -- Direct booking (MKT-06): only this specialist may propose, after the same moderation.
  direct_talent_id uuid REFERENCES talent_profiles (account_id),
  listing_id uuid REFERENCES service_listings (id),
  screening jsonb,
  moderation_reason text,
  moderated_by uuid REFERENCES accounts (id),
  moderated_at timestamptz,
  policy_version text,
  submitted_at timestamptz,
  opened_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Structural tenant guards: a partner request can only reference a learner of the same organisation,
  -- and its buyer must be a member of that organisation.
  FOREIGN KEY (org_id, learner_ref_id) REFERENCES learner_refs (org_id, id),
  FOREIGN KEY (org_id, buyer_id) REFERENCES memberships (org_id, account_id),
  CHECK ((org_id IS NULL AND learner_ref_id IS NULL) OR (org_id IS NOT NULL AND learner_ref_id IS NOT NULL)),
  CHECK (direct_talent_id IS NULL OR direct_talent_id <> buyer_id)
);
CREATE INDEX requests_buyer ON requests (buyer_id, created_at DESC) WHERE org_id IS NULL;
CREATE INDEX requests_org_state ON requests (org_id, state);
CREATE INDEX requests_subject_state ON requests (subject_id, state, created_at);
CREATE INDEX requests_review_queue ON requests (state, submitted_at) WHERE state IN ('submitted', 'in_review');

CREATE TABLE proposals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES requests (id),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  request_revision integer NOT NULL CHECK (request_revision > 0),
  learning_plan text NOT NULL,
  scope text NOT NULL,
  session_count smallint NOT NULL CHECK (session_count BETWEEN 1 AND 20),
  session_minutes smallint NOT NULL CHECK (session_minutes BETWEEN 30 AND 180),
  availability_note text NOT NULL,
  base_minor bigint NOT NULL CHECK (base_minor > 0),
  currency char(3) NOT NULL DEFAULT 'GBP',
  expires_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'submitted'
    CHECK (state IN ('draft', 'submitted', 'withdrawn', 'declined', 'expired', 'selected', 'rejected')),
  moderation_state text NOT NULL DEFAULT 'pending' CHECK (moderation_state IN ('pending', 'approved', 'rejected')),
  moderation_reason text,
  moderated_by uuid REFERENCES accounts (id),
  moderated_at timestamptz,
  screening jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (request_id, talent_id, request_revision),
  UNIQUE (request_id, id, talent_id)
);
CREATE INDEX proposals_request_state ON proposals (request_id, state);
CREATE INDEX proposals_talent ON proposals (talent_id, created_at DESC);
CREATE INDEX proposals_review_queue ON proposals (moderation_state, created_at) WHERE moderation_state = 'pending';
-- At most one selected proposal per request.
CREATE UNIQUE INDEX proposals_one_selected ON proposals (request_id) WHERE state = 'selected';

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL REFERENCES requests (id),
  proposal_id uuid NOT NULL,
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  buyer_id uuid NOT NULL REFERENCES accounts (id),
  org_id uuid REFERENCES organisations (id),
  learner_ref_id uuid,
  -- Frozen copy of what was agreed (MKT-05): objectives, scope, sessions, policy version.
  scope_snapshot jsonb NOT NULL,
  policy_version text NOT NULL,
  state text NOT NULL DEFAULT 'awaiting_payment'
    CHECK (state IN ('awaiting_payment', 'confirmed', 'scheduled', 'in_progress', 'completion_pending', 'completed', 'cancelled', 'disputed')),
  state_before_dispute text,
  currency char(3) NOT NULL,
  base_minor bigint NOT NULL CHECK (base_minor > 0),
  buyer_fee_minor bigint NOT NULL CHECK (buyer_fee_minor >= 0),
  talent_fee_minor bigint NOT NULL CHECK (talent_fee_minor BETWEEN 0 AND base_minor),
  tax_minor bigint NOT NULL DEFAULT 0 CHECK (tax_minor >= 0),
  total_minor bigint GENERATED ALWAYS AS (base_minor + buyer_fee_minor + tax_minor) STORED,
  talent_net_minor bigint GENERATED ALWAYS AS (base_minor - talent_fee_minor) STORED,
  -- The fee rates in force when the price was frozen.
  fee_rates jsonb NOT NULL,
  meeting_url text,
  delivered_at timestamptz,
  delivery_summary text,
  completed_at timestamptz,
  completion_confirmed_by uuid REFERENCES accounts (id),
  cancelled_at timestamptz,
  cancel_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (request_id, proposal_id, talent_id) REFERENCES proposals (request_id, id, talent_id),
  FOREIGN KEY (org_id, learner_ref_id) REFERENCES learner_refs (org_id, id),
  CHECK ((org_id IS NULL AND learner_ref_id IS NULL) OR (org_id IS NOT NULL AND learner_ref_id IS NOT NULL)),
  CHECK (talent_id <> buyer_id)
);
-- FLOW-01: concurrent proposal acceptance can never yield two live bookings for one request.
CREATE UNIQUE INDEX bookings_one_live_per_request ON bookings (request_id) WHERE state <> 'cancelled';
CREATE INDEX bookings_buyer ON bookings (buyer_id, created_at DESC) WHERE org_id IS NULL;
CREATE INDEX bookings_org ON bookings (org_id, created_at DESC);
CREATE INDEX bookings_talent ON bookings (talent_id, created_at DESC);
CREATE INDEX bookings_state ON bookings (state);

CREATE TABLE booking_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings (id),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  timezone text NOT NULL,
  status text NOT NULL CHECK (status IN ('proposed', 'scheduled', 'attended', 'cancelled', 'no_show', 'declined')),
  proposed_by uuid NOT NULL REFERENCES accounts (id),
  confirmed_by uuid REFERENCES accounts (id),
  confirmed_at timestamptz,
  note text,
  -- A reschedule is a new proposed session that, once accepted, cancels the one it replaces.
  replaces_session_id uuid REFERENCES booking_sessions (id),
  reminder_sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX booking_sessions_booking ON booking_sessions (booking_id, starts_at);
CREATE INDEX booking_sessions_talent_time ON booking_sessions (talent_id, starts_at) WHERE status IN ('scheduled', 'proposed');

-- Every lifecycle change: what moved, who moved it, when and why (FLOW-02).
CREATE TABLE state_transitions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  object_type text NOT NULL,
  object_id uuid NOT NULL,
  from_state text,
  to_state text NOT NULL,
  actor_id uuid REFERENCES accounts (id),
  actor_kind text NOT NULL CHECK (actor_kind IN ('member', 'staff', 'system', 'provider')),
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX state_transitions_object ON state_transitions (object_type, object_id, id);
