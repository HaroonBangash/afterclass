-- AfterClass 0006 — invariants the database enforces regardless of what the application does.
-- The service layer performs the same checks first and returns friendly errors; these are the backstop.
SET search_path = afterclass, pg_catalog;

-- ───────────── 1. Lifecycle transitions ─────────────
-- Mirrors packages/core/src/states.ts. A test (state-machine drift) fails if the two ever differ.
CREATE TABLE allowed_transitions (
  machine text NOT NULL,
  from_state text NOT NULL,
  to_state text NOT NULL,
  PRIMARY KEY (machine, from_state, to_state)
);

INSERT INTO allowed_transitions (machine, from_state, to_state) VALUES
  ('request', 'draft', 'submitted'), ('request', 'draft', 'cancelled'),
  ('request', 'submitted', 'in_review'), ('request', 'submitted', 'open'), ('request', 'submitted', 'clarification'),
  ('request', 'submitted', 'rejected'), ('request', 'submitted', 'cancelled'),
  ('request', 'in_review', 'open'), ('request', 'in_review', 'clarification'), ('request', 'in_review', 'rejected'),
  ('request', 'in_review', 'cancelled'),
  ('request', 'clarification', 'submitted'), ('request', 'clarification', 'cancelled'), ('request', 'clarification', 'rejected'),
  ('request', 'open', 'awarded'), ('request', 'open', 'expired'), ('request', 'open', 'cancelled'),
  ('request', 'open', 'submitted'), ('request', 'open', 'closed'),
  ('request', 'awarded', 'closed'), ('request', 'awarded', 'open'), ('request', 'awarded', 'cancelled'),

  ('proposal', 'draft', 'submitted'), ('proposal', 'draft', 'withdrawn'),
  ('proposal', 'submitted', 'selected'), ('proposal', 'submitted', 'withdrawn'), ('proposal', 'submitted', 'declined'),
  ('proposal', 'submitted', 'expired'), ('proposal', 'submitted', 'rejected'),
  ('proposal', 'selected', 'submitted'), ('proposal', 'selected', 'declined'),

  ('booking', 'awaiting_payment', 'confirmed'), ('booking', 'awaiting_payment', 'cancelled'),
  ('booking', 'confirmed', 'scheduled'), ('booking', 'confirmed', 'cancelled'), ('booking', 'confirmed', 'disputed'),
  ('booking', 'scheduled', 'in_progress'), ('booking', 'scheduled', 'completion_pending'), ('booking', 'scheduled', 'confirmed'),
  ('booking', 'scheduled', 'cancelled'), ('booking', 'scheduled', 'disputed'),
  ('booking', 'in_progress', 'completion_pending'), ('booking', 'in_progress', 'disputed'),
  ('booking', 'completion_pending', 'completed'), ('booking', 'completion_pending', 'disputed'),
  ('booking', 'completed', 'disputed'),
  ('booking', 'disputed', 'completed'), ('booking', 'disputed', 'cancelled'), ('booking', 'disputed', 'completion_pending'),
  ('booking', 'disputed', 'confirmed'), ('booking', 'disputed', 'scheduled'), ('booking', 'disputed', 'in_progress'),

  ('payment', 'pending', 'captured'), ('payment', 'pending', 'failed'), ('payment', 'pending', 'cancelled'),
  ('payment', 'captured', 'partially_refunded'), ('payment', 'captured', 'refunded'), ('payment', 'captured', 'chargeback'),
  ('payment', 'partially_refunded', 'refunded'), ('payment', 'partially_refunded', 'chargeback'),

  ('transfer', 'not_eligible', 'eligible'), ('transfer', 'not_eligible', 'held'), ('transfer', 'not_eligible', 'cancelled'),
  ('transfer', 'eligible', 'pending'), ('transfer', 'eligible', 'held'), ('transfer', 'eligible', 'cancelled'),
  ('transfer', 'held', 'eligible'), ('transfer', 'held', 'cancelled'),
  ('transfer', 'pending', 'paid'), ('transfer', 'pending', 'failed'),
  ('transfer', 'paid', 'reversed'),
  ('transfer', 'failed', 'eligible'), ('transfer', 'failed', 'held'), ('transfer', 'failed', 'cancelled');

