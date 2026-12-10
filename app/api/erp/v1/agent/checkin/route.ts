import { z } from "zod"

import { apiCaller, apiJson } from "@/lib/erp/api-auth"
import { recordCheckIn } from "@/lib/erp/devices"
import { checkInAnswer } from "@/lib/erp/store"

export const dynamic = "force-dynamic"

const bodySchema = z.object({ agentVersion: z.string().max(60).optional(), os: z.string().max(200).optional(), detected: z.unknown().optional() })

/**
 * POST /api/erp/v1/agent/checkin — Tany Connect's every-30-seconds call, with the shop computer's key. It reports what it found
 * (Tally running, the company, its ledgers and godowns) and gets back the owner's choices from Tany, whether syncing is paused,
 * and whether the owner pressed Sync now. Works while paused, so the computer knows to wait.
 */
export async function POST(req: Request) {
  const caller = await apiCaller(req, { agentOnly: true, allowPaused: true })
  if ("error" in caller) return caller.error
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return apiJson({ error: "invalid_json" }, 400)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return apiJson({ error: "invalid_body" }, 400)
  const detected = await recordCheckIn(caller.device!, parsed.data)
  return apiJson(await checkInAnswer(caller.row, detected))
}
