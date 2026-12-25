import { z } from "zod"

import { SAMPLE_RATE, speak } from "@/lib/assistant/speech"
import { getDealerContext } from "@/lib/auth/context"
import { rateLimit } from "@/lib/core/rate-limit"
import { meterUsage } from "@/lib/core/usage"
import { isOrderIndustry } from "@/lib/verticals"

export const dynamic = "force-dynamic"

const schema = z.object({ text: z.string().trim().min(1).max(1200), lang: z.enum(["en", "ta", "hi"]).default("en") })

/** Reads one assistant answer aloud for a signed-in Pro shop. The page swaps customer codes for "this customer" before sending. */
export async function POST(req: Request) {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok" || !ctx.dealerInDb || !isOrderIndustry(ctx.dealer.industry) || !ctx.plan.assistant) return new Response(null, { status: 403 })
  const key = process.env.VISION_API_KEY
  if (!key) return new Response(null, { status: 503 })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 400 })
  if (!(await rateLimit(`assistant-speak:${ctx.dealer.id}`, 60, 10 * 60_000))) return new Response(null, { status: 429 })
  if (!(await meterUsage({ dealerId: ctx.dealer.id, feature: "assistant_speech_request", product: ctx.dealer.industry })).allowed) return new Response(null, { status: 429 })
  try {
    const audio = await speak(parsed.data.text, parsed.data.lang, key)
    return new Response(audio, { headers: { "content-type": "audio/pcm", "x-sample-rate": String(SAMPLE_RATE), "cache-control": "no-store" } })
  } catch {
    return new Response(null, { status: 502 })
  }
}
