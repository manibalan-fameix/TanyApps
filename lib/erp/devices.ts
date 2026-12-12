import { randomBytes, randomInt } from "node:crypto"

import { and, desc, eq, gt, inArray, isNull, lt, ne } from "drizzle-orm"

import { blindIndex } from "../crypto/blind-index"
import { unscopedDb } from "../db/client"
import { scopedDb } from "../db/scoped"
import { dealers, erpDevicePairings, erpDevices, type ErpDeviceDetected } from "../db/schema"
import { shareUrl } from "../env"
import { ERP_PROFILES, agentReader, type AgentProvider } from "./profiles"
import { saveErpConnection, getConnectionRow, sha256 } from "./store"

/**
 * Tany Connect pairing, the way a TV app signs in: the shop computer asks for a code and opens Tany in the browser, the owner
 * approves it there, and the computer collects its own key by polling with a long secret only it holds. The owner never sees
 * or types a key. Codes live 15 minutes; each computer's key is stored only as a SHA-256 and is stopped by removing it.
 */

export const DEVICE_TOKEN_PREFIX = "tany_dev_"
const DEVICE_CODE_PREFIX = "tany_pair_"
const PAIRING_MINUTES = 15
/** A computer that checked in within this long is shown as online. It checks in every 30 seconds. */
export const ONLINE_WITHIN_MS = 2 * 60_000

// No 0/O, 1/I/L, 5/S or 8/B: read off one screen and typed on another.
const CODE_ALPHABET = "ACDEFGHJKMNPQRTUVWXY234679"

export function newUserCode(): string {
  let code = ""
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
  return `${code.slice(0, 4)}-${code.slice(4)}`
}

/** What the owner typed, as stored: upper case with the dash put back. Null when it cannot be a code. */
export function normalizeUserCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "")
  if (raw.length !== 8 || [...raw].some((c) => !CODE_ALPHABET.includes(c))) return null
  return `${raw.slice(0, 4)}-${raw.slice(4)}`
}

const ipHash = (ip: string) => (ip && ip !== "unknown" ? blindIndex("device_ip", ip) : null)

const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "")

export type PairingStart = { deviceCode: string; userCode: string; expiresIn: number; interval: number }

/** A computer asks to be connected. Returns the secret it polls with and the code the owner sees. */
export async function startPairing(input: { deviceName: string; os?: string; agentVersion?: string }, ip: string): Promise<PairingStart> {
  const deviceCode = `${DEVICE_CODE_PREFIX}${randomBytes(32).toString("base64url")}`
  const expiresAt = new Date(Date.now() + PAIRING_MINUTES * 60_000)
  // Tidy expired requests as new ones arrive; there is no other sweep for this small table.
  await unscopedDb.delete(erpDevicePairings).where(lt(erpDevicePairings.expiresAt, new Date(Date.now() - 60 * 60_000)))
  for (let attempt = 0; ; attempt++) {
    const userCode = newUserCode()
    try {
      await unscopedDb.insert(erpDevicePairings).values({
        userCode,
        deviceCodeHash: sha256(deviceCode),
        deviceName: clean(input.deviceName, 80) || "Shop computer",
        os: clean(input.os, 80),
        agentVersion: clean(input.agentVersion, 40),
        ipHash: ipHash(ip),
        expiresAt,
      })
      return { deviceCode, userCode, expiresIn: PAIRING_MINUTES * 60, interval: 3 }
    } catch (error) {
      // A clash on the 8-letter code (about one in 200 billion) gets a new code; anything else surfaces.
      if (attempt >= 2 || (error as { cause?: { code?: string } })?.cause?.code !== "23505") throw error
    }
  }
}

/**
 * Waiting for the owner: "pending" until the signed-in owner opens the approval page, then "opened" (their browser is on the
 * computer's network) or "opened_remote" (it is not: the computer shows its code for the owner to type).
 */
const WAITING = ["pending", "opened", "opened_remote"]
const waiting = (status: string) => WAITING.includes(status)

export type PairingView = { userCode: string; deviceName: string; os: string; agentVersion: string; sameNetwork: boolean; status: string; expired: boolean }

