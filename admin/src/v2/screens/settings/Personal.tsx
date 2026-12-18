import { useCallback, useState } from "react"

import { api } from "../../../api"
import { useAction, useLoader } from "../../../app-context"
import { useT } from "../../../i18n"
import type { PersonalData } from "../../../types"
import { setPersonal } from "../../personal"

const FIELDS: Array<{ key: keyof PersonalData; label: string; type: string; placeholder: string; autoComplete: string }> = [
  { key: "email", label: "Email", type: "email", placeholder: "name@example.com", autoComplete: "email" },
  { key: "linkedin", label: "LinkedIn", type: "text", placeholder: "https://www.linkedin.com/in/…", autoComplete: "url" },
  { key: "phone", label: "Phone", type: "tel", placeholder: "+49 …", autoComplete: "tel" },
  { key: "github", label: "GitHub", type: "text", placeholder: "https://github.com/…", autoComplete: "url" },
]

function same(a: PersonalData, b: PersonalData): boolean {
  return FIELDS.every((field) => a[field.key] === b[field.key])
}

export function PersonalSettings() {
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
      <div className="card set-card" aria-busy="true">
        <div className="skeleton" style={{ height: 36, width: "70%" }} />
        <div className="skeleton" style={{ height: 36, width: "70%" }} />
      </div>
    )
  }

  const dirty = !same(draft, saved)

  return (
    <form
      className="card set-card"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="set-personal-grid">
        {FIELDS.map((field) => (
          <label key={field.key} className="set-field">
            <span className="set-label">{t(field.label)}</span>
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
      <div className="set-actions">
        {dirty ? <span className="chip chip-amber set-push-left">{t("Unsaved changes")}</span> : null}
        <button type="button" className="btn" disabled={busy || !dirty} onClick={() => setDraft(saved)}>
          {t("Revert")}
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          {busy ? t("Saving…") : t("Save")}
        </button>
      </div>
    </form>
  )
}
