import { and, eq } from "drizzle-orm"

import { safeErrorMessage } from "../core/safe-error"
import { credentialsWork } from "../core/payments/razorpay-api"
import { razorpayOAuthConfig, RazorpayOAuthError, refreshRazorpayTokens, revokeRazorpayToken, type RazorpayTokens } from "../core/payments/razorpay-oauth"
import { decrypt, decryptJson, encrypt, encryptJson } from "../crypto"
import { unscopedDb } from "../db/client"
import { bookings, dealerPaymentGateways, orders } from "../db/schema"
import type { GatewayProvider } from "../core/payments/gateway-profiles"

export type PaymentGatewaySettings = {
  id: string
  provider: string
  keyId: string
  status: string
  hasWebhookSecret: boolean
  /** The Razorpay account connected with "Connect with Razorpay"; null when the owner entered keys. */
  oauthAccountId: string | null
  updatedAt: Date
}

export async function getDealerPaymentGateway(dealerId: string): Promise<PaymentGatewaySettings | null> {
  const [row] = await unscopedDb
    .select({
      id: dealerPaymentGateways.id,
      provider: dealerPaymentGateways.provider,
      keyId: dealerPaymentGateways.keyId,
      status: dealerPaymentGateways.status,
      hasWebhookSecret: dealerPaymentGateways.webhookSecretEnc,
      credentialsEnc: dealerPaymentGateways.credentialsEnc,
      updatedAt: dealerPaymentGateways.updatedAt,
    })
    .from(dealerPaymentGateways)
    .where(eq(dealerPaymentGateways.dealerId, dealerId))
    .limit(1)

  if (!row) return null
  const { credentialsEnc, ...rest } = row
  return { ...rest, hasWebhookSecret: Boolean(row.hasWebhookSecret), oauthAccountId: oauthAccountOf(credentialsEnc, dealerId) }
}

export async function saveDealerPaymentGateway(input: {
  dealerId: string
  provider: GatewayProvider
  credentials: Record<string, string>
  primaryKey: string
  primarySecret: string
  webhookSecret?: string
}): Promise<void> {
  const now = new Date()
  await unscopedDb
    .insert(dealerPaymentGateways)
    .values({
      dealerId: input.dealerId,
      provider: input.provider,
      keyId: input.primaryKey,
      secretEnc: encrypt(input.primarySecret, input.dealerId),
      webhookSecretEnc: input.webhookSecret ? encrypt(input.webhookSecret, input.dealerId) : null,
      credentialsEnc: encrypt(JSON.stringify(input.credentials), input.dealerId),
      status: "connected",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: dealerPaymentGateways.dealerId,
      set: {
        provider: input.provider,
        keyId: input.primaryKey,
        secretEnc: encrypt(input.primarySecret, input.dealerId),
        ...(input.webhookSecret ? { webhookSecretEnc: encrypt(input.webhookSecret, input.dealerId) } : {}),
        credentialsEnc: encrypt(JSON.stringify(input.credentials), input.dealerId),
        status: "connected",
        updatedAt: now,
      },
    })
}

export async function disconnectDealerPaymentGateway(dealerId: string): Promise<void> {
  const [row] = await unscopedDb.select({ credentialsEnc: dealerPaymentGateways.credentialsEnc }).from(dealerPaymentGateways).where(eq(dealerPaymentGateways.dealerId, dealerId)).limit(1)
  const config = razorpayOAuthConfig()
  if (row && config && oauthAccountOf(row.credentialsEnc, dealerId)) {
    const oauth = readOAuth(row.credentialsEnc, dealerId)!
    // Best effort: the owner asked to disconnect, so Tany forgets the tokens whatever Razorpay answers.
    await revokeRazorpayToken(config, oauth.accessToken).catch((error) => console.error(`razorpay token revoke failed: ${safeErrorMessage(error)}`))
  }
  await unscopedDb.delete(dealerPaymentGateways).where(eq(dealerPaymentGateways.dealerId, dealerId))
}

export type BrandRazorpay = { keyId: string; keySecret: string; accessToken?: string; webhookSecret: string | null }

/** Kept inside `credentials_enc` under one key. Keys an owner types are always plain text, so they can never look like this. */
type StoredOAuth = Omit<RazorpayTokens, "publicToken">

