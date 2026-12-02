-- AfterClass 0005 — audit trail, transactional outbox, settings, automation keys, analytics, dev mailbox.
SET search_path = afterclass, pg_catalog;

-- Who did what, to which record, when and why. Append-only (enforced in migration 0006).
CREATE TABLE audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid REFERENCES accounts (id),
  actor_kind text NOT NULL CHECK (actor_kind IN ('member', 'staff', 'system', 'provider', 'automation')),
  org_id uuid REFERENCES organisations (id),
  action text NOT NULL,
  object_type text NOT NULL,
  object_id text NOT NULL,
  reason text,
  -- Never contains secrets, message bodies or evidence; identifiers and outcome facts only.
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_events_object ON audit_events (object_type, object_id, id DESC);
CREATE INDEX audit_events_actor ON audit_events (actor_id, id DESC);
CREATE INDEX audit_events_time ON audit_events (created_at DESC);

-- Transactional outbox: a domain event is inserted in the same transaction as the state change it describes.
CREATE TABLE outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type text NOT NULL,
  schema_version integer NOT NULL DEFAULT 1,
  aggregate_type text NOT NULL,
  aggregate_id uuid NOT NULL,
  dedupe_key text NOT NULL UNIQUE,
  payload jsonb NOT NULL,
  correlation_id text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  available_at timestamptz NOT NULL DEFAULT now(),
  attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  last_error text,
  delivered_at timestamptz,
  dead_letter_at timestamptz
);
CREATE INDEX outbox_ready ON outbox (available_at) WHERE delivered_at IS NULL AND dead_letter_at IS NULL;

CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES accounts (id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Scoped API keys for the automation layer. Only a hash is stored; the key is shown once.
CREATE TABLE automation_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  key_prefix text NOT NULL,
  key_hash text NOT NULL UNIQUE,
  scopes text[] NOT NULL,
  created_by uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- Consent-aware product analytics: recorded only for accounts that opted in, never with message or file content.
CREATE TABLE analytics_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid REFERENCES accounts (id),
  name text NOT NULL,
  props jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX analytics_events_name_time ON analytics_events (name, created_at DESC);

-- Local development mailbox. The console mail adapter writes here so sign-up links can be followed
-- without an email service. The production adapter never touches this table.
CREATE TABLE dev_mailbox (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  to_email text NOT NULL,
  subject text NOT NULL,
  body text NOT NULL,
  template text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
