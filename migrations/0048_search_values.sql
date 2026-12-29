-- Dropdown values for the Search screen: titles, companies and locations of
-- open postings with how many postings carry each. Counting them over jobs on
-- a request took up to ~5 s when the pages were cold, and D1 runs one query at
-- a time, so every other request waited behind it. This small table is
-- rebuilt in the background (src/search-values.ts) and read instead.
-- A build writes a new generation and then switches settings.search_values
-- to it, so readers never see a half-built list.

CREATE TABLE IF NOT EXISTS search_values (
  gen   INTEGER NOT NULL,
  field TEXT    NOT NULL,
  value TEXT    NOT NULL,
  jobs  INTEGER NOT NULL,
  PRIMARY KEY (gen, field, value)
) WITHOUT ROWID;
