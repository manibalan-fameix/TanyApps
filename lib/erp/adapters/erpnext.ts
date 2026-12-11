import { erpJson, toRupees, toUnits } from "../http"
import { ErpError, type AdapterContext, type ErpAdapter, type PostedOrder } from "../types"

/**
 * ERPNext (Frappe) REST API with a user's API key and secret. Items come from Item, prices from Item Price in the chosen
 * selling price list, stock from Bin (actual minus reserved) in the chosen warehouse or all of them. Online orders become a
 * submitted Sales Order, or a Sales Invoice that updates stock, with Tany's order code in "Customer's PO" (po_no).
 */

export const ERPNEXT_ONLINE_CUSTOMER = "Tany Online Orders"
const PAGE = 200

async function api<T>(ctx: AdapterContext, path: string, init: { method?: string; query?: Record<string, unknown>; body?: unknown } = {}): Promise<T> {
  const query = new URLSearchParams(Object.entries(init.query ?? {}).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]))
  const qs = query.size ? `?${query}` : ""
  return erpJson<T>(`${ctx.credentials.siteUrl}${path}${qs}`, {
    method: init.method,
    headers: { Authorization: `token ${ctx.credentials.apiKey}:${ctx.credentials.apiSecret}` },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    label: "ERPNext",
  })
}

const resource = (doctype: string) => `/api/resource/${encodeURIComponent(doctype)}`

type ItemRow = { name: string; item_name: string; stock_uom?: string; disabled?: number; is_stock_item?: number; standard_rate?: number }

const isoDay = (d: Date) => new Date(d.getTime() + 5.5 * 3600_000).toISOString().slice(0, 10)

