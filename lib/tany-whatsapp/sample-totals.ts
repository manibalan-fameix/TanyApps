/** Made-up totals, shown only by a development server with no WhatsApp database set. The screens label them as sample data. */
import { COUNTS, type ConnectionState, type TeamDay, type TeamEvent, type TenantKind, type TotalRow } from "./totals"

export function sampleTotals(now = Date.now()) {
  const ago = (hours: number) => new Date(now - hours * 3_600_000).toISOString()
  const row = (product: string, connection: ConnectionState, values: Partial<TotalRow>, kind: TenantKind = "live"): TotalRow => ({
    ...(Object.fromEntries(COUNTS.map((k) => [k, 0])) as Record<(typeof COUNTS)[number], number>),
    businesses: 1, active: 1, product, kind, connection, lastWebhookAt: null, lastActivity: null, lastSetupUpdate: null, ...values,
  })
  const rows: TotalRow[] = [
    row("motos", "Connected", { conversations: 42, conversationsToday: 6, activeAutomations: 2, campaigns: 1, sentToday: 9, incoming7d: 38, sent7d: 11, delivered7d: 14, read7d: 21, failed7d: 1, webhooks24h: 24, webhooks7d: 131, lastWebhookAt: ago(1), lastActivity: ago(1) }),
    row("eats", "Disconnected", { conversations: 77, conversationsToday: 0, activeAutomations: 1, failedToday: 2, incoming7d: 22, sent7d: 5, delivered7d: 9, read7d: 12, failed7d: 4, unknown7d: 1, webhooks7d: 48, webhookFailed7d: 3, lastWebhookAt: ago(30), lastActivity: ago(30) }),
    row("retail", "Configured · unverified", { conversations: 8, conversationsToday: 2, sentToday: 3, incoming7d: 10, sent7d: 6, delivered7d: 3, read7d: 2, pending7d: 1, webhooks24h: 5, webhooks7d: 19, webhookPending7d: 1, webhookSkipped7d: 2, setupNew: 1, lastWebhookAt: ago(3), lastActivity: ago(3), lastSetupUpdate: ago(5) }),
    row("eats", "Not connected", { active: 1 }, "test"),
    row("retail", "Connected", { conversations: 3 }, "demo"),
  ]
  const day = (back: number) => new Date(now + 330 * 60_000 - back * 86_400_000).toISOString().slice(0, 10)
  const days: TeamDay[] = [[6, 7, 5], [5, 11, 9], [4, 9, 12], [3, 14, 13], [2, 8, 10], [1, 12, 14], [0, 9, 12]].map(([back, incoming, outgoing]) => ({ date: day(back), incoming, outgoing }))
  const activity: TeamEvent[] = [
    { product: "motos", event: "Automation run started", times: 14, at: ago(1) },
    { product: "retail", event: "WhatsApp setup updated", times: 1, at: ago(5) },
    { product: "eats", event: "Campaign updated", times: 2, at: ago(28) },
    { product: "motos", event: "Approved template updated", times: 1, at: ago(50) },
  ]
  return { rows, days, activity }
}
