-- AfterClass 0004 — messaging, community, reviews, moderation, notifications, support.
SET search_path = afterclass, pg_catalog;

-- ───────────── Private messaging ─────────────
-- A conversation always hangs off a proposal or a booking, so there is no cold contact.
CREATE TABLE conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  proposal_id uuid REFERENCES proposals (id),
  booking_id uuid REFERENCES bookings (id),
  -- Set for partner procurement: any active coordinator/owner of this organisation participates,
  -- and loses access the moment their membership is revoked.
  org_id uuid REFERENCES organisations (id),
  subject text NOT NULL,
  last_message_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (num_nonnulls(proposal_id, booking_id) >= 1)
);
CREATE UNIQUE INDEX conversations_proposal ON conversations (proposal_id) WHERE proposal_id IS NOT NULL;
CREATE INDEX conversations_booking ON conversations (booking_id);
CREATE INDEX conversations_org ON conversations (org_id);

CREATE TABLE conversation_members (
  conversation_id uuid NOT NULL REFERENCES conversations (id),
  account_id uuid NOT NULL REFERENCES accounts (id),
  last_read_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, account_id)
);
CREATE INDEX conversation_members_account ON conversation_members (account_id) WHERE revoked_at IS NULL;

CREATE TABLE messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES conversations (id),
  sender_id uuid NOT NULL REFERENCES accounts (id),
  body text NOT NULL,
  screening jsonb,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX messages_conversation_time ON messages (conversation_id, created_at);

CREATE TABLE message_attachments (
  message_id uuid NOT NULL REFERENCES messages (id),
  file_id uuid NOT NULL REFERENCES files (id),
  PRIMARY KEY (message_id, file_id)
);

-- ───────────── Community ─────────────
CREATE TABLE community_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('subject', 'lounge', 'study_group')),
  subject_category_id uuid REFERENCES subject_categories (id),
  subject_id uuid REFERENCES subjects (id),
  accent text NOT NULL DEFAULT 'lavender' CHECK (accent IN ('grape', 'lime', 'peach', 'blue', 'lavender')),
  capacity integer CHECK (capacity > 1),
  meeting_note text,
  created_by uuid REFERENCES accounts (id),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX community_groups_kind ON community_groups (kind) WHERE active;

CREATE TABLE group_members (
  group_id uuid NOT NULL REFERENCES community_groups (id),
  account_id uuid NOT NULL REFERENCES accounts (id),
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'host')),
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, account_id)
);
CREATE INDEX group_members_account ON group_members (account_id);

CREATE TABLE posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES community_groups (id),
  author_id uuid NOT NULL REFERENCES accounts (id),
  kind text NOT NULL DEFAULT 'discussion' CHECK (kind IN ('discussion', 'question', 'resource', 'win')),
  title text NOT NULL,
  body text NOT NULL,
  link_url text,
  -- 'pending' = held for a moderator because screening flagged it; never publicly visible.
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'pending', 'hidden', 'removed')),
  screening jsonb,
  comment_count integer NOT NULL DEFAULT 0,
  reaction_count integer NOT NULL DEFAULT 0,
  search tsvector GENERATED ALWAYS AS (to_tsvector('english', coalesce(title, '') || ' ' || coalesce(body, ''))) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  edited_at timestamptz
);
CREATE INDEX posts_group_time ON posts (group_id, created_at DESC) WHERE status = 'visible';
CREATE INDEX posts_author ON posts (author_id, created_at DESC);
CREATE INDEX posts_search ON posts USING gin (search);

CREATE TABLE comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts (id),
  author_id uuid NOT NULL REFERENCES accounts (id),
  -- One level of threading: a reply's parent is always a top-level comment on the same post.
  parent_id uuid,
  body text NOT NULL,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible', 'pending', 'hidden', 'removed')),
  screening jsonb,
  helpful_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, id),
  FOREIGN KEY (post_id, parent_id) REFERENCES comments (post_id, id)
);
CREATE INDEX comments_post_time ON comments (post_id, created_at);

CREATE TABLE post_reactions (
  post_id uuid NOT NULL REFERENCES posts (id),
  account_id uuid NOT NULL REFERENCES accounts (id),
  kind text NOT NULL CHECK (kind IN ('like', 'helpful', 'celebrate')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, account_id)
);

CREATE TABLE comment_helpful (
  comment_id uuid NOT NULL REFERENCES comments (id),
  account_id uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, account_id)
);

CREATE TABLE saved_posts (
  account_id uuid NOT NULL REFERENCES accounts (id),
  post_id uuid NOT NULL REFERENCES posts (id),
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, post_id)
);

-- Expert office hours and study sessions.
CREATE TABLE community_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES community_groups (id),
  host_id uuid NOT NULL REFERENCES accounts (id),
  kind text NOT NULL CHECK (kind IN ('office_hours', 'study_session')),
  title text NOT NULL,
  description text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  meeting_url text,
  capacity integer NOT NULL DEFAULT 50 CHECK (capacity > 1),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_at > starts_at)
);
CREATE INDEX community_events_upcoming ON community_events (starts_at) WHERE status = 'scheduled';

CREATE TABLE event_rsvps (
  event_id uuid NOT NULL REFERENCES community_events (id),
  account_id uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, account_id)
);

