/**
 * WhatsApp totals by product. There is nothing here about an individual business: each row adds up every business that shares a
 * product, tenant kind, connection state and setup type. No database, safe in the browser.
 */
export const CONNECTION_STATES = ["Connected", "Configured · unverified", "Disconnected", "Error", "Not connected", "Inactive"] as const
export type ConnectionState = (typeof CONNECTION_STATES)[number]

export type TenantKind = "live" | "test" | "demo" | "migration"
export const TENANT_KIND_LABEL: Record<TenantKind, string> = { live: "Live", test: "Test", demo: "Demo", migration: "Migration fixture" }

export const COUNTS = [
  "businesses", "active", "setupNew", "conversations", "conversationsToday", "activeAutomations", "campaigns", "sentToday", "failedToday",
  "incoming7d", "sent7d", "delivered7d", "read7d", "failed7d", "pending7d", "unknown7d", "webhooks24h", "webhooks7d", "webhookFailed7d", "webhookPending7d", "webhookSkipped7d",
] as const
export type CountKey = (typeof COUNTS)[number]

export type TotalRow = Record<CountKey, number> & {
  product: string
  kind: TenantKind
  connection: ConnectionState
  lastWebhookAt: string | null
  lastActivity: string | null
  lastSetupUpdate: string | null
}
export type TeamDay = { date: string; incoming: number; outgoing: number }
export type TeamEvent = { product: string; event: string; times: number; at: string }

const latest = (values: (string | null)[]) => values.filter(Boolean).sort().at(-1) ?? null

export function sumRows(rows: TotalRow[]) {
  const totals = Object.fromEntries(COUNTS.map((k) => [k, rows.reduce((n, r) => n + r[k], 0)])) as Record<CountKey, number>
  return {
    ...totals,
    connected: rows.filter((r) => r.connection === "Connected").reduce((n, r) => n + r.businesses, 0),
    lastWebhookAt: latest(rows.map((r) => r.lastWebhookAt)),
    lastActivity: latest(rows.map((r) => r.lastActivity)),
    lastSetupUpdate: latest(rows.map((r) => r.lastSetupUpdate)),
  }
}

export const countState = (rows: TotalRow[], state: ConnectionState) => rows.filter((r) => r.connection === state).reduce((n, r) => n + r.businesses, 0)

const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`

/** What needs a look for one product, as counts in plain words. Empty when nothing is wrong. */
export function attentionReasons(rows: TotalRow[]): string[] {
  const t = sumRows(rows)
  const disconnected = countState(rows, "Disconnected")
  const errors = countState(rows, "Error")
  const unfinished = countState(rows, "Configured · unverified") + countState(rows, "Not connected")
  return [
    ...(disconnected ? [`${disconnected} WhatsApp disconnected`] : []),
    ...(errors ? [many(errors, "WhatsApp error", "WhatsApp errors")] : []),
    ...(unfinished ? [`${unfinished} setup not finished`] : []),
    ...(t.failedToday ? [many(t.failedToday, "failed message today", "failed messages today")] : []),
    ...(t.webhookFailed7d ? [many(t.webhookFailed7d, "delivery problem this week", "delivery problems this week")] : []),
    ...(t.webhookSkipped7d ? [many(t.webhookSkipped7d, "update saved but not handled this week", "updates saved but not handled this week")] : []),
  ]
}