async function pairingByCode(userCode: string) {
  const [row] = await unscopedDb.select().from(erpDevicePairings).where(eq(erpDevicePairings.userCode, userCode)).limit(1)
  return row ?? null
}

/** For the approval page: what is asking, and whether the owner's browser is on the same network as the computer. */
export async function viewPairing(code: string, ownerIp: string): Promise<PairingView | null> {
  const userCode = normalizeUserCode(code)
  if (!userCode) return null
  const row = await pairingByCode(userCode)
  if (!row) return null
  const mine = ipHash(ownerIp)
  return {
    userCode: row.userCode,
    deviceName: row.deviceName,
    os: row.os,
    agentVersion: row.agentVersion,
    sameNetwork: !!mine && mine === row.ipHash,
    status: row.status,
    expired: row.expiresAt.getTime() < Date.now(),
  }
}

/**
 * The owner approves a waiting computer for their shop. Makes the shop's connection to the chosen software if it has none (replacing other
 * software, which the page warned about) and the shop's own device row, whose key is not usable until the computer collects
 * it on its next poll.
 */
export async function approvePairing(dealerId: string, userId: string, code: string, software: AgentProvider = "tally"): Promise<{ ok: true; deviceName: string } | { ok: false; error: string }> {
  const userCode = normalizeUserCode(code)
  if (!userCode) return { ok: false, error: "Check the code: it has 8 letters and numbers, like ACDE-2347." }
  const gone = { ok: false as const, error: "This code has expired or was already used. Close Tany Connect and open it again for a new one." }
  const row = await pairingByCode(userCode)
  if (!row || !waiting(row.status) || row.expiresAt.getTime() < Date.now()) return gone

  let connection = await getConnectionRow(dealerId)
  if (!connection || connection.provider !== software) {
    const tally = agentReader(software) === "tally"
    await saveErpConnection({
      dealerId,
      provider: software,
      credentials: {},
      settings: { pullItems: true, pushOrders: tally, createMissing: true, ...(tally ? { desktop: { voucherType: "Sales", numberPrefix: "TNY-" } } : {}) },
      accountLabel: ERP_PROFILES[software].label,
    })
    connection = await getConnectionRow(dealerId)
  }
  if (!connection) return gone
  const db = scopedDb(dealerId)
  // Until claimed, the row's key hash is the hash of the pairing secret. No call accepts that secret as a key (wrong prefix).
  const [device] = await db.erpDevices.insert({ connectionId: connection.id, name: row.deviceName, os: row.os, agentVersion: row.agentVersion, tokenHash: row.deviceCodeHash, approvedBy: userId }).returning({ id: erpDevices.id })
  const [approved] = await unscopedDb
    .update(erpDevicePairings)
    .set({ status: "approved", deviceId: device.id })
    .where(and(eq(erpDevicePairings.id, row.id), inArray(erpDevicePairings.status, WAITING), gt(erpDevicePairings.expiresAt, new Date())))
    .returning({ id: erpDevicePairings.id })
  if (!approved) {
    // Someone else approved or refused it in the same moment.
    await db.erpDevices.delete(eq(erpDevices.id, device.id))
    return gone
  }
  return { ok: true, deviceName: row.deviceName }
}

export async function denyPairing(code: string): Promise<void> {
  const userCode = normalizeUserCode(code)
  if (!userCode) return
  await unscopedDb.update(erpDevicePairings).set({ status: "denied" }).where(and(eq(erpDevicePairings.userCode, userCode), inArray(erpDevicePairings.status, WAITING)))
}

/**
 * The signed-in owner has the approval page open. Tany Connect waits for this before it shows its code, so the owner sees
 * the code only once there is a page to check it against. Changes nothing else: the code still needs Approve.
 */
export async function markPairingOpened(code: string, ownerIp: string): Promise<void> {
  const userCode = normalizeUserCode(code)
  if (!userCode) return
  const row = await pairingByCode(userCode)
  if (!row || row.status !== "pending") return
  const mine = ipHash(ownerIp)
  const status = mine && mine === row.ipHash ? "opened" : "opened_remote"
  await unscopedDb.update(erpDevicePairings).set({ status }).where(and(eq(erpDevicePairings.id, row.id), eq(erpDevicePairings.status, "pending"), gt(erpDevicePairings.expiresAt, new Date())))
}

