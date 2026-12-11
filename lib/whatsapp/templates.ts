/** Submitting Tany's order-update templates to a business's own WhatsApp account, and reading Meta's answer. */
import { whatsappTemplates } from "../db/schema"
import type { ScopedDb } from "../db/scoped"
import { safeErrorMessage } from "../core/safe-error"
import { MetaError, createUtilityTemplate, findTemplate, getTemplate, type MetaTemplate } from "./meta"
import { TEMPLATES, TEMPLATE_LANGUAGE, UPDATE_KEYS, type UpdateKey } from "./updates"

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

/** Submits what is missing and refreshes the rest. One template's failure does not stop the others. */
export async function syncTemplates(db: ScopedDb, wabaId: string, token: string): Promise<void> {
  const existing = new Map((await db.whatsappTemplates.select()).filter((t) => t.language === TEMPLATE_LANGUAGE).map((t) => [t.updateKey, t]))
  for (const key of UPDATE_KEYS) {
    const definition = TEMPLATES[key as UpdateKey]
    const base = { updateKey: key, language: TEMPLATE_LANGUAGE, name: definition.name, updatedAt: new Date() }
    const row = existing.get(key)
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
      const why = error instanceof MetaError ? error.message : "Tanyverse could not reach Meta. Try again."
      if (!(error instanceof MetaError)) console.error(`whatsapp template sync failed: ${safeErrorMessage(error)}`)
      // A refresh that fails keeps what Meta last said.
      if (!row?.metaTemplateId) await save(db, { ...base, metaTemplateId: null, status: "not_submitted", category: "utility", rejectionReason: why })
    }
  }
}
