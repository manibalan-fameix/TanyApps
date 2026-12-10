import { createHash, randomBytes } from "node:crypto"

import { and, asc, desc, eq, inArray, isNull, isNotNull, lt, notInArray, or, sql } from "drizzle-orm"

import { decryptJson, encryptJson } from "../crypto"
import { unscopedDb } from "../db/client"
import { scopedDb } from "../db/scoped"
import { dealers, erpApiKeys, erpConnections, erpItemLinks, erpOrderExports, erpSyncRuns, menuItems, type ErpConnectionSettings, type ErpDeviceDetected } from "../db/schema"
import { stockGodownsInEffect } from "./godowns"
import { AGENT_PROVIDERS, agentReader, erpProfile, isAgentProvider, type ErpProvider } from "./profiles"
import type { Credentials } from "./types"

export type ConnectionRow = typeof erpConnections.$inferSelect

/**
 * The plan and billing facts of the shop a connection belongs to, for deciding whether a sync may add products. Reads only that
 * shop's own row, found by the connection the caller already holds; never any other business's data.
 */
export async function connectionShop(row: Pick<ConnectionRow, "dealerId">) {
  const [shop] = await unscopedDb
    .select({
      slug: dealers.slug,
      industry: dealers.industry,
      plan: dealers.plan,
      nextPlan: dealers.nextPlan,
      nextPlanStartsAt: dealers.nextPlanStartsAt,
      trialEndsAt: dealers.trialEndsAt,
      paidThrough: dealers.paidThrough,
      subscriptionStatus: dealers.subscriptionStatus,
      cancelRequestedAt: dealers.cancelRequestedAt,
    })
    .from(dealers)
    .where(eq(dealers.id, row.dealerId))
    .limit(1)
  return shop ?? null
}

