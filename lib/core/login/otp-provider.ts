import { demoCode } from "../../auth/demo-otp"
import { verifiedPhone } from "../../auth/firebase-phone"
import { provenPhone } from "../../auth/whatsapp-otp"

/**
 * Who sends the one-time code and who vouches for it. The login page and the ticket endpoint talk only to these two interfaces,
 * so changing from Firebase to an Indian SMS gateway (MSG91) is a change of PHONE_OTP_PROVIDER, not a rewrite.
 *
 * Client half (the browser): sends the code and turns the code the person typed into a `proof`.
 * Server half: checks a proof and says which phone number it proves.
 */
/** whatsapp: a code from the shop's own WhatsApp number (Growth and up), checked by Tany (app/api/id/code). */
export type OtpProviderName = "firebase" | "msg91" | "demo" | "whatsapp"

export const INDIA_MOBILE = /^\+91[6-9][0-9]{9}$/

export interface PhoneOtpServer {
  readonly name: OtpProviderName
  /** The E.164 number the proof vouches for, or null. India only: anything else is null. `dealerId` is the shop being signed in to. */
  verify(proof: string, dealerId?: string): Promise<string | null>
}

export const firebasePhoneOtpServer: PhoneOtpServer = {
  name: "firebase",
  async verify(proof) {
    const phone = await verifiedPhone(proof)
    return phone && INDIA_MOBILE.test(phone) ? phone : null
  },
}

/**
 * MSG91 is the planned replacement. Not built: it needs the DLT registration (entity, sender id, approved OTP template) first. Until
 * then it refuses everything, so choosing it by mistake fails safe instead of letting anyone in.
 */
export const msg91PhoneOtpServer: PhoneOtpServer = {
  name: "msg91",
  async verify() {
    return null
  },
}

/** Demo numbers on a development server: the proof is "<number>:<code>". Anywhere else there are no demo numbers, so it refuses everything. */
export const demoPhoneOtpServer: PhoneOtpServer = {
  name: "demo",
  async verify(proof) {
    const [phone, code] = proof.split(":")
    return code && demoCode(phone) === code ? phone : null
  },
}

/** A WhatsApp code proof is made for one shop and is no proof anywhere else. */
export const whatsappPhoneOtpServer: PhoneOtpServer = {
  name: "whatsapp",
  async verify(proof, dealerId) {
    if (!dealerId) return null
    const phone = await provenPhone(proof, "customer", dealerId)
    return phone && INDIA_MOBILE.test(phone) ? phone : null
  },
}

export function configuredOtpProvider(env: Record<string, string | undefined> = process.env): OtpProviderName {
  return env.PHONE_OTP_PROVIDER?.trim() === "msg91" ? "msg91" : "firebase"
}

export function otpServer(name: OtpProviderName = configuredOtpProvider()): PhoneOtpServer {
  if (name === "demo") return demoPhoneOtpServer
  if (name === "whatsapp") return whatsappPhoneOtpServer
  return name === "msg91" ? msg91PhoneOtpServer : firebasePhoneOtpServer
}