export type PollResult = { status: "pending"; opened: boolean; typeCode: boolean } | { status: "denied" } | { status: "expired" } | { status: "approved"; token: string; shop?: ConnectedShop }

/** What Tany Connect shows once it is connected: the shop it now syncs with. Only names the owner already sees in Tany. */
export type ConnectedShop = { name: string; url: string; software: string }

/**
 * The computer asks whether it was approved. The first poll after approval claims the request (once: the update only matches
 * an approved row) and makes the computer's key, answered to it once. A shop has one computer: an older one stops working.
 */
export async function pollPairing(deviceCode: string): Promise<PollResult> {
  if (!deviceCode.startsWith(DEVICE_CODE_PREFIX) || deviceCode.length > 120) return { status: "expired" }
  const hash = sha256(deviceCode)
  const [row] = await unscopedDb.select().from(erpDevicePairings).where(eq(erpDevicePairings.deviceCodeHash, hash)).limit(1)
  if (!row || row.status === "claimed") return { status: "expired" }
  if (row.status === "denied") return { status: "denied" }
  if (waiting(row.status)) return row.expiresAt.getTime() < Date.now() ? { status: "expired" } : { status: "pending", opened: row.status !== "pending", typeCode: row.status === "opened_remote" }

  const [claimed] = await unscopedDb
    .update(erpDevicePairings)
    .set({ status: "claimed" })
    .where(and(eq(erpDevicePairings.id, row.id), eq(erpDevicePairings.status, "approved")))
    .returning({ deviceId: erpDevicePairings.deviceId })
  if (!claimed?.deviceId) return { status: "expired" }
  // The device row names the shop; from here on everything goes through that shop's scopedDb.
  const [device] = await unscopedDb.select({ id: erpDevices.id, dealerId: erpDevices.dealerId, tokenHash: erpDevices.tokenHash, revokedAt: erpDevices.revokedAt }).from(erpDevices).where(eq(erpDevices.id, claimed.deviceId)).limit(1)
  // Removed by the owner before it connected, or not the row this secret was approved for.
  if (!device || device.revokedAt || device.tokenHash !== hash) return { status: "expired" }

  const token = `${DEVICE_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`
  const db = scopedDb(device.dealerId)
  const now = new Date()
  await db.erpDevices.update({ revokedAt: now }, and(isNull(erpDevices.revokedAt), ne(erpDevices.id, device.id))!)
  await db.erpDevices.update({ tokenHash: sha256(token), lastSeenAt: now }, eq(erpDevices.id, device.id))
  return { status: "approved", token, shop: await connectedShop(device.dealerId) }
}

async function connectedShop(dealerId: string): Promise<ConnectedShop | undefined> {
  const [dealer] = await unscopedDb.select({ name: dealers.displayName, slug: dealers.slug }).from(dealers).where(eq(dealers.id, dealerId)).limit(1)
  if (!dealer) return undefined
  const connection = await getConnectionRow(dealerId)
  const profile = connection ? ERP_PROFILES[connection.provider as AgentProvider] : undefined
  return { name: dealer.name, url: shareUrl(dealer.slug), software: profile?.label ?? "" }
}

export type DeviceRow = typeof erpDevices.$inferSelect

/** The computer a Bearer key belongs to, if it is still connected. */
export async function deviceForToken(token: string): Promise<DeviceRow | null> {
  if (!token.startsWith(DEVICE_TOKEN_PREFIX) || token.length > 120) return null
  const [row] = await unscopedDb.select().from(erpDevices).where(and(eq(erpDevices.tokenHash, sha256(token)), isNull(erpDevices.revokedAt))).limit(1)
  return row ?? null
}

/** Marks the computer as seen, at most every 20 seconds, so its checks-in do not each write. */
export async function touchDevice(device: DeviceRow) {
  if (device.lastSeenAt && Date.now() - device.lastSeenAt.getTime() < 20_000) return
  await scopedDb(device.dealerId).erpDevices.update({ lastSeenAt: new Date() }, eq(erpDevices.id, device.id))
}

