/**
 * Connecting and disconnecting a business's own WhatsApp number (Meta Embedded Signup). Adapted from the team's WhatsApp service.
 * What the browser says about accounts and numbers is only a hint: everything is checked with Meta, using the new token.
 * The token is stored encrypted under the business's own key and is never returned or logged.
 */
import { and, eq } from "drizzle-orm"

import { safeErrorMessage } from "../core/safe-error"
import { decrypt, encrypt } from "../crypto"
import { blindIndex } from "../crypto/blind-index"
import { notifications, whatsappAccounts, whatsappTemplates } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { canUseWhatsApp, metaAppConfig, webhookOverride } from "./config"
import { businessContact, dealerIdForPhoneNumber, dealerIdsForWaba, planHasWhatsApp } from "./lookup"
import { MetaError, PIN_MISMATCH, exchangeSignupCode, inspectToken, listPhoneNumbers, registerPhone, subscribeApp, unsubscribeApp, type MetaPhone } from "./meta"
import { syncTemplates } from "./templates"
import { type MessageKind, TEMPLATE_LANGUAGE, UPDATE_KEYS, type UpdateKey, messageKind } from "./updates"

/** A message that is safe and useful to show the business owner. */
export class ConnectError extends Error {}

const REQUIRED_SCOPES = ["whatsapp_business_management", "whatsapp_business_messaging"]
const numericId = (value: unknown): string => (typeof value === "string" && /^\d{1,40}$/.test(value) ? value : "")
const isUniqueViolation = (e: unknown) => ((e as { cause?: { code?: string } })?.cause?.code ?? (e as { code?: string })?.code) === "23505"
const IN_USE = "This WhatsApp number is already connected to another business on Tany."

/** Always the same PIN for a number, so connecting it again works and nothing has to be stored. Not guessable without the server's key. */
export const phonePin = (phoneNumberId: string): string => String(parseInt(blindIndex("wa_pin", phoneNumberId).slice(0, 12), 16) % 1_000_000).padStart(6, "0")

async function register(phone: MetaPhone, token: string): Promise<void> {
  if (phone.registered) return
  try {
    await registerPhone(phone.id, token, phonePin(phone.id))
  } catch (error) {
    if (error instanceof MetaError && error.code === PIN_MISMATCH) throw new ConnectError("This number already has a WhatsApp PIN. Turn off two-step verification for it in WhatsApp Manager, then connect again.")
    throw error
  }
}

/** Which wording this business's customers get: an order, a visit or online work. */
async function kindOf(dealerId: string): Promise<MessageKind> {
  const business = await businessContact(dealerId)
  return messageKind(business?.industry, business?.businessType)
}

export const getAccount = async (dealerId: string) => (await scopedDb(dealerId).whatsappAccounts.select(undefined, { limit: 1 }))[0] ?? null

export async function connectWhatsApp(dealerId: string, input: { code: string; wabaId?: string; phoneNumberId?: string }): Promise<void> {
  const app = metaAppConfig()
  if (!app || !canUseWhatsApp(dealerId)) throw new ConnectError("WhatsApp is not available for this business yet.")
  if (!(await planHasWhatsApp(dealerId))) throw new ConnectError("Automatic WhatsApp updates come with the Growth plan. Upgrade, then connect your number.")
  if (!/^[A-Za-z0-9._~-]{8,4096}$/.test(input.code)) throw new ConnectError("Meta's sign-up response was not valid. Please start again.")
  const existing = await getAccount(dealerId)
  if (existing?.status === "connected") throw new ConnectError("A WhatsApp number is already connected. Disconnect it first.")

  try {
    const token = await exchangeSignupCode(app, input.code)
    const info = await inspectToken(app, token)
    if (!info.valid || info.appId !== app.appId) throw new ConnectError("Meta's sign-up was for a different app. Please start again.")
    if (!REQUIRED_SCOPES.every((s) => info.scopes.includes(s))) throw new ConnectError("Meta did not grant all the WhatsApp permissions. Start again and approve each one.")

    const wanted = numericId(input.wabaId)
    if (wanted && !info.wabaIds.includes(wanted)) throw new ConnectError("The chosen WhatsApp account was not shared with Tany. Please start again.")
    const hintedPhone = numericId(input.phoneNumberId)
    const found: { wabaId: string; phone: MetaPhone }[] = []
    for (const wabaId of wanted ? [wanted] : info.wabaIds.slice(0, 5))
      for (const phone of await listPhoneNumbers(wabaId, token)) if (!hintedPhone || phone.id === hintedPhone) found.push({ wabaId, phone })
    if (found.length !== 1) throw new ConnectError("Choose exactly one verified phone number in Meta's window, then try again.")
    const { wabaId, phone } = found[0]

    const owner = await dealerIdForPhoneNumber(phone.id)
    if (owner && owner !== dealerId) throw new ConnectError(IN_USE)
    await register(phone, token)
    await subscribeApp(wabaId, token, webhookOverride())

    const db = scopedDb(dealerId)
    const now = new Date()
    const values = {
      status: "connected", wabaId, phoneNumberId: phone.id, displayPhone: phone.displayPhone, displayName: phone.verifiedName,
      tokenEnc: encrypt(token, dealerId), updatesEnabled: false, lastErrorCode: null, connectedAt: now, updatedAt: now,
    }
    try {
      await db.whatsappAccounts.insert(values).onConflictDoUpdate({ target: whatsappAccounts.dealerId, set: values })
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConnectError(IN_USE)
      throw error
    }
    // Templates belong to a WhatsApp account: another account means starting again.
    if (existing && existing.wabaId !== wabaId) await db.whatsappTemplates.delete(eq(whatsappTemplates.language, TEMPLATE_LANGUAGE))
    // The number is connected even if Meta cannot take the templates right now: the settings page can retry.
    await syncTemplates(db, wabaId, token, await kindOf(dealerId)).catch((error: unknown) => console.error(`whatsapp templates not submitted: ${safeErrorMessage(error)}`))
  } catch (error) {
    if (error instanceof ConnectError) throw error
    if (error instanceof MetaError) throw new ConnectError(error.message)
    throw error
  }
}

