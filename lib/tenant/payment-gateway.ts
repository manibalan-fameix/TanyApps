import { and, eq } from "drizzle-orm"

import { decrypt, encrypt } from "../crypto"
import { unscopedDb } from "../db/client"
import { dealerPaymentGateways } from "../db/schema"
import type { GatewayProvider } from "../core/payments/gateway-profiles"

export type PaymentGatewaySettings = {
  id: string
  provider: string
  keyId: string
  status: string
  hasWebhookSecret: boolean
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
      updatedAt: dealerPaymentGateways.updatedAt,
    })
    .from(dealerPaymentGateways)
    .where(eq(dealerPaymentGateways.dealerId, dealerId))
    .limit(1)

  return row ? { ...row, hasWebhookSecret: Boolean(row.hasWebhookSecret) } : null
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
  await unscopedDb.delete(dealerPaymentGateways).where(eq(dealerPaymentGateways.dealerId, dealerId))
}

export type BrandRazorpay = { keyId: string; keySecret: string; webhookSecret: string | null }

/** Only this means "no gateway": the table is not in this database yet. Any other failure must surface, not move money elsewhere. */
const tableMissing = (error: unknown) => ((error as { cause?: { code?: string } })?.cause?.code ?? (error as { code?: string })?.code) === "42P01"

async function razorpayRow(dealerId: string) {
  try {
    const [row] = await unscopedDb
      .select({ keyId: dealerPaymentGateways.keyId, secretEnc: dealerPaymentGateways.secretEnc, webhookSecretEnc: dealerPaymentGateways.webhookSecretEnc })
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
  return {
    keyId: row.keyId,
    keySecret: decrypt(row.secretEnc, dealerId),
    webhookSecret: row.webhookSecretEnc ? decrypt(row.webhookSecretEnc, dealerId) : null,
  }
}