/** The only thing that means "not set up": the tables are not in this database yet. Anything else surfaces. */
export const tableMissing = (error: unknown) => ((error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code) === "42P01"

export const sha256 = (value: string) => createHash("sha256").update(value).digest("hex")

/** What the settings screen may see of a connection: never the credentials. */
export type ConnectionView = {
  id: string
  provider: ErpProvider
  accountLabel: string
  status: string
  settings: ErpConnectionSettings
  lastSyncAt: Date | null
  lastSuccessAt: Date | null
  lastError: string | null
  hasWebhook: boolean
  connectedAt: Date
}

const view = (row: ConnectionRow): ConnectionView => ({
  id: row.id,
  provider: row.provider as ErpProvider,
  accountLabel: row.accountLabel,
  status: row.status,
  settings: row.settings,
  lastSyncAt: row.lastSyncAt,
  lastSuccessAt: row.lastSuccessAt,
  lastError: row.lastError,
  hasWebhook: Boolean(row.webhookTokenHash),
  connectedAt: row.connectedAt,
})

/** The shop's connection, or null. `ready: false` when this database has not had the ERP migration yet. */
export async function getErpConnection(dealerId: string): Promise<{ ready: boolean; connection: ConnectionView | null }> {
  try {
    const [row] = await scopedDb(dealerId).erpConnections.select(undefined, { limit: 1 })
    return { ready: true, connection: row ? view(row) : null }
  } catch (error) {
    if (tableMissing(error)) return { ready: false, connection: null }
    throw error
  }
}

export async function getConnectionRow(dealerId: string): Promise<ConnectionRow | null> {
  const [row] = await scopedDb(dealerId).erpConnections.select(undefined, { limit: 1 })
  return row ?? null
}

export const readCredentials = (row: Pick<ConnectionRow, "credentialsEnc" | "dealerId">): Credentials => decryptJson<Credentials>(row.credentialsEnc, row.dealerId)

export async function writeCredentials(dealerId: string, connectionId: string, credentials: Credentials) {
  await scopedDb(dealerId).erpConnections.update({ credentialsEnc: encryptJson(credentials, dealerId), updatedAt: new Date() }, eq(erpConnections.id, connectionId))
}

/**
 * Saves a tested connection. Same software again: the keys are replaced and the item links kept. Different software: the
 * old connection, its links and history go, since its item ids mean nothing to the new one.
 */
export async function saveErpConnection(input: { dealerId: string; provider: ErpProvider; credentials: Credentials; settings: ErpConnectionSettings; accountLabel: string }): Promise<string> {
  const db = scopedDb(input.dealerId)
  const now = new Date()
  const existing = await getConnectionRow(input.dealerId)
  if (existing && existing.provider === input.provider) {
    await db.erpConnections.update(
      { credentialsEnc: encryptJson(input.credentials, input.dealerId), settings: { ...existing.settings, ...input.settings }, accountLabel: input.accountLabel.slice(0, 200), status: "connected", lastError: null, failures: 0, syncRequestedAt: now, updatedAt: now },
      eq(erpConnections.id, existing.id),
    )
    return existing.id
  }
  if (existing) await db.erpConnections.delete(eq(erpConnections.id, existing.id))
  const [row] = await db.erpConnections
    .insert({ provider: input.provider, credentialsEnc: encryptJson(input.credentials, input.dealerId), settings: input.settings, accountLabel: input.accountLabel.slice(0, 200), status: "connected", syncRequestedAt: now, connectedAt: now, updatedAt: now })
    .returning({ id: erpConnections.id })
  return row.id
}

export async function updateErpSettings(dealerId: string, patch: ErpConnectionSettings & { status?: "connected" | "paused" }) {
  const row = await getConnectionRow(dealerId)
  if (!row) return false
  const { status, ...settings } = patch
  await scopedDb(dealerId).erpConnections.update({ settings: { ...row.settings, ...settings }, ...(status ? { status } : {}), updatedAt: new Date() }, eq(erpConnections.id, row.id))
  return true
}

export async function disconnectErp(dealerId: string) {
  await scopedDb(dealerId).erpConnections.delete(isNotNull(erpConnections.id))
}

export async function requestSync(dealerId: string, connectionId?: string) {
  await scopedDb(dealerId).erpConnections.update({ syncRequestedAt: new Date() }, connectionId ? eq(erpConnections.id, connectionId) : isNotNull(erpConnections.id))
}

/** A new secret for the connection's webhook link. Only its hash is kept; the link is shown to the owner once. */
export async function rotateWebhookToken(dealerId: string, connectionId: string): Promise<string> {
  const token = randomBytes(24).toString("base64url")
  await scopedDb(dealerId).erpConnections.update({ webhookTokenHash: sha256(token), updatedAt: new Date() }, eq(erpConnections.id, connectionId))
  return token
}

/** For the webhook route: the connection a link belongs to, if the secret matches. Constant work whatever the outcome. */
export async function connectionForWebhook(connectionId: string, token: string): Promise<{ id: string; dealerId: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(connectionId) || !token) return null
  const [row] = await unscopedDb
    .select({ id: erpConnections.id, dealerId: erpConnections.dealerId, hash: erpConnections.webhookTokenHash })
    .from(erpConnections)
    .where(eq(erpConnections.id, connectionId))
    .limit(1)
  const given = sha256(token)
  return row?.hash && row.hash.length === given.length && timingSafe(row.hash, given) ? { id: row.id, dealerId: row.dealerId } : null
}

