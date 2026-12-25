import { afterEach, describe, expect, it, vi } from "vitest"

import { erpnextAdapter } from "../lib/erp/adapters/erpnext"
import { jsonToItems, mapColumns, parseCsv, rowsToItems, sheetExportUrl, feedAdapter } from "../lib/erp/adapters/feed"
import { odooAdapter } from "../lib/erp/adapters/odoo"
import { isZohoAccountsServer, zohoAdapter } from "../lib/erp/adapters/zoho"
import { buildMatchIndex, categoryNameFor, hasCandidates, matchItem, newShopItem, pendingUnits, planItemUpdate, type ShopItem } from "../lib/erp/apply"
import { nextAction } from "../lib/erp/api-orders"
import { cleanDetected, newUserCode, normalizeUserCode } from "../lib/erp/devices"
import { desktopRowsToItems, findHeadingRow, reportNumber } from "../lib/erp/desktop-file"
import { connectDownloads, windowsKind } from "../lib/erp/downloads"
import { stockGodownsInEffect } from "../lib/erp/godowns"
import { checkPublicUrl, toRupees, toUnits } from "../lib/erp/http"
import { AGENT_PROVIDERS, ERP_PROFILES, ERP_PROVIDERS, agentReader, parseErpInput } from "../lib/erp/profiles"
import { ErpError, type AdapterContext } from "../lib/erp/types"

afterEach(() => vi.unstubAllGlobals())

describe("links owners paste are fetched only from the public internet", () => {
  it.each(["https://shop.erpnext.com", "https://docs.google.com/spreadsheets/d/abc/edit", "https://8.8.8.8/x.csv", "https://[2606:4700::1111]/a"])("allows %s", (u) => {
    expect(() => checkPublicUrl(u)).not.toThrow()
  })
  it.each([
    "http://shop.erpnext.com",
    "https://localhost:3000",
    "https://127.0.0.1/x",
    "https://10.0.0.5/x",
    "https://172.16.4.1/x",
    "https://192.168.1.10:9000/",
    "https://169.254.169.254/latest/meta-data",
    "https://100.64.0.1/",
    "https://[::1]/",
    "https://[fd00::1]/",
    "https://[::ffff:127.0.0.1]/",
    "https://[::ffff:7f00:1]/",
    "https://[::ffff:a9fe:a9fe]/",
    "https://[::127.0.0.1]/",
    "https://2130706433/",
    "https://0x7f.1/",
    "https://tally.local/",
    "https://intranet/",
    "https://box.tail1234.ts.net/",
    "https://user:pass@example.com/",
    "ftp://example.com/file.csv",
    "not a link",
  ])("refuses %s", (u) => {
    expect(() => checkPublicUrl(u)).toThrow(ErpError)
  })
})

describe("numbers from ERPs", () => {
  it("reads rupees from the ways ERPs write them", () => {
    expect(toRupees("1,299.50")).toBe(1300)
    expect(toRupees("₹ 99")).toBe(99)
    expect(toRupees("Rs. 45")).toBe(45)
    expect(toRupees(12.4)).toBe(12)
    expect(toRupees("")).toBeNull()
    expect(toRupees("abc")).toBeNull()
    expect(toRupees(-5)).toBeNull()
  })
  it("treats negative ERP stock as none and drops part units", () => {
    expect(toUnits(-3)).toBe(0)
    expect(toUnits("12.9")).toBe(12)
    expect(toUnits("1,200")).toBe(1200)
    expect(toUnits(null)).toBeNull()
  })
})

