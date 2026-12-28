import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { beforeEach, describe, expect, it } from "vitest"

import worker from "../src/index"
import { upsertJobs } from "../src/ingest"
import { appendComment } from "../src/mcp/server"
import type { SourceRow } from "../src/types"
import { TEST_USER_ID, one, testEnv, type TestEnv } from "./helpers/d1"

let env: TestEnv

const fetchWorker = async (url: string | URL, init?: RequestInit): Promise<Response> => worker.fetch(new Request(url, init), env)

async function api(path: string, init: RequestInit = {}, token = "test"): Promise<any> {
  const headers = new Headers(init.headers)
  headers.set("Authorization", `Bearer ${token}`)
  if (init.body) headers.set("content-type", "application/json")
  const res = await fetchWorker(`https://jobradar.test${path}`, { ...init, headers })
  return res.json()
}

async function connect(token: string): Promise<Client> {
  const client = new Client({ name: "test", version: "1.0.0" })
  const transport = new StreamableHTTPClientTransport(new URL("https://jobradar.test/mcp"), {
    fetch: fetchWorker,
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  })
  await client.connect(transport)
  return client
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const result = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { text: string }[] }
  const text = result.content[0]?.text ?? ""
  if (result.isError) return { error: text }
  return JSON.parse(text)
}

async function seedJob(): Promise<string> {
  await env.DB.prepare(`INSERT INTO sources (kind, tier, label, provider, token) VALUES ('company', 'watchlist', 'Acme', 'greenhouse', 'acme')`).run()
  const source = await one<SourceRow>(env, `SELECT * FROM sources WHERE token = 'acme'`)
  await upsertJobs(
    env,
    source!,
    [
      {
        externalId: "1",
        title: "Senior Product Manager",
        company: "Acme GmbH",
        url: "https://acme.example/jobs/1",
        location: "Berlin",
        description: "Own the payments roadmap.",
      },
    ],
    new Set(),
  )
  const job = await one<{ id: string }>(env, `SELECT id FROM jobs`)
  return job!.id
}

/** A second person with MCP ticked by the master; returns their token. */
async function mcpUser(name = "Lena", mcp = true): Promise<{ id: number; token: string }> {
  const created = await api("/api/users", { method: "POST", body: JSON.stringify({ name }) })
  if (mcp) await api(`/api/users/${created.user.id}`, { method: "PATCH", body: JSON.stringify({ mcp: true }) })
  return { id: created.user.id, token: created.user.token }
}

beforeEach(() => {
  env = testEnv()
})

describe("/mcp sign-in", () => {
  it("asks for a token, refuses unknown ones and people without MCP", async () => {
    const bare = await fetchWorker("https://jobradar.test/mcp", { method: "POST", body: "{}" })
    expect(bare.status).toBe(401)
    expect(bare.headers.get("WWW-Authenticate")).toContain("Bearer")

    const wrong = await fetchWorker("https://jobradar.test/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer nope" },
      body: "{}",
    })
    expect(wrong.status).toBe(401)

    const off = await mcpUser("Olga", false)
    await expect(connect(off.token)).rejects.toThrow()
  })

  it("the master toggles MCP per user and the list shows it", async () => {
    const lena = await mcpUser()
    const list = await api("/api/users")
    expect(list.users.find((user: any) => user.id === lena.id).mcp).toBe(true)
    expect(list.users.find((user: any) => user.id === TEST_USER_ID).mcp).toBe(false)
    const off = await api(`/api/users/${lena.id}`, { method: "PATCH", body: JSON.stringify({ mcp: false }) })
    expect(off.user.mcp).toBe(false)
    await expect(connect(lena.token)).rejects.toThrow()
  })

  it("does not let an outside request pose as an internal call", async () => {
    const res = await fetchWorker("https://jobradar.test/api/me", { headers: {} })
    expect(res.status).toBe(401)
  })
})

