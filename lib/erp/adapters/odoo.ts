import { erpJson, toRupees, toUnits } from "../http"
import { ErpError, type AdapterContext, type ErpAdapter, type PostedOrder } from "../types"

/**
 * Odoo, Online or self-hosted. Odoo 19 added the JSON-2 API (/json/2/<model>/<method>, bearer API key) and is retiring the
 * older /jsonrpc endpoint, so Tany tries JSON-2 first and falls back to /jsonrpc for older versions; the working one is
 * remembered in the encrypted credentials.
 *
 * Products come from product.product (saleable ones), stock from qty_available minus outgoing_qty in the chosen warehouse. Online orders become
 * a confirmed sale.order with Tany's order code as the customer reference.
 */

export const ODOO_ONLINE_CUSTOMER = "Tany Online Orders"
const PAGE = 200

type Transport = "json2" | "jsonrpc"
type Kw = Record<string, unknown>

async function json2<T>(ctx: AdapterContext, model: string, method: string, body: Kw): Promise<T> {
  return erpJson<T>(`${ctx.credentials.url}/json/2/${model}/${method}`, {
    method: "POST",
    headers: { Authorization: `bearer ${ctx.credentials.apiKey}`, "X-Odoo-Database": ctx.credentials.database },
    body: JSON.stringify(body),
    label: "Odoo",
  })
}

type RpcAnswer<T> = { result?: T; error?: { message?: string; data?: { message?: string; name?: string } } }

