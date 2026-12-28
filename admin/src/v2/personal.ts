import { useEffect, useState } from "react"

import { api } from "../api"
import type { PersonalData } from "../types"

/**
 * One copy of the master's contacts for the whole page: every job card reads
 * it, and the Settings form writes it, so a save shows on the cards at once.
 */
let cached: PersonalData | null = null
let pending: Promise<void> | null = null
const listeners = new Set<(data: PersonalData | null) => void>()

function publish(data: PersonalData) {
  cached = data
  for (const listener of listeners) listener(data)
}

export function setPersonal(data: PersonalData): void {
  publish(data)
}

export function usePersonal(enabled: boolean): PersonalData | null {
  const [data, setData] = useState<PersonalData | null>(enabled ? cached : null)

  useEffect(() => {
    if (!enabled) return
    listeners.add(setData)
    setData(cached)
    if (!cached && !pending) {
      pending = api
        .personal()
        .then(publish)
        .catch(() => undefined)
        .finally(() => {
          pending = null
        })
    }
    return () => {
      listeners.delete(setData)
    }
  }, [enabled])

  return enabled ? data : null
}
