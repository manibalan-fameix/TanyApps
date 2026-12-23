import { afterEach, describe, expect, it, vi } from "vitest"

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
    expect(q.couriers).toEqual([{ id: -1, name: "Shiprocket Quick", rate: 395, days: "about 1 h" }])
    expect(q.recommended).toBe(-1)
    const url = String(spy.mock.calls[0][0])
    expect(url).toContain("is_new_hyperlocal=1")
    expect(url).toContain("lat_to=13")
  })
})
