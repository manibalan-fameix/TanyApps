import { apiCaller, apiJson } from "@/lib/erp/api-auth"
import { ordersForApi } from "@/lib/erp/api-orders"

export const dynamic = "force-dynamic"

/**
 * GET /api/erp/v1/orders — accepted online orders for the ERP to book.
 *   ?pending=1           only orders not acknowledged yet (the usual call)
 *   ?since=<ISO time>    orders changed after this time, cancellations included
 *   ?limit=50            at most 200
 * Acknowledge each one with POST /api/erp/v1/orders/<code>/ack.
 */
export async function GET(req: Request) {
  const caller = await apiCaller(req)
  if ("error" in caller) return caller.error
  const url = new URL(req.url)
  const sinceRaw = url.searchParams.get("since")
  const since = sinceRaw ? new Date(sinceRaw) : undefined
  if (since && Number.isNaN(since.getTime())) return apiJson({ error: "invalid_since", message: "since must be an ISO date and time." }, 400)
  const limit = Math.max(1, Math.min(200, Number(url.searchParams.get("limit") ?? 50) || 50))
  const list = await ordersForApi(caller.row, { since, pendingOnly: url.searchParams.get("pending") === "1", limit })
  return apiJson({ orders: list })
}
