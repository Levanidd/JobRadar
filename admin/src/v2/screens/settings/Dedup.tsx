import { useState } from "react"

import { api } from "../../../api"
import { useAction } from "../../../app-context"
import { useT } from "../../../i18n"

type Progress = { phase: "keys" | "links"; done: number; changed: number }

/**
 * Rebuilds dedup keys on open jobs, then unlinks copies that are no longer the
 * same place. Run it after a change to how places or titles are keyed.
 */
export function DedupRekey() {
  const t = useT()
  const run = useAction()
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<Progress | null>(null)
  const [result, setResult] = useState<{ keys: number; links: number } | null>(null)

  async function start() {
    setBusy(true)
    setResult(null)
    const totals = { keys: 0, links: 0 }
    for (const phase of ["keys", "links"] as const) {
      let after = 0
      let done = 0
      for (;;) {
        const batch = await run(() => api.rekeyDedup(phase, after))
        if (!batch) {
          setBusy(false)
          setProgress(null)
          return
        }
        const changed = phase === "keys" ? (batch.updated ?? 0) : (batch.unlinked ?? 0)
        totals[phase] += changed
        done += 1
        setProgress({ phase, done, changed: totals[phase] })
        if (batch.after === 0) break
        after = batch.after
      }
    }
    setBusy(false)
    setProgress(null)
    setResult(totals)
  }

  return (
    <div className="card set-card">
      <div className="set-sub">
        {t(
          "Recomputes duplicate keys for open jobs, then unlinks copies that turned out to be in another place. Unlinked copies go back to scoring. Nothing is deleted.",
        )}
      </div>
      <div>
        <button type="button" className="btn btn-primary" disabled={busy} onClick={start}>
          {busy ? t("Recounting…") : t("Recount duplicates")}
        </button>
      </div>
      {progress ? (
        <div className="set-sub" aria-live="polite">
          {progress.phase === "keys"
            ? t("Keys: batch {done}, changed {changed}", { done: progress.done, changed: progress.changed })
            : t("Links: batch {done}, unlinked {changed}", { done: progress.done, changed: progress.changed })}
        </div>
      ) : null}
      {result ? (
        <div className="set-sub" aria-live="polite">
          {t("Done: keys changed {keys}, copies unlinked {links}", { keys: result.keys, links: result.links })}
        </div>
      ) : null}
    </div>
  )
}
