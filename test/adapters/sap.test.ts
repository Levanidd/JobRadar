import { afterEach, describe, expect, it, vi } from "vitest"
import { bodyComesLater } from "../../src/adapters/details"
import { parseSapPage, readSapDescription, sap, sapDetailUrl } from "../../src/adapters/sap"
import { detectToken } from "../../src/adapters"

const job = (id: string, title: string, locations: string) => ({
  id,
  title,
  url: `/en/jobs/${id}/${title.toLowerCase().replace(/[^a-z]+/g, "-")}/`,
  score: 1.5,
  teams: "Product Management",
  locations,
  displayDate: "2026-12-30T04:36:15.483Z",
  workPattern: "Hybrid",
  employmentType: "Full-time",
})

/** A list page in the shape jobs.sap.com streams it (RSC rows). */
function flight(jobs: unknown[], page: number, totalPages: number): string {
  const results = JSON.stringify({ jobs, brands: "$undefined", totalPages, totalJobs: 99, currentPage: page, pageSize: 12 })
  return `57:I[293515,["$10"],"JobResults"]\n40:[["$","$L56",null,{"totalJobs":99,"searchParams":{}}],["$","$L57",null,${results}]]\n`
}

/** The same page as HTML, with the stream split over `self.__next_f.push` chunks. */
function html(stream: string): string {
  const mid = Math.floor(stream.length / 2)
  return [stream.slice(0, mid), stream.slice(mid)]
    .map((chunk) => `<script>self.__next_f.push([1,${JSON.stringify(chunk)}])</script>`)
    .join("")
}

afterEach(() => vi.unstubAllGlobals())

describe("sap", () => {
  it("reads postings from the raw stream and from the HTML page", () => {
    const stream = flight([job("744000169354520", "Network Solution Architect ", "Bengaluru, India"), { id: "1" }], 3, 132)
    const expected = {
      totalPages: 132,
      jobs: [
        {
          externalId: "744000169354520",
          title: "Network Solution Architect",
          company: "SAP",
          location: "Bengaluru, India",
          url: "https://jobs.sap.com/en/jobs/744000169354520/network-solution-architect-/",
          postedAt: "2026-12-30T04:36:15.483Z",
        },
      ],
    }
    expect(parseSapPage(stream)).toEqual(expected)
    expect(parseSapPage(html(stream))).toEqual(expected)
    expect(parseSapPage("<html></html>")).toEqual({ jobs: [], totalPages: 0 })
  })

  it("walks every page and drops repeats", async () => {
    const pages: Record<string, string> = {
      "1": flight([job("744000000000001", "A", "Berlin, Germany")], 1, 3),
      "2": flight([job("744000000000002", "B", "Walldorf, Germany"), job("744000000000001", "A", "Berlin, Germany")], 2, 3),
      "3": flight([job("744000000000003", "C", "Paris, France")], 3, 3),
    }
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const page = new URL(String(input)).searchParams.get("page") ?? ""
      return new Response(pages[page] ?? "", { status: pages[page] ? 200 : 404 })
    })
    vi.stubGlobal("fetch", fetchMock)
    const jobs = await sap.fetchJobs("https://jobs.sap.com")
    expect(jobs.map((item) => item.externalId)).toEqual(["744000000000001", "744000000000002", "744000000000003"])
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("takes the posting body from JSON-LD, else from the stream", () => {
    const text = "<p>Own the product.</p><ul><li>Lead &amp; ship</li></ul>"
    const ld = `<script type="application/ld+json">${JSON.stringify({ "@type": "JobPosting", description: text })}</script>`
    expect(readSapDescription(`<html>${ld}</html>`)).toBe("Own the product. Lead & ship")
    const long = "We build the AI platform. ".repeat(12)
    const length = new TextEncoder().encode(long).length.toString(16)
    expect(readSapDescription(html(`9:{"jobDescription":"$2a"}\n2a:T${length},${long}3:[]\n`))).toBe(long.trim())
    expect(readSapDescription("<html></html>")).toBeUndefined()
  })

  it("recognises the site and its posting links", () => {
    expect(detectToken(new URL("https://jobs.sap.com/en/jobs/"))).toEqual({ provider: "sap", token: "https://jobs.sap.com" })
    expect(sapDetailUrl("https://jobs.sap.com/de/stellen/744000160567098/business-processes-consultant/")).toBe(
      "https://jobs.sap.com/en/jobs/744000160567098/business-processes-consultant/",
    )
    expect(bodyComesLater("https://jobs.sap.com/en/jobs/744000169545957/manager-product-builder/")).toBe(true)
    expect(bodyComesLater("https://jobs.sap.com/en/jobs/")).toBe(false)
  })
})