function readOAuth(credentialsEnc: string | null, dealerId: string): StoredOAuth | null {
  if (!credentialsEnc) return null
  const oauth = decryptJson<{ oauth?: StoredOAuth }>(credentialsEnc, dealerId).oauth
  return oauth && typeof oauth === "object" ? oauth : null
}

/** For the settings screen only, which must open even when stored credentials cannot be read. */
function oauthAccountOf(credentialsEnc: string | null, dealerId: string): string | null {
  try {
    return readOAuth(credentialsEnc, dealerId)?.accountId ?? null
  } catch {
    return null
  }
}

const oauthValues = (dealerId: string, { publicToken, ...stored }: RazorpayTokens) => ({
  provider: "razorpay",
  keyId: publicToken,
  secretEnc: encrypt(stored.accessToken, dealerId),
  // Events for these accounts arrive at the application's own webhook, signed with its secret.
  webhookSecretEnc: null,
  credentialsEnc: encryptJson({ oauth: stored }, dealerId),
  status: "connected",
  updatedAt: new Date(),
})

/** Saves what "Connect with Razorpay" returned, replacing any gateway this business had. */
export async function saveRazorpayOAuth(dealerId: string, tokens: RazorpayTokens): Promise<void> {
  const values = oauthValues(dealerId, tokens)
  await unscopedDb.insert(dealerPaymentGateways).values({ dealerId, ...values }).onConflictDoUpdate({ target: dealerPaymentGateways.dealerId, set: values })
}

const DAY_MS = 86_400_000
/** Access tokens last 90 days and refresh tokens 180. The daily job renews with a month to spare; checkout steps in only near the end. */
const RENEW_DAILY_MS = 30 * DAY_MS
const RENEW_ON_USE_MS = 5 * DAY_MS

type OAuthRow = { keyId: string; credentialsEnc: string | null }

/**
 * Swaps the tokens for new ones. Only the caller whose row is unchanged saves, so two at once cannot overwrite a newer pair. A
 * caller that Razorpay turns away takes what the other one saved, if anything.
 */
async function renew(dealerId: string, row: OAuthRow, oauth: StoredOAuth): Promise<RazorpayTokens> {
  const config = razorpayOAuthConfig()
  if (!config) throw new Error("Connect with Razorpay is not set up")
  const sameRow = and(eq(dealerPaymentGateways.dealerId, dealerId), eq(dealerPaymentGateways.credentialsEnc, row.credentialsEnc ?? ""))
  try {
    const tokens = await refreshRazorpayTokens(config, oauth.refreshToken, oauth.accountId)
    await unscopedDb.update(dealerPaymentGateways).set(oauthValues(dealerId, tokens)).where(sameRow)
    return tokens
  } catch (error) {
    const now = await razorpayRow(dealerId)
    const other = now && now.credentialsEnc !== row.credentialsEnc ? readOAuth(now.credentialsEnc, dealerId) : null
    if (now && other) return { publicToken: now.keyId, ...other }
    throw error
  }
}

/** Every business connected with "Connect with Razorpay". */
async function oauthRows() {
  try {
    const rows = await unscopedDb
      .select({ dealerId: dealerPaymentGateways.dealerId, keyId: dealerPaymentGateways.keyId, credentialsEnc: dealerPaymentGateways.credentialsEnc })
      .from(dealerPaymentGateways)
      .where(and(eq(dealerPaymentGateways.provider, "razorpay"), eq(dealerPaymentGateways.status, "connected")))
    return rows.flatMap((row) => {
      try {
        const oauth = readOAuth(row.credentialsEnc, row.dealerId)
        return oauth ? [{ ...row, oauth }] : []
      } catch {
        console.error("a payment gateway row could not be read") // one unreadable row must not stop the others
        return []
      }
    })
  } catch (error) {
    if (tableMissing(error)) return []
    throw error
  }
}

const markRevoked = (dealerId: string, credentialsEnc: string | null) =>
  unscopedDb
    .update(dealerPaymentGateways)
    .set({ status: "revoked", updatedAt: new Date() })
    .where(and(eq(dealerPaymentGateways.dealerId, dealerId), eq(dealerPaymentGateways.credentialsEnc, credentialsEnc ?? "")))

