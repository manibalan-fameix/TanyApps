/** Saving the auto-reply bot's switch, wording and keyword rules. The owner's own business only, from the session. */
import { randomUUID } from "node:crypto"
import { eq } from "drizzle-orm"

import { whatsappBots } from "../db/schema"
import type { WhatsAppBotRule, WhatsAppBotSettings } from "../db/schema/whatsapp"
import { scopedDb, type ScopedDb } from "../db/scoped"
import { MAX_REPLY, MAX_RULES, checkRule, normalise, settingsWithDefaults } from "./bot-brain"
import { ConnectError } from "./connect"

export async function loadBot(db: ScopedDb) {
  const [bot] = await db.whatsappBots.select(undefined, { limit: 1 })
  return bot ?? null
}

/** The bot's row, made on first use. */
async function ensureBot(db: ScopedDb) {
  const existing = await loadBot(db)
  if (existing) return existing
  await db.whatsappBots.insert({ enabled: false }).onConflictDoNothing({ target: whatsappBots.dealerId })
  return (await loadBot(db))!
}

export async function setBotEnabled(dealerId: string, on: boolean): Promise<void> {
  const db = scopedDb(dealerId)
  const bot = await ensureBot(db)
  await db.whatsappBots.update({ enabled: on, updatedAt: new Date() }, eq(whatsappBots.id, bot.id))
}

const TEXTS = ["welcome", "away", "fallback"] as const
const SWITCHES = ["awayEnabled", "catalogue", "orderStatus", "hours", "contact", "offers"] as const

export async function saveBotSettings(dealerId: string, input: Partial<WhatsAppBotSettings>): Promise<void> {
  const db = scopedDb(dealerId)
  const bot = await ensureBot(db)
  const next = settingsWithDefaults(bot.settings)
  for (const key of TEXTS) {
    const value = input[key]
    if (typeof value !== "string") continue
    if (value.length > MAX_REPLY) throw new ConnectError(`Keep each message under ${MAX_REPLY} characters.`)
    next[key] = value.trim()
  }
  for (const key of SWITCHES) if (typeof input[key] === "boolean") next[key] = input[key]
  await db.whatsappBots.update({ settings: next, updatedAt: new Date() }, eq(whatsappBots.id, bot.id))
}

export type RuleInput = { id?: string; name?: string; keywords: string[]; reply: string; menuTitle: string; enabled: boolean }

/** Adds or changes one rule. Keywords are stored tidied, so matching and the screen agree. */
export async function saveRule(dealerId: string, input: RuleInput): Promise<string> {
  const db = scopedDb(dealerId)
  const bot = await ensureBot(db)
  const keywords = [...new Set(input.keywords.map(normalise).filter(Boolean))]
  const rule: WhatsAppBotRule = { id: input.id ?? randomUUID(), name: input.name?.trim().slice(0, 60) ?? "", keywords, reply: input.reply.trim(), menuTitle: input.menuTitle.trim(), enabled: input.enabled }
  const issue = checkRule(rule)
  if (issue) throw new ConnectError(issue)
  const rules = [...bot.rules]
  const at = rules.findIndex((r) => r.id === rule.id)
  if (at >= 0) rules[at] = rule
  else if (rules.length >= MAX_RULES) throw new ConnectError(`You can have up to ${MAX_RULES} replies. Delete one you no longer use.`)
  else rules.push(rule)
  // Another rule with the same keyword would never be reached.
  const taken = new Map<string, string>()
  for (const r of rules)
    for (const k of r.keywords) {
      if (taken.has(k) && taken.get(k) !== r.id) throw new ConnectError(`"${k}" is already a keyword of another reply.`)
      taken.set(k, r.id)
    }
  await db.whatsappBots.update({ rules, updatedAt: new Date() }, eq(whatsappBots.id, bot.id))
  return rule.id
}

export async function setRuleEnabled(dealerId: string, id: string, on: boolean): Promise<void> {
  const db = scopedDb(dealerId)
  const bot = await ensureBot(db)
  await db.whatsappBots.update({ rules: bot.rules.map((r) => (r.id === id ? { ...r, enabled: on } : r)), updatedAt: new Date() }, eq(whatsappBots.id, bot.id))
}

export async function deleteRule(dealerId: string, id: string): Promise<void> {
  const db = scopedDb(dealerId)
  const bot = await ensureBot(db)
  await db.whatsappBots.update({ rules: bot.rules.filter((r) => r.id !== id), updatedAt: new Date() }, eq(whatsappBots.id, bot.id))
}
