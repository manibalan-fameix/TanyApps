/** What every WhatsApp screen of the backend needs to know first. The business comes from the signed-in session. */
import { effectivePlanKey } from "../billing/state"
import { scopedDb } from "../db/scoped"
import { getPlan } from "../plans"
import { canUseWhatsApp, whatsappSendingEnabled } from "./config"
import { messageKind } from "./updates"

type Dealer = { id: string; industry: string; businessType: string | null; plan: string; slug: string; nextPlan: string | null; nextPlanStartsAt: Date | null }

export async function whatsappPageState(dealer: Dealer) {
  const available = canUseWhatsApp(dealer.id)
  const kind = messageKind(dealer.industry, dealer.businessType)
  if (!available) return { available, kind, account: null, connected: false, inPlan: false, sendingOn: false } as const
  const db = scopedDb(dealer.id)
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  return {
    available,
    kind,
    account: account ?? null,
    connected: account !== undefined && account.status !== "disconnected",
    inPlan: getPlan(effectivePlanKey(dealer)).whatsappUpdates,
    sendingOn: whatsappSendingEnabled(),
  } as const
}
