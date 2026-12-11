-- Separate client and expert accounts (D-044), like Upwork: an account either hires (client)
-- or works (expert), never both. Until now every member also had the student (client) role.
-- Accounts that started an expert profile keep the expert side only. Checked before writing this:
-- no expert account had posted a request or project, or belonged to an organisation.
SET search_path = afterclass, pg_catalog;

UPDATE account_roles r
   SET status = 'revoked'
  FROM talent_profiles t
 WHERE t.account_id = r.account_id
   AND r.role = 'student'
   AND r.status = 'approved';
