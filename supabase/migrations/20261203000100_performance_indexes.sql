-- Performance indexes found by replaying the real list queries with EXPLAIN ANALYZE against a
-- scratch copy of the database loaded with synthetic volume (200k posts, 100k requests,
-- 2,000 approved experts, 60k moderation cases, 300k rate-limit rows). Evidence and the
-- before/after timings are in docs/ACCESSIBILITY_PERFORMANCE.md.
SET search_path = afterclass, public;

-- Expert search ranks each expert partly on recent upheld moderation decisions. Without this
-- the sub-query scanned every moderation case once per expert (4.9 s for 2,000 experts).
CREATE INDEX IF NOT EXISTS moderation_cases_subject_decided
    ON moderation_cases (subject_account_id, decided_at DESC)
    WHERE subject_account_id IS NOT NULL;

-- The community feed across all of a member's groups is ordered by time. The existing index is
-- per group and partial on status = 'visible', but the feed also shows the author's own pending
-- posts (an OR), so the planner could not use it and sorted every post (1.0 s at 200k posts).
-- A plain time index lets it walk the newest posts and stop after one page.
CREATE INDEX IF NOT EXISTS posts_created_at
    ON posts (created_at DESC);

-- The worker prunes expired rate-limit windows by time; the primary key leads with the bucket.
CREATE INDEX IF NOT EXISTS rate_limits_window_start
    ON rate_limits (window_start);
