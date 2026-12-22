import { NextResponse } from "next/server"
import { z } from "zod"

import { collectVerification, messageFor, showCode, startVerification, whatsappLink } from "@/lib/auth/whatsapp-verify"
import { clientIp } from "@/lib/core/guards"
import { LOGIN_INDUSTRIES, resolveLoginHost } from "@/lib/core/login/host"
import { sameOrigin } from "@/lib/core/login/origin"
import { rateLimit } from "@/lib/core/rate-limit"
import { getDealerBySlug } from "@/lib/tenant/dealer"
import { verifyNumber } from "@/lib/whatsapp/customer-codes"

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), host: z.string().min(3).max(253) }),
  z.object({ action: z.literal("check"), host: z.string().min(3).max(253), challenge: z.string().min(20).max(2000) }),
])

/**
 * Central login, "Verify with WhatsApp" (lib/auth/whatsapp-verify.ts). `start` gives the page a code and a WhatsApp link with the
 * message typed in; `check` (every few seconds) answers pending, expired, or a proof that /api/id/ticket accepts for this shop only.
 * Costs nothing: the customer sends the message.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "origin" }, 403)
  const ip = clientIp(req.headers)
  const closed = { failClosed: true }
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json({ ok: false, error: "Something went wrong. Please try again." }, 400)
  const target = await resolveLoginHost(parsed.data.host, LOGIN_INDUSTRIES)
  if (!target) return json({ ok: false, error: "This shop was not found." }, 404)

  if (parsed.data.action === "check") {
    // The page asks every 2 seconds for up to 5 minutes.
    if (!(await rateLimit(`id-verify-check:ip:${ip}`, 400, 10 * 60_000, closed))) return json({ ok: false, error: "Too many tries. Please wait a few minutes." }, 429)
    const result = await collectVerification(parsed.data.challenge, target.dealerId)
    return json(result.state === "verified" ? { ok: true, state: "verified", proof: result.proof } : { ok: true, state: result.state })
  }

  if (!(await rateLimit(`id-verify-start:ip:${ip}`, 20, 10 * 60_000, closed))) return json({ ok: false, error: "Too many tries. Please wait a few minutes." }, 429)
  if (!(await rateLimit(`id-verify-start:shop:${target.dealerId}`, 600, 60 * 60_000, closed))) return json({ ok: false, off: true, error: "Please use a code instead." }, 429)
  const [to, dealer] = await Promise.all([verifyNumber(target.dealerId), getDealerBySlug(target.slug)])
  if (!to || !dealer) return json({ ok: false, off: true, error: "WhatsApp verification is not available for this shop. Please use a code instead." })
  const started = await startVerification(target.dealerId, to.via)
  const text = messageFor(dealer.displayName, started.code)
  return json({
    ok: true,
    challenge: started.challenge,
    code: showCode(started.code),
    // Shown as people write it: +91 80726 56887.
    number: /^91\d{10}$/.test(to.number) ? `+91 ${to.number.slice(2, 7)} ${to.number.slice(7)}` : `+${to.number}`,
    sender: to.via === "shop" ? dealer.displayName : "Tany",
    link: whatsappLink(to.number, text),
    expiresAt: started.expiresAt.toISOString(),
  })
}