describe("Paste a link: sheets, CSV and JSON", () => {
  it("parses quoted CSV with commas, quotes and line breaks inside fields", () => {
    const rows = parseCsv('﻿Item code,Name,Price\r\nA1,"Rice, 5 kg","1,200"\nB2,"Say ""hi""",10\n"C3","two\nlines",5\n\n')
    expect(rows).toEqual([["Item code", "Name", "Price"], ["A1", "Rice, 5 kg", "1,200"], ["B2", 'Say "hi"', "10"], ["C3", "two\nlines", "5"]])
  })
  it("reads tab-separated files too", () => {
    expect(parseCsv("code\tname\nX\tSoap\n")).toEqual([["code", "name"], ["X", "Soap"]])
  })
  it("turns Google Sheets links as people copy them into the CSV export of the same tab", () => {
    expect(sheetExportUrl("https://docs.google.com/spreadsheets/d/1AbC_d-9/edit#gid=42")).toBe("https://docs.google.com/spreadsheets/d/1AbC_d-9/export?format=csv&gid=42")
    expect(sheetExportUrl("https://docs.google.com/spreadsheets/d/1AbC/edit?usp=sharing")).toBe("https://docs.google.com/spreadsheets/d/1AbC/export?format=csv&gid=0")
    expect(sheetExportUrl("https://example.com/stock.csv")).toBe("https://example.com/stock.csv")
  })
  it("recognises the column names Tally, Busy, Marg and Vyapar exports use", () => {
    const cols = mapColumns(["Stock Item", "Particulars", "Closing Qty", "Rate", "M.R.P.", "HSN/SAC", "GST Rate", "UOM", "Barcode"])
    expect(cols).toEqual({ code: 0, name: 1, stock: 2, price: 3, mrp: 4, hsn: 5, gst: 6, unit: 7, barcode: 8 })
  })
  it("lets the owner's own column names win", () => {
    expect(mapColumns(["SKU", "Qty Left", "Our price"], { stock: "qty left" })).toMatchObject({ code: 0, stock: 1, price: 2 })
  })
  it("builds items, skipping blank rows and duplicate codes", () => {
    const items = rowsToItems([["Code", "Name", "Price", "MRP", "Stock", "GST %"], ["R5", "Rice 5kg", "420", "480", "36", "5%"], ["", "", "", "", "", ""], ["r5", "Duplicate", "1", "", "1", ""], ["", "Loose sugar", "48", "", "", ""]])
    expect(items).toEqual([
      { externalId: "r5", code: "R5", name: "Rice 5kg", price: 420, mrp: 480, stock: 36, barcode: undefined, hsn: undefined, gst: 5, unit: undefined },
      { externalId: "loose sugar", code: "Loose sugar", name: "Loose sugar", price: 48, mrp: null, stock: null, barcode: undefined, hsn: undefined, gst: undefined, unit: undefined },
    ])
  })
  it("leaves stock untouched when the sheet has no stock column", () => {
    expect(rowsToItems([["Name", "Price"], ["Soap", "40"]])[0].stock).toBeUndefined()
  })
  it("asks for a heading row when there is no name or code column", () => {
    expect(() => rowsToItems([["foo", "bar"], ["1", "2"]])).toThrow(/heading row/)
  })
  it("reads JSON lists, bare or wrapped", () => {
    expect(jsonToItems([{ sku: "A", name: "Apple", price: 10, stock: 3 }])[0]).toMatchObject({ code: "A", price: 10, stock: 3 })
    expect(jsonToItems({ items: [{ code: "B", title: "Bread", rate: "35.5" }] })[0]).toMatchObject({ code: "B", name: "Bread", price: 36 })
    expect(() => jsonToItems({ nope: 1 })).toThrow(ErpError)
  })
  it("does nothing when the file has not changed since the last read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Code,Name,Stock\nA,Apple,3\n", { status: 200, headers: { "content-type": "text/csv" } })))
    const ctx = fakeCtx({ url: "https://example.com/stock.csv" })
    const first = await feedAdapter.pull(ctx, null, null)
    expect(first.items).toHaveLength(1)
    const again = await feedAdapter.pull(ctx, null, first.memo ?? null)
    expect(again).toMatchObject({ items: [], unchanged: true })
  })
  it("explains a Google Sheet that is not shared", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html><body>Sign in</body></html>", { status: 200, headers: { "content-type": "text/html" } })))
    await expect(feedAdapter.test(fakeCtx({ url: "https://docs.google.com/spreadsheets/d/x/edit" }))).rejects.toThrow(/Anyone with the link/)
  })
  it("refuses a redirect into a private address", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } })))
    await expect(feedAdapter.pull(fakeCtx({ url: "https://example.com/a.csv" }), null, null)).rejects.toThrow(ErpError)
  })
})

const shop = (over: Partial<ShopItem> & { id: string }): ShopItem => ({ name: "Item", price: 100, compareAtPrice: null, stockQuantity: 10, isAvailable: true, details: {}, ...over })

