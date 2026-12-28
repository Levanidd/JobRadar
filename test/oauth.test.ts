import { createHash, randomUUID } from "node:crypto"

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client"
import { beforeEach, describe, expect, it } from "vitest"

import worker from "../src/index"
import { testEnv, type TestEnv } from "./helpers/d1"

let env: TestEnv
const ORIGIN = "https://jobradar.test"
const REDIRECT = "https://claude.ai/api/mcp/auth_callback"

const fetchWorker = async (url: string | URL, init?: RequestInit): Promise<Response> =>
  worker.fetch(new Request(new URL(url, ORIGIN), init), env)

async function api(path: string, init: RequestInit = {}, token = "test"): Promise<any> {
  const headers = new Headers(init.headers)
  headers.set("Authorization", `Bearer ${token}`)
  if (init.body) headers.set("content-type", "application/json")
  const res = await fetchWorker(path, { ...init, headers })
  return res.json()
}

async function person(name: string, mcp: boolean): Promise<{ id: number; token: string }> {
  const created = await api("/api/users", { method: "POST", body: JSON.stringify({ name }) })
  if (mcp) await api(`/api/users/${created.user.id}`, { method: "PATCH", body: JSON.stringify({ mcp: true }) })
  return { id: created.user.id, token: created.user.token }
}

function cookiesOf(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ")
}

async function register(): Promise<string> {
  const res = await fetchWorker("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Claude", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none" }),
  })
  expect(res.status).toBe(201)
  return ((await res.json()) as { client_id: string }).client_id
}

/** Runs the browser part: the consent page, then the form post. Returns the redirect. */
async function consent(clientId: string, form: Record<string, string | string[]>, challenge: string): Promise<Response> {
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: challenge,
    code_challenge_method: "S256",
    state: "xyz",
    scope: "jobs:read jobs:write profile:read profile:write",
    resource: `${ORIGIN}/mcp`,
  })
  const shown = await fetchWorker(`/authorize?${query}`, { headers: { "Accept-Language": "ru" } })
  expect(shown.status).toBe(200)
  const html = await shown.text()
  expect(html).toContain("Подключить Claude к JobRadar?")
  expect(html).toContain("claude.ai")
  const handle = /name="handle" value="([^"]+)"/.exec(html)?.[1]
  expect(handle).toBeTruthy()
  const body = new URLSearchParams({ handle: handle! })
  for (const [key, value] of Object.entries(form)) {
    for (const item of [value].flat()) body.append(key, item)
  }
  return fetchWorker(`/authorize?${query}`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", cookie: cookiesOf(shown) },
    body,
    redirect: "manual",
  })
}

function pkce() {
  const verifier = `${randomUUID()}${randomUUID()}`
  const challenge = Buffer.from(createHash("sha256").update(verifier).digest()).toString("base64url")
  return { verifier, challenge }
}

async function exchange(clientId: string, location: string, verifier: string) {
  const code = new URL(location).searchParams.get("code")!
  const res = await fetchWorker("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT,
      client_id: clientId,
      code_verifier: verifier,
      resource: `${ORIGIN}/mcp`,
    }),
  })
  expect(res.status).toBe(200)
  return (await res.json()) as { access_token: string; refresh_token?: string; scope: string }
}

async function connect(token: string): Promise<Client> {
  const client = new Client({ name: "test", version: "1.0.0" })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${ORIGIN}/mcp`), {
      fetch: fetchWorker,
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    }),
  )
  return client
}

beforeEach(() => {
  env = testEnv()
})

describe("OAuth discovery", () => {
  it("points an unauthenticated client at the metadata", async () => {
    const res = await fetchWorker("/mcp", { method: "POST", body: "{}" })
    expect(res.status).toBe(401)
    expect(res.headers.get("WWW-Authenticate")).toContain(`resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp"`)

    const resource = (await (await fetchWorker("/.well-known/oauth-protected-resource/mcp")).json()) as any
    expect(resource.resource).toBe(`${ORIGIN}/mcp`)
    expect(resource.authorization_servers).toEqual([ORIGIN])

    const server = (await (await fetchWorker("/.well-known/oauth-authorization-server")).json()) as any
    expect(server.issuer).toBe(ORIGIN)
    expect(server.authorization_endpoint).toBe(`${ORIGIN}/authorize`)
    expect(server.registration_endpoint).toBe(`${ORIGIN}/oauth/register`)
    expect(server.code_challenge_methods_supported).toEqual(["S256"])
    expect(server.token_endpoint_auth_methods_supported).toContain("none")
  })
})

describe("OAuth sign-in", () => {
  it("connects with the person's token, grants only the ticked scopes, and can be revoked", async () => {
    const lena = await person("Lena", true)
    const clientId = await register()
    const { verifier, challenge } = pkce()
    const approved = await consent(clientId, { token: lena.token, decision: "approve", scope: ["jobs:read"] }, challenge)
    expect(approved.status).toBe(302)
    const location = approved.headers.get("Location")!
    expect(location.startsWith(REDIRECT)).toBe(true)
    expect(new URL(location).searchParams.get("state")).toBe("xyz")

    const tokens = await exchange(clientId, location, verifier)
    expect(tokens.scope).toBe("jobs:read")

    const client = await connect(tokens.access_token)
    const names = (await client.listTools()).tools.map((tool) => tool.name)
    expect(names).toContain("search_jobs")
    expect(names).not.toContain("update_job")
    expect(names).not.toContain("update_profile")

    const mine = await api("/api/mcp/connections", {}, lena.token)
    expect(mine.enabled).toBe(true)
    expect(mine.url).toBe(`${ORIGIN}/mcp`)
    expect(mine.connections).toEqual([expect.objectContaining({ client: "Claude", scope: ["jobs:read"] })])

    // Another person sees none of them.
    const master = await api("/api/mcp/connections")
    expect(master.connections).toEqual([])

    await api(`/api/mcp/connections/${mine.connections[0].id}`, { method: "DELETE" }, lena.token)
    const after = await fetchWorker("/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json" },
      body: "{}",
    })
    expect(after.status).toBe(401)
  })

  it("refuses a wrong token and a person without MCP, and Deny goes back with access_denied", async () => {
    const olga = await person("Olga", false)
    const clientId = await register()
    const { challenge } = pkce()
    const wrong = await consent(clientId, { token: "not-a-token", decision: "approve" }, challenge)
    expect(wrong.status).toBe(401)
    const off = await consent(clientId, { token: olga.token, decision: "approve" }, challenge)
    expect(off.status).toBe(403)
    expect(await off.text()).toContain("MCP")
    const denied = await consent(clientId, { decision: "deny" }, challenge)
    expect(denied.status).toBe(302)
    expect(new URL(denied.headers.get("Location")!).searchParams.get("error")).toBe("access_denied")
  })

  it("stops a connected app once the master unticks MCP", async () => {
    const lena = await person("Lena", true)
    const clientId = await register()
    const { verifier, challenge } = pkce()
    const approved = await consent(clientId, { token: lena.token, decision: "approve", scope: ["jobs:read", "jobs:write"] }, challenge)
    const tokens = await exchange(clientId, approved.headers.get("Location")!, verifier)
    await api(`/api/users/${lena.id}`, { method: "PATCH", body: JSON.stringify({ mcp: false }) })
    const res = await fetchWorker("/mcp", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokens.access_token}`, "content-type": "application/json" },
      body: "{}",
    })
    expect(res.status).toBe(403)
  })
})
