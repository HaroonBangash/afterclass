-- Project board (D-043): a customer describes what they need in plain words; verified specialists
-- read the board and message the poster directly. Conversations can now start from a project post
-- as well as from a proposal or booking.
SET search_path = afterclass, pg_catalog;

CREATE TABLE project_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES accounts (id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 15 AND 2000),
  category text CHECK (category IN ('data-ai', 'software', 'security', 'research', 'business', 'creative', 'other')),
  budget text CHECK (char_length(budget) <= 80),
  -- 'pending' = held for a moderator because screening flagged it; never shown on the board.
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'pending', 'closed', 'hidden', 'removed')),
  screening jsonb,
  response_count integer NOT NULL DEFAULT 0 CHECK (response_count >= 0),
  search tsvector GENERATED ALWAYS AS (to_tsvector('english', body)) STORED,
  created_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);
CREATE INDEX project_posts_open ON project_posts (created_at DESC) WHERE status = 'open';
CREATE INDEX project_posts_author ON project_posts (author_id, created_at DESC);
CREATE INDEX project_posts_search ON project_posts USING gin (search);

-- A conversation may belong to a project post; the specialist who started it is recorded so each
-- specialist has one thread per post.
ALTER TABLE conversations
  ADD COLUMN project_post_id uuid REFERENCES project_posts (id),
  ADD COLUMN started_by uuid REFERENCES accounts (id);
ALTER TABLE conversations DROP CONSTRAINT conversations_check;
ALTER TABLE conversations ADD CONSTRAINT conversations_check
  CHECK (num_nonnulls(proposal_id, booking_id, project_post_id) >= 1);
ALTER TABLE conversations ADD CONSTRAINT conversations_project_starter
  CHECK (project_post_id IS NULL OR started_by IS NOT NULL);
CREATE UNIQUE INDEX conversations_project_post_starter ON conversations (project_post_id, started_by) WHERE project_post_id IS NOT NULL;

-- Held or reported project posts go to the same moderation queue as community posts.
ALTER TABLE moderation_cases DROP CONSTRAINT moderation_cases_object_type_check;
ALTER TABLE moderation_cases ADD CONSTRAINT moderation_cases_object_type_check
  CHECK (object_type IN ('post', 'comment', 'message', 'review', 'profile', 'listing', 'project_post'));

-- Same privileges and row security as every other table; posts are closed or hidden, never deleted.
ALTER TABLE project_posts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON project_posts FROM PUBLIC;
CREATE POLICY app_access ON project_posts FOR ALL TO afterclass_app USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON project_posts TO afterclass_app;
