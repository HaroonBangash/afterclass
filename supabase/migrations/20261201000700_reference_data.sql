-- AfterClass 0007 — reference data a fresh database needs before it can operate.
-- Contains no people, organisations or activity: demonstration data is created separately by `npm run db:seed`.
SET search_path = afterclass, pg_catalog;

INSERT INTO policy_versions (policy_key, version, title, is_draft) VALUES
  ('terms', 'draft-2026-12-01', 'Terms of Service', true),
  ('privacy', 'draft-2026-12-01', 'Privacy Policy', true),
  ('academic_integrity', 'draft-2026-12-01', 'Academic Integrity Policy', true),
  ('community_guidelines', 'draft-2026-12-01', 'Community Guidelines', true);

INSERT INTO subject_categories (slug, name, description, sort_order) VALUES
  ('academic-skills', 'Academic skills',
   'Study strategies, writing structure, referencing and confident independent learning.', 1),
  ('business-quantitative', 'Business & quantitative skills',
   'Accounting, finance, management, statistics and spreadsheet skills taught with practice examples.', 2),
  ('computing-data', 'Computing & data',
   'Programming, debugging technique and data tools, from first principles to confident practice.', 3);

INSERT INTO subjects (category_id, slug, name)
SELECT c.id, s.slug, s.name
FROM (VALUES
  ('academic-skills', 'academic-writing', 'Academic writing'),
  ('academic-skills', 'study-skills', 'Study skills & planning'),
  ('academic-skills', 'referencing', 'Referencing & citation'),
  ('academic-skills', 'critical-thinking', 'Critical thinking'),
  ('academic-skills', 'presentation-skills', 'Presentation skills'),
  ('business-quantitative', 'accounting', 'Accounting'),
  ('business-quantitative', 'finance', 'Finance'),
  ('business-quantitative', 'economics', 'Economics'),
  ('business-quantitative', 'statistics', 'Statistics'),
  ('business-quantitative', 'management', 'Management'),
  ('business-quantitative', 'excel', 'Excel & spreadsheets'),
  ('computing-data', 'python', 'Python'),
  ('computing-data', 'r', 'R'),
  ('computing-data', 'sql', 'SQL'),
  ('computing-data', 'spss', 'SPSS'),
  ('computing-data', 'power-bi', 'Power BI'),
  ('computing-data', 'web-development', 'Web development'),
  ('computing-data', 'data-analysis', 'Data analysis')
) AS s (category_slug, slug, name)
JOIN subject_categories c ON c.slug = s.category_slug;

-- Three launch subject communities and the Student Lounge (BRD-001 §04, GTM §03).
INSERT INTO community_groups (slug, name, description, kind, subject_category_id, accent)
SELECT g.slug, g.name, g.description, g.kind, c.id, g.accent
FROM (VALUES
  ('student-lounge', 'Student Lounge',
   'The common room. Small wins, rough weeks, study playlists and everything between lectures.', 'lounge', NULL, 'peach'),
  ('academic-skills', 'Academic skills',
   'Planning, writing, referencing and study habits. Ask how, share what works.', 'subject', 'academic-skills', 'lavender'),
  ('business-quantitative', 'Business & quantitative',
   'Accounting, finance, statistics and spreadsheets. Bring the concept you are stuck on.', 'subject', 'business-quantitative', 'lime'),
  ('computing-data', 'Computing & data',
   'Python, R, SQL, SPSS and friends. Debug your understanding, not your coursework.', 'subject', 'computing-data', 'blue')
) AS g (slug, name, description, kind, category_slug, accent)
LEFT JOIN subject_categories c ON c.slug = g.category_slug;

-- Proposed starting fees (BRD-001 D04): 20% talent commission, 5% buyer service fee, no tax until advised.
INSERT INTO fee_schedules (applies_to, talent_fee_bps, buyer_fee_bps, tax_bps, reason)
VALUES ('all', 2000, 500, 0, 'Proposed launch fees from BRD-001 v2.0 (decision D04); subject to founder and finance approval.');

INSERT INTO settings (key, value) VALUES
  ('marketplace.proposal_moderation', '"manual"'),
  ('marketplace.request_expiry_days', '14'),
  ('marketplace.proposal_expiry_days', '7'),
  ('marketplace.max_open_proposals_per_request', '12'),
  ('booking.completion_window_days', '3'),
  ('booking.dispute_window_days', '7'),
  ('booking.full_refund_notice_hours', '24'),
  ('booking.late_cancel_refund_bps', '5000'),
  ('payments.payout_release', '"manual"'),
  ('payments.currency', '"GBP"'),
  ('community.new_post_hold_for_flags', 'true');
