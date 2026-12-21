/**
 * Customers' sign-in codes from the shop's own WhatsApp number, so Tany pays for no SMS. Used when the shop is on Growth or higher,
 * its number is connected and sending, and Meta has approved its Authentication template (lib/whatsapp/templates.ts). Anything
 * else, and the customer gets Tany's usual SMS code instead. Meta bills each code to the shop's WhatsApp account. Server only.
 */
import type { CustomerCodeDelivery } from "../auth/whatsapp-otp"
import { safeErrorMessage } from "../core/safe-error"
import { decrypt } from "../crypto"
import { scopedDb } from "../db/scoped"
import { sendAuthCode } from "./meta"
import { liveAccount } from "./queue"
import { LOGIN_CODE_KEY } from "./templates"
import { TEMPLATE_LANGUAGE } from "./updates"

async function sender(dealerId: string) {
  const db = scopedDb(dealerId)
  const account = await liveAccount(db)
  if (!account) return null
  const template = (await db.whatsappTemplates.select()).find((t) => t.updateKey === LOGIN_CODE_KEY && t.language === TEMPLATE_LANGUAGE)
  if (template?.status !== "approved" || template.category !== "authentication") return null
  return { phoneNumberId: account.phoneNumberId!, tokenEnc: account.tokenEnc!, name: template.name, language: template.language }
}

/** Whether this shop's customers get their sign-in codes on the shop's WhatsApp. Never throws: on any doubt, SMS. */
export async function customerCodesOnWhatsApp(dealerId: string): Promise<boolean> {
  try {
    return (await sender(dealerId)) !== null
  } catch (error) {
    console.warn(`whatsapp customer codes check failed: ${safeErrorMessage(error)}`)
    return false
  }
}

/** Sends one code. "off" (nothing was sent) lets the customer switch to an SMS code; "failed" means Meta refused this number. */
export async function deliverCustomerCode(dealerId: string, phone: string, code: string): Promise<CustomerCodeDelivery> {
  try {
    const from = await sender(dealerId)
    if (!from) return "off"
    const result = await sendAuthCode(from.phoneNumberId, decrypt(from.tokenEnc, dealerId), phone, { name: from.name, language: from.language, code })
    if (result.kind === "sent") return "sent"
    // It may have arrived: the customer can type it, or switch to SMS.
    if (result.kind === "unknown") return "sent"
    // A problem with the shop's account (not this number) is not the customer's to fix: offer SMS.
    return result.kind === "failed" && !result.account ? "failed" : "off"
  } catch (error) {
    console.error(`whatsapp customer code not sent: ${safeErrorMessage(error)}`)
    return "off"
  }
}

/**
 * Where "Verify with WhatsApp" sends the customer: the shop's own number when it is connected and sending (Growth and up), otherwise
 * Tany's number once the WhatsApp service passes its codes on (TANY_WHATSAPP_VERIFY_NUMBER, set only then). Null: SMS code only.
 */
export async function verifyNumber(dealerId: string): Promise<{ via: "shop" | "tany"; number: string } | null> {
  try {
    const account = await liveAccount(scopedDb(dealerId))
    const own = account?.displayPhone?.replace(/\D/g, "")
    if (own && own.length >= 10) return { via: "shop", number: own }
  } catch (error) {
    console.warn(`whatsapp verify number check failed: ${safeErrorMessage(error)}`)
  }
  const tany = process.env.TANY_WHATSAPP_VERIFY_NUMBER?.replace(/\D/g, "")
  return tany && tany.length >= 10 ? { via: "tany", number: tany } : null
}
