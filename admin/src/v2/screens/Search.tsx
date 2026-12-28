import { useCallback, useEffect, useRef, useState } from "react"

import { api, type SearchFilters } from "../../api"
import { useAction, useApp, useLoader } from "../../app-context"
import { formatSalary } from "../../components/common"
import { statusLabel } from "../../components/job-status"
import { useT } from "../../i18n"
import { usePersistentState } from "../../persist"
import type { Job, JobStatus } from "../../types"
import { JobPanel, inPipeline } from "../JobPanel"
import { Empty, Icon, Score, Skeletons, ago } from "../ui"

type State = "" | "open" | "closed"
type Mine = "" | "marked" | "applied" | "untouched"
type Tier = "" | "watchlist" | "discovery"

type Prefs = {
  title: string
  company: string
  location: string
  state: State
  /** Days back from today; 0 is any time. */
  added_days: number
  tier: Tier
  mine: Mine
  dir: "desc" | "asc"
}

const DEFAULT_PREFS: Prefs = { title: "", company: "", location: "", state: "", added_days: 0, tier: "", mine: "", dir: "desc" }

const ADDED_DAYS = [0, 7, 30, 90, 365]

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value) ? (value as T) : fallback
}

function revivePrefs(raw: unknown): Prefs | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined
  const stored = raw as Record<string, unknown>
  const text = (key: string) => (typeof stored[key] === "string" ? (stored[key] as string) : "")
  return {
    title: text("title"),
    company: text("company"),
    location: text("location"),
    state: pick(stored.state, ["", "open", "closed"] as const, ""),
    added_days: ADDED_DAYS.includes(Number(stored.added_days)) ? Number(stored.added_days) : 0,
    tier: pick(stored.tier, ["", "watchlist", "discovery"] as const, ""),
    mine: pick(stored.mine, ["", "marked", "applied", "untouched"] as const, ""),
    dir: stored.dir === "asc" ? "asc" : "desc",
  }
}

function daysAgo(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return date.toISOString().slice(0, 10)
}

function toFilters(prefs: Prefs): SearchFilters {
  return {
    title: prefs.title.trim() || undefined,
    company: prefs.company.trim() || undefined,
    location: prefs.location.trim() || undefined,
    state: prefs.state || undefined,
    added_from: prefs.added_days ? daysAgo(prefs.added_days) : undefined,
    tier: prefs.tier || undefined,
    mine: prefs.mine || undefined,
    dir: prefs.dir,
  }
}

const PAGE_SIZE = 50
const TYPING_PAUSE_MS = 450

