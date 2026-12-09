import { z } from "zod"

export type GatewayProvider = "razorpay" | "cashfree" | "payu" | "ccavenue" | "phonepe" | "paytm" | "easebuzz" | "billdesk" | "juspay" | "stripe"

export type GatewayField = {
  key: string
  label: string
  secret?: boolean
  placeholder?: string
  type?: "text" | "select"
  options?: { value: string; label: string }[]
}

const ENVIRONMENTS = [
  { value: "test", label: "Test / sandbox" },
  { value: "live", label: "Live / production" },
]

export const PAYMENT_GATEWAY_PROFILES: Record<GatewayProvider, { label: string; fields: GatewayField[]; primaryKey: string; primarySecret: string; webhookSecret?: string }> = {
  razorpay: {
    label: "Razorpay",
    primaryKey: "keyId",
    primarySecret: "keySecret",
    webhookSecret: "webhookSecret",
    fields: [
      { key: "keyId", label: "Key ID", placeholder: "rzp_live_..." },
      { key: "keySecret", label: "Key secret", secret: true },
      { key: "webhookSecret", label: "Webhook secret", secret: true },
    ],
  },
  cashfree: {
    label: "Cashfree Payments",
    primaryKey: "clientId",
    primarySecret: "clientSecret",
    fields: [
      { key: "clientId", label: "App ID / client ID" },
      { key: "clientSecret", label: "Secret key", secret: true },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  payu: {
    label: "PayU",
    primaryKey: "merchantKey",
    primarySecret: "salt",
    fields: [
      { key: "merchantKey", label: "Merchant key" },
      { key: "salt", label: "Salt", secret: true },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  ccavenue: {
    label: "CCAvenue",
    primaryKey: "merchantId",
    primarySecret: "workingKey",
    fields: [
      { key: "merchantId", label: "Merchant ID" },
      { key: "accessCode", label: "Access code", secret: true },
      { key: "workingKey", label: "Working key", secret: true },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  phonepe: {
    label: "PhonePe Payment Gateway",
    primaryKey: "merchantId",
    primarySecret: "saltKey",
    fields: [
      { key: "merchantId", label: "Merchant ID" },
      { key: "saltKey", label: "Salt key", secret: true },
      { key: "saltIndex", label: "Salt index" },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  paytm: {
    label: "Paytm Payment Gateway",
    primaryKey: "mid",
    primarySecret: "merchantKey",
    fields: [
      { key: "mid", label: "Merchant ID (MID)" },
      { key: "merchantKey", label: "Merchant key", secret: true },
      { key: "clientId", label: "Client ID" },
      { key: "website", label: "Website name" },
      { key: "industryType", label: "Industry type" },
      { key: "channelId", label: "Channel ID" },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  easebuzz: {
    label: "Easebuzz",
    primaryKey: "key",
    primarySecret: "salt",
    fields: [
      { key: "key", label: "Merchant key" },
      { key: "salt", label: "Salt", secret: true },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  billdesk: {
    label: "BillDesk",
    primaryKey: "merchantId",
    primarySecret: "checksumKey",
    fields: [
      { key: "merchantId", label: "Merchant ID" },
      { key: "securityId", label: "Security ID", secret: true },
      { key: "checksumKey", label: "Checksum key", secret: true },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  juspay: {
    label: "Juspay",
    primaryKey: "merchantId",
    primarySecret: "apiKey",
    fields: [
      { key: "merchantId", label: "Merchant ID" },
      { key: "apiKey", label: "API key", secret: true },
      { key: "webhookUsername", label: "Webhook username" },
      { key: "webhookPassword", label: "Webhook password", secret: true },
      { key: "environment", label: "Environment", type: "select", options: ENVIRONMENTS },
    ],
  },
  stripe: {
    label: "Stripe India",
    primaryKey: "publishableKey",
    primarySecret: "secretKey",
    webhookSecret: "webhookSigningSecret",
    fields: [
      { key: "publishableKey", label: "Publishable key", placeholder: "pk_live_..." },
      { key: "secretKey", label: "Secret key", secret: true, placeholder: "sk_live_..." },
      { key: "webhookSigningSecret", label: "Webhook signing secret", secret: true, placeholder: "whsec_..." },
    ],
  },
}

const gatewaySchema = z.object({
  provider: z.enum(["razorpay", "cashfree", "payu", "ccavenue", "phonepe", "paytm", "easebuzz", "billdesk", "juspay", "stripe"]),
  credentials: z.record(z.string(), z.string()),
})

/** Checks a gateway and its credentials, for Settings and onboarding. The result is what `saveDealerPaymentGateway` stores. */
export function parseGatewayInput(input: unknown) {
  const parsed = gatewaySchema.safeParse(input)
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? "Check the gateway details." }
  const { provider } = parsed.data
  const profile = PAYMENT_GATEWAY_PROFILES[provider]
  const credentials: Record<string, string> = Object.fromEntries(Object.entries(parsed.data.credentials).map(([key, value]) => [key, value.trim()]))
  for (const field of profile.fields) {
    if (!credentials[field.key]) return { ok: false as const, error: `Enter your ${field.label}.` }
  }
  if (provider === "razorpay" && !credentials.keyId.startsWith("rzp_")) return { ok: false as const, error: "Enter a Razorpay key ID starting with rzp_." }
  if (provider === "stripe" && !credentials.publishableKey.startsWith("pk_")) return { ok: false as const, error: "Enter a Stripe publishable key starting with pk_." }
  return {
    ok: true as const,
    gateway: {
      provider,
      credentials,
      primaryKey: credentials[profile.primaryKey],
      primarySecret: credentials[profile.primarySecret],
      webhookSecret: profile.webhookSecret ? credentials[profile.webhookSecret] : undefined,
    },
  }
}
