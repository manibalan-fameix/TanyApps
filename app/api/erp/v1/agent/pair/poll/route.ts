import { headers } from "next/headers"
import { z } from "zod"

import { clientIp } from "@/lib/core/client-ip"
import { rateLimit } from "@/lib/core/rate-limit"
import { apiJson } from "@/lib/erp/api-auth"
import { pollPairing } from "@/lib/erp/devices"
import { tableMissing } from "@/lib/erp/store"

export const dynamic = "force-dynamic"

const bodySchema = z.object({ deviceCode: z.string().max(200) })

/**
 * POST /api/erp/v1/agent/pair/poll — Tany Connect asks whether the owner approved it. Answers pending, denied or expired, or
 * once only, approved with the computer's own key. Only the holder of the long secret from /pair can collect it.
 */
export async function POST(req: Request) {
  const ip = clientIp(await headers())
  if (!(await rateLimit(`erp-pair-poll:${ip}`, 60, 60_000))) return apiJson({ status: "slow_down" }, 429)
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return apiJson({ error: "invalid_json" }, 400)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return apiJson({ error: "invalid_body" }, 400)
  try {
    return apiJson(await pollPairing(parsed.data.deviceCode))
  } catch (error) {
    if (tableMissing(error)) return apiJson({ error: "not_available" }, 503)
    throw error
  }
}
