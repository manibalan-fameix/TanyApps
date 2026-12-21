import { cookies } from "next/headers"

import { decryptJson, encryptJson } from "../../crypto"
import type { RazorpayTokens } from "./razorpay-oauth"

/**
 * During onboarding the owner connects Razorpay before their business exists. Until it does, the approval waits in an encrypted
 * cookie that scripts cannot read and that only works for the person who signed in to make it.
 */
const COOKIE = "tany-razorpay-pending"
const MAX_AGE_S = 2 * 60 * 60

type Pending = { u: string; e: number; tokens: RazorpayTokens }

export async function holdRazorpay(userId: string, tokens: RazorpayTokens): Promise<void> {
  const value = encryptJson({ u: userId, e: Date.now() + MAX_AGE_S * 1000, tokens } satisfies Pending)
  ;(await cookies()).set(COOKIE, value, { httpOnly: true, sameSite: "lax", path: "/", maxAge: MAX_AGE_S, secure: process.env.NODE_ENV === "production" })
}

export async function heldRazorpay(userId: string): Promise<RazorpayTokens | null> {
  const value = (await cookies()).get(COOKIE)?.value
  if (!value) return null
  try {
    const pending = decryptJson<Pending>(value)
    return pending.u === userId && pending.e > Date.now() ? pending.tokens : null
  } catch {
    return null
  }
}

export async function clearHeldRazorpay(): Promise<void> {
  ;(await cookies()).delete(COOKIE)
}