-- ───────────── Reviews ─────────────
-- REV-01: only participants of a completed, paid booking; one per participant per booking.
CREATE TABLE reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings (id),
  author_id uuid NOT NULL REFERENCES accounts (id),
  subject_id uuid NOT NULL REFERENCES accounts (id),
  direction text NOT NULL CHECK (direction IN ('buyer_to_talent', 'talent_to_buyer')),
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden', 'removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, author_id),
  CHECK (author_id <> subject_id)
);
CREATE INDEX reviews_subject ON reviews (subject_id, created_at DESC) WHERE status = 'published';

-- ───────────── Reports and moderation ─────────────
CREATE TABLE moderation_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_type text NOT NULL CHECK (object_type IN ('post', 'comment', 'message', 'review', 'profile', 'listing')),
  object_id uuid NOT NULL,
  source text NOT NULL CHECK (source IN ('report', 'screening')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'review', 'resolved', 'appealed')),
  severity text NOT NULL DEFAULT 'normal' CHECK (severity IN ('low', 'normal', 'high', 'urgent')),
  reason text NOT NULL,
  subject_account_id uuid REFERENCES accounts (id),
  assigned_to uuid REFERENCES accounts (id),
  action text CHECK (action IN ('dismiss', 'hide', 'remove', 'restore', 'warn', 'escalate')),
  decided_by uuid REFERENCES accounts (id),
  decided_at timestamptz,
  decision_reason text,
  policy_version text NOT NULL,
  report_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX moderation_cases_queue ON moderation_cases (status, severity, created_at);
-- Several reports about the same thing collapse into one open case.
CREATE UNIQUE INDEX moderation_cases_one_open ON moderation_cases (object_type, object_id) WHERE status IN ('open', 'review');

CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES moderation_cases (id),
  reporter_id uuid NOT NULL REFERENCES accounts (id),
  reason text NOT NULL,
  detail text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (case_id, reporter_id)
);

CREATE TABLE appeals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id),
  object_type text NOT NULL CHECK (object_type IN ('moderation_case', 'verification_case', 'request', 'account')),
  object_id uuid NOT NULL,
  statement text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'upheld', 'declined')),
  decided_by uuid REFERENCES accounts (id),
  decided_at timestamptz,
  decision_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, object_type, object_id)
);
CREATE INDEX appeals_queue ON appeals (status, created_at);

-- ───────────── Notifications ─────────────
CREATE TABLE notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id),
  category text NOT NULL,
  title text NOT NULL,
  -- Deliberately generic: no private details are repeated in notification text (MSG-03).
  body text NOT NULL,
  link text,
  dedupe_key text,
  read_at timestamptz,
  -- Channel decisions are taken when the notification is created, from the member's preferences.
  wants_email boolean NOT NULL DEFAULT false,
  wants_push boolean NOT NULL DEFAULT false,
  emailed_at timestamptz,
  pushed_at timestamptz,
  delivery_attempts smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, dedupe_key)
);
CREATE INDEX notifications_account_time ON notifications (account_id, created_at DESC);
CREATE INDEX notifications_unread ON notifications (account_id) WHERE read_at IS NULL;
CREATE INDEX notifications_email_pending ON notifications (created_at) WHERE wants_email AND emailed_at IS NULL;
CREATE INDEX notifications_push_pending ON notifications (created_at) WHERE wants_push AND pushed_at IS NULL;

CREATE TABLE notification_preferences (
  account_id uuid NOT NULL REFERENCES accounts (id),
  category text NOT NULL,
  in_app boolean NOT NULL DEFAULT true,
  email boolean NOT NULL DEFAULT true,
  push boolean NOT NULL DEFAULT true,
  PRIMARY KEY (account_id, category)
);

CREATE TABLE push_tokens (
  token text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts (id),
  platform text NOT NULL CHECK (platform IN ('ios', 'android')),
  session_id uuid REFERENCES auth_sessions (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);
CREATE INDEX push_tokens_account ON push_tokens (account_id) WHERE revoked_at IS NULL;

-- ───────────── Support ─────────────
CREATE TABLE support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reference text NOT NULL UNIQUE,
  requester_id uuid NOT NULL REFERENCES accounts (id),
  org_id uuid REFERENCES organisations (id),
  booking_id uuid REFERENCES bookings (id),
  category text NOT NULL,
  subject text NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting_on_member', 'resolved', 'closed')),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('normal', 'high', 'urgent')),
  assigned_to uuid REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX support_tickets_queue ON support_tickets (status, priority, created_at);
CREATE INDEX support_tickets_requester ON support_tickets (requester_id, created_at DESC);
CREATE SEQUENCE support_ticket_seq START 1001;

CREATE TABLE ticket_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES support_tickets (id),
  author_id uuid NOT NULL REFERENCES accounts (id),
  body text NOT NULL,
  -- Internal notes are visible to staff only.
  internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ticket_messages_ticket ON ticket_messages (ticket_id, created_at);

-- Staff notes on any case (financial, moderation, verification).
CREATE TABLE case_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  object_type text NOT NULL CHECK (object_type IN ('financial_case', 'moderation_case', 'verification_case', 'account', 'organisation')),
  object_id uuid NOT NULL,
  author_id uuid NOT NULL REFERENCES accounts (id),
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX case_notes_object ON case_notes (object_type, object_id, created_at);
