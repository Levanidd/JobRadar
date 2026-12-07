-- Repost detection looks a posting up by its URL. Without this every lookup
-- read the whole jobs table. closed_at and duplicate_of ride along for its ORDER BY.
CREATE INDEX IF NOT EXISTS idx_jobs_url ON jobs(url, closed_at, duplicate_of);