export function Search() {
  const t = useT()
  const run = useAction()
  const { notify } = useApp()
  const [prefs, setPrefs] = usePersistentState<Prefs>("v2.search", DEFAULT_PREFS, revivePrefs)
  // Typed text waits for a pause before it reaches the database; the selects apply at once.
  const [typed, setTyped] = useState({ title: prefs.title, company: prefs.company, location: prefs.location })
  const [jobs, setJobs] = useState<Job[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [nextOffset, setNextOffset] = useState(0)
  const [loadingMore, setLoadingMore] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<Job | null>(null)
  const [showDetail, setShowDetail] = useState(false)
  const [scoring, setScoring] = useState<string | null>(null)
  const generation = useRef(0)
  const previous = useRef(new Map<string, JobStatus>())

  useEffect(() => {
    const id = window.setTimeout(() => setPrefs((prev) => ({ ...prev, ...typed })), TYPING_PAUSE_MS)
    return () => window.clearTimeout(id)
  }, [typed, setPrefs])

  const filterKey = JSON.stringify(toFilters(prefs))

  const load = useCallback(
    async (silent = false) => {
      const gen = ++generation.current
      if (!silent) setJobs(null)
      const result = await run(() => api.search({ ...(JSON.parse(filterKey) as SearchFilters), limit: PAGE_SIZE }))
      if (gen !== generation.current || !result) return
      setJobs(result.jobs)
      setHasMore(result.has_more)
      setNextOffset(result.next_offset)
    },
    [run, filterKey],
  )

  useLoader(load)

  async function showMore() {
    if (loadingMore || !hasMore) return
    const gen = generation.current
    setLoadingMore(true)
    const result = await run(() => api.search({ ...(JSON.parse(filterKey) as SearchFilters), limit: PAGE_SIZE, offset: nextOffset }))
    setLoadingMore(false)
    if (!result || gen !== generation.current) return
    setJobs((prev) => {
      const seen = new Set((prev ?? []).map((job) => job.id))
      return [...(prev ?? []), ...result.jobs.filter((job) => !seen.has(job.id))]
    })
    setHasMore(result.has_more)
    setNextOffset(result.next_offset)
  }

  const selectedIndex = jobs?.findIndex((job) => job.id === selectedId) ?? -1
  const listed = selectedIndex >= 0 && jobs ? jobs[selectedIndex] : null
  const current = detail && detail.id === selectedId ? detail : listed

  const requested = useRef<string | null>(null)
  const open = useCallback(
    async (id: string) => {
      setSelectedId(id)
      setShowDetail(true)
      requested.current = id
      setDetail(null)
      const result = await run(() => api.job(id))
      if (result && requested.current === id) setDetail(result.job)
    },
    [run],
  )

  /** Search results stay put after an edit: the row only shows the new marks. */
  function patch(id: string, next: Partial<Job>) {
    setJobs((prev) => prev?.map((job) => (job.id === id ? { ...job, ...next } : job)) ?? null)
    setDetail((prev) => (prev && prev.id === id ? { ...prev, ...next } : prev))
  }

  async function setStatus(job: Job, status: JobStatus) {
    if (status === "applied" && !inPipeline(job)) previous.current.set(job.id, job.status)
    const target = status === "saved" ? (previous.current.get(job.id) ?? "saved") : status
    const result = await run(() => api.setJobStatus(job.id, target))
    if (!result) return
    patch(job.id, {
      status: result.status,
      applied_at: result.applied_at,
      viewed_at: result.viewed_at,
      later_at: result.later_at,
      interviewed_at: result.interviewed_at,
    })
  }

  async function toggleLater(job: Job) {
    const result = await run(() => api.setJobLater(job.id, !job.later_at))
    if (result) patch(job.id, { later_at: result.later_at })
  }

  async function toggleViewed(job: Job) {
    const result = await run(() => api.setJobViewed(job.id, !job.viewed_at))
    if (result) patch(job.id, { viewed_at: result.viewed_at, later_at: result.later_at })
  }

  async function rescore(job: Job) {
    setScoring(job.id)
    const result = await run(() => api.scoreJob(job.id))
    setScoring(null)
    if (!result) return
    notify(`Score ${result.score}`)
    patch(job.id, { score: result.score, score_reason: result.score_reason, flags: result.flags, status: result.status })
  }

  function update<K extends keyof Prefs>(key: K, value: Prefs[K]) {
    setPrefs((prev) => ({ ...prev, [key]: value }))
  }

  function type(key: keyof typeof typed, value: string) {
    setTyped((prev) => ({ ...prev, [key]: value }))
  }

  const touched = JSON.stringify({ ...prefs, ...typed }) !== JSON.stringify(DEFAULT_PREFS)

  function reset() {
    setTyped({ title: "", company: "", location: "" })
    setPrefs(DEFAULT_PREFS)
  }

  return (
    <div className={`split${showDetail && current ? " has-detail" : ""}`}>
      <section className="list-pane" aria-label={t("Search")}>
        <div className="list-head">
          <div className="list-title">
            <h1>{t("Search")}</h1>
            {touched ? (
              <button type="button" className="btn btn-sm" style={{ marginLeft: "auto" }} onClick={reset}>
                <Icon name="x" size={13} />
                {t("Reset")}
              </button>
            ) : null}
          </div>
          <p className="muted search-hint">{t("The whole database: open and closed postings, including the ones off your profile.")}</p>
          <div className="search-fields">
            <input
              className="input"
              type="search"
              placeholder={t("Title of the posting")}
              aria-label={t("Title of the posting")}
              value={typed.title}
              onChange={(event) => type("title", event.target.value)}
            />
            <input
              className="input"
              type="search"
              placeholder={t("Company")}
              aria-label={t("Company")}
              value={typed.company}
              onChange={(event) => type("company", event.target.value)}
            />
            <input
              className="input"
              type="search"
              placeholder={t("Location")}
              aria-label={t("Location")}
              value={typed.location}
              onChange={(event) => type("location", event.target.value)}
            />
          </div>
          <div className="filters">
            <select className="select" aria-label={t("Posting")} value={prefs.state} onChange={(event) => update("state", event.target.value as State)}>
              <option value="">{t("Open and closed")}</option>
              <option value="open">{t("Open only")}</option>
              <option value="closed">{t("Closed only")}</option>
            </select>
            <select
              className="select"
              aria-label={t("Added")}
              value={prefs.added_days}
              onChange={(event) => update("added_days", Number(event.target.value))}
            >
              <option value={0}>{t("Any time")}</option>
              <option value={7}>{t("Last week")}</option>
              <option value={30}>{t("Last month")}</option>
              <option value={90}>{t("Last 3 months")}</option>
              <option value={365}>{t("Last year")}</option>
            </select>
            <select className="select" aria-label={t("Boards")} value={prefs.tier} onChange={(event) => update("tier", event.target.value as Tier)}>
              <option value="">{t("All boards")}</option>
              <option value="watchlist">Watchlist</option>
              <option value="discovery">Discovery</option>
            </select>
            <select className="select" aria-label={t("My marks")} value={prefs.mine} onChange={(event) => update("mine", event.target.value as Mine)}>
              <option value="">{t("Any marks")}</option>
              <option value="marked">{t("With my marks")}</option>
              <option value="applied">{t("I applied")}</option>
              <option value="untouched">{t("No marks of mine")}</option>
            </select>
            <select className="select" aria-label={t("Sort")} value={prefs.dir} onChange={(event) => update("dir", event.target.value === "asc" ? "asc" : "desc")}>
              <option value="desc">↓ {t("Newest first")}</option>
              <option value="asc">↑ {t("Oldest first")}</option>
            </select>
          </div>
        </div>

        <div className="list-body">
          {jobs === null ? (
            <Skeletons />
          ) : jobs.length === 0 ? (
            <Empty title={t("Nothing found")} hint={t("Try fewer words or another filter.")} />
          ) : (
            <>
              {jobs.map((job) => {
                const pay = formatSalary(job.salary_min, job.salary_max, job.salary_currency)
                const marked = job.status !== "new" && job.status !== "off_profile"
                return (
                  <button
                    key={job.id}
                    type="button"
                    className="row"
                    aria-current={job.id === selectedId}
                    onClick={() => void open(job.id)}
                  >
                    <Score job={job} />
                    <span className="row-main">
                      <span className="row-title">{job.title}</span>
                      <span className="row-sub">{[job.company, job.location, pay].filter(Boolean).join(" · ")}</span>
                      {job.closed_at || marked || job.status === "off_profile" || job.later_at ? (
                        <span className="row-badges">
                          {job.closed_at ? <span className="chip chip-gray">{t("Closed")}</span> : null}
                          {marked ? <span className="chip chip-violet">{statusLabel(job.status)}</span> : null}
                          {job.status === "off_profile" ? <span className="chip chip-gray">{statusLabel(job.status)}</span> : null}
                          {job.later_at ? <span className="chip chip-sky">{t("Later")}</span> : null}
                        </span>
                      ) : null}
                    </span>
                    <span className="row-side">{ago(job.first_seen_at)}</span>
                  </button>
                )
              })}
              {hasMore ? (
                <button type="button" className="btn btn-sm" style={{ margin: "8px auto" }} disabled={loadingMore} onClick={() => void showMore()}>
                  {loadingMore ? t("Loading…") : t("Show more")}
                </button>
              ) : null}
            </>
          )}
        </div>
        {jobs?.length ? (
          <div className="list-foot">{t("{count} found", { count: `${jobs.length}${hasMore ? "+" : ""}` })}</div>
        ) : null}
      </section>

      <section className="detail-pane" aria-label={t("Job card")}>
        {current ? (
          <JobPanel
            job={current}
            scoring={scoring === current.id}
            position={jobs && selectedIndex >= 0 ? `${selectedIndex + 1} / ${jobs.length}${hasMore ? "+" : ""}` : undefined}
            onPrev={jobs && selectedIndex > 0 ? () => void open(jobs[selectedIndex - 1].id) : undefined}
            onNext={jobs && selectedIndex >= 0 && selectedIndex < jobs.length - 1 ? () => void open(jobs[selectedIndex + 1].id) : undefined}
            onBack={() => setShowDetail(false)}
            handlers={{
              onPatch: (next) => patch(current.id, next),
              onStatus: (status) => void setStatus(current, status),
              onToggleLater: () => void toggleLater(current),
              onToggleViewed: () => void toggleViewed(current),
              onRescore: () => void rescore(current),
              onOpenCompany: (job) => {
                setTyped((prev) => ({ ...prev, company: job.company }))
                setPrefs((prev) => ({ ...prev, company: job.company }))
              },
              onOpenJob: (id) => void open(id),
              onJob: (job) => {
                setDetail(job)
                patch(current.id, job)
              },
            }}
          />
        ) : jobs && jobs.length > 0 ? (
          <Empty title={t("Pick a job on the left")} />
        ) : null}
      </section>
    </div>
  )
}