describe("matching ERP items to products", () => {
  const items = [shop({ id: "p1", name: "Sona Masoori 5kg", details: { sku: "RICE5" } }), shop({ id: "p2", name: "Toor Dal 1kg", details: { barcode: "8901234567890" } }), shop({ id: "p3", name: "Sugar" }), shop({ id: "p4", name: "sugar " }), shop({ id: "p5", name: "Tea" })]
  it("matches by item code, then barcode, then exact name", () => {
    const index = buildMatchIndex(items, new Set())
    expect(matchItem({ externalId: "1", code: "rice5", name: "x" }, index)).toBe("p1")
    expect(matchItem({ externalId: "2", code: "TD1", name: "x", barcode: "8901234567890" }, index)).toBe("p2")
    expect(matchItem({ externalId: "3", code: "T", name: "TEA" }, index)).toBe("p5")
  })
  it("never guesses between two products with the same name", () => {
    expect(matchItem({ externalId: "4", code: "S", name: "Sugar" }, buildMatchIndex(items, new Set()))).toBeNull()
  })
  it("does not give one product to two ERP items, or reuse a linked one", () => {
    const index = buildMatchIndex(items, new Set(["p5"]))
    expect(matchItem({ externalId: "1", code: "RICE5", name: "x" }, index)).toBe("p1")
    expect(matchItem({ externalId: "9", code: "z", name: "Sona Masoori 5kg" }, index)).toBeNull()
    expect(matchItem({ externalId: "3", code: "T", name: "Tea" }, index)).toBeNull()
  })
})

