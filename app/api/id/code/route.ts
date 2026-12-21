import { NextResponse } from "next/server"
import { z } from "zod"

import { checkOtp, sendCustomerOtp } from "@/lib/auth/whatsapp-otp"
import { clientIp } from "@/lib/core/guards"
import { LOGIN_INDUSTRIES, resolveLoginHost } from "@/lib/core/login/host"
import { sameOrigin } from "@/lib/core/login/origin"
import { rateLimit } from "@/lib/core/rate-limit"
import { deliverCustomerCode } from "@/lib/whatsapp/customer-codes"

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("send"), host: z.string().min(3).max(253), phone: z.string().max(20) }),
  z.object({ action: z.literal("check"), host: z.string().min(3).max(253), challenge: z.string().min(20).max(2000), code: z.string().max(10) }),
])

/**
 * Central login, WhatsApp codes: on a shop that sends its customers' codes from its own WhatsApp number (Growth and up), the login
 * page asks for the code here instead of by SMS. "check" turns the typed code into a proof, which /api/id/ticket accepts only for
 * this same shop. `off` in an answer tells the page to offer an SMS code instead.
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return json({ ok: false, error: "origin" }, 403)
  const ip = clientIp(req.headers)
  if (!(await rateLimit(`id-code:ip:${ip}`, 60, 10 * 60_000, { failClosed: true }))) return json({ ok: false, error: "Too many tries. Please wait a few minutes." }, 429)
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return json({ ok: false, error: "Something went wrong. Please try again." }, 400)
  const target = await resolveLoginHost(parsed.data.host, LOGIN_INDUSTRIES)
  if (!target) return json({ ok: false, error: "This shop was not found." }, 404)

  if (parsed.data.action === "send") {
    const sent = await sendCustomerOtp(parsed.data.phone, target.dealerId, ip, (phone, code) => deliverCustomerCode(target.dealerId, phone, code))
    return sent.ok ? json({ ok: true, challenge: sent.challenge }) : json({ ok: false, error: sent.error, off: sent.off === true })
  }
  const checked = await checkOtp(parsed.data.challenge, parsed.data.code)
  return checked.ok ? json({ ok: true, proof: checked.proof }) : json({ ok: false, error: checked.error })
}
