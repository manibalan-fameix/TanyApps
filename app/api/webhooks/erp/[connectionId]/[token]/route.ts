import { NextResponse } from "next/server"

import { rateLimit } from "@/lib/core/rate-limit"
import { connectionForWebhook, requestSync } from "@/lib/erp/store"

export const dynamic = "force-dynamic"

/**
 * An ERP saying "something changed" (Zoho workflow rule, ERPNext Webhook, Odoo automation, a sheet's script). The secret in
 * the link proves which connection it is; the body is ignored, so nothing an ERP sends is trusted or stored. The connection
 * is marked for the next sync run, which reads the ERP itself.
 */
async function handle(_req: Request, { params }: { params: Promise<{ connectionId: string; token: string }> }) {
  const { connectionId, token } = await params
  const found = await connectionForWebhook(connectionId, token).catch(() => null)
  if (!found) return NextResponse.json({ ok: false }, { status: 404 })
  // A burst of item updates becomes one sync.
  if (await rateLimit(`erp-webhook:${found.id}`, 30, 60_000)) await requestSync(found.dealerId, found.id)
  return NextResponse.json({ ok: true })
}

export const POST = handle
export const GET = handle
