import type { Bindings } from "./types"

/** Contacts the master copies into application forms. Kept per user in `settings`, no extra table. */
export type PersonalData = {
  email: string
  linkedin: string
  phone: string
  github: string
}

export const PERSONAL_FIELDS = ["email", "linkedin", "phone", "github"] as const satisfies ReadonlyArray<keyof PersonalData>

const FIELD_MAX = 300

function settingKey(userId: number): string {
  return `personal:${userId}`
}

export function emptyPersonal(): PersonalData {
  return { email: "", linkedin: "", phone: "", github: "" }
}

export function sanitizePersonal(input: unknown): PersonalData {
  const out = emptyPersonal()
  if (!input || typeof input !== "object") return out
  for (const field of PERSONAL_FIELDS) {
    const value = (input as Record<string, unknown>)[field]
    if (typeof value === "string") out[field] = value.trim().slice(0, FIELD_MAX)
  }
  return out
}

export async function readPersonal(env: Bindings, userId: number): Promise<PersonalData> {
  const row = await env.DB.prepare(`SELECT value FROM settings WHERE key = ?`)
    .bind(settingKey(userId))
    .first<{ value: string }>()
  if (!row?.value) return emptyPersonal()
  try {
    return sanitizePersonal(JSON.parse(row.value) as unknown)
  } catch {
    return emptyPersonal()
  }
}

export async function writePersonal(env: Bindings, userId: number, input: unknown): Promise<PersonalData> {
  const data = sanitizePersonal(input)
  await env.DB.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(settingKey(userId), JSON.stringify(data))
    .run()
  return data
}
