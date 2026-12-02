-- AfterClass 0003 — fee schedules, payments, provider events, cases, refunds, payouts, ledger, invoices.
-- All amounts are integer minor units. There is no wallet, stored balance or platform-held escrow:
-- money moves only through the payment provider, and this schema records and reconciles it.
SET search_path = afterclass, pg_catalog;

-- Configurable commissions. A new row supersedes older ones; rows are never edited,
-- and each booking snapshots the rates it was priced with.
CREATE TABLE fee_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  applies_to text NOT NULL DEFAULT 'all' CHECK (applies_to IN ('all', 'student', 'partner')),
  talent_fee_bps integer NOT NULL CHECK (talent_fee_bps BETWEEN 0 AND 5000),
  buyer_fee_bps integer NOT NULL CHECK (buyer_fee_bps BETWEEN 0 AND 2000),
  tax_bps integer NOT NULL DEFAULT 0 CHECK (tax_bps BETWEEN 0 AND 3000),
  active_from timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL,
  created_by uuid REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX fee_schedules_lookup ON fee_schedules (applies_to, active_from DESC);

CREATE TABLE payment_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings (id),
  provider text NOT NULL,
  provider_session_ref text,
  provider_payment_ref text,
  idempotency_key text NOT NULL UNIQUE,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  refunded_minor bigint NOT NULL DEFAULT 0 CHECK (refunded_minor >= 0),
  currency char(3) NOT NULL,
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'captured', 'failed', 'cancelled', 'partially_refunded', 'refunded', 'chargeback')),
  failure_reason text,
  created_by uuid NOT NULL REFERENCES accounts (id),
  captured_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_payment_ref),
  UNIQUE (provider, provider_session_ref),
  CHECK (refunded_minor <= amount_minor)
);
-- PAY-02: a booking can have only one payment that is in flight or has succeeded.
CREATE UNIQUE INDEX payment_attempts_one_live ON payment_attempts (booking_id)
  WHERE state IN ('pending', 'captured', 'partially_refunded', 'refunded', 'chargeback');
CREATE INDEX payment_attempts_booking ON payment_attempts (booking_id);

-- Durable de-duplication of provider webhooks. The primary key makes a replayed event a no-op.
CREATE TABLE payment_events (
  provider text NOT NULL,
  event_id text NOT NULL,
  event_type text NOT NULL,
  object_ref text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz,
  outcome text,
  PRIMARY KEY (provider, event_id)
);

CREATE TABLE financial_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL REFERENCES bookings (id),
  kind text NOT NULL CHECK (kind IN ('dispute', 'refund', 'chargeback')),
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'investigating', 'resolved', 'rejected')),
  category text,
  detail text NOT NULL,
  opened_by uuid REFERENCES accounts (id),
  assigned_to uuid REFERENCES accounts (id),
  requested_minor bigint CHECK (requested_minor > 0),
  outcome text CHECK (outcome IN ('release_to_talent', 'full_refund', 'partial_refund', 'declined')),
  decided_by uuid REFERENCES accounts (id),
  decided_at timestamptz,
  decision_reason text,
  policy_version text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- The person who raised a case can never be the one who decides it.
  CHECK (decided_by IS NULL OR opened_by IS NULL OR decided_by <> opened_by)
);
CREATE INDEX financial_cases_booking_state ON financial_cases (booking_id, state);
CREATE INDEX financial_cases_queue ON financial_cases (state, created_at);
-- One open case of each kind per booking.
CREATE UNIQUE INDEX financial_cases_one_open ON financial_cases (booking_id, kind) WHERE state IN ('open', 'investigating');

CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES payment_attempts (id),
  case_id uuid NOT NULL REFERENCES financial_cases (id),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  from_talent_minor bigint NOT NULL CHECK (from_talent_minor >= 0),
  from_platform_minor bigint NOT NULL CHECK (from_platform_minor >= 0),
  -- 'talent_recovery' when the specialist had already been paid, so their share must be recovered rather than netted.
  talent_side_account text NOT NULL DEFAULT 'talent_payable' CHECK (talent_side_account IN ('talent_payable', 'talent_recovery')),
  currency char(3) NOT NULL,
  provider_ref text UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'requested' CHECK (state IN ('requested', 'pending', 'succeeded', 'failed')),
  approved_by uuid NOT NULL REFERENCES accounts (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (from_talent_minor + from_platform_minor = amount_minor)
);
CREATE INDEX refunds_payment ON refunds (payment_id);

-- A transfer is the instruction to the provider to pay a specialist for one booking.
CREATE TABLE transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid NOT NULL UNIQUE REFERENCES bookings (id),
  talent_id uuid NOT NULL REFERENCES talent_profiles (account_id),
  amount_minor bigint NOT NULL CHECK (amount_minor >= 0),
  currency char(3) NOT NULL,
  provider_ref text UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  state text NOT NULL DEFAULT 'not_eligible'
    CHECK (state IN ('not_eligible', 'eligible', 'held', 'pending', 'paid', 'failed', 'reversed', 'cancelled')),
  hold_reason text,
  failure_reason text,
  released_by uuid REFERENCES accounts (id),
  released_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX transfers_talent ON transfers (talent_id, created_at DESC);
