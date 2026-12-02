-- AfterClass 0001 — identity, roles, sessions, organisations (tenants) and learner references.
-- Evolves AfterClass_Database_Schema_v0_1.sql (TAD-001 companion). Private, server-only schema:
-- no table is ever exposed to a browser, to PostgREST or to the automation layer.

CREATE SCHEMA IF NOT EXISTS afterclass;
REVOKE ALL ON SCHEMA afterclass FROM PUBLIC;

-- The application connects as this role. It is not the owner and has no BYPASSRLS.
-- A login password is set out-of-band (see docs/DEPLOYMENT_GUIDE.md), never in a migration.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'afterclass_app') THEN
    CREATE ROLE afterclass_app NOLOGIN NOINHERIT;
  END IF;
END $$;
ALTER ROLE afterclass_app SET search_path = afterclass, pg_catalog;

SET search_path = afterclass, pg_catalog;

CREATE TABLE accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Staff identities are separate accounts and can never hold member roles or organisation memberships.
  kind text NOT NULL DEFAULT 'member' CHECK (kind IN ('member', 'staff')),
  email text NOT NULL CHECK (email = lower(email) AND position('@' IN email) > 1),
  email_verified_at timestamptz,
  password_hash text NOT NULL,
  -- Reserved for an external identity provider subject if authentication is later delegated.
  auth_subject text UNIQUE,
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'closed')),
  status_reason text,
  -- Adult-only launch (AUTH-02). We store the outcome and method, not the date of birth.
  adult_confirmed_at timestamptz,
  age_assurance_method text CHECK (age_assurance_method IN ('self_declared_dob', 'verified_document', 'staff_confirmed')),
  country char(2),
  timezone text NOT NULL DEFAULT 'Europe/London',
  bio text NOT NULL DEFAULT '',
  study_level text,
  institution text,
  avatar_hue smallint NOT NULL DEFAULT 0 CHECK (avatar_hue BETWEEN 0 AND 5),
  marketing_consent boolean NOT NULL DEFAULT false,
  marketing_consent_at timestamptz,
  analytics_consent boolean NOT NULL DEFAULT false,
  attribution jsonb,
  last_login_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accounts_email_unique ON accounts (email);
CREATE INDEX accounts_kind_status ON accounts (kind, status);

CREATE TABLE account_roles (
  account_id uuid NOT NULL REFERENCES accounts (id),
  role text NOT NULL CHECK (role IN ('student', 'talent', 'admin', 'moderator', 'support', 'finance', 'verifier')),
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'revoked')),
  granted_by uuid REFERENCES accounts (id),
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, role)
);

CREATE TABLE policy_versions (
  policy_key text NOT NULL,
  version text NOT NULL,
  title text NOT NULL,
  is_draft boolean NOT NULL DEFAULT true,
  effective_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (policy_key, version)
);

CREATE TABLE policy_acceptances (
  account_id uuid NOT NULL REFERENCES accounts (id),
  policy_key text NOT NULL,
  version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (account_id, policy_key, version),
  FOREIGN KEY (policy_key, version) REFERENCES policy_versions (policy_key, version)
);

-- Opaque session tokens: only a SHA-256 hash is stored, so a database read cannot be replayed.
CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id),
  token_hash text NOT NULL UNIQUE,
  client text NOT NULL CHECK (client IN ('web', 'mobile')),
  device_label text,
  user_agent text,
  ip_hash text,
  mfa_verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX auth_sessions_account ON auth_sessions (account_id) WHERE revoked_at IS NULL;

-- Single-use, expiring tokens for email verification, password reset and staff invitations.
CREATE TABLE auth_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id),
  purpose text NOT NULL CHECK (purpose IN ('email_verify', 'password_reset', 'staff_invite')),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX auth_tokens_account_purpose ON auth_tokens (account_id, purpose);

-- TOTP secrets are encrypted with the application key (AES-256-GCM) before storage.
CREATE TABLE mfa_factors (
  account_id uuid PRIMARY KEY REFERENCES accounts (id),
  secret_encrypted text NOT NULL,
  confirmed_at timestamptz,
  last_used_step bigint,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE mfa_recovery_codes (
  account_id uuid NOT NULL REFERENCES accounts (id),
  code_hash text NOT NULL,
  used_at timestamptz,
  PRIMARY KEY (account_id, code_hash)
);

-- Fixed-window counters shared by every app instance (login throttling, posting limits).
CREATE TABLE rate_limits (
  bucket text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (bucket, window_start)
);

CREATE TABLE blocks (
  blocker_id uuid NOT NULL REFERENCES accounts (id),
  blocked_id uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (blocker_id <> blocked_id),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE deletion_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid NOT NULL REFERENCES accounts (id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'blocked')),
  reason text,
  -- Why some records are retained (for example financial records kept for statutory periods).
  retention_note text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  processed_by uuid REFERENCES accounts (id)
);

-- ───────────── Partner organisations (tenants) ─────────────

CREATE TABLE organisations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL,
  trading_name text,
  country char(2) NOT NULL,
  org_type text NOT NULL,
  website text,
  registration_number text,
  service_description text NOT NULL,
  learner_authorisation_process text NOT NULL,
  representative_role text NOT NULL,
  billing_email text NOT NULL,
  billing_address text,
  vat_number text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'clarification', 'approved', 'rejected', 'suspended')),
  status_reason text,
  created_by uuid NOT NULL REFERENCES accounts (id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX organisations_status ON organisations (status);

CREATE TABLE memberships (
  org_id uuid NOT NULL REFERENCES organisations (id),
  account_id uuid NOT NULL REFERENCES accounts (id),
  role text NOT NULL CHECK (role IN ('owner', 'coordinator', 'billing', 'viewer')),
  status text NOT NULL CHECK (status IN ('active', 'revoked')),
  invited_by uuid REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  PRIMARY KEY (org_id, account_id)
);
CREATE INDEX memberships_account ON memberships (account_id) WHERE status = 'active';
-- Exactly one active owner per organisation.
CREATE UNIQUE INDEX memberships_one_owner ON memberships (org_id) WHERE role = 'owner' AND status = 'active';

-- Invitations are single-use: accepting or revoking one consumes it (PAR-02).
CREATE TABLE org_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations (id),
  email text NOT NULL CHECK (email = lower(email)),
  role text NOT NULL CHECK (role IN ('coordinator', 'billing', 'viewer')),
  token_hash text NOT NULL UNIQUE,
  invited_by uuid NOT NULL REFERENCES accounts (id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  accepted_by uuid REFERENCES accounts (id),
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX org_invitations_org ON org_invitations (org_id);

-- Minimal, pseudonymous reference to a partner's authorised adult learner (PAR-03).
-- No name, email, institution ID or document is stored here by design.
CREATE TABLE learner_refs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  org_id uuid NOT NULL REFERENCES organisations (id),
  pseudonym text NOT NULL,
  label text,
  purpose text NOT NULL,
  authority_basis text NOT NULL CHECK (authority_basis IN ('written_consent', 'service_agreement', 'enrolment_terms')),
  authority_reference text NOT NULL,
  institutional_limits text NOT NULL,
  data_sharing_basis text NOT NULL,
  adult_confirmed boolean NOT NULL CHECK (adult_confirmed),
  learner_informed boolean NOT NULL CHECK (learner_informed),
  authority_expires_at date,
  revoked_at timestamptz,
  revoked_reason text,
  created_by uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (org_id, id),
  UNIQUE (org_id, pseudonym)
);
