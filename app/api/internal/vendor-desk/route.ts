import { NextResponse } from "next/server"
import { z } from "zod"

import { rateLimit } from "@/lib/core/rate-limit"
import { BILLING_CYCLES, SELLABLE_PLAN_KEYS } from "@/lib/plans"
import { e164FromWhatsApp } from "@/lib/tenant/vendor-by-phone"
import { vendorDeskAccount } from "@/lib/vendor-desk/account"
import { verifyVendorDeskToken } from "@/lib/vendor-desk/auth"
import { vendorPayLink } from "@/lib/vendor-desk/pay"

export const dynamic = "force-dynamic"

const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } })

const request = z.discriminatedUnion("action", [
  z.object({ action: z.literal("account"), phone: z.string().max(32) }),
  z.object({ action: z.literal("pay"), phone: z.string().max(32), dealerId: z.string().uuid(), plan: z.enum(SELLABLE_PLAN_KEYS), cycle: z.enum(BILLING_CYCLES) }),
])

/**
 * The vendor desk: Tany's own WhatsApp number asks here who wrote to it and what to answer. Called only by the WhatsApp
 * service, with a signed token (lib/vendor-desk/auth.ts): without a valid token it answers nothing. The number arrives in
 * the body, never in the URL, and is never logged.
 *
 *   POST /api/internal/vendor-desk   { action: "account", phone }                       → VendorDeskAccount
 *   POST /api/internal/vendor-desk   { action: "pay", phone, dealerId, plan, cycle }    → VendorPayLink
 */
export async function POST(req: Request) {
  // Its own key, not MESSAGING_SERVICE_SECRET: that one also signs Super Admin sessions on the WhatsApp service.
  const secret = process.env.VENDOR_DESK_SECRET
  if (!secret || secret.length < 32) return json({ error: "not_configured" }, 503)
  const body = await req.text()
  if (body.length > 2_000) return json({ error: "too_large" }, 413)
  if (!verifyVendorDeskToken(secret, req.headers.get("authorization"), body)) return json({ error: "unauthorized" }, 401)

  let parsed: z.infer<typeof request>
  try {
    const result = request.safeParse(JSON.parse(body))
    if (!result.success) return json({ error: "invalid" }, 400)
    parsed = result.data
  } catch {
    return json({ error: "invalid" }, 400)
  }
  const phone = e164FromWhatsApp(parsed.phone)
  if (!phone) return json({ data: { known: false } })
  // One sender cannot make the desk read the database in a loop.
  if (!(await rateLimit(`vendor-desk:${phone}`, 60, 10 * 60_000))) return json({ error: "limited" }, 429)

  try {
    if (parsed.action === "account") return json({ data: await vendorDeskAccount(phone) })
    return json({ data: await vendorPayLink(phone, parsed.dealerId, parsed.plan, parsed.cycle) })
  } catch (error) {
    console.error(`vendor desk ${parsed.action} failed: ${error instanceof Error ? error.message : "unknown"}`)
    return json({ error: "unavailable" }, 503)
  }
}
