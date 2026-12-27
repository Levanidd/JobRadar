import { createMcpHandler } from "@modelcontextprotocol/server"

import type { AuthUser, Bindings } from "../types"
import { apiFor, type Api, type WorkerFetch } from "./internal"
import type { McpScope } from "./oauth"
import { buildServer } from "./server"

type McpCaller = { api: Api; env: Bindings; user: AuthUser; scopes: McpScope[] }

/**
 * The Worker's own fetch, which tools call in-process. index.ts hands it over
 * at start-up; a holder keeps this module free of an import cycle with it.
 */
export type WorkerFetchHolder = { fetch: WorkerFetch }

export const workerFetch: WorkerFetchHolder = {
  fetch: () => {
    throw new Error("workerFetch is not set: index.ts sets it at start-up")
  },
}

/**
 * Stateless: every HTTP request gets a fresh server bound to the caller that
 * the OAuth resource server verified and put on `authInfo.extra`.
 */
const handler = createMcpHandler(
  (ctx) => {
    const caller = ctx.authInfo?.extra as McpCaller | undefined
    if (!caller) throw new Error("unauthenticated MCP request")
    return buildServer(caller.api, caller.env, caller.user, caller.scopes)
  },
  { onerror: (error) => console.error("mcp", error) },
)

/** Serves one /mcp request for a caller whose token was already validated. */
export function serveTools(
  request: Request,
  env: Bindings,
  fetcher: WorkerFetchHolder,
  user: AuthUser,
  scopes: McpScope[],
  token: string,
): Promise<Response> {
  const caller: McpCaller = { api: apiFor(fetcher.fetch, env, user), env, user, scopes }
  return handler.fetch(request, {
    authInfo: { token, clientId: "jobradar", scopes, extra: caller },
  })
}
