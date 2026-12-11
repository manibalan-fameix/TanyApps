// Live test: Tany Connect shop computers against a real database. A computer is connected only by the owner's approval, collects
// its key once, sees only its own shop, books and cancels online orders in step with Tany, and stops the moment it is removed.
// Runs only when TEST_DATABASE_URL points at a DISPOSABLE, migrated database (see docs/staging/neon-test-database.md).
import { randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()

describe.skipIf(!url)("Tany Connect shop computers (live database)", () => {
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  let scopedDb: typeof import("../lib/db/scoped").scopedDb
  let store: typeof import("../lib/erp/store")
  let devices: typeof import("../lib/erp/devices")
  let itemsRoute: typeof import("../app/api/erp/v1/items/route")
  let ordersRoute: typeof import("../app/api/erp/v1/orders/route")
  let ackRoute: typeof import("../app/api/erp/v1/orders/[code]/ack/route")
  let checkinRoute: typeof import("../app/api/erp/v1/agent/checkin/route")
  let rowsRoute: typeof import("../app/api/erp/v1/agent/rows/route")
  const tag = randomBytes(3).toString("hex")
  const shops: { id: string; rice: string }[] = []

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!)
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY ??= randomBytes(32).toString("base64")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    ;({ scopedDb } = await import("../lib/db/scoped"))
    store = await import("../lib/erp/store")
    devices = await import("../lib/erp/devices")
    itemsRoute = await import("../app/api/erp/v1/items/route")
    ordersRoute = await import("../app/api/erp/v1/orders/route")
    ackRoute = await import("../app/api/erp/v1/orders/[code]/ack/route")
    checkinRoute = await import("../app/api/erp/v1/agent/checkin/route")
    rowsRoute = await import("../app/api/erp/v1/agent/rows/route")
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    for (const n of ["a", "b"]) {
      const [d] = await unscopedDb.insert(s.dealers).values({ slug: `erpdev-${n}-${tag}`, displayName: n, industry: "retail", theme }).returning()
      const [rice] = await scopedDb(d.id).menuItems.insert({ name: "Sona Masoori 5kg", price: 400, stockQuantity: 5, details: { sku: "RICE5", hsn: "1006", gst: 5 } }).returning()
      shops.push({ id: d.id, rice: rice.id })
    }
  })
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

  /** The whole pairing as the computer and the owner do it. */
  async function pair(shopId: string, ip = "203.0.113.7") {
    const started = await devices.startPairing({ deviceName: "SHOP-PC", os: "Windows 10", agentVersion: "0.1.0" }, ip)
    expect(await devices.pollPairing(started.deviceCode)).toEqual({ status: "pending", opened: false, typeCode: false })
    // The signed-in owner opens the approval page: Tany Connect may now show its code. Approving still works.
    await devices.markPairingOpened(started.userCode, ip)
    expect(await devices.pollPairing(started.deviceCode)).toEqual({ status: "pending", opened: true, typeCode: false })
    expect(await devices.approvePairing(shopId, "owner-1", started.userCode)).toEqual({ ok: true, deviceName: "SHOP-PC" })
    const polled = await devices.pollPairing(started.deviceCode)
    expect(polled.status).toBe("approved")
    // The computer is told which shop it joined, to show in its window.
    expect(polled).toMatchObject({ shop: { name: expect.any(String), url: expect.stringContaining("://"), software: "TallyPrime" } })
    return { ...started, token: (polled as { token: string }).token }
  }

  it("pairs only with the owner's approval, hands the key over once, and tells the owner whether the network matched", async () => {
    const [a] = shops
    const started = await devices.startPairing({ deviceName: "SHOP-PC" }, "203.0.113.7")
    expect(started.userCode).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/)
    expect(await devices.viewPairing(started.userCode, "203.0.113.7")).toMatchObject({ deviceName: "SHOP-PC", sameNetwork: true, status: "pending" })
    expect(await devices.viewPairing(started.userCode, "198.51.100.1")).toMatchObject({ sameNetwork: false })
    // The pairing secret is not a key, before or after approval.
    expect((await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", started.deviceCode, {})).status).toBe(401)

    // Opened from another network: the computer shows its code for the owner to type.
    await devices.markPairingOpened(started.userCode, "198.51.100.1")
    expect(await devices.viewPairing(started.userCode, "203.0.113.7")).toMatchObject({ status: "opened_remote" })
    expect(await devices.pollPairing(started.deviceCode)).toEqual({ status: "pending", opened: true, typeCode: true })
    await devices.denyPairing(started.userCode)
    expect(await devices.pollPairing(started.deviceCode)).toEqual({ status: "denied" })
    // A refused code is never opened again.
    await devices.markPairingOpened(started.userCode, "203.0.113.7")
    expect(await devices.pollPairing(started.deviceCode)).toEqual({ status: "denied" })
    expect(await devices.approvePairing(a.id, "owner-1", started.userCode)).toMatchObject({ ok: false })

    const { deviceCode, token } = await pair(a.id)
    expect(token.startsWith("tany_dev_")).toBe(true)
    expect(await devices.pollPairing(deviceCode)).toEqual({ status: "expired" })
    expect((await store.getConnectionRow(a.id))?.provider).toBe("tally")
  })

  it("checks in with what it found, gets the owner's choices back, and Sync now once", async () => {
    const [a] = shops
    const { token } = await pair(a.id)
    await store.updateErpSettings(a.id, { desktop: { partyLedger: "Tany Online Customers", salesLedger: "Sales Account" }, safetyStock: 1 })
    await store.requestSync(a.id)
    const answer = await (await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", token, { agentVersion: "0.1.1", detected: { software: "TallyPrime", version: "5.0", reachable: true, company: "Sri Ganesh Traders", ledgers: ["Cash", "Sales Account", "Tany Online Customers"], itemCount: 1240 } })).json()
    expect(answer).toMatchObject({ paused: false, syncNow: true, settings: { pushOrders: true, safetyStock: 1, partyLedger: "Tany Online Customers", salesLedger: "Sales Account", voucherType: "Sales", numberPrefix: "TNY-" } })
    expect((await (await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", token, {})).json()).syncNow).toBe(false)
    const device = await devices.currentDevice(a.id)
    expect(device).toMatchObject({ name: "SHOP-PC", agentVersion: "0.1.1", online: true, detected: { company: "Sri Ganesh Traders", itemCount: 1240 } })
    expect((await store.getConnectionRow(a.id))?.accountLabel).toBe("TallyPrime · Sri Ganesh Traders")
  })

  it("keeps stock sold online aside, books the order once, then cancels it in Tally when cancelled in Tany", async () => {
    const [a, b] = shops
    const { token } = await pair(a.id)
    const other = await pair(b.id)
    await store.updateErpSettings(a.id, { safetyStock: 0 })
    const db = scopedDb(a.id)
    const [order] = await db.orders
      .insert({ code: `T${tag}1`, customerName: "Asha", customerPhone: "+919800000001", fulfilment: "delivery", lines: [{ itemId: a.rice, name: "Sona Masoori 5kg", portion: null, price: 420, qty: 2 }], subtotal: 840, total: 840, status: "confirmed" })
      .returning()

    expect(await (await call(itemsRoute, "POST", "/api/erp/v1/items", token, { items: [{ code: "RICE5", name: "Rice", stock: 30 }] })).json()).toMatchObject({ ok: true, updated: 1 })
    expect((await db.menuItems.select(eq(s.menuItems.id, a.rice)))[0].stockQuantity).toBe(28)

    const listed = (await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", token)).json()).orders
    expect(listed).toHaveLength(1)
    expect(listed[0]).toMatchObject({ code: order.code, action: "book", lines: [{ itemCode: "RICE5", qty: 2, hsn: "1006", gstRate: 5 }] })
    expect((await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", other.token)).json()).orders).toEqual([])
    expect((await call(ackRoute, "POST", `/api/erp/v1/orders/${order.code}/ack`, other.token, {}, { code: order.code })).status).toBe(404)

    // Tally refused it: the owner sees why, the units stay held, and it is offered again.
    await call(ackRoute, "POST", `/api/erp/v1/orders/${order.code}/ack`, token, { result: "failed", error: "Ledger 'Tany Online Customers' does not exist" }, { code: order.code })
    expect((await store.orderExports(a.id))[0]).toMatchObject({ status: "failed", lastError: "Ledger 'Tany Online Customers' does not exist" })
    expect((await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", token)).json()).orders).toHaveLength(1)

    await call(ackRoute, "POST", `/api/erp/v1/orders/${order.code}/ack`, token, { erpNumber: `TNY-${order.code}` }, { code: order.code })
    expect((await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", token)).json()).orders).toEqual([])
    await call(itemsRoute, "POST", "/api/erp/v1/items", token, { items: [{ code: "RICE5", name: "Rice", stock: 28 }] })
    expect((await db.menuItems.select(eq(s.menuItems.id, a.rice)))[0].stockQuantity).toBe(28)

    await db.orders.update({ status: "cancelled", updatedAt: new Date() }, eq(s.orders.id, order.id))
    const again = (await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", token)).json()).orders
    expect(again).toMatchObject([{ code: order.code, action: "cancel" }])
    await call(ackRoute, "POST", `/api/erp/v1/orders/${order.code}/ack`, token, { result: "cancelled" }, { code: order.code })
    expect((await (await call(ordersRoute, "GET", "/api/erp/v1/orders?pending=1", token)).json()).orders).toEqual([])
  })

  it("one computer per shop, and a removed or paused computer stops at once", async () => {
    const [a] = shops
    const first = await pair(a.id)
    const second = await pair(a.id)
    expect((await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", first.token, {})).status).toBe(401)
    expect((await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", second.token, {})).status).toBe(200)

    await store.updateErpSettings(a.id, { status: "paused" })
    expect((await (await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", second.token, {})).json()).paused).toBe(true)
    expect((await call(itemsRoute, "POST", "/api/erp/v1/items", second.token, { items: [{ code: "RICE5", name: "Rice", stock: 1 }] })).status).toBe(409)
    await store.updateErpSettings(a.id, { status: "connected" })

    const device = await devices.currentDevice(a.id)
    await devices.removeDevice(a.id, device!.id)
    expect((await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", second.token, {})).status).toBe(401)
    // A Tany API key is not a computer key.
    expect((await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", "tany_sk_whatever", {})).status).toBe(401)
  })

  it("Busy and other folder software: reads a stock report, and holds back only orders placed after it was saved", async () => {
    const [d] = await unscopedDb.insert(s.dealers).values({ slug: `erpdev-busy-${tag}`, displayName: "busy", industry: "retail", theme: { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const } }).returning()
    shops.push({ id: d.id, rice: "" })
    const db = scopedDb(d.id)
    const [soap] = await db.menuItems.insert({ name: "Lux Soap", price: 35, stockQuantity: 1, details: {} }).returning()
    const started = await devices.startPairing({ deviceName: "BUSY-PC" }, "203.0.113.9")
    expect(await devices.approvePairing(d.id, "owner-1", started.userCode, "busy")).toMatchObject({ ok: true })
    const token = ((await devices.pollPairing(started.deviceCode)) as { token: string }).token
    const answer = await (await call(checkinRoute, "POST", "/api/erp/v1/agent/checkin", token, {})).json()
    expect(answer.settings).toMatchObject({ software: "busy", reader: "folder", pushOrders: false, exportFolder: null })

    const report = (stock: number, savedAt: Date) => ({ file: { name: "stock.csv", modifiedAt: savedAt.toISOString() }, rows: [["Stock Status"], ["Item Name", "Closing Stock"], ["Lux Soap", `${stock} Pcs`], ["Grand Total", `${stock}`]] })
    expect((await call(rowsRoute, "POST", "/api/erp/v1/agent/rows", token, report(50, new Date()))).status).toBe(200)
    expect((await db.menuItems.select(eq(s.menuItems.id, soap.id)))[0].stockQuantity).toBe(50)

    await db.orders.insert({ code: `B${tag}1`, customerName: "Asha", customerPhone: "+919800000009", fulfilment: "pickup", lines: [{ itemId: soap.id, name: "Lux Soap", portion: null, price: 35, qty: 2 }], subtotal: 70, total: 70, status: "confirmed" })
    // Saved before the order: the order's units are held back.
    await call(rowsRoute, "POST", "/api/erp/v1/agent/rows", token, report(60, new Date(Date.now() - 60_000)))
    expect((await db.menuItems.select(eq(s.menuItems.id, soap.id)))[0].stockQuantity).toBe(58)
    // Saved after it: the report already counts the sale.
    await call(rowsRoute, "POST", "/api/erp/v1/agent/rows", token, report(47, new Date(Date.now() + 1000 * 0)))
    expect((await db.menuItems.select(eq(s.menuItems.id, soap.id)))[0].stockQuantity).toBe(47)

    // Unreadable: refused with a reason, stock kept. Tally keys cannot send reports.
    const bad = await call(rowsRoute, "POST", "/api/erp/v1/agent/rows", token, { file: { name: "notes.csv" }, rows: [["hello", "world"]] })
    expect(bad.status).toBe(422)
    expect((await bad.json()).message).toContain("could not find the headings")
    expect((await db.menuItems.select(eq(s.menuItems.id, soap.id)))[0].stockQuantity).toBe(47)
    const tally = await pair(shops[0].id)
    expect((await call(rowsRoute, "POST", "/api/erp/v1/agent/rows", tally.token, report(1, new Date()))).status).toBe(409)
  })
})