CREATE FUNCTION enforce_transition() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_machine text := TG_ARGV[0];
BEGIN
  IF NEW.state IS DISTINCT FROM OLD.state AND NOT EXISTS (
    SELECT 1 FROM afterclass.allowed_transitions t
    WHERE t.machine = v_machine AND t.from_state = OLD.state AND t.to_state = NEW.state
  ) THEN
    RAISE EXCEPTION 'illegal % transition: % -> %', v_machine, OLD.state, NEW.state
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER requests_transition BEFORE UPDATE OF state ON requests
  FOR EACH ROW EXECUTE FUNCTION enforce_transition('request');
CREATE TRIGGER proposals_transition BEFORE UPDATE OF state ON proposals
  FOR EACH ROW EXECUTE FUNCTION enforce_transition('proposal');
CREATE TRIGGER bookings_transition BEFORE UPDATE OF state ON bookings
  FOR EACH ROW EXECUTE FUNCTION enforce_transition('booking');
CREATE TRIGGER payment_attempts_transition BEFORE UPDATE OF state ON payment_attempts
  FOR EACH ROW EXECUTE FUNCTION enforce_transition('payment');
CREATE TRIGGER transfers_transition BEFORE UPDATE OF state ON transfers
  FOR EACH ROW EXECUTE FUNCTION enforce_transition('transfer');

-- ───────────── 2. A booking's commercial terms are frozen once created (MKT-05) ─────────────
CREATE FUNCTION bookings_freeze_terms() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.request_id, NEW.proposal_id, NEW.talent_id, NEW.buyer_id, NEW.currency, NEW.base_minor,
      NEW.buyer_fee_minor, NEW.talent_fee_minor, NEW.tax_minor, NEW.policy_version)
     IS DISTINCT FROM
     (OLD.request_id, OLD.proposal_id, OLD.talent_id, OLD.buyer_id, OLD.currency, OLD.base_minor,
      OLD.buyer_fee_minor, OLD.talent_fee_minor, OLD.tax_minor, OLD.policy_version)
     OR NEW.org_id IS DISTINCT FROM OLD.org_id
     OR NEW.learner_ref_id IS DISTINCT FROM OLD.learner_ref_id
     OR NEW.scope_snapshot IS DISTINCT FROM OLD.scope_snapshot
     OR NEW.fee_rates IS DISTINCT FROM OLD.fee_rates THEN
    RAISE EXCEPTION 'booking terms are immutable; create a new booking to change scope or price'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER bookings_freeze BEFORE UPDATE ON bookings
  FOR EACH ROW EXECUTE FUNCTION bookings_freeze_terms();

-- ───────────── 3. Ledger: append-only and always balanced ─────────────
CREATE FUNCTION reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: % is not permitted', TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER journal_entries_immutable BEFORE UPDATE OR DELETE ON journal_entries
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER journal_lines_immutable BEFORE UPDATE OR DELETE ON journal_lines
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER audit_events_immutable BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER state_transitions_immutable BEFORE UPDATE OR DELETE ON state_transitions
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER policy_acceptances_immutable BEFORE UPDATE OR DELETE ON policy_acceptances
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();
CREATE TRIGGER fee_schedules_immutable BEFORE UPDATE OR DELETE ON fee_schedules
  FOR EACH ROW EXECUTE FUNCTION reject_mutation();

-- Checked at commit, so an entry and all of its lines are judged together.
CREATE FUNCTION assert_journal_balanced() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_entry uuid;
  v_debit bigint;
  v_credit bigint;
  v_lines integer;
