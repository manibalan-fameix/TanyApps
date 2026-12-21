"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { audit } from "@/lib/core/audit"
import { industrySession } from "@/lib/core/guards"
import { rateLimit } from "@/lib/core/rate-limit"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { scopedDb } from "@/lib/db/scoped"
import { ORDER_INDUSTRIES } from "@/lib/verticals"
import { ConnectError, connectWhatsApp, disconnectWhatsApp, refreshTemplates, resumeSending, setUpdateEnabled, setUpdatesEnabled } from "@/lib/whatsapp/connect"
import { type BotReply, previewReply } from "@/lib/whatsapp/bot"
import { deleteRule, loadBot, saveBotSettings, saveRule, setBotEnabled, setRuleEnabled } from "@/lib/whatsapp/bot-settings"
import { addFromLibrary, refreshCustomTemplates, removeTemplate, saveTemplate, sendToCustomers, submitTemplate } from "@/lib/whatsapp/custom-templates"
import { isTemplateLanguage } from "@/lib/whatsapp/template-model"
import { isLibraryLanguage } from "@/lib/whatsapp/meta-library"
import { UPDATE_KEYS } from "@/lib/whatsapp/updates"
import { ChatError, sendChatReply, setChatBot } from "@/lib/whatsapp/chats"

type Result = { ok: true } | { ok: false; error: string }

/**
 * Every WhatsApp setting is the owner's alone. The business comes from the signed-in session, never from the request, and
 * each change is recorded in the audit log.
 */