describe("the stock rule: the ERP's number minus what was sold online and not yet in the ERP", () => {
  it("counts units in orders the ERP does not know yet", () => {
    const held = pendingUnits(
      [
        { id: "o1", lines: [{ itemId: "p1", name: "", portion: null, price: 1, qty: 2 }, { itemId: "p1", name: "", portion: "big", price: 1, qty: 1 }] },
        { id: "o2", lines: [{ itemId: "p1", name: "", portion: null, price: 1, qty: 5 }] },
      ],
      new Set(["o2"]),
    )
    expect(held.get("p1")).toBe(3)
  })
  it("takes held units off, so a sync never puts back a unit already sold", () => {
    expect(planItemUpdate(shop({ id: "p", stockQuantity: 7 }), { externalId: "x", code: "", name: "x", stock: 10 }, 3)).toBeNull()
    expect(planItemUpdate(shop({ id: "p", stockQuantity: 7 }), { externalId: "x", code: "x", name: "x", stock: 12 }, 3)).toEqual({ stockQuantity: 9, details: { sku: "x" } })
  })
  it("marks a product sold out at zero, and back on when stock returns", () => {
    expect(planItemUpdate(shop({ id: "p", stockQuantity: 2 }), { externalId: "x", code: "", name: "x", stock: 1 }, 4)).toEqual({ stockQuantity: 0, isAvailable: false })
    expect(planItemUpdate(shop({ id: "p", stockQuantity: 0, isAvailable: false }), { externalId: "x", code: "", name: "x", stock: 5 }, 0)).toEqual({ stockQuantity: 5, isAvailable: true })
  })
  it("sets price, MRP as the was-price only when higher, and tax facts, keeping Tany's own details", () => {
    const current = shop({ id: "p", price: 100, compareAtPrice: 150, details: { brand: "Own", sku: "A" } })
    expect(planItemUpdate(current, { externalId: "x", code: "A", name: "x", price: 120, mrp: 110, hsn: "1006", gst: 5 }, 0)).toEqual({ price: 120, compareAtPrice: null, details: { brand: "Own", sku: "A", hsn: "1006", gst: 5 } })
  })
  it("leaves stock alone when the ERP does not track it, and hides items the ERP made inactive", () => {
    expect(planItemUpdate(shop({ id: "p" }), { externalId: "x", code: "", name: "x", stock: null }, 0)).toBeNull()
    expect(planItemUpdate(shop({ id: "p" }), { externalId: "x", code: "", name: "x", active: false }, 0)).toEqual({ isAvailable: false })
  })
  it("keeps the owner's safety stock back for the counter", () => {
    expect(planItemUpdate(shop({ id: "p", stockQuantity: 9 }), { externalId: "x", code: "", name: "x", stock: 10 }, 0, 1)).toBeNull()
    expect(planItemUpdate(shop({ id: "p", stockQuantity: 9 }), { externalId: "x", code: "", name: "x", stock: 3 }, 1, 2)).toEqual({ stockQuantity: 0, isAvailable: false })
  })
  it("adds a new ERP item live, in its group's category, with the ERP's figures", () => {
    expect(newShopItem({ externalId: "x", code: "N1", name: "New", price: 50, mrp: 60, stock: 4, gst: 18, unit: "Nos" }, "cat-1")).toEqual({
      name: "New",
      price: 50,
      compareAtPrice: 60,
      stockQuantity: 4,
      isAvailable: true,
      details: { sku: "N1", gst: 18, unit: "Nos" },
      published: true,
      categoryId: "cat-1",
    })
    expect(newShopItem({ externalId: "x", code: "N1", name: "New", price: 50, stock: 0 })).toMatchObject({ published: true, isAvailable: false, categoryId: null })
  })
  it("keeps a new item without a selling price hidden until it has one, so nothing sells at ₹0", () => {
    expect(newShopItem({ externalId: "x", code: "F5", name: "Feviquick 5ml", stock: 25 })).toMatchObject({ published: false, price: 0, details: { sku: "F5", awaitingPrice: true } })
    expect(newShopItem({ externalId: "x", code: "F5", name: "Feviquick 5ml", price: 0, stock: 25 })).toMatchObject({ published: false })
  })
  it("names categories after ERP groups, but not Tally's top group", () => {
    expect(categoryNameFor("  Snacks   &  Beverages ")).toBe("Snacks & Beverages")
    expect(categoryNameFor("Primary")).toBeNull()
    expect(categoryNameFor("")).toBeNull()
    expect(categoryNameFor(undefined)).toBeNull()
    expect(categoryNameFor("x".repeat(60))).toHaveLength(40)
  })
  it("never adds an item the owner must choose for (two products share its name)", () => {
    const index = buildMatchIndex([shop({ id: "s1", name: "Sugar" }), shop({ id: "s2", name: "sugar" })], new Set())
    const sugar = { externalId: "sug", code: "SUG", name: "Sugar" }
    expect(matchItem(sugar, index)).toBeNull()
    expect(hasCandidates(sugar, index)).toBe(true)
    expect(hasCandidates({ externalId: "f", code: "F5", name: "Feviquick 5ml" }, index)).toBe(false)
  })
})

describe("connect form", () => {
  it("lists ten or more ERPs, with the phase 1 ones live", () => {
    expect(ERP_PROVIDERS.length).toBeGreaterThanOrEqual(12)
    expect(ERP_PROVIDERS.filter((p) => ERP_PROFILES[p].availability === "live").sort()).toEqual(["busy", "desktop_file", "erpnext", "feed", "marg", "odoo", "tally", "tany_api", "zoho_books", "zoho_inventory"])
  })
  it("checks required fields and https links, and trims", () => {
    expect(parseErpInput({ provider: "erpnext", credentials: { siteUrl: "https://a.erpnext.com/", apiKey: " k ", apiSecret: "s" } })).toEqual({ ok: true, provider: "erpnext", credentials: { siteUrl: "https://a.erpnext.com", apiKey: "k", apiSecret: "s" } })
    expect(parseErpInput({ provider: "erpnext", credentials: { siteUrl: "http://a.com", apiKey: "k", apiSecret: "s" } })).toMatchObject({ ok: false })
    expect(parseErpInput({ provider: "odoo", credentials: { url: "https://x.odoo.com" } })).toEqual({ ok: false, error: "Enter your database." })
  })
  it("refuses software that is not ready, and unknown software", () => {
    expect(parseErpInput({ provider: "tally", credentials: {} })).toMatchObject({ ok: false })
    expect(parseErpInput({ provider: "sap", credentials: {} })).toMatchObject({ ok: false })
  })
  it("accepts only Zoho's own account servers from a sign-in callback", () => {
    expect(isZohoAccountsServer("https://accounts.zoho.in")).toBe(true)
    expect(isZohoAccountsServer("https://accounts.zoho.in.evil.com")).toBe(false)
    expect(isZohoAccountsServer("http://accounts.zoho.in")).toBe(false)
  })
})

