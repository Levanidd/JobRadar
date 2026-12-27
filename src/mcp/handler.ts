import { createMcpHandler } from "@modelcontextprotocol/server"

import { findUserByToken, mcpAllowed } from "../users"
import type { AuthUser, Bindings } from "../types"
import { apiFor, type Api, type WorkerFetch } from "./internal"
import { buildServer } from "./server"

type McpCaller = { api: Api; env: Bindings; user: AuthUser }

/** Scopes a personal token carries. OAuth (stage 2) will hand out narrower ones. */
const TOKEN_SCOPES = ["jobs:read", "jobs:write", "profile:read", "profile:write"]

/**
 * Stateless: every HTTP request gets a fresh server bound to the caller that
 * the auth step below put on `authInfo.extra`. No Durable Object, no session.
 */
const handler = createMcpHandler(
  (ctx) => {
    const caller = ctx.authInfo?.extra as McpCaller | undefined
    if (!caller) throw new Error("unauthenticated MCP request")
    return buildServer(caller.api, caller.env, caller.user)
  },
  { onerror: (error) => console.error("mcp", error) },
)

function challenge(status: 401 | 403, error: string, description: string): Response {
  return new Response(JSON.stringify({ error, error_description: description }), {
    status,
    headers: {
      "content-type": "application/json",
      "WWW-Authenticate": `Bearer realm="jobradar", error="${error}", error_description="${description}"`,
    },
  })
}

/**
 * /mcp. For now it signs in with the person's JobRadar token (Authorization:
 * Bearer …), the same one the admin uses, and only for people the master
 * ticked MCP for. ADMIN_TOKEN is not accepted here: it is a bootstrap secret.
 */
export async function serveMcp(request: Request, env: Bindings, fetcher: WorkerFetch): Promise<Response> {
  const header = request.headers.get("Authorization") ?? ""
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : ""
  if (!token) return challenge(401, "invalid_request", "Sign in with your JobRadar token")
  const user = await findUserByToken(env, token)
  if (!user) return challenge(401, "invalid_token", "Unknown or revoked token")
  if (!(await mcpAllowed(env, user.id))) {
    return challenge(403, "insufficient_scope", "MCP is not enabled for this user. Ask the JobRadar admin to tick MCP in Settings.")
  }
  const caller: McpCaller = { api: apiFor(fetcher, env, user), env, user }
  return handler.fetch(request, {
    authInfo: { token, clientId: "jobradar-personal-token", scopes: TOKEN_SCOPES, extra: caller },
  })
}
