/** WhatsApp settings from the environment. Everything is off unless set. Read at call time, never cached. */

const env = (name: string) => process.env[name]?.trim() || ""

/** The global switch. When off, nothing is queued or sent and order handling is exactly as without WhatsApp. */
export const whatsappSendingEnabled = (): boolean => env("WHATSAPP_SENDING_ENABLED") === "true"

/** During the pilot only these businesses can connect and send. Comma-separated business ids. */
export function isPilotBusiness(dealerId: string): boolean {
  return env("WHATSAPP_PILOT_DEALER_IDS").split(",").map((s) => s.trim()).includes(dealerId)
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