function fakeCtx(credentials: Record<string, string>, settings: AdapterContext["settings"] = {}): AdapterContext {
  const ctx: AdapterContext = {
    dealerId: "d",
    credentials,
    settings,
    async saveCredentials(next) {
      ctx.credentials = next
    },
  }
  return ctx
}

type Call = { url: URL; init?: RequestInit }
function mockFetch(handler: (call: Call) => unknown) {
  const calls: Call[] = []
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: URL | string, init?: RequestInit) => {
      const call = { url: new URL(url), init }
      calls.push(call)
      const body = handler(call)
      return body instanceof Response ? body : new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } })
    }),
  )
  return calls
}

describe("ERPNext connector", () => {
  it("reads items with selling price and free stock, and pages", async () => {
    const calls = mockFetch(({ url }) => {
      if (url.pathname.endsWith("/Item")) return { data: Array.from({ length: 200 }, (_, i) => ({ name: `I${i}`, item_name: `Item ${i}`, is_stock_item: 1, stock_uom: "Nos", standard_rate: 5 })) }
      if (url.pathname.endsWith("/Item%20Price")) return { data: [{ item_code: "I0", price_list_rate: 99.6 }] }
      if (url.pathname.endsWith("/Bin")) return { data: [{ item_code: "I0", actual_qty: 10, reserved_qty: 3 }, { item_code: "I0", actual_qty: 2, reserved_qty: 0 }] }
      return {}
    })
    const page = await erpnextAdapter.pull(fakeCtx({ siteUrl: "https://s.erpnext.com", apiKey: "k", apiSecret: "s" }, { warehouseId: "Stores - S" }), null, null)
    expect(page.next).toBe("200")
    expect(page.items[0]).toMatchObject({ externalId: "I0", price: 100, stock: 9, unit: "Nos" })
    expect(page.items[1]).toMatchObject({ price: 5, stock: 0 })
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe("token k:s")
    expect(calls[2].url.searchParams.get("filters")).toContain("Stores - S")
  })
  it("posts a submitted sales order with the Tany code as the customer's PO", async () => {
    const calls = mockFetch(() => ({ data: { name: "SAL-ORD-0007" } }))
    const posted = await erpnextAdapter.pushOrder!(fakeCtx({ siteUrl: "https://s.erpnext.com", apiKey: "k", apiSecret: "s" }, { customerId: "Tany Online Orders" }), order())
    expect(posted).toEqual({ externalId: "so:SAL-ORD-0007", number: "SAL-ORD-0007" })
    const body = JSON.parse(String(calls[0].init?.body))
    expect(body).toMatchObject({ customer: "Tany Online Orders", po_no: "AB12CD", docstatus: 1, items: [{ item_code: "I0", qty: 2, rate: 50 }] })
  })
  it("asks for new keys when ERPNext refuses them", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })))
    await expect(erpnextAdapter.test(fakeCtx({ siteUrl: "https://s.erpnext.com", apiKey: "k", apiSecret: "bad" }))).rejects.toMatchObject({ kind: "auth" })
  })
})

