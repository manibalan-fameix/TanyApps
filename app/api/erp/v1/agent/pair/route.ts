import { headers } from "next/headers"
import { z } from "zod"

import { clientIp } from "@/lib/core/client-ip"
import { rateLimit } from "@/lib/core/rate-limit"
import { adminUrl } from "@/lib/env"
import { apiJson } from "@/lib/erp/api-auth"
import { startPairing } from "@/lib/erp/devices"
import { tableMissing } from "@/lib/erp/store"

export const dynamic = "force-dynamic"

const bodySchema = z.object({ deviceName: z.string().max(200), os: z.string().max(200).optional(), agentVersion: z.string().max(60).optional() })

/**
 * POST /api/erp/v1/agent/pair — Tany Connect asks to join a shop. Answers a secret to poll with, the short code the owner
 * checks, and the page to open in the browser. Belongs to no shop until the owner approves it; holds nothing of any shop.
 */
export async function POST(req: Request) {
  const ip = clientIp(await headers())
  if (!(await rateLimit(`erp-pair:${ip}`, 10, 10 * 60_000))) return apiJson({ error: "rate_limited", message: "Too many tries. Wait a few minutes." }, 429)
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return apiJson({ error: "invalid_json" }, 400)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return apiJson({ error: "invalid_body" }, 400)
  try {
    const started = await startPairing(parsed.data, ip)
    return apiJson({ ...started, verificationUrl: adminUrl(`/settings/erp/pair?code=${started.userCode}`) })
  } catch (error) {
    if (tableMissing(error)) return apiJson({ error: "not_available" }, 503)
    throw error
  }
}
