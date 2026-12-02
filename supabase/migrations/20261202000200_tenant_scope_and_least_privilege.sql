-- Phase 11 security hardening: database-level tenant pinning and tighter grants.
--
-- 1. ORGANISATION SCOPE
--    The application connects through a pool with one database role, so PostgreSQL cannot
--    know who the end user is unless the application says so. When a partner-workspace read
--    runs, the application now sets `afterclass.org_scope` for that transaction, and the
--    RESTRICTIVE policies below make every tenant table return ONLY that organisation's rows
--    for as long as it is set — even if a query forgets its WHERE clause or joins too widely.
--    With no scope set (student, talent, staff and system work) behaviour is unchanged.
--
--    This is defence in depth against application bugs. It is NOT a defence against someone
--    who can run arbitrary SQL as `afterclass_app`, who could simply clear the setting.
--    Authorisation remains in the domain services and is tested there.
--
-- 2. LEAST PRIVILEGE
--    The application role loses DELETE on every table it never deletes from, and all write
--    access to reference data it only reads.
SET search_path = afterclass, pg_catalog;

CREATE FUNCTION org_scope_allows(row_org uuid) RETURNS boolean
  LANGUAGE sql STABLE
  SET search_path = afterclass, pg_catalog
AS $$
  SELECT CASE
    WHEN coalesce(current_setting('afterclass.org_scope', true), '') = '' THEN true
    ELSE row_org IS NOT NULL AND row_org::text = current_setting('afterclass.org_scope', true)
  END
$$;
GRANT EXECUTE ON FUNCTION org_scope_allows(uuid) TO afterclass_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['learner_refs', 'memberships', 'org_invitations', 'preferred_talent',
                           'requests', 'bookings', 'conversations', 'invoices', 'support_tickets']
  LOOP
    EXECUTE format(
      'CREATE POLICY org_scope ON afterclass.%I AS RESTRICTIVE FOR ALL TO afterclass_app
         USING (afterclass.org_scope_allows(org_id)) WITH CHECK (afterclass.org_scope_allows(org_id))', t);
  END LOOP;
END $$;

-- Tables the application never deletes from.
REVOKE DELETE ON account_roles, analytics_events, appeals, auth_tokens, automation_keys, comments,
  community_events, community_groups, conversation_members, conversations, deletion_requests,
  dev_mailbox, files, policy_versions, posts, push_tokens, service_listings, settings,
  subject_categories, subjects, talent_profiles
  FROM afterclass_app;

-- Reference data the application only reads. Changes arrive by migration.
REVOKE INSERT, UPDATE ON policy_versions, subject_categories, subjects FROM afterclass_app;

-- Never granted, stated explicitly so a future blanket GRANT is noticed in review.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA afterclass FROM afterclass_app;
REVOKE CREATE ON SCHEMA afterclass FROM afterclass_app;
REVOKE CREATE ON SCHEMA afterclass_sim FROM afterclass_app;