describe("Zoho connector", () => {
  it("refreshes the access token, keeps it, and reads Inventory stock", async () => {
    const calls = mockFetch(({ url }) => {
      if (url.pathname === "/oauth/v2/token") return { access_token: "AT", expires_in: 3600, api_domain: "https://www.zohoapis.in" }
      return { code: 0, items: [{ item_id: "9", name: "Soap", sku: "SP", rate: 39.5, available_stock: 4, status: "active", tax_percentage: 18 }, { item_id: "10", name: "Repair", item_type: "service" }], page_context: { has_more_page: false } }
    })
    const ctx = fakeCtx({ clientId: "c", clientSecret: "s", refreshToken: "r", organizationId: "o1" })
    const page = await zohoAdapter("inventory").pull(ctx, null, null)
    expect(page).toEqual({ items: [{ externalId: "9", code: "SP", name: "Soap", price: 40, stock: 4, barcode: undefined, hsn: undefined, gst: 18, unit: undefined, active: true }], next: null })
    expect(ctx.credentials.accessToken).toBe("AT")
    expect(calls[1].url.toString()).toContain("/inventory/v1/items?")
    expect(calls[1].url.searchParams.get("organization_id")).toBe("o1")
    expect((calls[1].init?.headers as Record<string, string>).Authorization).toBe("Zoho-oauthtoken AT")
    await zohoAdapter("inventory").pull(ctx, null, null)
    expect(calls.filter((c) => c.url.pathname === "/oauth/v2/token")).toHaveLength(1)
  })
  it("tells Zoho a shop's prices include GST, and leaves a restaurant's alone", async () => {
    const calls = mockFetch(({ url }) => {
      if (url.pathname === "/oauth/v2/token") return { access_token: "AT", expires_in: 3600, api_domain: "https://www.zohoapis.in" }
      return { code: 0, salesorder: { salesorder_id: "77", salesorder_number: "SO-77" } }
    })
    const ctx = fakeCtx({ clientId: "c", clientSecret: "s", refreshToken: "r", organizationId: "o1" }, { customerId: "C1" })
    await zohoAdapter("books").pushOrder!(ctx, { ...order(), pricesIncludeGst: true })
    await zohoAdapter("books").pushOrder!(ctx, order())
    const posts = calls.filter((c) => c.url.pathname.endsWith("/salesorders") && c.init?.method === "POST").map((c) => JSON.parse(String(c.init?.body)))
    expect(posts[0].is_inclusive_tax).toBe(true)
    expect(posts[1].is_inclusive_tax).toBeUndefined()
  })
  it("ignores an api_domain that is not Zoho's", async () => {
    const calls = mockFetch(({ url }) => (url.pathname === "/oauth/v2/token" ? { access_token: "AT", api_domain: "https://evil.example" } : { code: 0, items: [] }))
    await zohoAdapter("books").pull(fakeCtx({ clientId: "c", clientSecret: "s", refreshToken: "r" }), null, null)
    expect(calls[1].url.hostname).toBe("www.zohoapis.in")
  })
})

describe("Odoo connector", () => {
  it("uses JSON-2 when the server has it, and reads free stock of storable products", async () => {
    const calls = mockFetch(({ url }) => {
      if (url.pathname.endsWith("/context_get")) return { lang: "en_IN" }
      if (url.pathname.endsWith("/fields_get")) return { is_storable: { type: "boolean" } }
      return [
        { id: 7, default_code: "TEA", name: "Tea 250g", list_price: 140, qty_available: 12, outgoing_qty: 2, barcode: false, uom_id: [1, "Units"], type: "consu", is_storable: true },
        { id: 8, default_code: false, name: "Gift wrap", list_price: 20, qty_available: 0, outgoing_qty: 0, barcode: false, uom_id: false, type: "consu", is_storable: false },
      ]
    })
    const ctx = fakeCtx({ url: "https://s.odoo.com", database: "s", login: "a@b.c", apiKey: "K" })
    const page = await odooAdapter.pull(ctx, null, null)
    expect(page.items).toEqual([
      { externalId: "7", code: "TEA", name: "Tea 250g", price: 140, stock: 10, barcode: undefined, unit: "Units" },
      { externalId: "8", code: "8", name: "Gift wrap", price: 20, stock: undefined, barcode: undefined, unit: undefined },
    ])
    expect(ctx.credentials.transport).toBe("json2")
    expect((calls[0].init?.headers as Record<string, string>).Authorization).toBe("bearer K")
  })
  it("falls back to /jsonrpc on older Odoo", async () => {
    mockFetch(({ url, init }) => {
      if (url.pathname.startsWith("/json/2/")) return new Response("Not Found", { status: 404 })
      const params = JSON.parse(String(init?.body)).params
      if (params.service === "common") return { result: 5 }
      if (params.args[4] === "fields_get") return { result: {} }
      return { result: [{ id: 1, default_code: "A", name: "A", list_price: 1, qty_available: 3, outgoing_qty: 0, barcode: false, uom_id: false, type: "product" }] }
    })
    const ctx = fakeCtx({ url: "https://old.example.com", database: "d", login: "l", apiKey: "K" })
    const page = await odooAdapter.pull(ctx, null, null)
    expect(page.items[0].stock).toBe(3)
    expect(ctx.credentials).toMatchObject({ transport: "jsonrpc", uid: "5", storable: "type" })
  })
})

