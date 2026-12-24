-- One-off repair. Before the fix in releaseClosedPrimaries, a closed primary
-- stayed a primary after its copy was raised, and when that copy closed the
-- next one was raised too. Every row kept the copied application, so one
-- opening showed up two to four times in Applied (1Global, Zalando, Synthesia).
--
-- A group is the same person, the same role and the very same applied_at:
-- verdicts are copied to the second, so that only happens for linked copies.
-- The heir is the open row, else the one that closed last. The rest become
-- its copies and hand over their verdicts, rounds and own copies.
--
-- Run: npx wrangler d1 execute job-scout --remote --file scripts/rejoin-split-applied.sql

DROP TABLE IF EXISTS split_applied_fix;

CREATE TABLE split_applied_fix AS
SELECT DISTINCT id, heir FROM (
  SELECT j.id,
    first_value(j.id) OVER g AS heir,
    count(*) OVER g AS n
  FROM user_jobs uj
  JOIN jobs j ON j.id = uj.job_id
  WHERE uj.applied_at IS NOT NULL AND j.duplicate_of IS NULL AND j.role_key IS NOT NULL
  WINDOW g AS (
    PARTITION BY uj.user_id, j.role_key, uj.applied_at
    ORDER BY j.closed_at IS NULL DESC, j.closed_at DESC, j.first_seen_at, j.id
    ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING
  )
)
WHERE n > 1 AND id != heir;

-- A row that would follow two different heirs is left alone.
DELETE FROM split_applied_fix
WHERE id IN (SELECT id FROM split_applied_fix GROUP BY id HAVING count(DISTINCT heir) > 1)
   OR id IN (SELECT heir FROM split_applied_fix);

-- Same merge as inheritUserJobs in src/ingest/upsert.ts.
INSERT INTO user_jobs (
  user_id, job_id, status, score, score_reason, flags, notes,
  applied_at, viewed_at, later_at, notified_at, interviewed_at, cv_url, claude_comment
)
SELECT u.user_id, f.heir, u.status, u.score, u.score_reason, u.flags, u.notes,
       u.applied_at, u.viewed_at, u.later_at, u.notified_at, u.interviewed_at, u.cv_url, u.claude_comment
FROM user_jobs u JOIN split_applied_fix f ON f.id = u.job_id
WHERE true
ON CONFLICT(user_id, job_id) DO UPDATE SET
  cv_url = COALESCE(user_jobs.cv_url, excluded.cv_url),
  claude_comment = COALESCE(user_jobs.claude_comment, excluded.claude_comment),
  applied_at = COALESCE(user_jobs.applied_at, excluded.applied_at),
  viewed_at = COALESCE(user_jobs.viewed_at, excluded.viewed_at),
  later_at = COALESCE(user_jobs.later_at, excluded.later_at),
  interviewed_at = COALESCE(user_jobs.interviewed_at, excluded.interviewed_at),
  notes = COALESCE(user_jobs.notes, excluded.notes),
  status = CASE WHEN excluded.status IN ('applied', 'interview', 'rejected', 'saved', 'ignored')
    THEN excluded.status ELSE user_jobs.status END,
  score = COALESCE(user_jobs.score, excluded.score),
  score_reason = COALESCE(user_jobs.score_reason, excluded.score_reason),
  flags = COALESCE(user_jobs.flags, excluded.flags),
  notified_at = COALESCE(user_jobs.notified_at, excluded.notified_at);

UPDATE interview_stages
SET job_id = (SELECT heir FROM split_applied_fix f WHERE f.id = interview_stages.job_id)
WHERE job_id IN (SELECT id FROM split_applied_fix);

UPDATE jobs
SET first_seen_at = (
  SELECT min(j.first_seen_at) FROM jobs j JOIN split_applied_fix f ON f.id = j.id WHERE f.heir = jobs.id
)
WHERE id IN (SELECT heir FROM split_applied_fix)
  AND first_seen_at > (
    SELECT min(j.first_seen_at) FROM jobs j JOIN split_applied_fix f ON f.id = j.id WHERE f.heir = jobs.id
  );

UPDATE jobs
SET duplicate_of = (SELECT heir FROM split_applied_fix f WHERE f.id = jobs.duplicate_of)
WHERE duplicate_of IN (SELECT id FROM split_applied_fix);

UPDATE jobs
SET duplicate_of = (SELECT heir FROM split_applied_fix f WHERE f.id = jobs.id)
WHERE id IN (SELECT id FROM split_applied_fix);

DROP TABLE split_applied_fix;
