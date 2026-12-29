import { readSetting, writeSetting } from "./settings"
import type { Bindings } from "./types"

/**
 * Dropdown values for the Search screen, kept in their own small table.
 *
 * Counting titles, companies and locations over jobs on a request took up to
 * ~5 s on cold pages, and D1 runs one query at a time, so everyone else's
 * requests queued behind it. Now a background build counts them a few times a
 * day from idx_jobs_search_open (open primaries only, ~0.1 s a field) into
 * search_values, and a request filters a copy held in this isolate's memory.
 * Typing never reaches the database.
 */

export type SearchField = "title" | "company" | "location"
export type OptionRow = { value: string; jobs: number }

const FIELDS: SearchField[] = ["title", "company", "location"]

/** Most frequent values kept per field; a rarer one can still be ticked as typed text. */
const KEPT = 20_000
/** A build older than this is redone on the next cron tick. */
const STALE_MS = 6 * 60 * 60 * 1000
/** How long an isolate trusts its copy before reading the table again. */
const MEMORY_TTL_MS = 10 * 60 * 1000
const SETTING = "search_values"

type State = { gen: number; built_at: string }
type Held = { at: number; rows: Map<SearchField, Array<[string, number]>> }

let memory: Held | null = null
let pending: Promise<Held> | null = null
let building: Promise<void> | null = null

/** Tests start from an empty cache. */
export function forgetSearchValues(): void {
  memory = null
  pending = null
  building = null
}

async function readState(env: Bindings): Promise<State | null> {
  const raw = await readSetting(env, SETTING)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as State
    return Number.isInteger(parsed.gen) && typeof parsed.built_at === "string" ? parsed : null
  } catch {
    return null
  }
}

/**
 * Counts every field into a new generation, switches to it, then drops the
 * old one. Three short index scans and about 45 k small rows written.
 */
export async function buildSearchValues(env: Bindings): Promise<void> {
  const state = await readState(env)
  const gen = (state?.gen ?? 0) + 1
  await env.DB.prepare(`DELETE FROM search_values WHERE gen = ?`).bind(gen).run()
  for (const field of FIELDS) {
    await env.DB.prepare(
      `INSERT INTO search_values (gen, field, value, jobs)
       SELECT ?, ?, ${field}, COUNT(*) AS jobs
       FROM jobs INDEXED BY idx_jobs_search_open
       WHERE closed_at IS NULL AND duplicate_of IS NULL AND ${field} IS NOT NULL AND ${field} != ''
       GROUP BY ${field}
       ORDER BY jobs DESC
       LIMIT ${KEPT}`,
    )
      .bind(gen, field)
      .run()
  }
  await writeSetting(env, SETTING, JSON.stringify({ gen, built_at: new Date().toISOString() } satisfies State))
  await env.DB.prepare(`DELETE FROM search_values WHERE gen < ?`).bind(gen).run()
  memory = null
}

/** From the cron: rebuild when the last build is stale and no run is walking the sources. */
export async function maybeBuildSearchValues(env: Bindings, now = Date.now()): Promise<void> {
  const state = await readState(env)
  if (state && now - Date.parse(state.built_at) < STALE_MS) return
  const cycle = await env.DB.prepare(`SELECT status FROM cycles WHERE id = 1`).first<{ status: string }>()
  if (cycle?.status === "running") return
  if (!building) building = buildSearchValues(env).finally(() => (building = null))
  await building
}

async function load(env: Bindings): Promise<Held> {
  const state = await readState(env)
  const rows = new Map<SearchField, Array<[string, number]>>(FIELDS.map((field) => [field, []]))
  if (state) {
    const result = await env.DB.prepare(
      `SELECT field, value, jobs FROM search_values WHERE gen = ? ORDER BY field, jobs DESC, value`,
    )
      .bind(state.gen)
      .all<{ field: SearchField; value: string; jobs: number }>()
    for (const row of result.results) rows.get(row.field)?.push([row.value, row.jobs])
  }
  return { at: state ? Date.now() : 0, rows }
}

async function held(env: Bindings): Promise<Held> {
  if (memory && Date.now() - memory.at < MEMORY_TTL_MS) return memory
  // Requests that arrive together share one read.
  if (!pending) {
    pending = load(env)
      .then((value) => {
        memory = value
        return value
      })
      .finally(() => (pending = null))
  }
  return pending
}

/** The most frequent values that contain every typed word, in any order and any case. */
export async function searchOptions(env: Bindings, field: SearchField, words: string[], limit: number): Promise<OptionRow[]> {
  const { rows } = await held(env)
  const wanted = words.map((word) => word.toLocaleLowerCase())
  const found: OptionRow[] = []
  for (const [value, jobs] of rows.get(field) ?? []) {
    const lower = value.toLocaleLowerCase()
    if (wanted.every((word) => lower.includes(word))) {
      found.push({ value, jobs })
      if (found.length >= limit) break
    }
  }
  return found
}