async function rpc<T>(ctx: AdapterContext, service: string, method: string, args: unknown[]): Promise<T> {
  const answer = await erpJson<RpcAnswer<T>>(`${ctx.credentials.url}/jsonrpc`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", method: "call", params: { service, method, args }, id: Date.now() }), label: "Odoo" })
  if (answer.error) {
    const name = answer.error.data?.name ?? ""
    const message = (answer.error.data?.message ?? answer.error.message ?? "request refused").slice(0, 200)
    throw new ErpError(`Odoo: ${message}`, /AccessDenied|AccessError/.test(name) ? "auth" : "data")
  }
  return answer.result as T
}

/** Which API this Odoo speaks, and for /jsonrpc the user id. Worked out once and kept. */
async function session(ctx: AdapterContext): Promise<{ transport: Transport; uid: number }> {
  const c = ctx.credentials
  if (c.transport === "json2") return { transport: "json2", uid: 0 }
  if (c.transport === "jsonrpc" && Number(c.uid) > 0) return { transport: "jsonrpc", uid: Number(c.uid) }
  try {
    await json2(ctx, "res.users", "context_get", {})
    await ctx.saveCredentials({ ...c, transport: "json2" })
    return { transport: "json2", uid: 0 }
  } catch (error) {
    // 404 (no JSON-2 here) shows as a data error; anything that is about the keys is final.
    if (error instanceof ErpError && error.kind === "auth") throw error
  }
  const uid = await rpc<number | false>(ctx, "common", "authenticate", [c.database, c.login, c.apiKey, {}])
  if (!uid) throw new ErpError("Odoo did not accept the login and API key.", "auth")
  await ctx.saveCredentials({ ...c, transport: "jsonrpc", uid: String(uid) })
  return { transport: "jsonrpc", uid }
}

/** One Odoo model call in either API. `ids` is the record set for methods like action_confirm. */
async function call<T>(ctx: AdapterContext, model: string, method: string, opts: { ids?: number[]; args?: unknown[]; kw?: Kw } = {}): Promise<T> {
  const s = await session(ctx)
  if (s.transport === "json2") return json2<T>(ctx, model, method, { ...(opts.ids ? { ids: opts.ids } : {}), ...(opts.kw ?? {}) })
  const args = opts.ids ? [opts.ids, ...(opts.args ?? [])] : (opts.args ?? [])
  return rpc<T>(ctx, "object", "execute_kw", [ctx.credentials.database, s.uid, ctx.credentials.apiKey, model, method, args, opts.kw ?? {}])
}

async function searchRead<T>(ctx: AdapterContext, model: string, domain: unknown[], fields: string[], extra: Kw = {}): Promise<T[]> {
  const s = await session(ctx)
  if (s.transport === "json2") return call<T[]>(ctx, model, "search_read", { kw: { domain, fields, ...extra } })
  return call<T[]>(ctx, model, "search_read", { args: [domain], kw: { fields, ...extra } })
}

async function create(ctx: AdapterContext, model: string, vals: Kw): Promise<number> {
  const s = await session(ctx)
  if (s.transport === "json2") return (await call<number[]>(ctx, model, "create", { kw: { vals_list: [vals] } }))[0]
  return call<number>(ctx, model, "create", { args: [vals] })
}

/** Odoo 18 tracks stock per product with is_storable; older versions use type "product". */
async function storableField(ctx: AdapterContext): Promise<"is_storable" | "type"> {
  if (ctx.credentials.storable === "is_storable" || ctx.credentials.storable === "type") return ctx.credentials.storable
  const s = await session(ctx)
  const kw = { allfields: ["is_storable"], attributes: ["type"] }
  const fields = await call<Record<string, unknown>>(ctx, "product.product", "fields_get", s.transport === "json2" ? { kw } : { args: [], kw })
  const storable = fields && "is_storable" in fields ? "is_storable" : "type"
  await ctx.saveCredentials({ ...ctx.credentials, storable })
  return storable
}

type ProductRow = { id: number; default_code: string | false; name: string; list_price: number; qty_available?: number; outgoing_qty?: number; barcode: string | false; uom_id: [number, string] | false; type: string; is_storable?: boolean }

const context = (ctx: AdapterContext) => (ctx.settings.warehouseId ? { context: { warehouse: Number(ctx.settings.warehouseId) } } : {})

export const odooAdapter: ErpAdapter = {
  async test(ctx) {
    await session(ctx)
    const company = await searchRead<{ name: string }>(ctx, "res.company", [], ["name"], { limit: 1 })
    let partner = (await searchRead<{ id: number }>(ctx, "res.partner", [["name", "=", ODOO_ONLINE_CUSTOMER]], ["id"], { limit: 1 }))[0]?.id
    partner ??= await create(ctx, "res.partner", { name: ODOO_ONLINE_CUSTOMER })
    await storableField(ctx)
    const warehouses = await searchRead<{ id: number; name: string }>(ctx, "stock.warehouse", [], ["id", "name"], { limit: 20 }).catch(() => [])
    const chosen = ctx.credentials.warehouseId
    if (chosen && !warehouses.some((w) => String(w.id) === chosen)) throw new ErpError(`Odoo has no warehouse with ID ${chosen}.`, "data")
    return {
      accountLabel: company[0]?.name ?? new URL(ctx.credentials.url).hostname,
      settings: { customerId: String(partner), warehouseId: chosen || undefined, orderDocument: "sales_order" },
      warehouses: warehouses.map((w) => ({ id: String(w.id), name: w.name })),
    }
  },

  async pull(ctx, page) {
    const offset = Math.max(0, Number(page ?? 0) || 0)
    const storable = await storableField(ctx)
    const fields = ["id", "default_code", "name", "list_price", "qty_available", "outgoing_qty", "barcode", "uom_id", "type", ...(storable === "is_storable" ? ["is_storable"] : [])]
    const rows = await searchRead<ProductRow>(ctx, "product.product", [["sale_ok", "=", true]], fields, { limit: PAGE, offset, order: "id asc", ...context(ctx) })
    return {
      items: rows
        .filter((p) => p.type !== "service")
        .map((p) => {
          const tracked = storable === "is_storable" ? !!p.is_storable : p.type === "product"
          return {
            externalId: String(p.id),
            code: p.default_code || String(p.id),
            name: p.name,
            price: toRupees(p.list_price),
            // On hand minus what confirmed orders (Tany's included) will take out: confirming a sale.order does not lower qty_available.
            stock: tracked ? toUnits((p.qty_available ?? 0) - (p.outgoing_qty ?? 0)) : undefined,
            barcode: p.barcode || undefined,
            unit: p.uom_id ? p.uom_id[1] : undefined,
          }
        }),
      next: rows.length < PAGE ? null : String(offset + PAGE),
    }
  },

  async findOrder(ctx, code) {
    const found = await searchRead<{ id: number; name: string }>(ctx, "sale.order", [["client_order_ref", "=", code], ["state", "!=", "cancel"]], ["id", "name"], { limit: 1 })
    return found[0] ? { externalId: String(found[0].id), number: found[0].name } : null
  },

  async pushOrder(ctx, order): Promise<PostedOrder> {
    const partner = Number(ctx.settings.customerId)
    if (!partner) throw new ErpError(`Reconnect Odoo so Tanyverse can make the "${ODOO_ONLINE_CUSTOMER}" customer.`, "auth")
    const extras = [order.deliveryFee ? `Delivery ₹${order.deliveryFee}` : "", order.discount ? `Discount ₹${order.discount}` : ""].filter(Boolean).join(" · ")
    const id = await create(ctx, "sale.order", {
      partner_id: partner,
      client_order_ref: order.code,
      ...(ctx.settings.warehouseId ? { warehouse_id: Number(ctx.settings.warehouseId) } : {}),
      order_line: order.lines.map((l) => [0, 0, { product_id: Number(l.externalId), product_uom_qty: l.qty, price_unit: l.price }]),
      note: [`Tany online order ${order.code}`, order.customerName, order.customerPhone, order.address ?? "", extras].filter(Boolean).join("\n"),
    })
    await call(ctx, "sale.order", "action_confirm", { ids: [id] })
    const [row] = await searchRead<{ name: string }>(ctx, "sale.order", [["id", "=", id]], ["name"], { limit: 1 })
    return { externalId: String(id), number: row?.name ?? String(id) }
  },

  async cancelOrder(ctx, posted) {
    await call(ctx, "sale.order", "action_cancel", { ids: [Number(posted.externalId)] })
  },
}