function timingSafe(a: string, b: string) {
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Connections the scheduler should sync now: asked for, or not synced for `everyMs`. Paused ones are skipped. */
export async function dueConnections(everyMs: number, limit: number): Promise<ConnectionRow[]> {
  const stale = new Date(Date.now() - everyMs)
  return unscopedDb
    .select()
    .from(erpConnections)
    // Shop computers send their own updates; there is nothing for the scheduler to read.
    .where(and(sql`${erpConnections.status} <> 'paused'`, notInArray(erpConnections.provider, [...AGENT_PROVIDERS]), or(isNotNull(erpConnections.syncRequestedAt), isNull(erpConnections.lastSyncAt), lt(erpConnections.lastSyncAt, stale))))
    .orderBy(sql`${erpConnections.syncRequestedAt} asc nulls last`, asc(erpConnections.lastSyncAt))
    .limit(limit)
}

export type SyncRunView = { id: string; trigger: string; ok: boolean; counts: typeof erpSyncRuns.$inferSelect.counts; message: string; startedAt: Date }

export async function recentSyncRuns(dealerId: string, limit = 50): Promise<SyncRunView[]> {
  const rows = await scopedDb(dealerId).erpSyncRuns.select(undefined, { orderBy: [desc(erpSyncRuns.startedAt)], limit })
  return rows.map((r) => ({ id: r.id, trigger: r.trigger, ok: r.ok, counts: r.counts, message: r.message, startedAt: r.startedAt }))
}

export type LinkView = { id: string; externalCode: string; externalName: string; itemId: string | null; itemName: string | null; matchedBy: string | null; ignored: boolean; lastPrice: number | null; lastStock: number | null }

/** ERP items and what they are linked to, unmatched first. */
export async function itemLinks(dealerId: string, connectionId: string, limit = 2000): Promise<LinkView[]> {
  const db = scopedDb(dealerId)
  const links = await db.erpItemLinks.select(eq(erpItemLinks.connectionId, connectionId), { orderBy: [sql`${erpItemLinks.itemId} is not null`, asc(erpItemLinks.externalName)], limit })
  const ids = [...new Set(links.map((l) => l.itemId).filter((x): x is string => !!x))]
  const names = new Map(ids.length ? (await db.menuItems.select(inArray(menuItems.id, ids))).map((m) => [m.id, m.name]) : [])
  return links.map((link) => ({ id: link.id, externalCode: link.externalCode, externalName: link.externalName, itemId: link.itemId, itemName: link.itemId ? (names.get(link.itemId) ?? null) : null, matchedBy: link.matchedBy, ignored: link.ignored, lastPrice: link.lastPrice, lastStock: link.lastStock }))
}

export async function setItemLink(dealerId: string, linkId: string, change: { itemId: string | null } | { ignored: boolean }) {
  const db = scopedDb(dealerId)
  if ("itemId" in change && change.itemId) {
    const [item] = await db.menuItems.select(eq(menuItems.id, change.itemId), { limit: 1 })
    if (!item) return false
    // One ERP item per product: free the product from any other link first.
    await db.erpItemLinks.update({ itemId: null, matchedBy: null }, eq(erpItemLinks.itemId, change.itemId))
  }
  await db.erpItemLinks.update("itemId" in change ? { itemId: change.itemId, matchedBy: change.itemId ? "owner" : null, ignored: false } : { ignored: change.ignored }, eq(erpItemLinks.id, linkId))
  await requestSync(dealerId)
  return true
}

export type OrderExportView = { orderId: string; status: string; externalNumber: string | null; lastError: string | null; attempts: number; updatedAt: Date }

export async function orderExports(dealerId: string, limit = 50): Promise<OrderExportView[]> {
  const rows = await scopedDb(dealerId).erpOrderExports.select(undefined, { orderBy: [desc(erpOrderExports.updatedAt)], limit })
  return rows.map((r) => ({ orderId: r.orderId, status: r.status, externalNumber: r.externalNumber, lastError: r.lastError, attempts: r.attempts, updatedAt: r.updatedAt }))
}

/** Sends a failed order again on the next run. */
export async function retryOrderExport(dealerId: string, orderId: string) {
  await scopedDb(dealerId).erpOrderExports.update({ status: "pending", attempts: 0, lastError: null, updatedAt: new Date() }, and(eq(erpOrderExports.orderId, orderId), eq(erpOrderExports.status, "failed"))!)
  await requestSync(dealerId)
}

// ── Tany API keys ─────────────────────────────────────────────────────────────

export const API_KEY_PREFIX = "tany_sk_"

export type ApiKeyView = { id: string; name: string; prefix: string; lastUsedAt: Date | null; createdAt: Date }

export async function listApiKeys(dealerId: string): Promise<ApiKeyView[]> {
  const rows = await scopedDb(dealerId).erpApiKeys.select(isNull(erpApiKeys.revokedAt), { orderBy: [desc(erpApiKeys.createdAt)] })
  return rows.map((r) => ({ id: r.id, name: r.name, prefix: r.prefix, lastUsedAt: r.lastUsedAt, createdAt: r.createdAt }))
}

/** Makes a key and returns it once. Only its hash is stored. */
export async function createApiKey(dealerId: string, name: string): Promise<string> {
  const key = `${API_KEY_PREFIX}${randomBytes(24).toString("base64url")}`
  await scopedDb(dealerId).erpApiKeys.insert({ name: name.slice(0, 60), prefix: key.slice(0, API_KEY_PREFIX.length + 6), keyHash: sha256(key) })
  return key
}

export async function revokeApiKey(dealerId: string, id: string) {
  await scopedDb(dealerId).erpApiKeys.update({ revokedAt: new Date() }, eq(erpApiKeys.id, id))
}

/** The shop a Bearer key belongs to, or null. Marks the key used (at most once a minute). */
export async function dealerForApiKey(key: string): Promise<{ dealerId: string; keyId: string } | null> {
  if (!key.startsWith(API_KEY_PREFIX) || key.length > 100) return null
  const [row] = await unscopedDb
    .select({ id: erpApiKeys.id, dealerId: erpApiKeys.dealerId, lastUsedAt: erpApiKeys.lastUsedAt })
    .from(erpApiKeys)
    .where(and(eq(erpApiKeys.keyHash, sha256(key)), isNull(erpApiKeys.revokedAt)))
    .limit(1)
  if (!row) return null
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 60_000) await unscopedDb.update(erpApiKeys).set({ lastUsedAt: new Date() }).where(eq(erpApiKeys.id, row.id))
  return { dealerId: row.dealerId, keyId: row.id }
}