async function requireOwner(action: string, run: (dealerId: string) => Promise<void>, diff: Record<string, unknown> = {}): Promise<Result> {
  const session = await industrySession(ORDER_INDUSTRIES)
  if (!session) return { ok: false, error: "Please sign in again." }
  if (!session.owner) return { ok: false, error: "Only the owner can change this." }
  if (!(await rateLimit(`wa-settings:${session.dealer.id}`, 30, 10 * 60_000))) return { ok: false, error: "Too many changes. Please wait a few minutes." }
  try {
    await run(session.dealer.id)
  } catch (error) {
    if (error instanceof ConnectError) {
      console.warn(`whatsapp ${action} refused: ${error.message}`)
      return { ok: false, error: error.message }
    }
    console.error(`whatsapp ${action} failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Something went wrong. Please try again." }
  }
  await audit(scopedDb(session.dealer.id), { actorType: "user", actorId: session.userId, action: `whatsapp.${action}`, entity: "whatsapp", entityId: session.dealer.id, diff })
  revalidatePath("/whatsapp", "layout")
  return { ok: true }
}

const signup = z.object({ code: z.string().min(8).max(4096), wabaId: z.string().max(40).optional(), phoneNumberId: z.string().max(40).optional() })

export async function connectAction(input: unknown): Promise<Result> {
  const parsed = signup.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Meta's sign-up response was not valid. Please start again." }
  return requireOwner("connect", (id) => connectWhatsApp(id, parsed.data))
}

export async function disconnectAction(): Promise<Result> {
  return requireOwner("disconnect", disconnectWhatsApp)
}

export async function refreshTemplatesAction(): Promise<Result> {
  return requireOwner("templates_refresh", refreshTemplates)
}

export async function resumeAction(): Promise<Result> {
  return requireOwner("resume", resumeSending)
}

export async function setUpdatesAction(on: unknown): Promise<Result> {
  if (typeof on !== "boolean") return { ok: false, error: "Choose on or off." }
  return requireOwner("updates", (id) => setUpdatesEnabled(id, on), { on })
}

export async function setUpdateAction(update: unknown, on: unknown): Promise<Result> {
  const parsed = z.object({ update: z.enum(UPDATE_KEYS), on: z.boolean() }).safeParse({ update, on })
  if (!parsed.success) return { ok: false, error: "Choose on or off." }
  return requireOwner("update", (id) => setUpdateEnabled(id, parsed.data.update, parsed.data.on), parsed.data)
}

// ---------- auto-reply bot ----------

export async function setBotAction(on: unknown): Promise<Result> {
  if (typeof on !== "boolean") return { ok: false, error: "Choose on or off." }
  return requireOwner("bot", (id) => setBotEnabled(id, on), { on })
}

const botText = z.string().max(900)
const botSettings = z
  .object({ welcome: botText, away: botText, fallback: botText, awayEnabled: z.boolean(), catalogue: z.boolean(), orderStatus: z.boolean(), hours: z.boolean(), contact: z.boolean(), offers: z.boolean() })
  .partial()

export async function saveBotSettingsAction(input: unknown): Promise<Result> {
  const parsed = botSettings.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the messages and try again." }
  return requireOwner("bot_settings", (id) => saveBotSettings(id, parsed.data), { fields: Object.keys(parsed.data) })
}

const rule = z.object({
  id: z.string().uuid().optional(),
  name: z.string().max(80).optional(),
  keywords: z.array(z.string().max(60)).max(20),
  reply: z.string().max(1000),
  menuTitle: z.string().max(40),
  enabled: z.boolean(),
})

export async function saveRuleAction(input: unknown): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const parsed = rule.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the reply and try again." }
  let saved = ""
  const result = await requireOwner("bot_rule", async (id) => {
    saved = await saveRule(id, parsed.data)
  }, { rule: parsed.data.id ?? "new" })
  return result.ok ? { ok: true, id: saved } : result
}

export async function setRuleAction(ruleId: unknown, on: unknown): Promise<Result> {
  const parsed = z.object({ ruleId: z.string().uuid(), on: z.boolean() }).safeParse({ ruleId, on })
  if (!parsed.success) return { ok: false, error: "Choose on or off." }
  return requireOwner("bot_rule", (id) => setRuleEnabled(id, parsed.data.ruleId, parsed.data.on), parsed.data)
}

export async function deleteRuleAction(ruleId: unknown): Promise<Result> {
  const parsed = z.string().uuid().safeParse(ruleId)
  if (!parsed.success) return { ok: false, error: "This reply was not found." }
  return requireOwner("bot_rule_delete", (id) => deleteRule(id, parsed.data), { rule: parsed.data })
}

// ---------- own templates ----------

const button = z.discriminatedUnion("type", [
  z.object({ type: z.literal("QUICK_REPLY"), text: z.string().max(40) }),
  z.object({ type: z.literal("URL"), text: z.string().max(40), url: z.string().max(400) }),
  z.object({ type: z.literal("PHONE_NUMBER"), text: z.string().max(40), phoneNumber: z.string().max(20) }),
])
const template = z.object({
  id: z.string().uuid().optional(),
  name: z.string().max(130),
  category: z.enum(["utility", "marketing"]),
  language: z.string().refine(isTemplateLanguage),
  starterKey: z.string().max(130).nullable().optional(),
  content: z.object({ header: z.string().max(100), body: z.string().max(1100), footer: z.string().max(100), buttons: z.array(button).max(10), examples: z.array(z.string().max(200)).max(20) }),
})

type SaveResult = { ok: true; id: string } | { ok: false; error: string }

/** Saves a draft and, when `submit` is set, sends it to Meta for review straight away. */
export async function saveTemplateAction(input: unknown, submit: unknown): Promise<SaveResult> {
  const parsed = template.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the template and try again." }
  let saved = ""
  const result = await requireOwner(submit === true ? "template_submit" : "template_save", async (id) => {
    saved = await saveTemplate(id, parsed.data)
    if (submit === true) await submitTemplate(id, saved)
  }, { name: parsed.data.name })
  // A draft saved before Meta refused it is still kept, so the owner can fix it.
  return result.ok ? { ok: true, id: saved } : saved ? { ok: false, error: `Saved as a draft. ${result.error}` } : result
}

const libraryInput = z.object({
  library: z.string().regex(/^[a-z0-9_]{1,512}$/),
  language: z.string().refine(isLibraryLanguage),
  name: z.string().max(130),
  url: z.string().max(2000),
  phone: z.string().max(20),
})

/** Adds a template from Meta's library as it is. Meta approves it straight away. */
export async function addLibraryTemplateAction(input: unknown): Promise<SaveResult> {
  const parsed = libraryInput.safeParse(input)
  if (!parsed.success) return { ok: false, error: "Check the name, link and number and try again." }
  let saved = ""
  const result = await requireOwner("template_library_add", async (id) => {
    saved = await addFromLibrary(id, parsed.data)
  }, { library: parsed.data.library, name: parsed.data.name })
  return result.ok ? { ok: true, id: saved } : result
}

export async function submitTemplateAction(templateId: unknown): Promise<Result> {
  const parsed = z.string().uuid().safeParse(templateId)
  if (!parsed.success) return { ok: false, error: "This template was not found." }
  return requireOwner("template_submit", (id) => submitTemplate(id, parsed.data), { template: parsed.data })
}

export async function refreshCustomTemplatesAction(): Promise<Result> {
  return requireOwner("templates_check", refreshCustomTemplates)
}

export async function deleteTemplateAction(templateId: unknown): Promise<Result> {
  const parsed = z.string().uuid().safeParse(templateId)
  if (!parsed.success) return { ok: false, error: "This template was not found." }
  return requireOwner("template_delete", (id) => removeTemplate(id, parsed.data), { template: parsed.data })
}

const sendValues = z.array(z.discriminatedUnion("source", [z.object({ source: z.literal("name") }), z.object({ source: z.literal("text"), text: z.string().max(60) })])).max(20)

type SendResult = { ok: true; queued: number } | { ok: false; error: string }

export async function sendTemplateAction(templateId: unknown, values: unknown): Promise<SendResult> {
  const parsed = z.object({ templateId: z.string().uuid(), values: sendValues }).safeParse({ templateId, values })
  if (!parsed.success) return { ok: false, error: "Fill in every variable." }
  let queued = 0
  const result = await requireOwner("template_send", async (id) => {
    queued = await sendToCustomers(id, parsed.data.templateId, parsed.data.values)
  }, { template: parsed.data.templateId })
  return result.ok ? { ok: true, queued } : result
}

type PreviewResult = { ok: true; reply: BotReply; intent: string } | { ok: false; error: string }

/**
 * What the bot would answer, for the "Try it" box. Read-only, so any team member can use it. Unsaved wording from the form is used
 * on top of what is saved, so the owner sees a change before saving it. Nothing is sent or recorded.
 */
export async function previewBotAction(input: unknown): Promise<PreviewResult> {
  const parsed = z
    .object({ text: z.string().max(500), choice: z.string().max(80).nullable(), settings: botSettings.optional(), rule: rule.optional(), closed: z.boolean().optional() })
    .safeParse(input)
  if (!parsed.success) return { ok: false, error: "Type a message to try." }
  const session = await industrySession(ORDER_INDUSTRIES)
  if (!session) return { ok: false, error: "Please sign in again." }
  if (!(await rateLimit(`wa-bot-preview:${session.dealer.id}`, 60, 60_000))) return { ok: false, error: "Too many tries. Wait a minute." }
  try {
    const db = scopedDb(session.dealer.id)
    const bot = await loadBot(db)
    // An automation being edited is tried as it stands on screen, in place of its saved copy.
    const draft = parsed.data.rule
    const saved = bot?.rules ?? []
    const rules = draft
      ? [{ id: draft.id ?? "00000000-0000-4000-8000-000000000000", name: draft.name ?? "", keywords: draft.keywords.map((k) => k.trim().toLowerCase()).filter(Boolean), reply: draft.reply, menuTitle: draft.menuTitle, enabled: true }, ...saved.filter((r) => r.id !== draft.id)]
      : saved
    const result = await previewReply(db, { settings: { ...(bot?.settings ?? {}), ...(parsed.data.settings ?? {}) }, rules }, { text: parsed.data.text, choice: parsed.data.choice }, new Date(), { closed: parsed.data.closed })
    return result ? { ok: true, reply: result.reply, intent: result.intent } : { ok: false, error: "Something went wrong. Please try again." }
  } catch (error) {
    console.error(`whatsapp bot preview failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Something went wrong. Please try again." }
  }
}

/** Chats are answered by the owner and managers. The conversation is looked up inside the signed-in business only. */
async function requireChat(session: Awaited<ReturnType<typeof industrySession>>, run: (db: ReturnType<typeof scopedDb>, userId: string) => Promise<void>): Promise<Result> {
  if (!session) return { ok: false, error: "Please sign in again." }
  if (!session.manages) return { ok: false, error: "Only the owner or a manager can answer chats." }
  if (!(await rateLimit(`wa-chat:${session.dealer.id}`, 60, 60_000))) return { ok: false, error: "Too many messages. Please wait a minute." }
  try {
    await run(scopedDb(session.dealer.id), session.userId)
  } catch (error) {
    if (error instanceof ChatError) return { ok: false, error: error.message }
    console.error(`whatsapp chat failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Something went wrong. Please try again." }
  }
  revalidatePath("/whatsapp/chats")
  return { ok: true }
}

const chatId = z.string().uuid()

export async function sendChatAction(conversationId: unknown, text: unknown): Promise<Result> {
  const id = chatId.safeParse(conversationId)
  if (!id.success || typeof text !== "string") return { ok: false, error: "Please reload and try again." }
  return requireChat(await industrySession(ORDER_INDUSTRIES), (db, userId) => sendChatReply(db, { conversationId: id.data, text, userId }))
}

export async function setChatBotAction(conversationId: unknown, on: unknown): Promise<Result> {
  const id = chatId.safeParse(conversationId)
  if (!id.success || typeof on !== "boolean") return { ok: false, error: "Please reload and try again." }
  return requireChat(await industrySession(ORDER_INDUSTRIES), async (db) => {
    await setChatBot(db, id.data, on)
  })
}
