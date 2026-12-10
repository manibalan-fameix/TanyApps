import type { ErpConnectionSettings } from "../db/schema"
import { safeErrorMessage } from "../core/safe-error"
import { adapterFor } from "./adapters"
import { ERP_PROFILES, type ErpProvider } from "./profiles"
import { getConnectionRow, saveErpConnection } from "./store"
import { ErpError, type Credentials } from "./types"

export type ConnectResult = { ok: true; connectionId: string; accountLabel: string; warehouses?: { id: string; name: string }[] } | { ok: false; error: string }

/**
 * Tries the keys against the ERP and saves the connection only if they work, so a saved connection always worked once.
 * Order sending starts with the connection: orders placed before it are never sent.
 */
export async function testAndSave(dealerId: string, provider: ErpProvider, credentials: Credentials): Promise<ConnectResult> {
  const adapter = adapterFor(provider)
  if (!adapter) return { ok: false, error: `${ERP_PROFILES[provider].label} is not ready to connect yet.` }
  let creds = credentials
  const existing = await getConnectionRow(dealerId)
  const keep: ErpConnectionSettings = existing?.provider === provider ? existing.settings : {}
  const profile = ERP_PROFILES[provider]
  const settings: ErpConnectionSettings = { pullItems: true, pushOrders: profile.pushesOrders, createMissing: false, orderDocument: "sales_order", ...keep }
  try {
    const tested = await adapter.test({
      dealerId,
      credentials: creds,
      settings,
      async saveCredentials(next) {
        creds = next
      },
    })
    const connectionId = await saveErpConnection({ dealerId, provider, credentials: creds, settings: { ...settings, ...tested.settings }, accountLabel: tested.accountLabel })
    return { ok: true, connectionId, accountLabel: tested.accountLabel, warehouses: tested.warehouses }
  } catch (error) {
    if (error instanceof ErpError) return { ok: false, error: error.message }
    console.error(`erp connect ${provider} failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Could not connect right now. Please try again." }
  }
}
