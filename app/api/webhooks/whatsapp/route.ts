import { NextResponse } from "next/server"

import { safeErrorMessage } from "@/lib/core/safe-error"
import { secretsMatch } from "@/lib/core/secure-compare"
import { webhookAppSecret, webhookVerifyToken } from "@/lib/whatsapp/config"
import { verifyMetaSignature } from "@/lib/whatsapp/signature"
import { handleWhatsAppEvents } from "@/lib/whatsapp/webhook"

export const dynamic = "force-dynamic"

const MAX_BODY = 1_000_000
const json = (data: object, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

/** Meta checks the address once, when the webhook is set up. Callback URL: https://app.<ROOT_DOMAIN>/api/webhooks/whatsapp */
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams
  const expected = webhookVerifyToken()
  if (!expected || query.get("hub.mode") !== "subscribe" || !(await secretsMatch(query.get("hub.verify_token"), expected))) return json({ ok: false }, 403)
  return new NextResponse((query.get("hub.challenge") ?? "").slice(0, 200), { status: 200, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } })
}

export async function POST(req: Request) {
  const secret = webhookAppSecret()
  if (!secret) return json({ error: "not_configured" }, 503)
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY) return json({ error: "too_large" }, 413)
  const raw = await req.text()
  if (raw.length > MAX_BODY) return json({ error: "too_large" }, 413)
  if (!(await verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), secret))) return json({ error: "bad_signature" }, 401)
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    return json({ error: "bad_body" }, 400)
  }
  try {
    const { retry } = await handleWhatsAppEvents(payload)
    // A non-2xx answer makes Meta deliver the events again.
    return retry ? json({ error: "try_again" }, 503) : json({ ok: true })
  } catch (error) {
    console.error(`whatsapp webhook failed: ${safeErrorMessage(error)}`)
    return json({ error: "failed" }, 500)
  }
}