CREATE INDEX transfers_state ON transfers (state);

-- ───────────── Double-entry operational ledger ─────────────
-- Append-only. Corrections are compensating entries, never edits (enforced in migration 0006).

CREATE TABLE ledger_accounts (
  code text PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('asset', 'liability', 'income', 'expense')),
  description text NOT NULL
);

CREATE TABLE journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id uuid REFERENCES bookings (id),
  -- Unique per provider operation, so a retried or replayed operation cannot post twice.
  external_key text NOT NULL UNIQUE,
  currency char(3) NOT NULL,
  kind text NOT NULL CHECK (kind IN ('capture', 'refund', 'transfer', 'transfer_reversal', 'processing_fee', 'chargeback', 'adjustment')),
  memo text,
  posted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX journal_entries_booking ON journal_entries (booking_id);

CREATE TABLE journal_lines (
  entry_id uuid NOT NULL REFERENCES journal_entries (id),
  line_no smallint NOT NULL CHECK (line_no > 0),
  account_code text NOT NULL REFERENCES ledger_accounts (code),
  debit_minor bigint NOT NULL DEFAULT 0 CHECK (debit_minor >= 0),
  credit_minor bigint NOT NULL DEFAULT 0 CHECK (credit_minor >= 0),
  CHECK ((debit_minor > 0 AND credit_minor = 0) OR (credit_minor > 0 AND debit_minor = 0)),
  PRIMARY KEY (entry_id, line_no)
);
CREATE INDEX journal_lines_account ON journal_lines (account_code);

-- Receipts for students, invoices for organisations, statements for specialists, credit notes for refunds.
CREATE SEQUENCE invoice_number_seq START 1001;
CREATE TABLE invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  number text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('buyer_receipt', 'org_invoice', 'talent_statement', 'credit_note')),
  booking_id uuid NOT NULL REFERENCES bookings (id),
  account_id uuid REFERENCES accounts (id),
  org_id uuid REFERENCES organisations (id),
  related_invoice_id uuid REFERENCES invoices (id),
  currency char(3) NOT NULL,
  lines jsonb NOT NULL,
  subtotal_minor bigint NOT NULL,
  tax_minor bigint NOT NULL DEFAULT 0,
  total_minor bigint NOT NULL,
  billed_to jsonb NOT NULL,
  issued_at timestamptz NOT NULL DEFAULT now(),
  -- One document of each kind per originating operation.
  source_key text NOT NULL UNIQUE,
  CHECK (num_nonnulls(account_id, org_id) = 1)
);
CREATE INDEX invoices_account ON invoices (account_id, issued_at DESC);
CREATE INDEX invoices_org ON invoices (org_id, issued_at DESC);

-- Anything finance must look at: failed payouts, signature failures, late captures, ledger/provider mismatches.
CREATE TABLE finance_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('payout_failed', 'chargeback', 'reconciliation_mismatch', 'late_capture',
    'amount_mismatch', 'recovery_required', 'webhook_rejected', 'refund_failed', 'unknown_reference')),
  booking_id uuid REFERENCES bookings (id),
  reference text,
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'resolved')),
  resolved_by uuid REFERENCES accounts (id),
  resolved_at timestamptz,
  resolution_note text,
  dedupe_key text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX finance_exceptions_open ON finance_exceptions (state, created_at);

CREATE TABLE reconciliation_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  run_by uuid REFERENCES accounts (id),
  checked_payments integer NOT NULL DEFAULT 0,
  checked_refunds integer NOT NULL DEFAULT 0,
  checked_transfers integer NOT NULL DEFAULT 0,
  mismatches integer NOT NULL DEFAULT 0,
  ledger_clearing_minor bigint NOT NULL DEFAULT 0,
  provider_balance_minor bigint NOT NULL DEFAULT 0,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ───────────── Simulated payment provider ─────────────
-- Stands in for the external provider's own books until a real provider is approved (open decision D06).
-- Kept in its own schema so it is obvious these are NOT platform records: reconciliation compares the
-- platform ledger against this data exactly as it would against a real provider's reports.
CREATE SCHEMA IF NOT EXISTS afterclass_sim;
REVOKE ALL ON SCHEMA afterclass_sim FROM PUBLIC;

CREATE TABLE afterclass_sim.provider_objects (
  ref text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('checkout', 'payment', 'refund', 'transfer', 'chargeback')),
  status text NOT NULL,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency char(3) NOT NULL,
  idempotency_key text UNIQUE,
  parent_ref text REFERENCES afterclass_sim.provider_objects (ref),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Webhook events the simulated provider has raised and still has to deliver (at-least-once, like a real provider).
CREATE TABLE afterclass_sim.provider_events (
  id text PRIMARY KEY,
  body text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  delivered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
