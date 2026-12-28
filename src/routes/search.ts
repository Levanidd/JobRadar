import { Hono } from "hono"

import { currentUser } from "../auth"
import { placeholders } from "../db"
import { searchOptions } from "../search-options"
import type { AppEnv } from "../types"
import { JOB_COLUMNS, markDroppedTitles } from "./job-query"

/**
 * Search over the whole catalog: every primary posting, open or closed, on the
 * person's profile or not. Copies (duplicate_of) are left out, the card lists them.
 * Blacklisted companies are not hidden here: a search is an explicit ask.
 */
export const search = new Hono<AppEnv>()

const PAGE_DEFAULT = 50
const PAGE_MAX = 99
const TERMS_MAX = 6

/** `%` and `_` typed by the person stay literal. */
function contains(value: string): string {
  return `%${value.replace(/[\\%_]/g, (char) => `\\${char}`)}%`
}

/** Each word must appear somewhere in the column, in any order. */
function terms(raw: string | undefined): string[] {
  return (raw ?? "")
    .trim()
    .slice(0, 120)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, TERMS_MAX)
}

const FIELDS = [
  ["title", "j.title"],
  ["company", "j.company"],
  ["location", "j.location"],
] as const

const PICKED_MAX = 50

/** Exact values picked in a dropdown; each may come as its own param. */
function picked(raw: string[] | undefined): string[] {
  return (raw ?? [])
    .map((value) => value.slice(0, 300))
    .filter((value) => value.trim() !== "")
    .slice(0, PICKED_MAX)
}

function day(raw: string | undefined): string | null {
  const value = (raw ?? "").trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : null
}

search.get("/api/search", async (c) => {
  const userId = currentUser(c).id
  const q = (key: string) => c.req.query(key)

  const limitValue = Number(q("limit") ?? PAGE_DEFAULT)
  const offsetValue = Number(q("offset") ?? 0)
  const limit = Number.isFinite(limitValue) && limitValue >= 1 ? Math.min(PAGE_MAX, Math.floor(limitValue)) : PAGE_DEFAULT
  const offset = Number.isFinite(offsetValue) && offsetValue >= 0 ? Math.floor(offsetValue) : 0

  const clauses = ["j.duplicate_of IS NULL"]
  const binds: (string | number)[] = []

  // Within a field, any picked entry may match: exact values from the
  // dropdown (`company_in`) or typed text (`company`, every word somewhere).
  for (const [param, column] of FIELDS) {
    const options: string[] = []
    const exact = picked(c.req.queries(`${param}_in`))
    if (exact.length > 0) {
      options.push(`${column} IN (SELECT value FROM json_each(?))`)
      binds.push(JSON.stringify(exact))
    }
    for (const typed of (c.req.queries(param) ?? []).slice(0, PICKED_MAX)) {
      const words = terms(typed)
      if (words.length === 0) continue
      options.push(`(${words.map(() => `${column} LIKE ? ESCAPE '\\'`).join(" AND ")})`)
      binds.push(...words.map(contains))
    }
    if (options.length > 0) clauses.push(options.length === 1 ? options[0] : `(${options.join(" OR ")})`)
  }

  const state = q("state")
  if (state === "open") clauses.push("j.closed_at IS NULL")
  if (state === "closed") clauses.push("j.closed_at IS NOT NULL")

  const from = day(q("added_from"))
  if (from) {
    clauses.push("j.first_seen_at >= ?")
    binds.push(`${from} 00:00:00`)
  }
  const to = day(q("added_to"))
  if (to) {
    clauses.push("j.first_seen_at <= ?")
    binds.push(`${to} 23:59:59`)
  }

  const tier = q("tier")
  const sourceJoin = tier === "watchlist" || tier === "discovery" ? "JOIN sources s ON s.id = j.source_id" : ""
  if (sourceJoin) {
    clauses.push("s.tier = ?")
    binds.push(tier!)
  }

  // The person's own marks live on user_jobs. A set probe on their rows is
  // cheaper than a join lookup for every posting the scan walks.
  const mine = q("mine")
  const marked = `SELECT job_id FROM user_jobs WHERE user_id = ? AND (applied_at IS NOT NULL OR later_at IS NOT NULL
    OR viewed_at IS NOT NULL OR notes IS NOT NULL OR status IN ('saved', 'ignored', 'rejected', 'interview'))`
  if (mine === "applied") {
    clauses.push("j.id IN (SELECT job_id FROM user_jobs WHERE user_id = ? AND applied_at IS NOT NULL)")
    binds.push(userId)
  } else if (mine === "marked") {
    clauses.push(`j.id IN (${marked})`)
    binds.push(userId)
  } else if (mine === "untouched") {
    clauses.push(`j.id NOT IN (${marked})`)
    binds.push(userId)
  }

  const dir = q("dir") === "asc" ? "ASC" : "DESC"
  // By default closed postings are not even walked: idx_jobs_search_open holds
  // only open primaries. Both search indexes carry every column the filters
  // read, so the walk stays in the index and the newest page stops as soon as
  // it has its 50 matches. Until migration 0047 is applied the older, narrower
  // indexes do the same walk through the table rows.
  const page = (index: string) =>
    c.env.DB.prepare(
      `SELECT j.id
       FROM jobs j INDEXED BY ${index}
       ${sourceJoin}
       WHERE ${clauses.join(" AND ")}
       ORDER BY j.first_seen_at ${dir}, j.id
       LIMIT ? OFFSET ?`,
    )
      .bind(...binds, limit, offset)
      .all<{ id: string }>()
  const openOnly = state === "open"
  const ordered = await page(openOnly ? "idx_jobs_search_open" : "idx_jobs_search").catch((error: unknown) => {
    if (!String(error).includes("no such index")) throw error
    return page(openOnly ? "idx_jobs_live" : "idx_jobs_primary")
  })
  const ids = ordered.results.map((row) => row.id)
  const nextOffset = offset + ids.length
  if (ids.length === 0) return c.json({ jobs: [], has_more: false, next_offset: nextOffset })

  const loaded = await c.env.DB.prepare(
    `SELECT ${JOB_COLUMNS}, j.closed_at, s.tier, s.label AS source_label
     FROM jobs j
     JOIN sources s ON s.id = j.source_id
     LEFT JOIN user_jobs uj ON uj.job_id = j.id AND uj.user_id = ?
     WHERE j.id IN (${placeholders(ids.length)})`,
  )
    .bind(userId, ...ids)
    .all<Record<string, unknown> & { id: string }>()
  const rows = await markDroppedTitles(c.env, userId, loaded.results)
  const byId = new Map(rows.map((row) => [row.id, row]))
  return c.json({
    jobs: ids.flatMap((id) => {
      const row = byId.get(id)
      return row ? [row] : []
    }),
    has_more: ids.length === limit,
    next_offset: nextOffset,
  })
})

const OPTIONS_LIMIT = 30

/**
 * Values for a dropdown: the most frequent titles, companies or locations
 * among primaries that contain the typed text; open postings only unless
 * `closed=1` (the «Show closed» box). Counted once and cached
 * (src/search-options.ts), never per keystroke.
 */
search.get("/api/search/options", async (c) => {
  const field = FIELDS.find(([param]) => param === c.req.query("field"))
  if (!field) return c.json({ error: "field must be title, company or location" }, 400)
  const scope = c.req.query("closed") === "1" ? "all" : "open"
  const options = await searchOptions(c.env, field[0], scope, terms(c.req.query("q")), OPTIONS_LIMIT)
  return c.json({ options })
})
