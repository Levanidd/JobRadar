import {
  AuthorizationError,
  CimdFetchError,
  OAuthAuthorizationServer,
  OAuthResourceServer,
  type ConsentDescription,
} from "@cloudflare/workers-oauth-provider"

import type { Bindings } from "../types"
import { findUserByToken, getUser, mcpAllowed } from "../users"
import { serveTools, type WorkerFetchHolder } from "./handler"

/** What a token can be granted. A tool is listed only when its scope was granted. */
export const MCP_SCOPES = ["jobs:read", "jobs:write", "profile:read", "profile:write"] as const
export type McpScope = (typeof MCP_SCOPES)[number]

const CATALOG = [...MCP_SCOPES, "offline_access"]

/** What the OAuth grant carries to the MCP handler. */
type Props = { userId: number }

const DEFAULT_ORIGIN = "https://jobradar.kurdyukov-leo-ger.workers.dev"

export function publicOrigin(env: Bindings): string {
  return (env.PUBLIC_URL || DEFAULT_ORIGIN).replace(/\/+$/, "")
}

export function mcpUrl(env: Bindings): string {
  return `${publicOrigin(env)}/mcp`
}

type Servers = { auth: OAuthAuthorizationServer<Bindings>; resource: OAuthResourceServer<Bindings, Props> }

/** One pair per public origin: production and a test origin never share an issuer. */
const servers = new Map<string, Servers>()

/** A personal JobRadar token is a bare base64url string; OAuth tokens are `user:grant:secret`. */
function isPersonalToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{16,}$/.test(token)
}

export function oauthFor(env: Bindings, fetcher: WorkerFetchHolder): Servers {
  const issuer = publicOrigin(env)
  const cached = servers.get(issuer)
  if (cached) return cached
  const resourceId = `${issuer}/mcp`
  const auth = new OAuthAuthorizationServer<Bindings>({
    issuer,
    resources: [resourceId],
    scopesSupported: CATALOG,
    // Claude and ChatGPT identify themselves with a metadata document (CIMD);
    // registration (DCR) stays for clients that cannot.
    clientIdMetadataDocumentEnabled: true,
    clientRegistrationEndpoint: "/oauth/register",
    accessTokenTTL: 60 * 60,
    refreshTokenTTL: 90 * 24 * 60 * 60,
    refreshTokenIdleTTL: 30 * 24 * 60 * 60,
  })
  const resource = new OAuthResourceServer<Bindings, Props>({
    resourceMetadata: { resource: resourceId, authorization_servers: [issuer], resource_name: "JobRadar" },
    requiredScopes: [...MCP_SCOPES],
    validateToken: (validEnv) => async (audience, token) => {
      // Claude Code and other header-capable clients may still send the
      // person's own JobRadar token. It carries every scope, like the admin.
      if (isPersonalToken(token)) {
        const user = await findUserByToken(validEnv, token)
        if (!user) return null
        return { props: { userId: user.id }, audience, scope: [...MCP_SCOPES], userId: String(user.id) }
      }
      return auth.validateToken<Props>(audience, token, validEnv)
    },
    handler: {
      async fetch(request, handlerEnv, ctx) {
        const user = await getUser(handlerEnv, Number(ctx.props.userId))
        if (!user) return mcpRefusal(401, "invalid_token", "This JobRadar user no longer exists")
        if (!(await mcpAllowed(handlerEnv, user.id))) {
          return mcpRefusal(403, "access_denied", "MCP is not enabled for this user. Ask the JobRadar admin to tick MCP in Settings.")
        }
        const scopes = ctx.auth.scope.filter((scope): scope is McpScope => (MCP_SCOPES as readonly string[]).includes(scope))
        return serveTools(request, handlerEnv, fetcher, { id: user.id, name: user.name, role: user.role }, scopes, ctx.auth.token)
      },
    },
  })
  const pair = { auth, resource }
  servers.set(issuer, pair)
  return pair
}

function mcpRefusal(status: 401 | 403, error: string, description: string): Response {
  return Response.json({ error, error_description: description }, { status })
}

// ---------------------------------------------------------------------------
// Consent page: /authorize
// ---------------------------------------------------------------------------

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

type Lang = "ru" | "en"

function langOf(request: Request): Lang {
  return /^\s*ru\b/i.test(request.headers.get("Accept-Language") ?? "") ? "ru" : "en"
}