BEGIN
  IF TG_TABLE_NAME = 'journal_entries' THEN v_entry := NEW.id; ELSE v_entry := NEW.entry_id; END IF;
  SELECT coalesce(sum(debit_minor), 0), coalesce(sum(credit_minor), 0), count(*)
    INTO v_debit, v_credit, v_lines
    FROM afterclass.journal_lines WHERE entry_id = v_entry;
  IF v_lines < 2 OR v_debit <> v_credit OR v_debit = 0 THEN
    RAISE EXCEPTION 'journal entry % does not balance (lines %, debit %, credit %)', v_entry, v_lines, v_debit, v_credit
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER journal_entries_balanced AFTER INSERT ON journal_entries
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_journal_balanced();
CREATE CONSTRAINT TRIGGER journal_lines_balanced AFTER INSERT ON journal_lines
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION assert_journal_balanced();

INSERT INTO ledger_accounts (code, name, kind, description) VALUES
  ('psp_clearing', 'Payment provider clearing', 'asset',
   'Funds held by the payment provider on the platform''s behalf. Reconciled against the provider''s reports.'),
  ('talent_payable', 'Specialist payable', 'liability',
   'Net amounts owed to specialists for confirmed bookings, released only through provider transfers.'),
  ('platform_fees', 'Platform fee clearing', 'income',
   'Buyer service fees and talent commission. Finance maps this to earned/deferred revenue and tax.'),
  ('talent_recovery', 'Specialist recovery receivable', 'asset',
   'Amounts to recover from a specialist when a refund follows a completed transfer.'),
  ('chargeback_loss', 'Chargeback and dispute losses', 'expense',
   'Losses from chargebacks that could not be recovered.'),
  ('processing_fees', 'Payment processing fees', 'expense',
   'Fees charged by the payment provider.'),
  ('tax_collected', 'Tax collected', 'liability',
   'Tax collected from buyers, pending tax treatment sign-off. Zero while no tax is charged.');

-- ───────────── 4. Payout release is impossible on an unfinished or contested booking (PAY-04) ─────────────
CREATE FUNCTION transfers_guard_release() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_booking_state text;
  v_verified text;
  v_payout_ready boolean;
BEGIN
  IF NEW.state = 'pending' AND OLD.state IS DISTINCT FROM 'pending' THEN
    SELECT b.state, t.verification_status, t.payout_ready INTO v_booking_state, v_verified, v_payout_ready
      FROM afterclass.bookings b JOIN afterclass.talent_profiles t ON t.account_id = b.talent_id
      WHERE b.id = NEW.booking_id;
    IF v_booking_state IS DISTINCT FROM 'completed' THEN
      RAISE EXCEPTION 'payout blocked: booking is % (must be completed)', v_booking_state USING ERRCODE = 'check_violation';
    END IF;
    IF v_verified IS DISTINCT FROM 'approved' OR NOT v_payout_ready THEN
      RAISE EXCEPTION 'payout blocked: specialist is not verified and payout-ready' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM afterclass.financial_cases c
               WHERE c.booking_id = NEW.booking_id AND c.state IN ('open', 'investigating')) THEN
      RAISE EXCEPTION 'payout blocked: booking has an open dispute or refund case' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM afterclass.payment_attempts p
                   WHERE p.booking_id = NEW.booking_id AND p.state IN ('captured', 'partially_refunded')) THEN
      RAISE EXCEPTION 'payout blocked: no captured payment for this booking' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.amount_minor <= 0 THEN
      RAISE EXCEPTION 'payout blocked: nothing is payable' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transfers_release_guard BEFORE UPDATE OF state ON transfers
  FOR EACH ROW EXECUTE FUNCTION transfers_guard_release();

-- ───────────── 5. Verification can only be granted by a recorded staff decision ─────────────
CREATE FUNCTION talent_guard_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.verification_status = 'approved'
     AND (TG_OP = 'INSERT' OR OLD.verification_status IS DISTINCT FROM 'approved')
     AND NOT EXISTS (
       SELECT 1 FROM afterclass.verification_cases c
       WHERE c.account_id = NEW.account_id AND c.status = 'approved'
         AND c.decided_by IS NOT NULL AND c.decided_by <> NEW.account_id) THEN
    RAISE EXCEPTION 'a specialist can only be approved through a decided verification case'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER talent_profiles_approval_guard BEFORE INSERT OR UPDATE OF verification_status ON talent_profiles
  FOR EACH ROW EXECUTE FUNCTION talent_guard_approval();

