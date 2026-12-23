import { afterEach, describe, expect, it, vi } from "vitest"

import { orderOptions, pickOptions, preferencesFrom, suggestParcel, type ShipOption } from "../lib/shipping/parcel"
import { couriersFor, stageOf } from "../lib/shipping/shiprocket-api"

describe("Shiprocket status words become Tany's few stages", () => {
  it.each([
    ["AWB ASSIGNED", "booked"],
    ["PICKUP SCHEDULED", "booked"],
    ["PICKED UP", "in_transit"],
    ["IN TRANSIT", "in_transit"],
    ["OUT FOR DELIVERY", "in_transit"],
    ["UNDELIVERED", "in_transit"],
    ["DELIVERED", "delivered"],
    ["Delivered", "delivered"],
    ["CANCELED", "cancelled"],
    ["RTO INITIATED", "returned"],
    ["RTO_DELIVERED", "returned"],
  ])("%s → %s", (status, stage) => expect(stageOf(status)).toBe(stage))
})

describe("courier quotes", () => {
  const answer = (data: unknown) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ status: true, data }), { status: 200 }))
  afterEach(() => vi.restoreAllMocks())

  it("reads couriers, cheapest first, with Shiprocket's pick", async () => {
    answer({ available_courier_companies: [{ courier_company_id: 10, courier_name: "Delhivery Air", rate: 114.72, etd: "Dec 25" }, { courier_company_id: 51, courier_name: "Xpressbees Surface", rate: 105.72, etd: "Dec 26" }], recommended_courier_company_id: 10 })
    const q = await couriersFor("t", { from: "603210", to: "600032", weightKg: 0.5, cod: true })
    expect(q.couriers.map((c) => [c.id, c.rate])).toEqual([[51, 106], [10, 115]])
    expect(q.recommended).toBe(10)
  })

  it("reads a Quick answer, which is a plain list with no courier id, and sends the pins", async () => {
    const spy = answer([{ courier_name: "Shiprocket Quick", rates: 395, rto_rates: 395, etd: "Dec 23, 2026", etd_hours: 1, distance: 35.96 }])
    const q = await couriersFor("t", { from: "603210", to: "600032", weightKg: 0.5, cod: false, quick: { from: { lat: 12.87, lng: 80.07 }, to: { lat: 13.0, lng: 80.22 } } })
    expect(q.couriers).toEqual([{ id: -1, name: "Shiprocket Quick", rate: 395, days: "about 1 h", etaDays: 1 / 24 }])
    expect(q.recommended).toBe(-1)
    const url = String(spy.mock.calls[0][0])
    expect(url).toContain("is_new_hyperlocal=1")
    expect(url).toContain("lat_to=13")
  })
})

describe("delivery days for comparing speed", () => {
  const answer = (data: unknown) => vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ status: true, data }), { status: 200 }))
  afterEach(() => vi.restoreAllMocks())

  it("reads a courier's days and a rider's hours", async () => {
    answer({ available_courier_companies: [{ courier_company_id: 10, courier_name: "DTDC", rate: 126, etd: "Dec 25", estimated_delivery_days: "2" }, { courier_company_id: 11, courier_name: "Slow", rate: 90, etd: "" }] })
    const q = await couriersFor("t", { from: "603202", to: "603210", weightKg: 0.5, cod: false })
    expect(q.couriers.map((c) => [c.name, c.etaDays])).toEqual([["Slow", null], ["DTDC", 2]])
    vi.restoreAllMocks()
    answer([{ courier_name: "Quick", rates: 395, etd_hours: 1 }])
    const r = await couriersFor("t", { from: "603202", to: "603210", weightKg: 0.5, cod: false, quick: { from: { lat: 1, lng: 1 }, to: { lat: 2, lng: 2 } } })
    expect(r.couriers[0]?.etaDays).toBeCloseTo(1 / 24)
  })
})

describe("the parcel suggested and the options pointed out", () => {
  const opt = (key: string, rate: number, etaDays: number | null, name = key): ShipOption => ({ key, courierId: 1, name, rate, days: "", etaDays, quick: false })

  it("starts a shop with a small clothes parcel that grows with the items", () => {
    expect(suggestParcel(null, 1)).toEqual({ weightKg: 0.4, lengthCm: 20, breadthCm: 15, heightCm: 10 })
    expect(suggestParcel(null, 3).weightKg).toBe(1)
  })

  it("uses the shop's last box and weight per item", () => {
    const prefs = preferencesFrom({ weightKg: 1.2, lengthCm: 30, breadthCm: 25, heightCm: 8 }, 3, "DTDC Surface", false)
    expect(prefs.weightPerItemKg).toBe(0.4)
    expect(suggestParcel(prefs, 5)).toEqual({ weightKg: 2, lengthCm: 30, breadthCm: 25, heightCm: 8 })
  })

  it("tags the cheapest, the fastest and the usual, and puts them first", () => {
    const options = [opt("a", 106, 3), opt("b", 126, 2, "DTDC Surface"), opt("q", 395, 1 / 24), opt("c", 156, 3)]
    const picks = pickOptions(options, "dtdc surface")
    expect(picks).toEqual({ cheapest: "a", fastest: "q", usual: "b" })
    expect(orderOptions(options, picks).map((o) => o.key)).toEqual(["b", "a", "q", "c"])
  })

  it("lets one option be both cheapest and fastest", () => {
    const picks = pickOptions([opt("a", 100, 1), opt("b", 120, 2)])
    expect(picks).toEqual({ cheapest: "a", fastest: "a", usual: null })
    expect(pickOptions([])).toEqual({ cheapest: null, fastest: null, usual: null })
  })
})
