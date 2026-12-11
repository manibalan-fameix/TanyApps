import { NextResponse } from "next/server"

import { rateLimit } from "../core/rate-limit"
import { DEVICE_TOKEN_PREFIX, deviceForToken, touchDevice, type DeviceRow } from "./devices"
import { isAgentProvider } from "./profiles"
import { dealerForApiKey, getConnectionRow, tableMissing, type ConnectionRow } from "./store"

export const apiJson = (data: unknown, status = 200) => NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } })

/**
 * For the Tany API: the shop behind `Authorization: Bearer …`, and its connection. Two kinds of key are accepted:
 *  - `tany_sk_…`  a Tany API key the owner gave their ERP vendor; the shop must have chosen "Tany API";
 *  - `tany_dev_…` a shop computer running Tany Connect; it must still be connected, and belong to the shop's connection.
 * Answers the error response instead when the key is wrong, rate-limited, or the shop's connection does not match it.
 * `agentOnly` refuses Tany API keys (the check-in call). `allowPaused` lets a paused connection still check in.
 */
export async function apiCaller(req: Request, opts: { agentOnly?: boolean; allowPaused?: boolean } = {}): Promise<{ row: ConnectionRow; device: DeviceRow | null } | { error: NextResponse }> {
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim()
  if (!key) return { error: apiJson({ error: "missing_key", message: "Send Authorization: Bearer <your Tany API key>." }, 401) }
  const isDevice = key.startsWith(DEVICE_TOKEN_PREFIX)
  if (opts.agentOnly && !isDevice) return { error: apiJson({ error: "invalid_key" }, 401) }

  let dealerId: string
  let limitKey: string
  let device: DeviceRow | null = null
  try {
    if (isDevice) {
      device = await deviceForToken(key)
      if (!device) return { error: apiJson({ error: "invalid_key", message: "This computer was removed from the shop. Connect it again from Tany Connect." }, 401) }
      dealerId = device.dealerId
      limitKey = `erp-device:${device.id}`
    } else {
      const found = await dealerForApiKey(key)
      if (!found) return { error: apiJson({ error: "invalid_key" }, 401) }
      dealerId = found.dealerId
      limitKey = `erp-api:${found.keyId}`
    }
  } catch (error) {
    if (tableMissing(error)) return { error: apiJson({ error: "not_available" }, 503) }
    throw error
  }
  if (!(await rateLimit(limitKey, 120, 60_000))) return { error: apiJson({ error: "rate_limited", message: "At most 120 requests a minute." }, 429) }
  const row = await getConnectionRow(dealerId)
  if (device) {
    if (!row || row.id !== device.connectionId || !isAgentProvider(row.provider)) return { error: apiJson({ error: "not_connected", message: "The shop switched to other software in Tanyverse." }, 409) }
    await touchDevice(device)
  } else if (!row || row.provider !== "tany_api") return { error: apiJson({ error: "not_connected", message: "In Tanyverse, open Settings → ERP & billing software and choose Tany API." }, 409) }
  if (row.status === "paused" && !opts.allowPaused) return { error: apiJson({ error: "paused", message: "The shop has paused syncing." }, 409) }
  return { row, device }
}
