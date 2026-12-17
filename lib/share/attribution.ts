// Browser only. Remembers, on the business's own site, which campaign link a guest arrived from, so an order can be credited to it.
import { CAMPAIGN_CODE_RE } from "./campaign"

const KEY = "campaign"
/** A campaign is credited for orders placed within this long of opening its link. */
export const ATTRIBUTION_DAYS = 7

export type Attribution = { code: string; source: string }

export function rememberCampaign(value: Attribution, now = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...value, at: now }))
  } catch {
    // storage blocked: the visit still counts, an order just is not credited
  }
}

export function recallCampaign(now = Date.now()): Attribution | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as (Attribution & { at: number }) | null
    if (!v || !CAMPAIGN_CODE_RE.test(v.code) || now - v.at > ATTRIBUTION_DAYS * 86_400_000) return null
    return { code: v.code, source: String(v.source) }
  } catch {
    return null
  }
}
