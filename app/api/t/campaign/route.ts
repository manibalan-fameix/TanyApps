import { eq, sql } from "drizzle-orm"
import { NextResponse } from "next/server"
import { z } from "zod"

import { classifySource, isBot } from "@/lib/analytics/events"
import { clientIp } from "@/lib/core/guards"
import { rateLimit } from "@/lib/core/rate-limit"
import { campaigns, campaignVisits } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { CAMPAIGN_CODE_RE } from "@/lib/share/campaign"
import { getDealerBySlug } from "@/lib/tenant/dealer"
import { TENANT_HEADER } from "@/lib/tenant/host"

const body = z.object({
  code: z.string().regex(CAMPAIGN_CODE_RE),
  utmSource: z.string().trim().max(60).optional(),
  referrer: z.string().trim().max(500).optional(),
})

const done = () => new NextResponse(null, { status: 204 })

// Called from the visitor's browser once a campaign page has loaded, so crawlers and link previews never count.
export async function POST(req: Request) {
  const slug = req.headers.get(TENANT_HEADER)
  const ua = req.headers.get("user-agent")
  if (!slug || isBot(ua)) return done()
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return done()
  if (!(await rateLimit(`campaign-visit:${clientIp(req.headers)}:${slug}`, 30, 60_000))) return done()
  const dealer = await getDealerBySlug(slug)
  if (!dealer || dealer.suspended) return done()

  // The code is looked up inside this business only.
  const db = scopedDb(dealer.id)
  const [campaign] = await db.campaigns.select(eq(campaigns.code, parsed.data.code), { limit: 1 })
  if (!campaign) return done()
  await db.campaignVisits
    .insert({ campaignId: campaign.id, source: classifySource(parsed.data.utmSource, parsed.data.referrer), visits: 1 })
    .onConflictDoUpdate({ target: [campaignVisits.campaignId, campaignVisits.source], set: { visits: sql`${campaignVisits.visits} + 1` } })
  return done()
}
