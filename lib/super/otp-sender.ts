import { sendOtp, type SendOtpResult } from "../auth/whatsapp-otp"
import { recordSecurityEventBestEffort } from "../core/security-audit"
import { type SenderAnswer, signInCodeSender, signInCodeWorkspace } from "../whatsapp/workspace"
import { requireSuperAdmin, superAdminActor } from "./guard"

/** The WhatsApp number and template that send vendors' codes, as the messaging service reports them. Null when sending is not set up. */
export async function loadOtpSender(): Promise<{ configured: string; answer: SenderAnswer } | null> {
  await requireSuperAdmin()
  const workspace = signInCodeWorkspace()
  return workspace && { configured: workspace.businessId, answer: await signInCodeSender(workspace) }
}

/**
 * Sends one real code exactly as a vendor would get it, with the same limits and blocks. The challenge is dropped, so the code
 * signs nobody in.
 */
export async function sendTestCode(phone: string): Promise<{ ok: true; local: boolean } | { ok: false; error: string }> {
  const actor = await superAdminActor()
  const sent: SendOtpResult = await sendOtp(phone, "login", `super:${actor.email}`)
  // Never the number: the trail holds no phone numbers.
  await recordSecurityEventBestEffort({
    actorType: "super_admin", actorId: actor.uid, actorLabel: actor.email, action: "vendor_codes.test", targetType: "platform", outcome: sent.ok ? "success" : "failed",
  })
  return sent.ok ? { ok: true, local: sent.local === true } : sent
}
