-- Search over the whole catalog walks primaries newest first and checks title,
-- company and location on each. With idx_jobs_primary every step also read the
-- whole jobs row; a rare word walked all ~235 k rows that way (~0.5 s), and a
-- few such searches in a row overloaded the database for everyone.
-- This index carries every column the search reads, so the walk stays inside
-- it (about 3-4 times faster in a local test).

CREATE INDEX IF NOT EXISTS idx_jobs_search
  ON jobs(first_seen_at, closed_at, title, company, location, source_id, id)
  WHERE duplicate_of IS NULL;