const names = (list: unknown, max = 500) => (Array.isArray(list) ? [...new Set(list.map((x) => clean(x, 120)).filter(Boolean))].slice(0, max) : undefined)

/** Keeps only the expected fields from what the computer reports, trimmed and capped. */
export function cleanDetected(input: unknown): ErpDeviceDetected {
  const d = (input && typeof input === "object" ? input : {}) as Record<string, unknown>
  const out: ErpDeviceDetected = {}
  if (typeof d.software === "string") out.software = clean(d.software, 60)
  if (typeof d.version === "string") out.version = clean(d.version, 40)
  if (typeof d.reachable === "boolean") out.reachable = d.reachable
  if (d.company === null || typeof d.company === "string") out.company = d.company === null ? null : clean(d.company, 120)
  if (typeof d.itemCount === "number" && Number.isFinite(d.itemCount)) out.itemCount = Math.max(0, Math.min(10_000_000, Math.round(d.itemCount)))
  if (d.problem === null || typeof d.problem === "string") out.problem = d.problem === null ? null : clean(d.problem, 300)
  if (typeof d.exportFolder === "string") out.exportFolder = clean(d.exportFolder, 260)
  if (d.lastFile === null) out.lastFile = null
  else if (d.lastFile && typeof d.lastFile === "object") {
    const f = d.lastFile as Record<string, unknown>
    const at = typeof f.at === "string" && !Number.isNaN(Date.parse(f.at)) ? new Date(f.at).toISOString() : null
    if (typeof f.name === "string" && at) out.lastFile = { name: clean(f.name, 200), at, rows: typeof f.rows === "number" && Number.isFinite(f.rows) ? Math.max(0, Math.min(1_000_000, Math.round(f.rows))) : 0 }
  }
  for (const key of ["companies", "ledgers", "godowns", "voucherTypes"] as const) {
    const list = names(d[key])
    if (list) out[key] = list
  }
  return out
}

/** A check-in: what the computer found and its version. */
export async function recordCheckIn(device: DeviceRow, report: { agentVersion?: string; os?: string; detected?: unknown }) {
  const detected = { ...device.detected, ...cleanDetected(report.detected) }
  await scopedDb(device.dealerId).erpDevices.update(
    { detected, lastSeenAt: new Date(), ...(report.agentVersion ? { agentVersion: clean(report.agentVersion, 40) } : {}), ...(report.os ? { os: clean(report.os, 80) } : {}) },
    eq(erpDevices.id, device.id),
  )
  return detected
}

export type DeviceView = { id: string; name: string; os: string; agentVersion: string; detected: ErpDeviceDetected; lastSeenAt: Date | null; online: boolean; createdAt: Date }

/** The shop's connected computer, if any. */
export async function currentDevice(dealerId: string): Promise<DeviceView | null> {
  const [row] = await scopedDb(dealerId).erpDevices.select(isNull(erpDevices.revokedAt), { orderBy: [desc(erpDevices.createdAt)], limit: 1 })
  if (!row) return null
  return { id: row.id, name: row.name, os: row.os, agentVersion: row.agentVersion, detected: row.detected, lastSeenAt: row.lastSeenAt, online: !!row.lastSeenAt && Date.now() - row.lastSeenAt.getTime() < ONLINE_WITHIN_MS, createdAt: row.createdAt }
}

/** Stops a computer's key at once. */
export async function removeDevice(dealerId: string, deviceId: string) {
  await scopedDb(dealerId).erpDevices.update({ revokedAt: new Date() }, and(eq(erpDevices.id, deviceId), isNull(erpDevices.revokedAt))!)
}

/** True when another, still-working computer would be replaced by approving a new one. */
export async function hasOtherDevice(dealerId: string, exceptId?: string) {
  const rows = await scopedDb(dealerId).erpDevices.select(exceptId ? and(isNull(erpDevices.revokedAt), ne(erpDevices.id, exceptId)) : isNull(erpDevices.revokedAt), { limit: 1 })
  return rows.length > 0
}
