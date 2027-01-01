import { asArray, asRecord, fetchText, str } from "../http"
import { clipDescription } from "../prefilter"
import type { Adapter, RawJob } from "../types"
import { flightText, jsonAt, readFlight } from "./zalando"

/**
 * SAP left SuccessFactors RMK at the end of 2026 for its own Next.js career
 * site (postings come from SmartRecruiters, but SAP's tenant is not on the
 * public SmartRecruiters API). The old `/tile-search-results/` answers 307.
 * Each list page carries its results in the React flight stream as
 * `{"jobs":[…],"totalPages":132,"pageSize":12,…}`. Postings are fetched
 * list-only; the body is pulled later, only for jobs that reach the model
 * (see `fetchSapDescription`).
 */
const ORIGIN = "https://jobs.sap.com"
/** About 1,600 postings at 12 a page; the cap leaves room for growth. */
const MAX_PAGES = 200
/** Pages fetched at once after the first one has said how many there are. */
const PARALLEL = 8

const SAP_JOB = /^https:\/\/jobs\.sap\.com\/[a-z]{2}(?:-[a-z]{2})?\/(?:jobs|stellen)\/(\d{6,})(?:\/([^/?#]*))?/i

/** Reads a list page; the body is either the HTML page or the raw flight stream. */
export function parseSapPage(body: string): { jobs: RawJob[]; totalPages: number } {
  const flight = body.includes("self.__next_f") ? readFlight(body) : body
  const at = flight.indexOf('{"jobs":[')
  const root = at >= 0 ? asRecord(jsonAt(flight, at)) : null
  const jobs: RawJob[] = []
  for (const item of asArray(root?.jobs)) {
    const row = asRecord(item)
    const id = str(row?.id)
    const title = str(row?.title)?.trim()
    if (!row || !id || !title) continue
    const path = str(row.url)
    jobs.push({
      externalId: id,
      title,
      company: "SAP",
      location: str(row.locations)?.trim() || undefined,
      url: path?.startsWith("/") ? `${ORIGIN}${path}` : `${ORIGIN}/en/jobs/${id}/`,
      postedAt: str(row.displayDate),
    })
  }
  return { jobs, totalPages: Number(root?.totalPages) || 0 }
}

export function sapDetailUrl(jobUrl: string): string | null {
  const match = jobUrl.match(SAP_JOB)
  if (!match) return null
  return `${ORIGIN}/en/jobs/${match[1]}/${match[2] ?? ""}${match[2] ? "/" : ""}`
}

function htmlToText(html: string): string {
  return html
    .replace(/<(?:br|\/p|\/li|\/h\d|\/div)\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim()
}

/** The posting text: Google's JobPosting JSON-LD first, then the flight stream. */
export function readSapDescription(body: string): string | undefined {
  for (const match of body.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const data = JSON.parse(match[1]!) as unknown
      const items = Array.isArray(data) ? data : [data, ...asArray(asRecord(data)?.["@graph"])]
      for (const item of items) {
        const row = asRecord(item)
        const text = str(row?.description)
        if (row?.["@type"] === "JobPosting" && text) return clipDescription(htmlToText(text))
      }
    } catch {
      /* not JSON, or not ours */
    }
  }
  const flight = body.includes("self.__next_f") ? readFlight(body) : body
  const field = /"(?:jobDescription|description)":("(?:[^"\\]|\\.)*")/.exec(flight)
  if (!field) return undefined
  const text = flightText(flight, JSON.parse(field[1]!) as string)
  const clean = text ? htmlToText(text) : ""
  return clean.length > 200 ? clipDescription(clean) : undefined
}

export async function fetchSapDescription(jobUrl: string): Promise<string | null> {
  const detail = sapDetailUrl(jobUrl)
  if (!detail) return null
  // The site sits behind Cloudflare and turns away some requests in a burst:
  // one more try after a pause saves most of them.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return readSapDescription(await fetchText(detail)) ?? null
    } catch {
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 1500))
    }
  }
  return null
}

function pageUrl(page: number): string {
  return `${ORIGIN}/en/jobs/?page=${page}`
}

export const sap: Adapter = {
  provider: "sap",
  kind: "company",
  detect(url) {
    return url.hostname === "jobs.sap.com" ? ORIGIN : null
  },
  async fetchJobs() {
    const first = parseSapPage(await fetchText(pageUrl(1)))
    const pages = Math.min(first.totalPages, MAX_PAGES)
    const byId = new Map(first.jobs.map((job) => [job.externalId, job]))
    for (let start = 2; start <= pages; start += PARALLEL) {
      const batch = Array.from({ length: Math.min(PARALLEL, pages - start + 1) }, (_, i) => start + i)
      const results = await Promise.all(batch.map(async (page) => parseSapPage(await fetchText(pageUrl(page)))))
      for (const result of results) for (const job of result.jobs) byId.set(job.externalId, job)
      if (results.every((result) => result.jobs.length === 0)) break
    }
    return [...byId.values()]
  },
}
