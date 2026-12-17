import { z } from "zod"

import { apiCaller, apiJson } from "@/lib/erp/api-auth"
import { acknowledgeOrder, type AckResult } from "@/lib/erp/api-orders"

export const dynamic = "force-dynamic"

const bodySchema = z
  .object({
    /** booked (the default), cancelled (a cancelled order was cancelled in the ERP too), or failed (with a reason). */
    result: z.enum(["booked", "cancelled", "failed"]).optional(),
    erpNumber: z.string().trim().max(80).optional(),
    error: z.string().trim().max(300).optional(),
  })
  .optional()

/**
 * POST /api/erp/v1/orders/<code>/ack — what the ERP did with this order.
 *   {"erpNumber":"SO-0042"}                         booked (stock in the ERP now includes the sale)
 *   {"result":"cancelled"}                           cancelled there too
 *   {"result":"failed","error":"Ledger not found"}  not booked; the owner sees the reason and it is offered again
 */
export async function POST(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const caller = await apiCaller(req)
  if ("error" in caller) return caller.error
  const { code } = await params
  if (!/^[A-Za-z0-9_-]{3,40}$/.test(code)) return apiJson({ error: "not_found" }, 404)
  const text = await req.text()
  let body: unknown
  try {
    body = text ? JSON.parse(text) : undefined
  } catch {
    return apiJson({ error: "invalid_json" }, 400)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return apiJson({ error: "invalid_body" }, 400)
  const b = parsed.data ?? {}
  const ack: AckResult =
    b.result === "cancelled" ? { result: "cancelled" } : b.result === "failed" ? { result: "failed", error: b.error || "The ERP did not accept this order." } : { result: "booked", erpNumber: b.erpNumber ?? null }
  const ok = await acknowledgeOrder(caller.row, code, ack)
  return ok ? apiJson({ ok: true }) : apiJson({ error: "not_found" }, 404)
}
