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
/** Open postings only (the default search), or closed ones too. */
export type OptionScope = "open" | "all"

const COLUMNS: Record<SearchField, string> = { title: "title", company: "company", location: "location" }

/** Enough to cover what people pick; a rarer value can still be ticked as typed text. */
const KEPT = 25_000
const KV_TTL_S = 6 * 60 * 60
const MEMORY_TTL_MS = 30 * 60 * 1000
const KV_PREFIX = "search-options:v2:"

type Cached = { at: number; rows: Array<[string, number]> }

const memory = new Map<string, Cached>()
const pending = new Map<string, Promise<Cached>>()

/** Tests start from an empty cache. */
export function forgetSearchOptions(): void {
  memory.clear()
  pending.clear()
}

async function count(env: Bindings, field: SearchField, scope: OptionScope): Promise<Cached> {
  const column = COLUMNS[field]
  const open = scope === "open" ? "AND closed_at IS NULL" : ""
  const result = await env.DB.prepare(
    `SELECT ${column} AS value, COUNT(*) AS jobs
     FROM jobs NOT INDEXED
     WHERE duplicate_of IS NULL ${open} AND ${column} IS NOT NULL AND ${column} != ''
     GROUP BY ${column}
     ORDER BY jobs DESC, value
     LIMIT ${KEPT}`,
  ).all<OptionRow>()
  return { at: Date.now(), rows: result.results.map((row) => [row.value, row.jobs]) }
}

async function load(env: Bindings, field: SearchField, scope: OptionScope): Promise<Cached> {
  const key = `${KV_PREFIX}${scope}:${field}`
  const stored = await env.OAUTH_KV.get<Cached>(key, "json").catch(() => null)
  if (stored && Array.isArray(stored.rows) && Date.now() - stored.at < KV_TTL_S * 1000) return stored
  const fresh = await count(env, field, scope)
  await env.OAUTH_KV.put(key, JSON.stringify(fresh), { expirationTtl: KV_TTL_S }).catch(() => undefined)
  return fresh
}

async function cached(env: Bindings, field: SearchField, scope: OptionScope): Promise<Cached> {
  const slot = `${scope}:${field}`
  const held = memory.get(slot)
  if (held && Date.now() - held.at < MEMORY_TTL_MS) return held
  // Requests that arrive together share one load instead of each starting a scan.
  let waiting = pending.get(slot)
  if (!waiting) {
    waiting = load(env, field, scope)
      .then((value) => {
        memory.set(slot, { at: Date.now(), rows: value.rows })
        return value
      })
      .finally(() => pending.delete(slot))
    pending.set(slot, waiting)
  }
  return waiting
}

/** The most frequent values that contain every typed word, in any order and any case. */
export async function searchOptions(
  env: Bindings,
  field: SearchField,
  scope: OptionScope,
  words: string[],
  limit: number,
): Promise<OptionRow[]> {
  const { rows } = await cached(env, field, scope)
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
