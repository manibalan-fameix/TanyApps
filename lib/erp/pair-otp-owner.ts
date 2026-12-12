import { isAuthConfigured } from "@/lib/auth"
import { getFirebaseWebConfig } from "@/lib/auth/firebase"
import { getUserPhone } from "@/lib/tenant/user-phone"
import type { IndustryKey } from "@/lib/verticals/keys"

import { pairOtp, type PairOtp } from "./pair-otp"

/** Whether approving a shop computer needs an OTP to the signed-in owner's own mobile, and to which number. Server only. */
export async function ownerPairOtp(ctx: { user: { id: string }; dealer: { industry: string } }): Promise<PairOtp> {
  const phone = await getUserPhone(ctx.user.id, ctx.dealer.industry as IndustryKey)
  return pairOtp(phone, isAuthConfigured() && getFirebaseWebConfig() !== null)
}
