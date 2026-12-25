import { razorpayOAuthConfig } from "../payments/razorpay-oauth"
import { renewRazorpayConnections } from "../../tenant/payment-gateway"
import { scopedDb } from "../../db/scoped"
import { CHAT_DAYS, purgeOldChats } from "../../whatsapp/chats"
import { dealersWithOldChats } from "../../whatsapp/lookup"
import type { Job } from "../scheduler"

/**
 * 08:00 IST. Renews "Connect with Razorpay" access well before it runs out, and deletes WhatsApp chats older than 90 days. Safe to
 * repeat: renewed connections are not due again, and deleted chats are gone.
 */
export const dailyJob: Job = {
  name: "daily",
  async run() {
    const done: string[] = []
    if (razorpayOAuthConfig()) {
      const r = await renewRazorpayConnections()
      done.push(`${r.renewed} Razorpay connection(s) renewed, ${r.failed} failed`)
    }
    const now = new Date()
    const old = await dealersWithOldChats(new Date(now.getTime() - CHAT_DAYS * 24 * 60 * 60_000))
    for (const dealerId of old) await purgeOldChats(scopedDb(dealerId), now)
    if (old.length) done.push(`old WhatsApp chats deleted for ${old.length} business(es)`)
    return done.join("; ") || "nothing to do yet"
  },
}
