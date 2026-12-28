import { useEffect, useRef, useState } from "react"

import { api, type SearchField } from "../api"
import { useT } from "../i18n"
import { Icon } from "./ui"

/** What one search field holds: exact values from the list and typed texts that match as words. */
export type Picked = { values: string[]; texts: string[] }

export const NOTHING_PICKED: Picked = { values: [], texts: [] }

export function pickedCount(picked: Picked): number {
  return picked.values.length + picked.texts.length
}

const TYPING_PAUSE_MS = 300

/**
 * A dropdown with a filter box and checkboxes. The list comes from the whole
 * database, most frequent first, and narrows as the person types. A typed text
 * can be ticked itself, to match every value that contains it.
 */
export function MultiPick({
  field,
  label,
  picked,
  onChange,
  withClosed = false,
}: {
  field: SearchField
  /** List values of closed postings too («Show closed» is ticked). */
  withClosed?: boolean
  label: string
  picked: Picked
  onChange: (next: Picked) => void
}) {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const [options, setOptions] = useState<Array<{ value: string; jobs: number }> | null>(null)
  const [failed, setFailed] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    let live = true
    setFailed(false)
    const id = window.setTimeout(() => {
      api
        .searchOptions(field, query, withClosed)
        .then((result) => {
          if (live) setOptions(result.options)
        })
        .catch(() => {
          if (live) setFailed(true)
        })
    }, query ? TYPING_PAUSE_MS : 0)
    return () => {
      live = false
      window.clearTimeout(id)
    }
  }, [open, query, field, withClosed])

  useEffect(() => {
    if (!open) return
    input.current?.focus()
    const away = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false)
    }
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false)
    }
    document.addEventListener("pointerdown", away)
    document.addEventListener("keydown", escape)
    return () => {
      document.removeEventListener("pointerdown", away)
      document.removeEventListener("keydown", escape)
    }
  }, [open])

  function toggleValue(value: string) {
    const values = picked.values.includes(value) ? picked.values.filter((item) => item !== value) : [...picked.values, value]
    onChange({ ...picked, values })
  }

  function toggleText(text: string) {
    const texts = picked.texts.includes(text) ? picked.texts.filter((item) => item !== text) : [...picked.texts, text]
    onChange({ ...picked, texts })
  }

  const typed = query.trim()
  const lower = typed.toLowerCase()
  // Picked values stay on top, so they can be unticked whatever the list shows now.
  const listed = (options ?? []).filter((option) => !picked.values.includes(option.value))
  const shownPicked = picked.values.filter((value) => !lower || value.toLowerCase().includes(lower))
  const summary = [...picked.texts.map((text) => `«${text}»`), ...picked.values]
  const count = summary.length

  return (
    <div className={`pick${open ? " open" : ""}`} ref={box}>
      <button
        type="button"
        className={`pick-trigger${count ? " has-value" : ""}`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="pick-label">{label}</span>
        {count ? (
          <span className="pick-summary">
            {summary.slice(0, 2).join(", ")}
            {count > 2 ? ` +${count - 2}` : ""}
          </span>
        ) : (
          <span className="pick-summary faint">{t("Any")}</span>
        )}
        <Icon name="down" size={14} />
      </button>
      {count ? (
        <button
          type="button"
          className="pick-clear"
          aria-label={t("Clear")}
          title={t("Clear")}
          onClick={() => onChange({ values: [], texts: [] })}
        >
          <Icon name="x" size={12} />
        </button>
      ) : null}
      {open ? (
        <div className="pick-pop" role="dialog" aria-label={label}>
          <input
            ref={input}
            className="input"
            type="search"
            placeholder={t("Type to filter")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && typed) {
                event.preventDefault()
                if (!picked.texts.includes(typed)) toggleText(typed)
              }
            }}
          />
          <div className="pick-list">
            {typed && !picked.texts.includes(typed) ? (
              <label className="pick-option pick-contains">
                <input type="checkbox" checked={false} onChange={() => toggleText(typed)} />
                <span className="pick-value">{t("Contains «{text}»", { text: typed })}</span>
              </label>
            ) : null}
            {picked.texts.map((text) => (
              <label key={`~${text}`} className="pick-option pick-contains">
                <input type="checkbox" checked onChange={() => toggleText(text)} />
                <span className="pick-value">{t("Contains «{text}»", { text })}</span>
              </label>
            ))}
            {shownPicked.map((value) => (
              <label key={`=${value}`} className="pick-option">
                <input type="checkbox" checked onChange={() => toggleValue(value)} />
                <span className="pick-value">{value}</span>
              </label>
            ))}
            {options === null && !failed ? <div className="pick-note muted">{t("Loading…")}</div> : null}
            {failed ? <div className="pick-note muted">{t("Couldn't load the list")}</div> : null}
            {listed.map((option) => (
              <label key={option.value} className="pick-option">
                <input type="checkbox" checked={false} onChange={() => toggleValue(option.value)} />
                <span className="pick-value">{option.value}</span>
                <span className="pick-count">{option.jobs}</span>
              </label>
            ))}
            {options && options.length === 0 && !typed ? <div className="pick-note muted">{t("Nothing found")}</div> : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
