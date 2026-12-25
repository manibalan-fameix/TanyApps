/** Submitting Tany's order-update templates to a business's own WhatsApp account, and reading Meta's answer. */
import { whatsappTemplates } from "../db/schema"
import type { ScopedDb } from "../db/scoped"
import { safeErrorMessage } from "../core/safe-error"
import { MetaError, createAuthTemplate, createUtilityTemplate, findTemplate, getTemplate, type MetaTemplate } from "./meta"
import { type MessageKind, TEMPLATE_LANGUAGE, templateFor, updatesFor } from "./updates"

export type TemplateStatus = "not_submitted" | "pending" | "approved" | "rejected"

/** Only Meta's own word makes a template approved. */
export function templateStatusFromMeta(status: unknown): TemplateStatus {
  const value = String(status ?? "").toUpperCase()
  if (value === "APPROVED" || value === "REINSTATED") return "approved"
  if (["REJECTED", "DISABLED", "PAUSED", "PENDING_DELETION", "DELETED"].includes(value)) return "rejected"
  return "pending"
}

type Saved = Omit<typeof whatsappTemplates.$inferInsert, "dealerId" | "id">

const fromMeta = (meta: MetaTemplate) => ({
  metaTemplateId: meta.id,
  status: templateStatusFromMeta(meta.status),
  category: meta.category.toLowerCase() || "utility",
  rejectionReason: meta.reason.slice(0, 200) || null,
})

async function save(db: ScopedDb, row: Saved): Promise<void> {
  const set = { name: row.name, metaTemplateId: row.metaTemplateId, status: row.status, category: row.category, rejectionReason: row.rejectionReason, updatedAt: row.updatedAt }
  await db.whatsappTemplates
    .insert(row)
    .onConflictDoUpdate({ target: [whatsappTemplates.dealerId, whatsappTemplates.updateKey, whatsappTemplates.language], set })
}

/**
 * The business's own Authentication template, used to send its customers their sign-in codes from its own number (Growth and up),
 * so Tany pays for no SMS. Kept in the same table as the order updates under its own key.
 */
export const LOGIN_CODE_KEY = "login_code"
export const LOGIN_CODE_TEMPLATE = "tany_sign_in_code"
/** Matches the life of a code (lib/auth/whatsapp-otp.ts OTP_TTL_MS). */
export const LOGIN_CODE_MINUTES = 5

/** Submits the sign-in code template if it is missing, or asks Meta about it again. */
export async function syncLoginTemplate(db: ScopedDb, wabaId: string, token: string): Promise<void> {
  const [saved] = (await db.whatsappTemplates.select()).filter((t) => t.updateKey === LOGIN_CODE_KEY && t.language === TEMPLATE_LANGUAGE)
  const base = { updateKey: LOGIN_CODE_KEY, language: TEMPLATE_LANGUAGE, name: LOGIN_CODE_TEMPLATE, updatedAt: new Date() }
  const authOnly = (meta: MetaTemplate) => ({ ...fromMeta(meta), category: meta.category.toLowerCase() || "authentication" })
  try {
    if (saved?.metaTemplateId) {
      await save(db, { ...base, ...authOnly(await getTemplate(saved.metaTemplateId, token)) })
      return
    }
    // Already on the account (an earlier connection). Meta writes the words of every Authentication template, so any one will do.
    const found = await findTemplate(wabaId, token, LOGIN_CODE_TEMPLATE, TEMPLATE_LANGUAGE)
    const meta = found ?? (await createAuthTemplate(wabaId, token, { name: LOGIN_CODE_TEMPLATE, language: TEMPLATE_LANGUAGE, expiresMinutes: LOGIN_CODE_MINUTES }))
    await save(db, { ...base, ...authOnly(meta) })
  } catch (error) {
    if (!(error instanceof MetaError)) console.error(`whatsapp sign-in template sync failed: ${safeErrorMessage(error)}`)
    if (!saved?.metaTemplateId)
      await save(db, { ...base, metaTemplateId: null, status: "not_submitted", category: "authentication", rejectionReason: error instanceof MetaError ? error.message : "Tany could not reach Meta. Try again." })
  }
}

/** Submits what is missing and refreshes the rest. One template's failure does not stop the others. */
export async function syncTemplates(db: ScopedDb, wabaId: string, token: string, kind: MessageKind): Promise<void> {
  const existing = new Map((await db.whatsappTemplates.select()).filter((t) => t.language === TEMPLATE_LANGUAGE).map((t) => [t.updateKey, t]))
  for (const key of updatesFor(kind)) {
    const definition = templateFor(kind, key)
    const base = { updateKey: key, language: TEMPLATE_LANGUAGE, name: definition.name, updatedAt: new Date() }
    // A business that changed what it does needs other wording, so a message under another name is submitted afresh.
    const saved = existing.get(key)
    const row = saved?.name === definition.name ? saved : undefined
    try {
      if (row?.metaTemplateId) {
        await save(db, { ...base, ...fromMeta(await getTemplate(row.metaTemplateId, token)) })
        continue
      }
      // Already on the account (an earlier connection): use it only if it says exactly what Tany would send.
      const found = await findTemplate(wabaId, token, definition.name, TEMPLATE_LANGUAGE)
      if (found) {
        await save(db, found.body === definition.body ? { ...base, ...fromMeta(found) } : { ...base, metaTemplateId: null, status: "rejected", category: "utility", rejectionReason: "This account already has a template with this name and different text. Delete it in WhatsApp Manager, then refresh." })
        continue
      }
      await save(db, { ...base, ...fromMeta(await createUtilityTemplate(wabaId, token, { ...definition, language: TEMPLATE_LANGUAGE })) })
    } catch (error) {
      const why = error instanceof MetaError ? error.message : "Tany could not reach Meta. Try again."
      if (!(error instanceof MetaError)) console.error(`whatsapp template sync failed: ${safeErrorMessage(error)}`)
      // A refresh that fails keeps what Meta last said.
      if (!row?.metaTemplateId) await save(db, { ...base, metaTemplateId: null, status: "not_submitted", category: "utility", rejectionReason: why })
    }
  }
  await syncLoginTemplate(db, wabaId, token)
}