export async function refreshTemplates(dealerId: string): Promise<void> {
  const account = await getAccount(dealerId)
  if (!account?.tokenEnc) throw new ConnectError("Connect WhatsApp first.")
  await syncTemplates(scopedDb(dealerId), account.wabaId, decrypt(account.tokenEnc, dealerId), await kindOf(dealerId))
}

export async function disconnectWhatsApp(dealerId: string): Promise<void> {
  const account = await getAccount(dealerId)
  if (!account || account.status === "disconnected") throw new ConnectError("There is no WhatsApp connection to remove.")
  // Unsubscribing covers the whole WhatsApp account, so not while another business on Tany still uses it.
  const shared = (await dealerIdsForWaba(account.wabaId)).some((id) => id !== dealerId)
  if (account.tokenEnc && !shared) {
    try {
      await unsubscribeApp(account.wabaId, decrypt(account.tokenEnc, dealerId))
    } catch (error) {
      // The token may already be revoked. Tany forgets it either way.
      console.error(`whatsapp unsubscribe failed: ${safeErrorMessage(error)}`)
    }
  }
  const db = scopedDb(dealerId)
  await db.whatsappAccounts.update({ status: "disconnected", tokenEnc: null, phoneNumberId: null, updatesEnabled: false, lastErrorCode: null, updatedAt: new Date() }, eq(whatsappAccounts.id, account.id))
  await db.notifications.update({ status: "skipped", error: "sending_off" }, and(eq(notifications.channel, "whatsapp"), eq(notifications.status, "pending"))!)
}

export async function setUpdatesEnabled(dealerId: string, on: boolean): Promise<void> {
  const account = await getAccount(dealerId)
  if (!account || account.status !== "connected") throw new ConnectError("Connect WhatsApp first.")
  const db = scopedDb(dealerId)
  if (on && !(await db.whatsappTemplates.select()).some((t) => t.status === "approved" && t.category === "utility"))
    throw new ConnectError("Meta has not approved a message yet. Check again once one is approved.")
  await db.whatsappAccounts.update({ updatesEnabled: on, updatedAt: new Date() }, eq(whatsappAccounts.id, account.id))
}

export async function setUpdateEnabled(dealerId: string, update: UpdateKey, on: boolean): Promise<void> {
  const account = await getAccount(dealerId)
  if (!account) throw new ConnectError("Connect WhatsApp first.")
  const off = new Set(account.disabledUpdates)
  if (on) off.delete(update)
  else off.add(update)
  await scopedDb(dealerId).whatsappAccounts.update({ disabledUpdates: UPDATE_KEYS.filter((k) => off.has(k)), updatedAt: new Date() }, eq(whatsappAccounts.id, account.id))
}

/** The owner has fixed what Meta objected to. If it is not fixed, the next send pauses the account again. */
export async function resumeSending(dealerId: string): Promise<void> {
  const rows = await scopedDb(dealerId)
    .whatsappAccounts.update({ status: "connected", lastErrorCode: null, updatedAt: new Date() }, eq(whatsappAccounts.status, "paused"))
    .returning({ id: whatsappAccounts.id })
  if (!rows.length) throw new ConnectError("Sending is not paused.")
}
