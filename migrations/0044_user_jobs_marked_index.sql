-- Rows a person has acted on: viewed, applied or saved for later. A few thousand
-- per user against one row per scored posting, so the stats summary that Today
-- and Applied load each time reads these instead of the whole user_jobs slice.
CREATE INDEX IF NOT EXISTS idx_user_jobs_marked
  ON user_jobs(user_id, job_id, status, viewed_at, applied_at, later_at)
  WHERE viewed_at IS NOT NULL OR applied_at IS NOT NULL OR later_at IS NOT NULL;
