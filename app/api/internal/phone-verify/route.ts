import { NextResponse } from "next/server"
import { z } from "zod"

import { messageArrived } from "@/lib/auth/whatsapp-verify"
import { rateLimit } from "@/lib/core/rate-limit"
import { PHONE_VERIFY_AUDIENCE, verifyVendorDeskToken } from "@/lib/vendor-desk/auth"

export const dynamic = "force-dynamic"

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } })

const request = z.object({ from: z.string().max(32), text: z.string().max(2000) })

/**
 * "Verify with WhatsApp" on Tany's own number: the WhatsApp service, which receives that number's messages, passes on any message
 * that looks like a sign-in code (two groups of four letters and digits). Signed like the vendor desk, with its own audience.
 *
 *   POST /api/internal/phone-verify   { from, text }   → { data: { matched: false } | { matched: true, reply } }
 *
 * On `matched` the service sends `reply` to the customer and does nothing else with the message. The number is never logged.
 */
export async function POST(req: Request) {
  const secret = process.env.VENDOR_DESK_SECRET
  if (!secret || secret.length < 32) return json({ error: "not_configured" }, 503)
  const body = await req.text()
  if (body.length > 3_000) return json({ error: "too_large" }, 413)
  if (!verifyVendorDeskToken(secret, req.headers.get("authorization"), body, Date.now(), PHONE_VERIFY_AUDIENCE)) return json({ error: "unauthorized" }, 401)
  const parsed = (() => {
    try {
      return request.safeParse(JSON.parse(body))
    } catch {
      return null
    }
  })()
  if (!parsed?.success) return json({ error: "invalid" }, 400)
  if (!(await rateLimit(`phone-verify:${parsed.data.from}`, 20, 10 * 60_000, { failClosed: true }))) return json({ data: { matched: false } })
  const arrived = await messageArrived({ from: parsed.data.from, text: parsed.data.text, dealerId: null })
  return json({ data: arrived.matched ? { matched: true, reply: arrived.reply } : { matched: false } })
}