// ── Shop computers (Tany Connect) ─────────────────────────────────────────────

/**
 * What a shop computer is told at each check-in: the owner's choices, whether syncing is paused, and whether the owner pressed
 * Sync now (answered once, then cleared). Also names the connection after the Tally company the computer reads.
 */
export async function checkInAnswer(row: ConnectionRow, detected: ErpDeviceDetected) {
  const db = scopedDb(row.dealerId)
  const company = row.settings.desktop?.company || detected.company || ""
  const label = [detected.software || erpProfile(row.provider)?.label || "TallyPrime", company].filter(Boolean).join(" · ").slice(0, 200)
  const syncNow = !!row.syncRequestedAt
  if (syncNow || label !== row.accountLabel) await db.erpConnections.update({ accountLabel: label, ...(syncNow ? { syncRequestedAt: null } : {}), updatedAt: new Date() }, eq(erpConnections.id, row.id))
  const s = row.settings
  const reader = isAgentProvider(row.provider) ? agentReader(row.provider) : "tally"
  return {
    paused: row.status === "paused",
    syncNow,
    /** Seconds between check-ins and between reads of the ERP. */
    pollSeconds: 30,
    settings: {
      /** Which software the owner chose, and how to read it: Tally's connection, or the newest file in an export folder. */
      software: row.provider,
      reader,
      /** Export-folder software: the folder to watch; null means Tany Connect's own folder in Documents. */
      exportFolder: s.desktop?.exportFolder || null,
      pullItems: s.pullItems !== false,
      // Orders are only booked where Tany Connect can write them (Tally).
      pushOrders: reader === "tally" && s.pushOrders !== false,
      safetyStock: s.safetyStock ?? 0,
      company: s.desktop?.company ?? null,
      partyLedger: s.desktop?.partyLedger ?? null,
      salesLedger: s.desktop?.salesLedger ?? null,
      godown: s.desktop?.godown ?? null,
      /** Godowns whose stock is added together for online stock; empty means every godown's total. */
      stockGodowns: stockGodownsInEffect(s.desktop),
      voucherType: s.desktop?.voucherType || "Sales",
      numberPrefix: s.desktop?.numberPrefix ?? "TNY-",
      gstType: s.desktop?.gstType ?? "intra",
      cgstLedger: s.desktop?.cgstLedger || null,
      sgstLedger: s.desktop?.sgstLedger || null,
      igstLedger: s.desktop?.igstLedger || null,
      deliveryLedger: s.desktop?.deliveryLedger || null,
      discountLedger: s.desktop?.discountLedger || null,
      tipLedger: s.desktop?.tipLedger || null,
    },
  }
}