function order() {
  return { orderId: "o", code: "AB12CD", createdAt: new Date("2026-12-09T10:00:00Z"), customerName: "Asha", customerPhone: "+919800000000", address: "MG Road", fulfilment: "delivery", lines: [{ externalId: "I0", code: "I0", name: "Item 0", qty: 2, price: 50 }], deliveryFee: 30, discount: 0, total: 130, pricesIncludeGst: false, paymentMethod: "cod", paymentStatus: "pending" }
}

describe("Tany Connect: shop computers", () => {
  it("makes codes a person can read off one screen and type on another", () => {
    for (let i = 0; i < 50; i++) {
      const code = newUserCode()
      expect(code).toMatch(/^[ACDEFGHJKMNPQRTUVWXY234679]{4}-[ACDEFGHJKMNPQRTUVWXY234679]{4}$/)
      expect(normalizeUserCode(code.toLowerCase().replace("-", " "))).toBe(code)
    }
    expect(normalizeUserCode("ACDE-234")).toBeNull()
    expect(normalizeUserCode("ACDE-23O1")).toBeNull()
    expect(normalizeUserCode("")).toBeNull()
  })
  it("keeps only the expected facts from what a computer reports, trimmed and capped", () => {
    const d = cleanDetected({ software: "TallyPrime", version: "5.0", reachable: true, company: " Sri Ganesh\u0000 Traders ", itemCount: 1240.4, ledgers: ["Cash", "Cash", "", 5, "x".repeat(300)], godowns: Array.from({ length: 900 }, (_, i) => `G${i}`), token: "secret", problem: null })
    expect(d).toMatchObject({ software: "TallyPrime", version: "5.0", reachable: true, company: "Sri Ganesh Traders", itemCount: 1240, problem: null })
    expect(d.ledgers).toEqual(["Cash", "x".repeat(120)])
    expect(d.godowns).toHaveLength(500)
    expect(d).not.toHaveProperty("token")
    expect(cleanDetected("nonsense")).toEqual({})
  })
  it("tells the ERP to book accepted orders once, and to cancel only what it booked", () => {
    expect(nextAction("confirmed", undefined)).toBe("book")
    expect(nextAction("confirmed", "failed")).toBe("book")
    expect(nextAction("completed", "sent")).toBeNull()
    expect(nextAction("cancelled", undefined)).toBeNull()
    expect(nextAction("cancelled", "failed")).toBeNull()
    expect(nextAction("cancelled", "sent")).toBe("cancel")
    expect(nextAction("cancelled", "cancel_sent")).toBeNull()
  })
  it("connects Tally only through the shop computer, never by pasting keys", () => {
    expect(ERP_PROFILES.tally).toMatchObject({ availability: "live", route: "desktop", pushesOrders: true })
    expect(parseErpInput({ provider: "tally", credentials: {} })).toEqual({ ok: false, error: "TallyPrime connects through Tany Connect on your shop computer." })
  })
})

describe("Tany Connect: which godowns online stock comes from", () => {
  it("adds the ticked godowns together, else uses the bill godown, else every godown's total", () => {
    expect(stockGodownsInEffect({ godown: "Shop", stockGodowns: ["Shop", "Back Store"] })).toEqual(["Shop", "Back Store"])
    expect(stockGodownsInEffect({ godown: "Shop", stockGodowns: [] })).toEqual(["Shop"])
    expect(stockGodownsInEffect({ godown: "Shop" })).toEqual(["Shop"])
    expect(stockGodownsInEffect({ stockGodowns: [""] })).toEqual([])
    expect(stockGodownsInEffect(undefined)).toEqual([])
  })
})