/** The daily job: renews tokens that are due. A connection Razorpay will not renew, and whose token has run out, asks the owner to reconnect. */
export async function renewRazorpayConnections(now = Date.now()): Promise<{ renewed: number; failed: number }> {
  const out = { renewed: 0, failed: 0 }
  for (const row of await oauthRows()) {
    if (row.oauth.expiresAt - now > RENEW_DAILY_MS) continue
    try {
      await renew(row.dealerId, row, row.oauth)
      out.renewed++
    } catch (error) {
      out.failed++
      console.error(`razorpay token renewal failed: ${safeErrorMessage(error)}`)
      const refused = error instanceof RazorpayOAuthError && error.status >= 400 && error.status < 500 && error.status !== 429
      if (refused && row.oauth.expiresAt <= now) await markRevoked(row.dealerId, row.credentialsEnc)
    }
  }
  return out
}

/**
 * An owner removed Tany inside Razorpay. Razorpay is asked first, because a late or repeated notice can arrive after the owner has
 * connected again. Returns how many businesses were switched off (one Razorpay account can serve several).
 */
export async function handleRazorpayRevoked(accountId: string): Promise<number> {
  const config = razorpayOAuthConfig()
  if (!config) return 0
  let n = 0
  for (const row of await oauthRows()) {
    if (row.oauth.accountId !== accountId) continue
    if (await credentialsWork({ keyId: row.keyId, keySecret: config.clientSecret, accessToken: row.oauth.accessToken })) continue
    await markRevoked(row.dealerId, row.credentialsEnc)
    n++
  }
  return n
}

/** The business a Razorpay order was made for: a shop or food order, else a car booking. */
export async function dealerForRazorpayOrder(razorpayOrderId: string): Promise<string | null> {
  const [order] = await unscopedDb.select({ dealerId: orders.dealerId }).from(orders).where(eq(orders.razorpayOrderId, razorpayOrderId)).limit(1)
  if (order) return order.dealerId
  const [booking] = await unscopedDb.select({ dealerId: bookings.dealerId }).from(bookings).where(eq(bookings.razorpayOrderId, razorpayOrderId)).limit(1)
  return booking?.dealerId ?? null
}

/** Only this means "no gateway": the table is not in this database yet. Any other failure must surface, not move money elsewhere. */
const tableMissing = (error: unknown) => ((error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code) === "42P01"

async function razorpayRow(dealerId: string) {
  try {
    const [row] = await unscopedDb
      .select({ keyId: dealerPaymentGateways.keyId, secretEnc: dealerPaymentGateways.secretEnc, webhookSecretEnc: dealerPaymentGateways.webhookSecretEnc, credentialsEnc: dealerPaymentGateways.credentialsEnc })
      .from(dealerPaymentGateways)
      .where(and(eq(dealerPaymentGateways.dealerId, dealerId), eq(dealerPaymentGateways.provider, "razorpay"), eq(dealerPaymentGateways.status, "connected")))
      .limit(1)
    return row ?? null
  } catch (error) {
    if (tableMissing(error)) return null
    throw error
  }
}

/** The public key id of the brand's own Razorpay account, for deciding what checkout offers. Nothing is decrypted. */
export async function getBrandRazorpayKeyId(dealerId: string): Promise<string | null> {
  return (await razorpayRow(dealerId))?.keyId ?? null
}

/** The brand's own Razorpay account, or null when it has none. Server use only: never return it from an action. */
export async function getBrandRazorpay(dealerId: string): Promise<BrandRazorpay | null> {
  const row = await razorpayRow(dealerId)
  if (!row) return null
  const oauth = readOAuth(row.credentialsEnc, dealerId)
  if (oauth) {
    const config = razorpayOAuthConfig()
    // Never fall back to another account: the money would go to the wrong place.
    if (!config) throw new Error("Connect with Razorpay is not set up")
    let live: RazorpayTokens = { publicToken: row.keyId, ...oauth }
    if (oauth.expiresAt - Date.now() < RENEW_ON_USE_MS) {
      try {
        live = await renew(dealerId, row, oauth)
      } catch (error) {
        if (oauth.expiresAt <= Date.now()) throw error
        console.error(`razorpay token renewal failed, using the current one: ${safeErrorMessage(error)}`)
      }
    }
    return { keyId: live.publicToken, keySecret: config.clientSecret, accessToken: live.accessToken, webhookSecret: null }
  }
  return {
    keyId: row.keyId,
    keySecret: decrypt(row.secretEnc, dealerId),
    webhookSecret: row.webhookSecretEnc ? decrypt(row.webhookSecretEnc, dealerId) : null,
  }
}
