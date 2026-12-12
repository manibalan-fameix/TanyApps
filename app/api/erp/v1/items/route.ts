import { z } from "zod"

import { apiCaller, apiJson } from "@/lib/erp/api-auth"
import { applyPushedItems } from "@/lib/erp/sync"

export const dynamic = "force-dynamic"

const money = z.union([z.number(), z.string()]).transform((v) => Number(String(v).replace(/[₹,\s]/g, ""))).pipe(z.number().min(0).max(100_000_000))

const itemSchema = z.object({
  code: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(200),
  price: money.optional(),
  mrp: money.optional(),
  stock: z.number().int().min(-1_000_000).max(100_000_000).nullable().optional(),
  barcode: z.string().trim().max(64).optional(),
  hsn: z.string().trim().max(16).optional(),
  gst: z.number().min(0).max(100).optional(),
  unit: z.string().trim().max(24).optional(),
  active: z.boolean().optional(),
  /** The item's group in the ERP (a Tally stock group): a new product goes into the category of this name. */
  group: z.string().trim().max(80).optional(),
})

const bodySchema = z.object({ items: z.array(itemSchema).min(1).max(1000) })

/**
 * POST /api/erp/v1/items — an ERP pushes items, prices and stock. Items are matched to the shop's products by code, then
 * barcode, then exact name; stock sold online and not yet acknowledged (see /orders) is kept aside. Up to 1000 per call.
 */
export async function POST(req: Request) {
  const caller = await apiCaller(req)
  if ("error" in caller) return caller.error
  let body: unknown
  try {
    body = await req.json()
  } catch {
    return apiJson({ error: "invalid_json" }, 400)
  }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    return apiJson({ error: "invalid_items", message: `${issue?.path.join(".") || "body"}: ${issue?.message ?? "invalid"}` }, 400)
  }
  const items = parsed.data.items.map((i) => ({
    externalId: i.code.toLowerCase(),
    code: i.code,
    name: i.name,
    price: i.price === undefined ? undefined : Math.round(i.price),
    mrp: i.mrp === undefined ? undefined : Math.round(i.mrp),
    stock: i.stock === undefined || i.stock === null ? i.stock : Math.max(0, i.stock),
    barcode: i.barcode,
    hsn: i.hsn,
    gst: i.gst,
    unit: i.unit,
    active: i.active,
    group: i.group,
  }))
  const counts = await applyPushedItems(caller.row, items, caller.device ? "agent" : "api")
  return apiJson({ ok: true, read: counts.read, updated: counts.updated, created: counts.created, unmatched: counts.unmatched })
}
