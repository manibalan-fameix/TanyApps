"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { superAdminActor } from "@/lib/super/guard"
import { setOtpAccess } from "@/lib/super/otp-access"
import { sendTestCode } from "@/lib/super/otp-sender"

const schema = z.object({ phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/), access: z.enum(["allowed", "blocked"]) })

/** A Tany team member stops or allows WhatsApp codes for a vendor's number. The guard runs here and again inside setOtpAccess. */
export async function changeOtpAccess(phone: string, access: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await superAdminActor()
  const parsed = schema.safeParse({ phone, access })
  if (!parsed.success) return { ok: false, error: "Check the number and try again." }
  const result = await setOtpAccess(parsed.data.phone, parsed.data.access)
  revalidatePath("/super/otp-access")
  return result
}

/** A Tany team member sends one real WhatsApp code to check that sending works. Same guard, limits and blocks as a vendor's code. */
export async function sendTestOtp(phone: string): Promise<{ ok: true; local: boolean } | { ok: false; error: string }> {
  await superAdminActor()
  const parsed = z.string().regex(/^[6-9][0-9]{9}$/).safeParse(phone)
  if (!parsed.success) return { ok: false, error: "Enter a valid 10-digit mobile number." }
  return sendTestCode(parsed.data)
}
