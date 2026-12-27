import { useCallback, useState } from "react"

import { api } from "../api"
import { useAction, useLoader } from "../app-context"
import { useT } from "../i18n"
import type { PersonalData } from "../types"
import { setPersonal } from "./personal"

const FIELDS: Array<{ key: keyof PersonalData; label: string; type: string; placeholder: string; autoComplete: string }> = [
  { key: "email", label: "Email", type: "email", placeholder: "name@example.com", autoComplete: "email" },
  { key: "linkedin", label: "LinkedIn", type: "text", placeholder: "https://www.linkedin.com/in/…", autoComplete: "url" },
  { key: "phone", label: "Phone", type: "tel", placeholder: "+49 …", autoComplete: "tel" },
  { key: "github", label: "GitHub", type: "text", placeholder: "https://github.com/…", autoComplete: "url" },
]

function same(a: PersonalData, b: PersonalData): boolean {
  return FIELDS.every((field) => a[field.key] === b[field.key])
}

/** Profile card: this user's own contacts, shown as copy buttons on every job. */
export function PersonalCard() {
  const t = useT()
  const run = useAction()
  const [saved, setSaved] = useState<PersonalData | null>(null)
  const [draft, setDraft] = useState<PersonalData | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const result = await run(() => api.personal())
    if (!result) return
    setSaved(result)
    setDraft(result)
  }, [run])

  useLoader(load)

  async function save() {
    if (!draft) return
    setBusy(true)
    const result = await run(() => api.savePersonal(draft), t("Personal data saved"))
    setBusy(false)
    if (!result) return
    setSaved(result)
    setDraft(result)
    setPersonal(result)
  }

  if (!saved || !draft) {
    return (
      <section className="card card-pad section" aria-busy="true">
        <h2 className="section-title">{t("Personal data")}</h2>
        <div className="skeleton" style={{ height: 36 }} />
        <div className="skeleton" style={{ height: 36 }} />
      </section>
    )
  }

  const dirty = !same(draft, saved)

  return (
    <form
      className="card card-pad section personal-card"
      aria-labelledby="personal-title"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <h2 id="personal-title" className="section-title">
        {t("Personal data")}
      </h2>
      <p className="prose" style={{ fontSize: 13 }}>
        {t("Only you see these. Each filled field shows as a copy button on every job.")}
      </p>
      <div className="personal-grid">
        {FIELDS.map((field) => (
          <label key={field.key} className="personal-field">
            <span className="personal-label">{t(field.label)}</span>
            <input
              className="input"
              type={field.type}
              placeholder={field.placeholder}
              autoComplete={field.autoComplete}
              value={draft[field.key]}
              disabled={busy}
              onChange={(event) => setDraft({ ...draft, [field.key]: event.target.value })}
            />
          </label>
        ))}
      </div>
      <div className="actions">
        {dirty ? <span className="chip chip-amber">{t("Unsaved changes")}</span> : null}
        <button type="button" className="btn btn-sm" style={{ marginLeft: "auto" }} disabled={busy || !dirty} onClick={() => setDraft(saved)}>
          {t("Revert")}
        </button>
        <button type="submit" className="btn btn-sm btn-primary" disabled={busy || !dirty}>
          {busy ? t("Saving…") : t("Save")}
        </button>
      </div>
    </form>
  )
}
