import { describe, expect, it } from "vitest"

import { combineBranchSales } from "../lib/dealers/branch-sales"
import { type SendItem, planSend, sendOptionsSchema } from "../lib/dealers/branch-send"
import { canManageShop, canRefund } from "../lib/core/permissions"

const item = (id: string, over: Partial<SendItem> = {}): SendItem => ({ id, categoryId: null, name: id, description: "", price: 100, compareAtPrice: null, portions: [], imageUrl: null, isVeg: true, details: {}, ...over })
const cats = { source: new Map([["c1", "Rice"]]), target: new Map([["d1", "rice"], ["d2", "Old"]]) }
const PRICES = { prices: true, details: false, addMissing: false }
const send = (items: SendItem[], target: SendItem[], options = PRICES, ids = items.map((i) => i.id)) => planSend(new Set(ids), items, target, options, cats)

describe("sending products to a branch", () => {
  it("matches by name whatever the spacing and capitals, and changes only the price", () => {
    const p = send([item("a", { name: "Ghee  Dosa", price: 120, description: "New" })], [item("x", { name: "ghee dosa ", description: "Old" })])
    expect(p.change).toEqual([{ id: "x", patch: { price: 120 }, category: null }])
  })

  it("matches by barcode first, and never joins two different barcodes under one name", () => {
    const milk = item("a", { name: "Milk", price: 60, details: { barcode: "111" } })
    expect(send([milk], [item("x", { name: "Milk 500", details: { barcode: "111" } })]).change[0].id).toBe("x")
    expect(send([milk], [item("x", { name: "Milk", details: { barcode: "222" } })]).missing).toEqual(["Milk"])
    expect(send([milk], [item("x", { name: "Milk" })]).change[0].id).toBe("x")
  })

  it("does not guess when several fit, on either side", () => {
    expect(send([item("a", { name: "Tea" })], [item("x", { name: "Tea" }), item("y", { name: "tea" })]).unclear).toEqual(["Tea"])
    const twins = [item("a", { name: "Tea", price: 10 }), item("b", { name: "Tea", price: 20 })]
    expect(send(twins, [item("x", { name: "Tea" })], PRICES, ["a"])).toMatchObject({ unclear: ["Tea"], change: [] })
  })

  it("sends details without wiping the branch's photo, its software code or its category", () => {
    const from = item("a", { name: "Rice", categoryId: "c1", details: { sku: "A1", gst: 5, awaitingPrice: true } })
    const there = item("x", { name: "Rice", price: 80, categoryId: "d1", imageUrl: "p.jpg", details: { sku: "B9", gst: 12, origin: "TN" } })
    const p = send([from], [there], { prices: false, details: true, addMissing: false })
    expect(p.change).toEqual([{ id: "x", patch: { details: { sku: "B9", gst: 5, origin: "TN" } }, category: null }])
    expect(send([from], [{ ...there, categoryId: "d2" }], { prices: false, details: true, addMissing: false }).change[0].category).toBe("Rice")
  })

  it("adds missing ones only when asked, and counts the ones already the same", () => {
    const items = [item("a", { categoryId: "c1", details: { sku: "A1", brand: "Aavin" } }), item("b", { portions: [{ label: "Half", price: 50 }] })]
    const there = [item("b", { id: "x", portions: [{ price: 50, label: "Half" }] })]
    expect(send(items, there)).toMatchObject({ missing: ["a"], add: [], unchanged: 1, change: [] })
    const p = send(items, there, { ...PRICES, addMissing: true })
    expect(p.add).toEqual([{ item: expect.objectContaining({ name: "a", details: { brand: "Aavin" } }), category: "Rice" }])
    expect(p.add[0].item).not.toHaveProperty("id")
  })

  it("needs something to send", () => {
    expect(sendOptionsSchema.safeParse({ prices: false, details: false, addMissing: false }).success).toBe(false)
  })
})

describe("sales of all branches", () => {
  it("adds up, ranks, compares and leaves a zero for quiet days", () => {
    const days = ["2026-12-18", "2026-12-19"]
    const r = combineBranchSales(
      [{ id: "1", name: "T Nagar" }, { id: "2", name: "Adyar" }, { id: "3", name: "Quiet" }],
      [{ dealerId: "1", day: days[0], orders: 1, revenue: 100 }, { dealerId: "2", day: days[0], orders: 2, revenue: 200 }, { dealerId: "2", day: days[1], orders: 1, revenue: 100 }],
      new Map([["1", 200], ["2", 150]]),
      days,
    )
    expect(r.totals.map((t) => [t.name, t.revenue, t.orders, t.average, t.share, t.change])).toEqual([["Adyar", 300, 3, 100, 75, 100], ["T Nagar", 100, 1, 100, 25, -50], ["Quiet", 0, 0, 0, 0, null]])
    expect(r.all).toEqual({ orders: 4, revenue: 400, average: 100, change: 14 })
    expect(r.daily).toEqual([{ date: days[0], b0: 100, b1: 200, b2: 0 }, { date: days[1], b0: 0, b1: 100, b2: 0 }])
  })
})

it("a manager runs the shop but never refunds", () => {
  expect([canManageShop("owner"), canManageShop("manager"), canManageShop("staff"), canManageShop(null)]).toEqual([true, true, false, false])
  expect(canRefund("manager")).toBe(false)
})
