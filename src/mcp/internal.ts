import type { AuthUser, Bindings } from "../types"

/**
 * MCP tools reuse the HTTP API instead of a second copy of its SQL: each tool
 * builds an in-process Request and hands it to the Worker's own fetch. The
 * person it runs as is attached to that Request object here. Only code in
 * this Worker can create such an object, so a request from outside can never
 * claim a user this way.
 */
const callers = new WeakMap<Request, AuthUser>()

export function internalCaller(request: Request): AuthUser | undefined {
  return callers.get(request)
}

export type WorkerFetch = (request: Request, env: Bindings) => Response | Promise<Response>

/** An API answer that was not 2xx; `message` is the API's own error text. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

export type Api = <T = unknown>(method: string, path: string, body?: unknown) => Promise<T>

export function apiFor(fetcher: WorkerFetch, env: Bindings, user: AuthUser): Api {
  return async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const headers = new Headers({ "Accept-Language": "en" })
    if (body !== undefined) headers.set("content-type", "application/json")
    const request = new Request(`https://jobradar.internal${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    callers.set(request, user)
    const response = await fetcher(request, env)
    const text = await response.text()
    let data: unknown = null
    try {
      data = text ? (JSON.parse(text) as unknown) : null
    } catch {
      data = null
    }
    if (!response.ok) {
      const error = data && typeof data === "object" && "error" in data ? String((data as { error: unknown }).error) : ""
      throw new ApiError(error || `HTTP ${response.status}`, response.status)
    }
    return data as T
  }
}
