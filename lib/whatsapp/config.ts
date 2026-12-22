/** WhatsApp settings from the environment. Everything is off unless set. Read at call time, never cached. */

import { adminUrl } from "../env"

const env = (name: string) => process.env[name]?.trim() || ""

/** The global switch. When off, nothing is queued or sent and order handling is exactly as without WhatsApp. */
export const whatsappSendingEnabled = (): boolean => env("WHATSAPP_SENDING_ENABLED") === "true"

/**
 * Which businesses can connect their own number and send from it: "all", or a comma-separated list of business ids. Each one pays Meta
 * itself, with the payment method on its own WhatsApp account; Tany never carries those charges.
 */
export function canUseWhatsApp(dealerId: string): boolean {
  const list = env("WHATSAPP_PILOT_DEALER_IDS")
  return list === "all" || list.split(",").map((s) => s.trim()).includes(dealerId)
}

export const graphUrl = (path: string): string => `https://graph.facebook.com/${env("META_GRAPH_VERSION") || "v27.0"}/${path}`

export type MetaAppConfig = { appId: string; configId: string; appSecret: string }

/** The Meta app used for Embedded Signup, or null when it is not fully set up. `appSecret` never leaves the server. */
export function metaAppConfig(): MetaAppConfig | null {
  const appId = env("META_APP_ID")
  const configId = env("META_EMBEDDED_SIGNUP_CONFIG_ID")
  const appSecret = env("META_APP_SECRET")
  return /^\d{5,40}$/.test(appId) && /^\d{6,40}$/.test(configId) && appSecret ? { appId, configId, appSecret } : null
}

/** What the browser needs to open Meta's signup window. */
export function signupClientConfig(): { appId: string; configId: string; graphVersion: string } | null {
  const config = metaAppConfig()
  return config ? { appId: config.appId, configId: config.configId, graphVersion: env("META_GRAPH_VERSION") || "v27.0" } : null
}

export const webhookAppSecret = (): string => env("META_APP_SECRET")
export const webhookVerifyToken = (): string => env("META_WEBHOOK_VERIFY_TOKEN")

/**
 * Where Meta sends a connected business's events. Set on each account, because the Meta app's own address belongs to the messaging
 * service. Null on a developer's machine, which Meta cannot reach.
 */
export function webhookOverride(): { url: string; verifyToken: string } | null {
  const url = adminUrl("/api/webhooks/whatsapp")
  const verifyToken = webhookVerifyToken()
  // A developer's machine (even over https, with `pnpm dev:https`) cannot be reached by Meta, which checks the address and refuses the
  // connection (#2200). There Meta keeps using the app's own webhook instead.
  const host = new URL(url).hostname
  if (host === "localhost" || host.endsWith(".localhost") || host === "127.0.0.1" || host === "[::1]") return null
  return url.startsWith("https://") && url.length <= 200 && verifyToken ? { url, verifyToken } : null
}
