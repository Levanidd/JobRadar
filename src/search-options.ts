import type { Bindings } from "./types"

/**
 * Dropdown values for the Search screen. Counting them takes a scan of every
 * posting (~0.7 s, ~0.5 M rows read), and the dropdown asked for that on every
 * opening and every typing pause, so a few clicks overloaded the database.
 * Now the counts are made once per field and kept: in this isolate's memory
 * and in KV, shared by every isolate. The list is filtered here, in code.
 * New postings arrive a few times a day, so counts a few hours old are fine.
 */

export type SearchField = "title" | "company" | "location"
export type OptionRow = { value: string; jobs: number }

const COLUMNS: Record<SearchField, string> = { title: "title", company: "company", location: "location" }

/** Enough to cover what people pick; a rarer value can still be ticked as typed text. */
const KEPT = 25_000
const KV_TTL_S = 6 * 60 * 60
const MEMORY_TTL_MS = 30 * 60 * 1000
const KV_PREFIX = "search-options:v1:"

type Cached = { at: number; rows: Array<[string, number]> }

const memory = new Map<SearchField, Cached>()
const pending = new Map<SearchField, Promise<Cached>>()

/** Tests start from an empty cache. */
export function forgetSearchOptions(): void {
  memory.clear()
  pending.clear()
}

async function count(env: Bindings, field: SearchField): Promise<Cached> {
  const column = COLUMNS[field]
  const result = await env.DB.prepare(
    `SELECT ${column} AS value, COUNT(*) AS jobs
     FROM jobs NOT INDEXED
     WHERE duplicate_of IS NULL AND ${column} IS NOT NULL AND ${column} != ''
     GROUP BY ${column}
     ORDER BY jobs DESC, value
     LIMIT ${KEPT}`,
  ).all<OptionRow>()
  return { at: Date.now(), rows: result.results.map((row) => [row.value, row.jobs]) }
}

async function load(env: Bindings, field: SearchField): Promise<Cached> {
  const key = KV_PREFIX + field
  const stored = await env.OAUTH_KV.get<Cached>(key, "json").catch(() => null)
  if (stored && Array.isArray(stored.rows) && Date.now() - stored.at < KV_TTL_S * 1000) return stored
  const fresh = await count(env, field)
  await env.OAUTH_KV.put(key, JSON.stringify(fresh), { expirationTtl: KV_TTL_S }).catch(() => undefined)
  return fresh
}

async function cached(env: Bindings, field: SearchField): Promise<Cached> {
  const held = memory.get(field)
  if (held && Date.now() - held.at < MEMORY_TTL_MS) return held
  // Requests that arrive together share one load instead of each starting a scan.
  let waiting = pending.get(field)
  if (!waiting) {
    waiting = load(env, field)
      .then((value) => {
        memory.set(field, { at: Date.now(), rows: value.rows })
        return value
      })
      .finally(() => pending.delete(field))
    pending.set(field, waiting)
  }
  return waiting
}

/** The most frequent values that contain every typed word, in any order and any case. */
export async function searchOptions(env: Bindings, field: SearchField, words: string[], limit: number): Promise<OptionRow[]> {
  const { rows } = await cached(env, field)
  const wanted = words.map((word) => word.toLocaleLowerCase())
  const found: OptionRow[] = []
  for (const [value, jobs] of rows) {
    const lower = value.toLocaleLowerCase()
    if (wanted.every((word) => lower.includes(word))) {
      found.push({ value, jobs })
      if (found.length >= limit) break
    }
  }
  return found
}
