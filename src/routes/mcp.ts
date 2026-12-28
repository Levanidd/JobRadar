import { Hono } from "hono"

import { currentUser } from "../auth"
import { workerFetch } from "../mcp/handler"
import { authorizePage, authorizeSubmit, listConnections, mcpUrl, oauthFor, revokeConnection } from "../mcp/oauth"
import type { AppEnv } from "../types"
import { mcpAllowed } from "../users"

/** Everything OAuth and MCP: consent page, protocol endpoints and the resource itself. */
export const mcpPublic = new Hono<AppEnv>()

function executionCtx(c: { executionCtx: ExecutionContext }): ExecutionContext {
  try {
    return c.executionCtx
  } catch {
    // Tests call the Worker without one.
    return { waitUntil() {}, passThroughOnException() {}, props: {} } as unknown as ExecutionContext
  }
}

mcpPublic.get("/authorize", (c) => authorizePage(c.req.raw, c.env, workerFetch))
mcpPublic.post("/authorize", (c) => authorizeSubmit(c.req.raw, c.env, workerFetch))

const toAuth = (c: any) => oauthFor(c.env, workerFetch).auth.fetch(c.req.raw, c.env, executionCtx(c))
const toResource = (c: any) => oauthFor(c.env, workerFetch).resource.fetch(c.req.raw, c.env, executionCtx(c))

mcpPublic.all("/.well-known/oauth-protected-resource", toResource)
mcpPublic.all("/.well-known/oauth-protected-resource/*", toResource)
mcpPublic.all("/.well-known/oauth-authorization-server", toAuth)
mcpPublic.all("/.well-known/oauth-authorization-server/*", toAuth)
mcpPublic.all("/.well-known/openid-configuration", toAuth)
mcpPublic.all("/oauth/*", toAuth)
mcpPublic.all("/mcp", toResource)
mcpPublic.all("/mcp/*", toResource)

/** The person's own view: whether MCP is on for them, the URL, and the AI apps they connected. */
export const mcpApi = new Hono<AppEnv>()

mcpApi.get("/api/mcp/connections", async (c) => {
  const user = currentUser(c)
  const enabled = await mcpAllowed(c.env, user.id)
  return c.json({
    enabled,
    url: mcpUrl(c.env),
    connections: enabled ? await listConnections(c.env, workerFetch, user.id) : [],
  })
})

mcpApi.delete("/api/mcp/connections/:id", async (c) => {
  await revokeConnection(c.env, workerFetch, currentUser(c).id, c.req.param("id"))
  return c.json({ ok: true })
})
