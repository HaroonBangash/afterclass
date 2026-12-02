-- File quarantine and malware-scan status (Phase 11 security hardening).
-- Uploads are written to a quarantine area and are only ever served once a scanner has
-- returned a clean verdict. Existing rows keep their state: 'clean' stays clean.
SET search_path = afterclass, pg_catalog;

ALTER TABLE files DROP CONSTRAINT IF EXISTS files_scan_state_check;
ALTER TABLE files ADD CONSTRAINT files_scan_state_check
  CHECK (scan_state IN ('quarantined', 'clean', 'infected', 'failed', 'rejected'));

ALTER TABLE files
  ADD COLUMN scanned_at timestamptz,
  ADD COLUMN scan_engine text,
  ADD COLUMN scan_detail text,
  ADD COLUMN scan_attempts integer NOT NULL DEFAULT 0;

-- A clean file must record which engine cleared it and when; legacy rows are labelled as such.
UPDATE files SET scanned_at = created_at, scan_engine = 'legacy structural check (pre-quarantine)' WHERE scan_state = 'clean';
ALTER TABLE files ADD CONSTRAINT files_clean_needs_verdict
  CHECK (scan_state <> 'clean' OR (scanned_at IS NOT NULL AND scan_engine IS NOT NULL));

CREATE INDEX files_awaiting_scan ON files (created_at) WHERE scan_state IN ('quarantined', 'failed') AND deleted_at IS NULL;

-- A verdict is final in one direction: a file found infected or rejected can never become clean.
CREATE FUNCTION guard_file_scan_state() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.scan_state IN ('infected', 'rejected') AND NEW.scan_state <> OLD.scan_state THEN
    RAISE EXCEPTION 'A file marked % cannot change scan state', OLD.scan_state USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.scan_state = 'clean' AND NEW.scan_state NOT IN ('clean', 'infected') THEN
    RAISE EXCEPTION 'A clean file can only be re-marked as infected' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER files_scan_state_guard BEFORE UPDATE OF scan_state ON files
  FOR EACH ROW EXECUTE FUNCTION guard_file_scan_state();
