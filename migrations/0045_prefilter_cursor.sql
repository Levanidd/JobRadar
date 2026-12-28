-- Titles the prefilter drops no longer get a user_jobs row each: at a thousand
-- people that pile alone would outgrow the database. Instead each person keeps
-- how far down jobs (by rowid) their prefilter has already looked, and only
-- titles that pass get a row. NULL means "start at the scoring window".
-- A migration that rebuilds jobs renumbers rowids and must reset this to NULL.

ALTER TABLE user_profiles ADD COLUMN prefilter_rowid INTEGER;
