/**
 * A business's own templates: drafts it edits, sending them to its own WhatsApp account for Meta's review, following Meta's answer,
 * and sending an approved one to the customers who agreed. Every function takes the business id from the signed-in session.
 */
import { and, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm"

import { safeErrorMessage } from "../core/safe-error"
import { decrypt, encrypt, tryDecrypt } from "../crypto"
import { notificationOptins, notifications, orders, whatsappMessageTemplates } from "../db/schema"
import type { WhatsAppTemplateContent } from "../db/schema/whatsapp"
import { scopedDb, type ScopedDb } from "../db/scoped"
import { ConnectError, getAccount } from "./connect"
import { MetaError, createTemplate, createTemplateFromLibrary, deleteTemplate, editTemplate, getTemplate } from "./meta"
import { callNumber, isWebLink, libraryButtonInputs, libraryButtons, needsLink, needsPhone, addBlocker } from "./meta-library"
import { findLibraryTemplate } from "./meta-library-server"
import { liveAccount } from "./queue"
import { type TemplateCategory, cleanContent, metaComponents, templateVariables, validateTemplate } from "./template-model"
import { templateStatusFromMeta } from "./templates"

export type CustomTemplate = typeof whatsappMessageTemplates.$inferSelect
export const MAX_TEMPLATES = 50
/** One send reaches at most this many customers; Meta's own daily limit for a new number is lower still. */
export const MAX_RECIPIENTS = 1000
const RESEND_AFTER_MS = 12 * 60 * 60_000
const LIFETIME_MS = 24 * 60 * 60_000
export const customTemplateKey = (id: string) => `custom:${id}`

/** The connected account and its token, or a reason the owner can act on. */
async function connected(dealerId: string) {
  const account = await getAccount(dealerId)
  if (!account || account.status === "disconnected" || !account.tokenEnc) throw new ConnectError("Connect your WhatsApp number first.")
  return { wabaId: account.wabaId, token: decrypt(account.tokenEnc, dealerId) }
}

const byId = async (db: ScopedDb, id: string) => (await db.whatsappMessageTemplates.select(eq(whatsappMessageTemplates.id, id), { limit: 1 }))[0] ?? null

const metaWords = (error: unknown) => (error instanceof MetaError ? `Meta said: ${error.message}` : "Tany could not reach Meta. Try again.")

export type TemplateInput = { id?: string; name: string; category: TemplateCategory; language: string; content: WhatsAppTemplateContent; starterKey?: string | null }

/**
 * Saves a draft, or the new wording of a rejected template. A template under review or approved cannot change: Meta reviews
 * exactly what it was sent, so the owner makes a copy instead.
 */
export async function saveTemplate(dealerId: string, input: TemplateInput): Promise<string> {
  const db = scopedDb(dealerId)
  const content = cleanContent(input.content)
  const nameIssue = validateTemplate({ ...input, content }).find((i) => i.field === "name" || i.field === "language" || i.field === "category")
  if (nameIssue) throw new ConnectError(nameIssue.message)
  const now = new Date()
  const clash = (await db.whatsappMessageTemplates.select(and(eq(whatsappMessageTemplates.name, input.name), eq(whatsappMessageTemplates.language, input.language))!, { limit: 1 }))[0]
  if (clash && clash.id !== input.id) throw new ConnectError("You already have a template with this name in this language. Choose another name.")
  if (input.id) {
    const row = await byId(db, input.id)
    if (!row) throw new ConnectError("This template was deleted.")
    if (row.status === "pending" || row.status === "approved") throw new ConnectError("Meta has this template already. Create a new template to change it.")
    // Meta keeps the name and language of a template it has seen.
    if (row.metaTemplateId && (row.name !== input.name || row.language !== input.language)) throw new ConnectError("The name and language cannot change after Meta has seen the template.")
    await db.whatsappMessageTemplates.update({ name: input.name, category: input.category, language: input.language, content, updatedAt: now }, eq(whatsappMessageTemplates.id, row.id))
    return row.id
  }
  if ((await db.whatsappMessageTemplates.count()) >= MAX_TEMPLATES) throw new ConnectError(`You can keep up to ${MAX_TEMPLATES} templates. Delete one you no longer use.`)
  const [created] = await db.whatsappMessageTemplates
    .insert({ name: input.name, category: input.category, language: input.language, content, starterKey: input.starterKey ?? null, status: "draft", createdAt: now, updatedAt: now })
    .returning({ id: whatsappMessageTemplates.id })
  return created.id
}

/** Sends a draft (or a rejected template with new wording) to Meta for review. */
export async function submitTemplate(dealerId: string, id: string): Promise<void> {
  const db = scopedDb(dealerId)
  const row = await byId(db, id)
  if (!row) throw new ConnectError("This template was deleted.")
  if (row.status === "pending" || row.status === "approved") return
  const issues = validateTemplate({ name: row.name, category: row.category, language: row.language, content: row.content })
  if (issues.length) throw new ConnectError(issues[0].message)
  const { wabaId, token } = await connected(dealerId)
  const category = row.category as TemplateCategory
  const components = metaComponents(row.content)
  try {
    if (row.metaTemplateId) {
      await editTemplate(row.metaTemplateId, token, { category, components })
      await db.whatsappMessageTemplates.update({ status: "pending", rejectionReason: null, updatedAt: new Date() }, eq(whatsappMessageTemplates.id, id))
      return
    }
    const meta = await createTemplate(wabaId, token, { name: row.name, language: row.language, category, components })
    await db.whatsappMessageTemplates.update(
      { metaTemplateId: meta.id || null, status: templateStatusFromMeta(meta.status), category: meta.category.toLowerCase() || category, rejectionReason: meta.reason.slice(0, 200) || null, updatedAt: new Date() },
      eq(whatsappMessageTemplates.id, id),
    )
  } catch (error) {
    if (!(error instanceof MetaError)) console.error(`whatsapp template submit failed: ${safeErrorMessage(error)}`)
    throw new ConnectError(metaWords(error))
  }
}

export type LibraryInput = { library: string; language: string; name: string; url: string; phone: string }

/**
 * Adds a template from Meta's library exactly as Meta wrote it. Meta approves these straight away (no review), so it is ready to
 * send. The wording comes from Meta's library, never from the browser; only the name and the button link and number are the owner's.
 */
export async function addFromLibrary(dealerId: string, input: LibraryInput): Promise<string> {
  const db = scopedDb(dealerId)
  const t = await findLibraryTemplate(dealerId, input.library, input.language)
  if (!t) throw new ConnectError("Meta no longer has this template in its library.")
  const blocked = addBlocker(t)
  if (blocked) throw new ConnectError(blocked)
  const shop = { url: input.url.trim(), phone: callNumber(input.phone) }
  if (needsLink(t) && !isWebLink(shop.url)) throw new ConnectError("Add the link for the button, starting with https://.")
  if (needsPhone(t) && !/^\+\d{8,15}$/.test(shop.phone)) throw new ConnectError("Add the phone number for the call button.")
  const nameIssue = validateTemplate({ name: input.name, category: "utility", language: t.language, content: { header: "", body: t.body, footer: "", buttons: [], examples: t.bodyParams } }).find((i) => i.field === "name")
  if (nameIssue) throw new ConnectError(nameIssue.message)
  const clash = (await db.whatsappMessageTemplates.select(and(eq(whatsappMessageTemplates.name, input.name), eq(whatsappMessageTemplates.language, t.language))!, { limit: 1 }))[0]
  if (clash) throw new ConnectError("You already have a template with this name in this language. Choose another name.")
  if ((await db.whatsappMessageTemplates.count()) >= MAX_TEMPLATES) throw new ConnectError(`You can keep up to ${MAX_TEMPLATES} templates. Delete one you no longer use.`)
  const { wabaId, token } = await connected(dealerId)
  let meta
  try {
    meta = await createTemplateFromLibrary(wabaId, token, { name: input.name, language: t.language, libraryName: t.name, buttonInputs: libraryButtonInputs(t, shop) })
  } catch (error) {
    if (!(error instanceof MetaError)) console.error(`whatsapp library template add failed: ${safeErrorMessage(error)}`)
    throw new ConnectError(metaWords(error))
  }
  const now = new Date()
  const [created] = await db.whatsappMessageTemplates
    .insert({
      name: input.name,
      category: meta.category.toLowerCase() === "marketing" ? "marketing" : "utility",
      language: t.language,
      content: { header: t.header, body: t.body, footer: t.footer, buttons: libraryButtons(t, shop), examples: t.bodyParams },
      starterKey: `meta:${t.name}`.slice(0, 120),
      metaTemplateId: meta.id || null,
      // Library templates come back APPROVED; anything else is checked like any other.
      status: templateStatusFromMeta(meta.status || "PENDING"),
      createdAt: now,
      updatedAt: now,
    })
    .returning({ id: whatsappMessageTemplates.id })
  return created.id
}

/** Asks Meta again about every template under review. One failure does not stop the others. */
export async function refreshCustomTemplates(dealerId: string): Promise<void> {
  const db = scopedDb(dealerId)
  const rows = (await db.whatsappMessageTemplates.select(inArray(whatsappMessageTemplates.status, ["pending", "approved", "rejected"]))).filter((r) => r.metaTemplateId)
  if (!rows.length) return
  const { token } = await connected(dealerId)
  for (const row of rows) {
    try {
      const meta = await getTemplate(row.metaTemplateId!, token)
      await db.whatsappMessageTemplates.update(
        { status: templateStatusFromMeta(meta.status), category: meta.category.toLowerCase() || row.category, rejectionReason: meta.reason.slice(0, 200) || null, updatedAt: new Date() },
        eq(whatsappMessageTemplates.id, row.id),
      )
    } catch (error) {
      if (!(error instanceof MetaError)) console.error(`whatsapp template refresh failed: ${safeErrorMessage(error)}`)
    }
  }
}

/** Removes a template here and from the WhatsApp account. Messages already queued with it are skipped. */
export async function removeTemplate(dealerId: string, id: string): Promise<void> {
  const db = scopedDb(dealerId)
  const row = await byId(db, id)
  if (!row) return
  if (row.metaTemplateId) {
    const { wabaId, token } = await connected(dealerId)
    try {
      await deleteTemplate(wabaId, token, row.name, row.metaTemplateId)
    } catch (error) {
      // Already gone from the account (100 or 404) is fine; anything else keeps the row so nothing is left behind at Meta.
      if (!(error instanceof MetaError && (error.code === 100 || error.status === 404))) throw new ConnectError(metaWords(error))
    }
  }
  await db.notifications.update({ status: "skipped", error: "template_removed" }, and(eq(notifications.template, customTemplateKey(id)), eq(notifications.status, "pending"))!)
  await db.whatsappMessageTemplates.delete(eq(whatsappMessageTemplates.id, id))
}

/** A value for one {{n}}: the customer's first name (from their latest order) or the same words for everyone. */
export type SendValue = { source: "name" } | { source: "text"; text: string }

/** Who may get a template: anyone who agreed to WhatsApp messages; offers only to those who also asked for offers. */
const audience = (category: string) =>
  and(eq(notificationOptins.channel, "whatsapp"), isNull(notificationOptins.revokedAt), ...(category === "marketing" ? [isNotNull(notificationOptins.offersAt)] : []))!

/** How many customers a template would reach now. */
export async function audienceSize(db: ScopedDb, category: string): Promise<number> {
  return Math.min(await db.notificationOptins.count(audience(category)), MAX_RECIPIENTS)
}

/** The number for one opt-in: kept on the opt-in, or, for one recorded before that, from the customer's latest order. */
async function numbersFor(db: ScopedDb, optins: (typeof notificationOptins.$inferSelect)[]): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  for (const o of optins) {
    const phone = o.recipientEnc ? tryDecrypt(o.recipientEnc, db.dealerId) : null
    if (phone) found.set(o.recipientHash, phone)
  }
  const missing = optins.map((o) => o.recipientHash).filter((h) => !found.has(h))
  for (let i = 0; i < missing.length; i += 200) {
    const rows = await db.orders.select(inArray(orders.customerPhoneHash, missing.slice(i, i + 200)), { orderBy: [desc(orders.createdAt)] })
    for (const r of rows) if (r.customerPhoneHash && !found.has(r.customerPhoneHash) && r.customerPhone) found.set(r.customerPhoneHash, r.customerPhone)
  }
  return found
}

