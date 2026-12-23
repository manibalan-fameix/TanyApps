/**
 * A shop's courier account and its parcels. The API user's password, the token Shiprocket gives for it and the webhook token
 * are sealed under the shop's own key: a copied row cannot be used for another shop, and the Tany team never reads them.
 */
import { randomBytes } from "node:crypto"

import { desc, eq } from "drizzle-orm"

import { decrypt, encrypt, tryDecrypt } from "../crypto"
import { scopedDb } from "../db/scoped"
import { shipments, shippingAccounts, type ShipmentEvent, type ShippingPreferences } from "../db/schema"
import { login, ShiprocketError, TOKEN_LIFE_MS } from "./shiprocket-api"

export type ShippingAccount = {
  provider: string
  login: string
  pickupLocation: string
  status: string
  webhookToken: string
  preferences: ShippingPreferences | null
  updatedAt: Date
}

export async function getShippingAccount(dealerId: string): Promise<ShippingAccount | null> {
  const [row] = await scopedDb(dealerId).shippingAccounts.select(undefined, { limit: 1 })
  if (!row) return null
  return { provider: row.provider, login: row.login, pickupLocation: row.pickupLocation, status: row.status, webhookToken: tryDecrypt(row.webhookTokenEnc, dealerId) ?? "", preferences: row.preferences ?? null, updatedAt: row.updatedAt }
}

/** Saves a working API user and its first token. Replacing an account keeps the webhook token, so Shiprocket's setting still works. */
export async function saveShippingAccount(dealerId: string, input: { login: string; password: string; token: string; pickupLocation: string }): Promise<void> {
  const db = scopedDb(dealerId)
  const [current] = await db.shippingAccounts.select(undefined, { limit: 1 })
  const now = new Date()
  const values = {
    provider: "shiprocket",
    login: input.login,
    passwordEnc: encrypt(input.password, dealerId),
    tokenEnc: encrypt(input.token, dealerId),
    tokenExpiresAt: new Date(now.getTime() + TOKEN_LIFE_MS),
    pickupLocation: input.pickupLocation,
    status: "connected",
    updatedAt: now,
  }
  if (current) await db.shippingAccounts.update(values, eq(shippingAccounts.dealerId, dealerId))
  else await db.shippingAccounts.insert({ ...values, webhookTokenEnc: encrypt(randomBytes(24).toString("base64url"), dealerId), createdAt: now })
}

export async function setPickupLocation(dealerId: string, pickupLocation: string): Promise<void> {
  await scopedDb(dealerId).shippingAccounts.update({ pickupLocation, updatedAt: new Date() }, eq(shippingAccounts.dealerId, dealerId))
}

/** Remembers the parcel and courier of the shop's last booking. */
export async function savePreferences(dealerId: string, preferences: ShippingPreferences): Promise<void> {
  await scopedDb(dealerId).shippingAccounts.update({ preferences }, eq(shippingAccounts.dealerId, dealerId))
}

export async function newWebhookToken(dealerId: string): Promise<void> {
  await scopedDb(dealerId).shippingAccounts.update({ webhookTokenEnc: encrypt(randomBytes(24).toString("base64url"), dealerId), updatedAt: new Date() }, eq(shippingAccounts.dealerId, dealerId))
}

export async function deleteShippingAccount(dealerId: string): Promise<void> {
  await scopedDb(dealerId).shippingAccounts.delete(eq(shippingAccounts.dealerId, dealerId))
}

/**
 * A token that works for the shop's account: the saved one while it lasts, else a new one from the saved password. When Shiprocket
 * refuses the password the account is marked failed, so the owner sees it in Settings.
 */
export async function shiprocketToken(dealerId: string, opts: { fresh?: boolean } = {}): Promise<string> {
  const db = scopedDb(dealerId)
  const [row] = await db.shippingAccounts.select(undefined, { limit: 1 })
  if (!row) throw new ShiprocketError("Connect your Shiprocket account in Settings → Shipping first.", 404)
  if (!opts.fresh && row.tokenEnc && row.tokenExpiresAt && row.tokenExpiresAt.getTime() > Date.now()) return decrypt(row.tokenEnc, dealerId)
  try {
    const token = await login(row.login, decrypt(row.passwordEnc, dealerId))
    await db.shippingAccounts.update({ tokenEnc: encrypt(token, dealerId), tokenExpiresAt: new Date(Date.now() + TOKEN_LIFE_MS), status: "connected", updatedAt: new Date() }, eq(shippingAccounts.dealerId, dealerId))
    return token
  } catch (error) {
    if (error instanceof ShiprocketError && error.signedOut) {
      await db.shippingAccounts.update({ status: "failed", tokenEnc: null, updatedAt: new Date() }, eq(shippingAccounts.dealerId, dealerId))
      throw new ShiprocketError("Shiprocket no longer accepts your API user. Enter it again in Settings → Shipping.", 401)
    }
    throw error
  }
}

/** Runs a call with the shop's token, signing in again once if Shiprocket says the token ran out. */
export async function withShiprocket<T>(dealerId: string, run: (token: string) => Promise<T>): Promise<T> {
  try {
    return await run(await shiprocketToken(dealerId))
  } catch (error) {
    if (!(error instanceof ShiprocketError) || error.status !== 401) throw error
    return run(await shiprocketToken(dealerId, { fresh: true }))
  }
}

export async function storedWebhookToken(dealerId: string): Promise<string | null> {
  const [row] = await scopedDb(dealerId).shippingAccounts.select(undefined, { limit: 1 })
  return row ? tryDecrypt(row.webhookTokenEnc, dealerId) : null
}

// ---------- shipments ----------

export type Shipment = typeof shipments.$inferSelect

/** The order's shipments, newest first. Only the first can still be live: a new one is booked only after the last was cancelled. */
export async function shipmentsOf(dealerId: string, orderId: string): Promise<Shipment[]> {
  return scopedDb(dealerId).shipments.select(eq(shipments.orderId, orderId), { orderBy: [desc(shipments.createdAt)] })
}

export async function shipmentByAwb(dealerId: string, awb: string): Promise<Shipment | null> {
  const [row] = await scopedDb(dealerId).shipments.select(eq(shipments.awb, awb), { limit: 1 })
  return row ?? null
}

export async function recordShipment(dealerId: string, values: Omit<typeof shipments.$inferInsert, "dealerId" | "id">): Promise<void> {
  await scopedDb(dealerId).shipments.insert(values)
}

export async function updateShipment(dealerId: string, id: string, set: { status?: string; stage?: string; events?: ShipmentEvent[]; labelUrl?: string | null; awb?: string; courierName?: string }): Promise<void> {
  await scopedDb(dealerId).shipments.update({ ...set, updatedAt: new Date() }, eq(shipments.id, id))
}