export const erpnextAdapter: ErpAdapter = {
  async test(ctx) {
    const who = await api<{ message?: string }>(ctx, "/api/method/frappe.auth.get_logged_user")
    if (!who.message) throw new ErpError("ERPNext did not accept the keys.", "auth")
    const company = await api<{ data?: { name: string }[] }>(ctx, resource("Company"), { query: { fields: ["name"], limit_page_length: "1" } })
    const found = await api<{ data?: { name: string }[] }>(ctx, resource("Customer"), { query: { filters: [["customer_name", "=", ERPNEXT_ONLINE_CUSTOMER]], fields: ["name"] } })
    let customerId = found.data?.[0]?.name
    if (!customerId) {
      const made = await api<{ data?: { name: string } }>(ctx, resource("Customer"), { method: "POST", body: { customer_name: ERPNEXT_ONLINE_CUSTOMER, customer_type: "Individual" } })
      customerId = made.data?.name
    }
    if (ctx.credentials.warehouse) {
      const wh = await api<{ data?: { name: string }[] }>(ctx, resource("Warehouse"), { query: { filters: [["name", "=", ctx.credentials.warehouse]], fields: ["name"] } })
      if (!wh.data?.length) throw new ErpError(`ERPNext has no warehouse called "${ctx.credentials.warehouse}".`, "data")
    }
    return { accountLabel: company.data?.[0]?.name ?? new URL(ctx.credentials.siteUrl).hostname, settings: { customerId, warehouseId: ctx.credentials.warehouse || undefined } }
  },

  async pull(ctx, page) {
    const start = Math.max(0, Number(page ?? 0) || 0)
    const rows = await api<{ data?: ItemRow[] }>(ctx, resource("Item"), {
      query: { fields: ["name", "item_name", "stock_uom", "disabled", "is_stock_item", "standard_rate"], filters: [["is_sales_item", "=", 1], ["has_variants", "=", 0]], order_by: "name asc", limit_start: String(start), limit_page_length: String(PAGE) },
    })
    const items = rows.data ?? []
    if (!items.length) return { items: [], next: null }
    const codes = items.map((i) => i.name)

    const priceList = ctx.credentials.priceList || "Standard Selling"
    const prices = await api<{ data?: { item_code: string; price_list_rate: number }[] }>(ctx, resource("Item Price"), {
      query: { fields: ["item_code", "price_list_rate"], filters: [["price_list", "=", priceList], ["item_code", "in", codes]], limit_page_length: "0" },
    })
    const priceOf = new Map((prices.data ?? []).map((p) => [p.item_code, p.price_list_rate]))

    const binFilters: unknown[] = [["item_code", "in", codes]]
    if (ctx.settings.warehouseId) binFilters.push(["warehouse", "=", ctx.settings.warehouseId])
    const bins = await api<{ data?: { item_code: string; actual_qty: number; reserved_qty?: number }[] }>(ctx, resource("Bin"), { query: { fields: ["item_code", "actual_qty", "reserved_qty"], filters: binFilters, limit_page_length: "0" } })
    const stockOf = new Map<string, number>()
    for (const b of bins.data ?? []) stockOf.set(b.item_code, (stockOf.get(b.item_code) ?? 0) + (b.actual_qty ?? 0) - (b.reserved_qty ?? 0))

    return {
      items: items.map((i) => ({
        externalId: i.name,
        code: i.name,
        name: i.item_name || i.name,
        price: toRupees(priceOf.get(i.name) ?? i.standard_rate),
        stock: i.is_stock_item ? (toUnits(stockOf.get(i.name) ?? 0) ?? 0) : undefined,
        unit: i.stock_uom || undefined,
        active: !i.disabled,
      })),
      next: items.length < PAGE ? null : String(start + PAGE),
    }
  },

  async findOrder(ctx, code) {
    const doctype = ctx.settings.orderDocument === "invoice" ? "Sales Invoice" : "Sales Order"
    const found = await api<{ data?: { name: string }[] }>(ctx, resource(doctype), { query: { filters: [["po_no", "=", code], ["docstatus", "!=", 2]], fields: ["name"] } })
    const name = found.data?.[0]?.name
    return name ? { externalId: `${doctype === "Sales Invoice" ? "inv" : "so"}:${name}`, number: name } : null
  },

  async pushOrder(ctx, order): Promise<PostedOrder> {
    if (!ctx.settings.customerId) throw new ErpError(`Reconnect ERPNext so Tanyverse can make the "${ERPNEXT_ONLINE_CUSTOMER}" customer.`, "auth")
    const date = isoDay(order.createdAt)
    const items = order.lines.map((l) => ({ item_code: l.externalId, qty: l.qty, rate: l.price, delivery_date: date, ...(ctx.settings.warehouseId ? { warehouse: ctx.settings.warehouseId } : {}) }))
    const common = { customer: ctx.settings.customerId, po_no: order.code, items, docstatus: 1, ...(order.discount > 0 ? { apply_discount_on: "Grand Total", discount_amount: order.discount } : {}), ...(ctx.settings.warehouseId ? { set_warehouse: ctx.settings.warehouseId } : {}) }
    if (ctx.settings.orderDocument === "invoice") {
      const made = await api<{ data?: { name: string } }>(ctx, resource("Sales Invoice"), { method: "POST", body: { ...common, posting_date: date, set_posting_time: 1, update_stock: 1 } })
      if (!made.data?.name) throw new ErpError("ERPNext did not return the invoice.")
      return { externalId: `inv:${made.data.name}`, number: made.data.name }
    }
    const made = await api<{ data?: { name: string } }>(ctx, resource("Sales Order"), { method: "POST", body: { ...common, transaction_date: date, delivery_date: date } })
    if (!made.data?.name) throw new ErpError("ERPNext did not return the sales order.")
    return { externalId: `so:${made.data.name}`, number: made.data.name }
  },

  async cancelOrder(ctx, posted) {
    const doctype = posted.externalId.startsWith("inv:") ? "Sales Invoice" : "Sales Order"
    await api(ctx, "/api/method/frappe.client.cancel", { method: "POST", body: { doctype, name: posted.externalId.replace(/^(so|inv):/, "") } })
  },
}