CREATE FUNCTION organisation_guard_approval() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'approved'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'approved')
     AND NOT EXISTS (
       SELECT 1 FROM afterclass.verification_cases c
       WHERE c.org_id = NEW.id AND c.status = 'approved' AND c.decided_by IS NOT NULL) THEN
    RAISE EXCEPTION 'an organisation can only be approved through a decided verification case'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER organisations_approval_guard BEFORE INSERT OR UPDATE OF status ON organisations
  FOR EACH ROW EXECUTE FUNCTION organisation_guard_approval();

-- ───────────── 6. Staff and member identities never mix ─────────────
CREATE FUNCTION account_roles_guard_kind() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_kind text;
BEGIN
  SELECT kind INTO v_kind FROM afterclass.accounts WHERE id = NEW.account_id;
  IF (NEW.role IN ('student', 'talent')) <> (v_kind = 'member') THEN
    RAISE EXCEPTION 'role % cannot be held by a % account', NEW.role, v_kind USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER account_roles_kind_guard BEFORE INSERT OR UPDATE ON account_roles
  FOR EACH ROW EXECUTE FUNCTION account_roles_guard_kind();

CREATE FUNCTION memberships_guard_kind() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (SELECT kind FROM afterclass.accounts WHERE id = NEW.account_id) <> 'member' THEN
    RAISE EXCEPTION 'staff accounts cannot join partner organisations' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER memberships_kind_guard BEFORE INSERT ON memberships
  FOR EACH ROW EXECUTE FUNCTION memberships_guard_kind();

-- ───────────── 7. Privileges ─────────────
-- Default deny: nothing is granted to PUBLIC, so any other role (including Supabase's anon and
-- authenticated roles) can read nothing. The application role gets exactly what it needs.
GRANT USAGE ON SCHEMA afterclass TO afterclass_app;
GRANT USAGE ON SCHEMA afterclass_sim TO afterclass_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA afterclass TO afterclass_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA afterclass_sim TO afterclass_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA afterclass TO afterclass_app;

-- Append-only tables: the application role cannot update or delete them at all.
REVOKE UPDATE, DELETE ON journal_entries, journal_lines, audit_events, state_transitions,
  policy_acceptances, fee_schedules FROM afterclass_app;
-- Structural reference tables: read-only to the application.
REVOKE INSERT, UPDATE, DELETE ON ledger_accounts, allowed_transitions FROM afterclass_app;
-- Records that must survive for audit are never hard-deleted by the application.
REVOKE DELETE ON accounts, organisations, memberships, requests, proposals, bookings, booking_sessions,
  payment_attempts, payment_events, financial_cases, refunds, transfers, invoices, finance_exceptions,
  reconciliation_runs, verification_cases, verification_evidence, moderation_cases, reports, reviews,
  messages, learner_refs, org_invitations, support_tickets, ticket_messages, case_notes, outbox FROM afterclass_app;

-- Row level security is enabled on every table. Tenant and ownership scoping is enforced in the
-- service layer (every query is scoped by account, organisation or booking membership) and backed
-- by the composite foreign keys above; the policy below admits only the application role.
-- Tightening these policies to per-tenant predicates is tracked as a hardening item (docs/DECISION_REGISTER.md, D-014).
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT schemaname, tablename FROM pg_tables WHERE schemaname IN ('afterclass', 'afterclass_sim') LOOP
    EXECUTE format('ALTER TABLE %I.%I ENABLE ROW LEVEL SECURITY', t.schemaname, t.tablename);
    EXECUTE format('REVOKE ALL ON %I.%I FROM PUBLIC', t.schemaname, t.tablename);
    EXECUTE format('CREATE POLICY app_access ON %I.%I FOR ALL TO afterclass_app USING (true) WITH CHECK (true)',
                   t.schemaname, t.tablename);
  END LOOP;
END $$;