const TEXT = {
  ru: {
    title: (name: string) => `Подключить ${name} к JobRadar?`,
    verified: (domain: string) => `Приложение опубликовано на <strong>${domain}</strong>.`,
    unverified: "Приложение зарегистрировалось само, его название не проверено.",
    sendsTo: (host: string) => `Доступ получит <strong>${host}</strong>.`,
    loopback: "<strong>Доступ уйдёт программе на этом компьютере.</strong> Продолжайте, только если вы только что начали подключение из неё.",
    token: "Ваш токен JobRadar",
    tokenHint: "Тот же, с которым вы входите в JobRadar. Он не передаётся приложению.",
    scopes: "Что приложение сможет делать",
    allow: "Разрешить",
    deny: "Отказать",
    badToken: "Токен не подошёл. Проверьте его и попробуйте ещё раз.",
    noMcp: "Для вашего пользователя MCP не включён. Попросите администратора JobRadar поставить галочку MCP в Настройках.",
    expired: "Страница устарела или уже использована. Начните подключение в приложении заново.",
    cimd: "Не удалось проверить приложение. Попробуйте подключиться ещё раз позже.",
    scope: {
      "jobs:read": "Читать вакансии, отклики, этапы интервью и статистику",
      "jobs:write": "Менять статусы, заметки, этапы интервью и добавлять отклики",
      "profile:read": "Читать профиль, по которому оцениваются вакансии",
      "profile:write": "Менять этот профиль",
      offline_access: "Оставаться подключённым без повторного входа",
    } as Record<string, string>,
  },
  en: {
    title: (name: string) => `Connect ${name} to JobRadar?`,
    verified: (domain: string) => `Published by <strong>${domain}</strong>.`,
    unverified: "This app registered itself; its name is not verified.",
    sendsTo: (host: string) => `Access will be sent to <strong>${host}</strong>.`,
    loopback: "<strong>This sends access to an app on this computer.</strong> Continue only if you just started connecting from it.",
    token: "Your JobRadar token",
    tokenHint: "The one you sign in to JobRadar with. It is not shared with the app.",
    scopes: "What the app will be able to do",
    allow: "Allow",
    deny: "Deny",
    badToken: "That token did not work. Check it and try again.",
    noMcp: "MCP is not enabled for your user. Ask the JobRadar admin to tick MCP in Settings.",
    expired: "This page has expired or was already used. Start connecting again from the app.",
    cimd: "The app could not be verified. Try connecting again later.",
    scope: {
      "jobs:read": "Read postings, applications, interview stages and statistics",
      "jobs:write": "Change statuses, notes and interview stages, add applications",
      "profile:read": "Read the profile postings are scored against",
      "profile:write": "Change that profile",
      offline_access: "Stay connected without signing in again",
    } as Record<string, string>,
  },
} as const

const STYLE = `body{font:15px/1.5 system-ui,sans-serif;max-width:440px;margin:48px auto;padding:0 20px;color:#1f2328}
h1{font-size:20px;margin:0 0 12px}p{margin:8px 0}.err{color:#b42318;background:#fef3f2;padding:8px 12px;border-radius:8px}
label{display:block;margin:6px 0}input[type=password]{width:100%;box-sizing:border-box;padding:8px;font:inherit;border:1px solid #d0d7de;border-radius:8px}
.hint{font-size:13px;color:#59636e}fieldset{border:1px solid #d0d7de;border-radius:8px;margin:16px 0;padding:8px 12px}
button{font:inherit;padding:8px 16px;border-radius:8px;border:1px solid #d0d7de;background:#f6f8fa;cursor:pointer;margin-right:8px}
button.primary{background:#1f6feb;border-color:#1f6feb;color:#fff}`

