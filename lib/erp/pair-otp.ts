import { provenPhone } from "@/lib/auth/whatsapp-otp"

/**
 * Connecting a shop computer is confirmed with a one-time code sent on WhatsApp to the signed-in owner's own mobile number, the
 * number on their Tany login. Only the owner can approve, so the code never has to be passed to anyone: a code for Tany's
 * sign-in must not be shared, because it would let the holder sign in as the owner.
 *
 * No OTP when the owner's login has no mobile number: the signed-in owner approves directly, as before. When WhatsApp codes are
 * not set up, sending fails and nothing is approved; the check is never dropped.
 */
export type PairOtp = { required: false } | { required: true; phone: string; masked: string }

/** +91 98765 43899 as "+91 ••••• ••899": enough for the owner to recognise their number on a screen others may see. */
export function maskPhone(e164: string): string {
  const digits = e164.replace(/\D/g, "")
  const last = digits.slice(-3)
  return e164.startsWith("+91") ? `+91 ••••• ••${last}` : `••••${last}`
}

export function pairOtp(ownerPhone: string | null): PairOtp {
  if (!ownerPhone || !/^\+[1-9][0-9]{7,14}$/.test(ownerPhone)) return { required: false }
  return { required: true, phone: ownerPhone, masked: maskPhone(ownerPhone) }
}

/**
 * Checks the proof the browser sends after the owner typed the code: the signed result of the WhatsApp code. It must be for
 * the owner's own number. Answers an error for the owner, or null when it is good.
 */
export async function checkPairOtp(otp: PairOtp, proof: unknown, verify: (token: string) => Promise<string | null> = (proof) => provenPhone(proof, "pair")): Promise<string | null> {
  if (!otp.required) return null
  if (typeof proof !== "string" || proof.length < 20 || proof.length > 5000) return "Enter the OTP sent to your mobile first."
  const phone = await verify(proof).catch(() => null)
  if (!phone) return "That OTP could not be checked. Send a new one and try again."
  if (phone !== otp.phone) return "That OTP was for a different mobile number. Send a new one to your number."
  return null
}
