import { useApp } from "../app-context"
import { useT } from "../i18n"
import type { PersonalData } from "../types"
import { usePersonal } from "./personal"
import { Icon, type IconName } from "./ui"

const FIELDS: Array<{ key: keyof PersonalData; icon: IconName; label: string }> = [
  { key: "email", icon: "mail", label: "Email" },
  { key: "linkedin", icon: "linkedin", label: "LinkedIn" },
  { key: "phone", icon: "phone", label: "Phone" },
  { key: "github", icon: "github", label: "GitHub" },
]

async function writeClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    return
  } catch {
    // No secure context or no permission: fall back to a hidden textarea.
  }
  const area = document.createElement("textarea")
  area.value = text
  area.setAttribute("readonly", "")
  area.style.position = "fixed"
  area.style.opacity = "0"
  document.body.appendChild(area)
  area.select()
  const ok = document.execCommand("copy")
  area.remove()
  if (!ok) throw new Error("copy failed")
}

/** Small buttons that copy the master's filled-in contacts, for pasting into an application form. */
export function CopyContacts() {
  const t = useT()
  const { me, notify } = useApp()
  const personal = usePersonal(me?.role === "master")
  if (!personal) return null
  const filled = FIELDS.filter((field) => personal[field.key])
  if (filled.length === 0) return null

  async function copy(label: string, value: string) {
    try {
      await writeClipboard(value)
      notify(t("Copied: {field}", { field: t(label) }), "ok")
    } catch {
      notify(t("Could not copy to the clipboard"), "error")
    }
  }

  return (
    <div className="copy-contacts" role="group" aria-label={t("Copy personal data")}>
      {filled.map((field) => (
        <button
          key={field.key}
          type="button"
          className="icon-btn copy-contact"
          aria-label={t("Copy {field}", { field: t(field.label) })}
          title={`${t(field.label)}: ${personal[field.key]}`}
          onClick={() => void copy(field.label, personal[field.key])}
        >
          <Icon name={field.icon} size={14} />
        </button>
      ))}
    </div>
  )
}