function page(lang: Lang, body: string, status = 200, headers = new Headers()): Response {
  headers.set("Content-Type", "text/html; charset=utf-8")
  headers.set("Cache-Control", "no-store")
  headers.set("X-Frame-Options", "DENY")
  const html = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>JobRadar</title><style>${STYLE}</style><body>${body}</body></html>`
  return new Response(html, { status, headers })
}

function messagePage(lang: Lang, text: string, status = 400): Response {
  return page(lang, `<h1>JobRadar</h1><p class="err">${escape(text)}</p>`, status)
}

function consentBody(lang: Lang, details: ConsentDescription, handle: string, error?: string): string {
  const t = TEXT[lang]
  const name = escape(details.clientName)
  const origin = details.clientDomain ? t.verified(escape(details.clientDomain)) : t.unverified
  const scopes = details.scope
    .filter((scope) => CATALOG.includes(scope))
    .map(
      (scope) =>
        `<label><input type="checkbox" name="scope" value="${escape(scope)}" checked> ${escape(t.scope[scope] ?? scope)}</label>`,
    )
    .join("")
  return `<h1>${t.title(name)}</h1>
<p>${origin} ${t.sendsTo(escape(details.redirectHost))}</p>
${details.redirectIsLoopback ? `<p>${t.loopback}</p>` : ""}
${error ? `<p class="err">${escape(error)}</p>` : ""}
<form method="post">
<input type="hidden" name="handle" value="${escape(handle)}">
<label>${t.token}<input type="password" name="token" autocomplete="current-password" required></label>
<p class="hint">${t.tokenHint}</p>
<fieldset><legend>${t.scopes}</legend>${scopes}</fieldset>
<p><button class="primary" name="decision" value="approve">${t.allow}</button><button name="decision" value="deny" formnovalidate>${t.deny}</button></p>
</form>`
}

function failure(lang: Lang, error: unknown): Response {
  if (error instanceof AuthorizationError && error.redirectTo) return Response.redirect(error.redirectTo, 302)
  if (error instanceof AuthorizationError) return messagePage(lang, error.description || TEXT[lang].expired)
  if (error instanceof CimdFetchError) return messagePage(lang, TEXT[lang].cimd)
  throw error
}

export async function authorizePage(request: Request, env: Bindings, fetcher: WorkerFetchHolder): Promise<Response> {
  const lang = langOf(request)
  const oauth = oauthFor(env, fetcher).auth.getOAuthApi(env)
  try {
    const authRequest = await oauth.parseAuthRequest(request)
    const details = await oauth.describeConsent(authRequest)
    const consent = await oauth.beginConsent(authRequest)
    return page(lang, consentBody(lang, details, consent.handle), 200, consent.headers)
  } catch (error) {
    return failure(lang, error)
  }
}

export async function authorizeSubmit(request: Request, env: Bindings, fetcher: WorkerFetchHolder): Promise<Response> {
  const lang = langOf(request)
  const t = TEXT[lang]
  const oauth = oauthFor(env, fetcher).auth.getOAuthApi(env)
  const form = await request.clone().formData()
  const handle = String(form.get("handle") ?? "")
  try {
    if (form.get("decision") !== "approve") {
      const denied = await oauth.denyConsent(request, handle)
      denied.headers.set("Location", denied.redirectTo)
      return new Response(null, { status: 302, headers: denied.headers })
    }
    const user = await findUserByToken(env, String(form.get("token") ?? "").trim())
    if (!user || !(await mcpAllowed(env, user.id))) {
      // The handle is still unused: Back in the browser shows the same page to try again.
      return messagePage(lang, user ? t.noMcp : t.badToken, user ? 403 : 401)
    }
    const scope = form
      .getAll("scope")
      .map(String)
      .filter((value) => CATALOG.includes(value))
    const approved = await oauth.approveConsent(request, handle, { scope })
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request,
      userId: String(user.id),
      metadata: { approvedAt: new Date().toISOString() },
      scope: approved.request.scope,
      props: { userId: user.id } satisfies Props,
    })
    approved.headers.set("Location", redirectTo)
    return new Response(null, { status: 302, headers: approved.headers })
  } catch (error) {
    return failure(lang, error)
  }
}

// ---------------------------------------------------------------------------
// Connected apps, for the person's own Profile screen
// ---------------------------------------------------------------------------

export type Connection = { id: string; client: string; domain: string | null; scope: string[]; created_at: string }

export async function listConnections(env: Bindings, fetcher: WorkerFetchHolder, userId: number): Promise<Connection[]> {
  const oauth = oauthFor(env, fetcher).auth.getOAuthApi(env)
  const out: Connection[] = []
  let cursor: string | undefined
  do {
    const page = await oauth.listUserGrants(String(userId), { cursor, limit: 100 })
    for (const grant of page.items) {
      let client = grant.clientId
      let domain: string | null = null
      try {
        const info = await oauth.lookupClient(grant.clientId)
        if (info?.clientName) client = info.clientName
      } catch {
        // A CIMD client whose document is down still shows, by its URL.
      }
      if (/^https:\/\//.test(grant.clientId)) domain = new URL(grant.clientId).hostname
      out.push({ id: grant.id, client, domain, scope: grant.scope, created_at: new Date(grant.createdAt * 1000).toISOString() })
    }
    cursor = page.cursor
  } while (cursor)
  return out
}

export async function revokeConnection(env: Bindings, fetcher: WorkerFetchHolder, userId: number, grantId: string): Promise<void> {
  await oauthFor(env, fetcher).auth.getOAuthApi(env).revokeGrant(grantId, String(userId))
}