describe("2025-era clients", () => {
  it("serve initialize and tools/list over the stateless legacy transport", async () => {
    const lena = await mcpUser()
    const post = (body: unknown) =>
      fetchWorker("https://jobradar.test/mcp", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${lena.token}`,
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "mcp-protocol-version": "2025-06-18",
        },
        body: JSON.stringify(body),
      })
    const init = await post({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "old", version: "1" } },
    })
    expect(init.status).toBe(200)
    expect(await init.text()).toContain("jobradar")
    const list = await post({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} })
    expect(list.status).toBe(200)
    expect(await list.text()).toContain("search_jobs")
  })
})

describe("MCP tools", () => {
  it("lists the tools", async () => {
    const lena = await mcpUser()
    const client = await connect(lena.token)
    const { tools } = await client.listTools()
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "add_application",
      "add_interview_stage",
      "delete_interview_stage",
      "get_job",
      "get_profile",
      "get_run_status",
      "get_stats",
      "list_pipeline",
      "save_job_description",
      "search_jobs",
      "upcoming_interviews",
      "update_interview_stage",
      "update_job",
      "update_profile",
    ])
    expect(tools.find((tool) => tool.name === "delete_interview_stage")?.annotations?.destructiveHint).toBe(true)
  })

  it("reads and changes only the caller's own pipeline", async () => {
    const id = await seedJob()
    const lena = await mcpUser()
    const client = await connect(lena.token)

    const applied = await call(client, "update_job", { id, status: "applied", notes: "Sent via referral" })
    expect(applied.job.status).toBe("applied")
    expect(applied.job.notes).toBe("Sent via referral")

    const pipeline = await call(client, "list_pipeline")
    expect(pipeline.jobs.map((job: any) => job.id)).toEqual([id])
    expect(pipeline.jobs[0].notes).toBe("Sent via referral")

    const found = await call(client, "search_jobs", { status: "applied" })
    expect(found.jobs).toHaveLength(1)
    expect(found.jobs[0]).not.toHaveProperty("employer_description")

    const job = await call(client, "get_job", { id })
    expect(job.employer_description).toContain("payments roadmap")

    // The master's own row is untouched.
    const master = await one<{ status: string }>(env, `SELECT status FROM user_jobs WHERE user_id = ? AND job_id = ?`, TEST_USER_ID, id)
    expect(master?.status ?? "new").not.toBe("applied")
    const mine = await one<{ status: string; notes: string }>(
      env,
      `SELECT status, notes FROM user_jobs WHERE user_id = ? AND job_id = ?`,
      lena.id,
      id,
    )
    expect(mine).toEqual({ status: "applied", notes: "Sent via referral" })
  })

  it("appends AI comments as dated blocks and leaves notes alone", async () => {
    const id = await seedJob()
    const lena = await mcpUser()
    const client = await connect(lena.token)
    await call(client, "update_job", { id, notes: "mine" })
    await call(client, "update_job", { id, append_claude_comment: "Strong fit.", comment_label: "review" })
    const second = await call(client, "update_job", { id, append_claude_comment: "Prep the case study." })
    expect(second.job.notes).toBe("mine")
    const job = await call(client, "get_job", { id })
    expect(job.claude_comment).toMatch(/^\[review \d{4}-\d{2}-\d{2}\] Strong fit\.\n\n\[ai \d{4}-\d{2}-\d{2}\] Prep the case study\.$/)
  })

  it("keeps interview stages and shows the upcoming ones", async () => {
    const id = await seedJob()
    const lena = await mcpUser()
    const client = await connect(lena.token)
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10)
    const added = await call(client, "add_interview_stage", { id, title: "Screening", happened_on: soon })
    const stageId = added.stages[0].id
    const upcoming = await call(client, "upcoming_interviews", { days: 7 })
    expect(upcoming.stages).toEqual([
      expect.objectContaining({ stage_id: stageId, stage: "Screening", happened_on: soon, job_id: id }),
    ])
    await call(client, "update_interview_stage", { id, stage_id: stageId, title: "Recruiter call" })
    const deleted = await call(client, "delete_interview_stage", { id, stage_id: stageId })
    expect(deleted.stages).toEqual([])

    // Another person cannot touch it.
    const olga = await mcpUser("Olga")
    const other = await connect(olga.token)
    const readded = await call(client, "add_interview_stage", { id, title: "Onsite" })
    const missing = await call(other, "delete_interview_stage", { id, stage_id: readded.stages[0].id })
    expect(missing.error).toMatch(/not found/i)
  })

  it("reports the collection run and the auto-run times", async () => {
    const lena = await mcpUser()
    const client = await connect(lena.token)
    const status = await call(client, "get_run_status")
    expect(status).toEqual(expect.objectContaining({ running: false, status: "idle" }))
    expect(status.auto_runs).toEqual(expect.objectContaining({ enabled: false, times: [] }))
  })

  it("saves a description only where none is kept", async () => {
    const id = await seedJob()
    const lena = await mcpUser()
    const client = await connect(lena.token)
    const text = "Senior Product Manager at Acme. ".repeat(10)

    const kept = await call(client, "save_job_description", { id, description: text })
    expect(kept).toEqual(expect.objectContaining({ saved: false }))
    expect((await one<{ description: string }>(env, `SELECT description FROM job_texts WHERE job_id = ?`, id))?.description).toBe(
      "Own the payments roadmap.",
    )

    await env.DB.prepare(`UPDATE job_texts SET description = NULL WHERE job_id = ?`).bind(id).run()
    const saved = await call(client, "save_job_description", { id, description: text, source_url: "https://acme.example/careers/1" })
    expect(saved).toEqual(expect.objectContaining({ saved: true }))
    const job = await call(client, "get_job", { id })
    expect(job.employer_description).toContain("Source: https://acme.example/careers/1")

    const short = await call(client, "save_job_description", { id, description: "too short" })
    expect(short.error).toBeTruthy()
    const missing = await call(client, "save_job_description", { id: "nope", description: text })
    expect(missing.error).toMatch(/not found/i)
  })

  it("changes the scoring profile", async () => {
    const lena = await mcpUser()
    const client = await connect(lena.token)
    const changed = await call(client, "update_profile", {
      content: "Senior PM, fintech, Berlin or remote.",
      blacklist: ["Evil Corp"],
    })
    expect(changed.ok).toBe(true)
    const profile = await call(client, "get_profile")
    expect(profile.content).toBe("Senior PM, fintech, Berlin or remote.")
    expect(profile.blacklist).toEqual([expect.objectContaining({ company: "Evil Corp" })])
    expect(profile).not.toHaveProperty("companies")
    const empty = await call(client, "update_profile", {})
    expect(empty.error).toMatch(/nothing to change/i)
  })

  it("adds an application found elsewhere and reports bad input as a tool error", async () => {
    const lena = await mcpUser()
    const client = await connect(lena.token)
    const added = await call(client, "add_application", {
      title: "Product Lead",
      company: "Beta AG",
      url: "https://beta.example/careers/7",
    })
    expect(added.job.status).toBe("applied")
    const stats = await call(client, "get_stats")
    expect(stats).toBeTruthy()
    const bad = await call(client, "update_job", { id: "no-such-job", status: "saved" })
    expect(bad.error).toMatch(/not found/i)
  })
})

describe("appendComment", () => {
  it("starts a history or adds a block after a blank line", () => {
    expect(appendComment(null, "ai", " Hi ", "2026-12-27")).toBe("[ai 2026-12-27] Hi")
    expect(appendComment("[old 2026-01-01] x\n", "ai", "y", "2026-12-27")).toBe("[old 2026-01-01] x\n\n[ai 2026-12-27] y")
  })
})