describe("Tany Connect: stock reports from Busy, Marg and other software", () => {
  it("offers every desktop program through Tany Connect; only Tally books orders", () => {
    expect(AGENT_PROVIDERS).toEqual(["tally", "busy", "marg", "desktop_file"])
    for (const p of AGENT_PROVIDERS) {
      expect(ERP_PROVIDERS).toContain(p)
      expect(ERP_PROFILES[p]).toMatchObject({ availability: "live", route: "desktop" })
    }
    expect(AGENT_PROVIDERS.filter((p) => agentReader(p) === "tally")).toEqual(["tally"])
    expect(AGENT_PROVIDERS.filter((p) => ERP_PROFILES[p].pushesOrders)).toEqual(["tally"])
  })

  it("reads the number at the start of a report cell", () => {
    expect(reportNumber("36.000 Pcs")).toBe("36.000")
    expect(reportNumber("₹ 1,250.50")).toBe("1250.50")
    expect(reportNumber("(5)")).toBe("-5")
    expect(reportNumber("-3 Nos")).toBe("-3")
    expect(reportNumber("Nil")).toBe("")
    expect(reportNumber("")).toBe("")
  })

  it("finds the headings under the report title, skips groups and totals, and reads units off numbers", () => {
    const rows = [
      ["Sri Ganesh Traders", "", "", ""],
      ["Stock Status as on 10-12-2026", "", "", ""],
      ["", "", "", ""],
      ["Item Name", "Alias", "Closing Stock", "Rate"],
      ["Groceries", "", "", ""],
      ["Sona Masoori Rice 5kg", "RICE5", "36.000 Bag", "420.00"],
      ["Toor Dal 1kg", "", "(2) Pkt", "155"],
      ["Sugar 1kg", "SUG1", "60 Pkt", ""],
      ["Grand Total", "", "94", ""],
    ]
    expect(findHeadingRow(rows)).toBe(3)
    const items = desktopRowsToItems(rows)
    expect(items.map((i) => [i.code, i.name, i.stock, i.price, i.group])).toEqual([
      ["RICE5", "Sona Masoori Rice 5kg", 36, 420, "Groceries"],
      ["Toor Dal 1kg", "Toor Dal 1kg", 0, 155, "Groceries"],
      ["SUG1", "Sugar 1kg", 60, null, "Groceries"],
    ])
  })

  it("tells the owner when a file has no headings it understands", () => {
    expect(() => desktopRowsToItems([["Sri Ganesh Traders"], ["a", "b"], ["c", "d"]])).toThrow(/could not find the headings/)
  })
})

describe("Tany Connect download", () => {
  const win11 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
  const win7 = "Mozilla/5.0 (Windows NT 6.1; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/109.0 Safari/537.36"
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15"

  it("tells Windows 10 and 11 from Windows 7 and 8, and anything else", () => {
    expect(windowsKind(win11)).toBe("new")
    expect(windowsKind(win7)).toBe("old")
    expect(windowsKind("Mozilla/5.0 (Windows NT 6.3; WOW64)")).toBe("old")
    expect(windowsKind(mac)).toBe("other")
    expect(windowsKind(null)).toBe("other")
  })

  it("offers the Store listing only from apps.microsoft.com, and the installer only over https", () => {
    const env = { TANY_CONNECT_DOWNLOAD_URL: "https://github.com/x/releases/download/a/TanyConnectSetup.exe", TANY_CONNECT_STORE_URL: "https://apps.microsoft.com/detail/9ABCDEF12345" }
    expect(connectDownloads(env, win11)).toEqual({ installer: env.TANY_CONNECT_DOWNLOAD_URL, store: env.TANY_CONNECT_STORE_URL, windows: "new" })
    expect(connectDownloads({ ...env, TANY_CONNECT_STORE_URL: "https://evil.example/detail/9ABC" }, win11).store).toBeNull()
    expect(connectDownloads({ ...env, TANY_CONNECT_STORE_URL: "ms-windows-store://pdp/?productid=9ABC" }, win11).store).toBeNull()
    expect(connectDownloads({ TANY_CONNECT_DOWNLOAD_URL: "http://example.com/setup.exe", NODE_ENV: "production" }, win7)).toEqual({ installer: null, store: null, windows: "old" })
    expect(connectDownloads({ TANY_CONNECT_DOWNLOAD_URL: "http://127.0.0.1:8765/setup.exe", NODE_ENV: "development" }, mac).installer).toBe("http://127.0.0.1:8765/setup.exe")
  })
})