/**
 * Queues an approved template for everyone in its audience. The cron sender (lib/whatsapp/sender.ts) sends them a few a minute,
 * checking consent again for each. Returns how many were queued.
 */
export async function sendToCustomers(dealerId: string, id: string, values: SendValue[], now = new Date()): Promise<number> {
  const db = scopedDb(dealerId)
  const row = await byId(db, id)
  if (!row) throw new ConnectError("This template was deleted.")
  if (row.status !== "approved") throw new ConnectError("Meta has not approved this template yet.")
  if (!(await liveAccount(db))) throw new ConnectError("Sending is not on for your number right now. Check the connection on the Setup tab.")
  if (row.lastSentAt && now.getTime() - row.lastSentAt.getTime() < RESEND_AFTER_MS) throw new ConnectError("This template was sent in the last 12 hours. Send it again later, so customers do not get it twice.")
  const variables = templateVariables(row.content.body)
  if (values.length !== variables.length) throw new ConnectError("Fill in every variable.")
  for (const v of values) if (v.source === "text" && (!v.text.trim() || v.text.length > 60 || /[\n\t]| {4,}/.test(v.text))) throw new ConnectError("Each variable needs a few words, on one line, under 60 characters.")
  const optins = await db.notificationOptins.select(audience(row.category), { limit: MAX_RECIPIENTS })
  if (!optins.length) throw new ConnectError(row.category === "marketing" ? "No customers have asked for offers yet. They can ask through your WhatsApp auto-reply." : "No customers have agreed to WhatsApp messages yet.")
  const numbers = await numbersFor(db, optins)
  const batch = now.getTime().toString(36)
  const rows = optins.flatMap((o) => {
    const phone = numbers.get(o.recipientHash)
    if (!phone) return []
    return [
      {
        event: "template.send",
        recipientType: "customer" as const,
        recipientEnc: encrypt(phone, dealerId),
        recipientHash: o.recipientHash,
        channel: "whatsapp" as const,
        template: customTemplateKey(row.id),
        // No name or number in the clear: the name is read from the customer's order when the message is sent.
        payload: { templateId: row.id, values: values.map((v) => (v.source === "name" ? { source: "name" } : { source: "text", text: v.text.trim() })) },
        status: "pending" as const,
        dedupeKey: `custom:${row.id}:${batch}:${o.recipientHash}`,
        nextAttemptAt: now,
        expiresAt: new Date(now.getTime() + LIFETIME_MS),
      },
    ]
  })
  if (!rows.length) throw new ConnectError("Tany could not find the numbers of these customers.")
  for (let i = 0; i < rows.length; i += 25)
    await Promise.all(rows.slice(i, i + 25).map((r) => db.notifications.insert(r).onConflictDoNothing({ target: [notifications.dealerId, notifications.dedupeKey] })))
  await db.whatsappMessageTemplates.update({ lastSentAt: now, lastSentCount: rows.length, updatedAt: now }, eq(whatsappMessageTemplates.id, row.id))
  return rows.length
}

/** The customer's first name from their latest order with this business, or a friendly word when there is none. */
export async function firstNameFor(db: ScopedDb, recipientHash: string): Promise<string> {
  const [order] = await db.orders.select(eq(orders.customerPhoneHash, recipientHash), { orderBy: [desc(orders.createdAt)], limit: 1 })
  const first = order?.customerName.trim().split(/\s+/)[0] ?? ""
  return first && first.length <= 30 ? first : "there"
}
