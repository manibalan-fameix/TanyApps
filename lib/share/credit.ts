import { eq } from "drizzle-orm"

import { campaignOrders, campaigns } from "../db/schema"
import { scopedDb } from "../db/scoped"
import { CAMPAIGN_CODE_RE, readSource } from "./campaign"

/** Credits a placed order to the campaign the guest came from. Never throws: crediting must not affect an order. */
export async function creditCampaign(dealerId: string, orderCode: string, from: { code: string; source: string } | undefined): Promise<void> {
  if (!from || !CAMPAIGN_CODE_RE.test(from.code)) return
  try {
    const db = scopedDb(dealerId)
    const [campaign] = await db.campaigns.select(eq(campaigns.code, from.code), { limit: 1 })
    if (campaign) await db.campaignOrders.insert({ campaignId: campaign.id, orderCode, source: readSource(from.source) }).onConflictDoNothing({ target: campaignOrders.orderCode })
  } catch {
    console.error("campaign credit failed")
  }
}
