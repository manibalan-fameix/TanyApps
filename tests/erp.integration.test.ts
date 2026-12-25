// Live test: ERP connections against a real database. Items pushed or pulled update only their own shop's products, stock sold
// online is never handed back, an order is posted to the ERP once, and keys and webhook links only work for their own shop.
// Runs only when TEST_DATABASE_URL points at a DISPOSABLE, migrated database (see docs/staging/neon-test-database.md).
import { randomBytes } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()

describe.skipIf(!url)("ERP connections (live database)", () => {
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  let scopedDb: typeof import("../lib/db/scoped").scopedDb
  let store: typeof import("../lib/erp/store")
  let sync: typeof import("../lib/erp/sync")
  let itemsRoute: typeof import("../app/api/erp/v1/items/route")
  let ordersRoute: typeof import("../app/api/erp/v1/orders/route")
  let ackRoute: typeof import("../app/api/erp/v1/orders/[code]/ack/route")
  let hookRoute: typeof import("../app/api/webhooks/erp/[connectionId]/[token]/route")
  const tag = randomBytes(3).toString("hex")
  const shops: { id: string; key: string; rice: string; dal: string; connectionId: string }[] = []

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!)
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY ??= randomBytes(32).toString("base64")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    ;({ scopedDb } = await import("../lib/db/scoped"))
    store = await import("../lib/erp/store")
    sync = await import("../lib/erp/sync")
    itemsRoute = await import("../app/api/erp/v1/items/route")
    ordersRoute = await import("../app/api/erp/v1/orders/route")
    ackRoute = await import("../app/api/erp/v1/orders/[code]/ack/route")
    hookRoute = await import("../app/api/webhooks/erp/[connectionId]/[token]/route")
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    for (const n of ["a", "b"]) {
      const [d] = await unscopedDb.insert(s.dealers).values({ slug: `erp-${n}-${tag}`, displayName: n, industry: "retail", theme }).returning()
      const db = scopedDb(d.id)
      // Both shops sell "Sona Masoori 5kg" with the same code: a code means nothing outside its own shop.
      const [rice] = await db.menuItems.insert({ name: "Sona Masoori 5kg", price: 400, stockQuantity: 5, details: { sku: "RICE5" } }).returning()
      const [dal] = await db.menuItems.insert({ name: "Toor Dal 1kg", price: 150, stockQuantity: 3, details: { barcode: "8901" } }).returning()
      await db.menuItems.insert({ name: "Sugar", price: 45 })
      await db.menuItems.insert({ name: "sugar", price: 46 })
      const connectionId = await store.saveErpConnection({ dealerId: d.id, provider: "tany_api", credentials: {}, settings: { pullItems: true }, accountLabel: "Tany API" })
      shops.push({ id: d.id, key: await store.createApiKey(d.id, "vendor"), rice: rice.id, dal: dal.id, connectionId })
    }
  })
  afterEach(() => vi.unstubAllGlobals())
  afterAll(async () => {
    for (const shop of shops) await unscopedDb.delete(s.dealers).where(eq(s.dealers.id, shop.id))
    await pool.end()
    vi.unstubAllEnvs()
  })

  const call = (route: { POST?: (r: Request, c: never) => Promise<Response>; GET?: (r: Request, c: never) => Promise<Response> }, method: "GET" | "POST", path: string, key: string | null, body?: unknown, params?: object) =>
    (route[method] as (r: Request, c: unknown) => Promise<Response>)(
      new Request(`http://x${path}`, { method, headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }),
      { params: Promise.resolve(params ?? {}) },
    )
  const product = async (shop: (typeof shops)[number], id: string) => (await scopedDb(shop.id).menuItems.select(eq(s.menuItems.id, id)))[0]

  it("refuses calls without a valid key", async () => {
    expect((await call(itemsRoute, "POST", "/api/erp/v1/items", null, { items: [] })).status).toBe(401)
    expect((await call(itemsRoute, "POST", "/api/erp/v1/items", "tany_sk_nope", { items: [{ code: "A", name: "A" }] })).status).toBe(401)
  })

  it("applies pushed items to the caller's shop only: matched by code and barcode, ambiguous names left for the owner", async () => {
    const [a, b] = shops
    const res = await call(itemsRoute, "POST", "/api/erp/v1/items", a.key, {
      items: [
        { code: "RICE5", name: "Rice 5 kg", price: 420, mrp: 480, stock: 36, hsn: "1006", gst: 5 },
        { code: "TD1", name: "Dal", price: "155.4", stock: 12, barcode: "8901" },
        { code: "SUG", name: "Sugar", price: 48, stock: 9 },
      ],
    })
    expect(await res.json()).toEqual({ ok: true, read: 3, updated: 2, created: 0, unmatched: 1 })
    expect(await product(a, a.rice)).toMatchObject({ name: "Sona Masoori 5kg", price: 420, compareAtPrice: 480, stockQuantity: 36, isAvailable: true, details: { sku: "RICE5", hsn: "1006", gst: 5 } })
    expect(await product(a, a.dal)).toMatchObject({ price: 155, stockQuantity: 12 })
    expect(await product(b, b.rice)).toMatchObject({ price: 400, stockQuantity: 5 })
    const history = await scopedDb(a.id).stockAdjustments.select(eq(s.stockAdjustments.itemId, a.rice))
    expect(history.map((h) => [h.delta, h.quantityAfter])).toEqual([[31, 36]])
    const links = await store.itemLinks(a.id, a.connectionId)
    expect(links.filter((l) => !l.itemId).map((l) => l.externalCode)).toEqual(["SUG"])
  })

  it("adds new ERP items live in their group's category, keeps unpriced ones hidden until priced, and keeps them up to date", async () => {
    const [a, b] = shops
    const db = scopedDb(a.id)
    const first = await call(itemsRoute, "POST", "/api/erp/v1/items", a.key, {
      items: [
        { code: "TEA250", name: "Tea Powder 250g", price: 140, mrp: 150, stock: 7, gst: 5, unit: "pkt", group: "Beverages" },
        { code: "FEVI5", name: "Feviquick 5ml", stock: 25, group: "Stationery" },
      ],
    })
    expect(await first.json()).toMatchObject({ created: 2, unmatched: 0 })
    const named = async (name: string) => (await db.menuItems.select(eq(s.menuItems.name, name)))[0]
    const categories = new Map((await db.menuCategories.select()).map((c) => [c.id, c.name]))
    const tea = await named("Tea Powder 250g")
    expect(tea).toMatchObject({ published: true, price: 140, compareAtPrice: 150, stockQuantity: 7, isAvailable: true, details: { sku: "TEA250", gst: 5, unit: "pkt" } })
    expect(categories.get(tea.categoryId!)).toBe("Beverages")
    const fevi = await named("Feviquick 5ml")
    expect(fevi).toMatchObject({ published: false, price: 0, stockQuantity: 25, details: { awaitingPrice: true } })
    expect(categories.get(fevi.categoryId!)).toBe("Stationery")
    // Only shop a was touched.
    expect(await scopedDb(b.id).menuItems.select(eq(s.menuItems.name, "Tea Powder 250g"))).toHaveLength(0)

    // Later syncs: the unpriced item goes live once priced, and products made earlier get stock updates like any other.
    await call(itemsRoute, "POST", "/api/erp/v1/items", a.key, { items: [{ code: "FEVI5", name: "Feviquick 5ml", price: 12, stock: 20 }, { code: "TEA250", name: "Tea Powder 250g", stock: 3 }] })
    const priced = await named("Feviquick 5ml")
    expect(priced).toMatchObject({ published: true, price: 12, stockQuantity: 20 })
    expect(priced.details.awaitingPrice).toBeUndefined()
    expect((await named("Tea Powder 250g")).stockQuantity).toBe(3)
    expect(await db.menuCategories.select()).toHaveLength(categories.size)

    // Switched off: a new item waits to be matched instead.
    await unscopedDb.update(s.erpConnections).set({ settings: { pullItems: true, createMissing: false } }).where(eq(s.erpConnections.id, a.connectionId))
    const off = await call(itemsRoute, "POST", "/api/erp/v1/items", a.key, { items: [{ code: "GLUE", name: "Fevicol 50g", price: 30, stock: 4 }] })
    expect(await off.json()).toMatchObject({ created: 0, unmatched: 1 })
    expect(await named("Fevicol 50g")).toBeUndefined()
    await unscopedDb.update(s.erpConnections).set({ settings: { pullItems: true } }).where(eq(s.erpConnections.id, a.connectionId))
  })

  it("keeps stock sold online aside until the ERP acknowledges the order", async () => {
    const [a, b] = shops
    const db = scopedDb(a.id)
    const [order] = await db.orders
      .insert({ code: `E${tag}1`, customerName: "Asha", customerPhone: "+919800000001", fulfilment: "delivery", lines: [{ itemId: a.rice, name: "Sona Masoori 5kg", portion: null, price: 420, qty: 2 }], subtotal: 840, total: 840, status: "confirmed" })
      .returning()

    await call(itemsRoute, "POST", "/api/erp/v1/items", a.key, { items: [{ code: "RICE5", name: "Rice", stock: 30 }] })
    expect((await product(a, a.rice)).stockQuantity).toBe(28)

    const listed = await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", a.key)).json()
    expect(listed.orders).toHaveLength(1)
    expect(listed.orders[0]).toMatchObject({ code: order.code, customer: { name: "Asha", phone: "+919800000001" }, lines: [{ itemCode: "RICE5", qty: 2, price: 420 }], erp: { acknowledged: false } })
    expect((await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", b.key)).json()).orders).toEqual([])
    expect((await call(ackRoute, "POST", `/api/erp/v1/orders/${order.code}/ack`, b.key, {}, { code: order.code })).status).toBe(404)

    expect((await call(ackRoute, "POST", `/api/erp/v1/orders/${order.code}/ack`, a.key, { erpNumber: "SO-1" }, { code: order.code })).status).toBe(200)
    expect((await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", a.key)).json()).orders).toEqual([])
    // The ERP's number now includes the sale, so it is taken as it is.
    await call(itemsRoute, "POST", "/api/erp/v1/items", a.key, { items: [{ code: "RICE5", name: "Rice", stock: 28 }] })
    expect((await product(a, a.rice)).stockQuantity).toBe(28)
  })

  it("a webhook link marks only its own connection for sync, and a wrong secret is refused", async () => {
    const [a, b] = shops
    const token = await store.rotateWebhookToken(a.id, a.connectionId)
    // New connections ask for a first sync; clear that so only the webhook can set it.
    for (const shop of shops) await scopedDb(shop.id).erpConnections.update({ syncRequestedAt: null }, eq(s.erpConnections.id, shop.connectionId))
    expect((await hookRoute.POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ connectionId: a.connectionId, token: "wrong" }) })).status).toBe(404)
    expect((await hookRoute.POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ connectionId: b.connectionId, token }) })).status).toBe(404)
    expect((await hookRoute.POST(new Request("http://x", { method: "POST", body: "anything" }), { params: Promise.resolve({ connectionId: a.connectionId, token }) })).status).toBe(200)
    expect((await store.getConnectionRow(a.id))?.syncRequestedAt).toBeInstanceOf(Date)
    expect((await store.getConnectionRow(b.id))?.syncRequestedAt).toBeNull()
  })

  it("an ERPNext connection pulls stock, posts each accepted order once, and cancels it there when cancelled in Tany", async () => {
    const [, b] = shops
    await store.saveErpConnection({ dealerId: b.id, provider: "erpnext", credentials: { siteUrl: "https://b.erpnext.com", apiKey: "k", apiSecret: "s" }, settings: { pullItems: true, pushOrders: true, customerId: "Tany Online Orders" }, accountLabel: "B Ltd" })
    const db = scopedDb(b.id)
    const posted: unknown[] = []
    let cancelled = 0
    vi.stubGlobal(
      "fetch",
      vi.fn(async (u: string | URL, init?: RequestInit) => {
        const path = decodeURIComponent(new URL(u).pathname)
        const json = (v: unknown) => new Response(JSON.stringify(v), { status: 200, headers: { "content-type": "application/json" } })
        if (path.endsWith("/Item")) return json({ data: [{ name: "RICE5", item_name: "Rice", is_stock_item: 1 }] })
        if (path.endsWith("/Item Price")) return json({ data: [{ item_code: "RICE5", price_list_rate: 410 }] })
        if (path.endsWith("/Bin")) return json({ data: [{ item_code: "RICE5", actual_qty: 50, reserved_qty: 0 }] })
        if (path.endsWith("/Sales Order") && init?.method === "POST") {
          posted.push(JSON.parse(String(init.body)))
          return json({ data: { name: `SO-${posted.length}` } })
        }
        if (path.endsWith("/Sales Order")) return json({ data: posted.length ? [{ name: "SO-1" }] : [] })
        if (path.endsWith("frappe.client.cancel")) {
          cancelled++
          return json({ message: "ok" })
        }
        return json({})
      }),
    )
    // Placed after connecting: one unit is held until the ERP has it.
    const [order] = await db.orders
      .insert({ code: `E${tag}2`, customerName: "Ravi", customerPhone: "+919800000002", fulfilment: "pickup", lines: [{ itemId: b.rice, name: "Sona Masoori 5kg", portion: null, price: 410, qty: 1 }], subtotal: 410, total: 410, status: "new" })
      .returning()
    const row = (await store.getConnectionRow(b.id))!
    const first = await sync.syncConnection(row, "manual")
    expect(first).toMatchObject({ ok: true, finished: true, counts: { read: 1, updated: 1, ordersSent: 0 } })
    expect(await product(b, b.rice)).toMatchObject({ price: 410, stockQuantity: 49 })

    await db.orders.update({ status: "confirmed" }, eq(s.orders.id, order.id))
    const second = await sync.syncConnection((await store.getConnectionRow(b.id))!, "schedule")
    expect(second.counts.ordersSent).toBe(1)
    expect(posted).toHaveLength(1)
    expect(posted[0]).toMatchObject({ customer: "Tany Online Orders", po_no: order.code, items: [{ item_code: "RICE5", qty: 1, rate: 410 }] })
    const [exported] = await db.erpOrderExports.select(eq(s.erpOrderExports.orderId, order.id))
    expect(exported).toMatchObject({ status: "sent", externalNumber: "SO-1" })

    await sync.syncConnection((await store.getConnectionRow(b.id))!, "schedule")
    expect(posted).toHaveLength(1)

    await db.orders.update({ status: "cancelled" }, eq(s.orders.id, order.id))
    await sync.syncConnection((await store.getConnectionRow(b.id))!, "schedule")
    expect(cancelled).toBe(1)
    expect((await db.erpOrderExports.select(eq(s.erpOrderExports.orderId, order.id)))[0].status).toBe("cancel_sent")
    // Switching software dropped the shop's Tany API connection, so its key no longer works for items.
    expect((await call(itemsRoute, "POST", "/api/erp/v1/items", b.key, { items: [{ code: "X", name: "X" }] })).status).toBe(409)
  })

  it("an ERP that refuses the keys puts the connection in needs attention, with a message for the owner", async () => {
    const [, b] = shops
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })))
    const outcome = await sync.syncConnection((await store.getConnectionRow(b.id))!, "schedule")
    expect(outcome.ok).toBe(false)
    const row = await store.getConnectionRow(b.id)
    expect(row).toMatchObject({ status: "needs_attention", lastError: "ERPNext did not accept the keys. Check them, or connect again." })
    const runs = await unscopedDb.select().from(s.erpSyncRuns).where(and(eq(s.erpSyncRuns.dealerId, b.id), eq(s.erpSyncRuns.ok, false)))
    expect(runs).toHaveLength(1)
  })
})
