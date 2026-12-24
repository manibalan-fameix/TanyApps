import { afterEach, describe, expect, it, vi } from "vitest"

import { labelAmounts } from "../lib/shipping/amounts"
import { chargeableKg, embedView, localityQueries, orderOptions, pickOptions, pinOf, preferencesFrom, suggestParcel, volumetricKg, type ShipOption } from "../lib/shipping/parcel"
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

  it("sends the order value, so the cash-on-delivery fee is a share of it, and reads that fee", async () => {
    const spy = answer({ available_courier_companies: [{ courier_company_id: 1, courier_name: "Amazon Shipping Surface 2kg", rate: 196.13, freight_charge: 119.72, cod_charges: 76.41, etd: "Dec 27" }] })
    const q = await couriersFor("t", { from: "603210", to: "603210", weightKg: 1.6, cod: true, value: 4245 })
    expect(String(spy.mock.calls[0]?.[0])).toContain("declared_value=4245")
    expect(q.couriers[0]).toMatchObject({ rate: 196, codFee: 76 })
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

describe("what Shiprocket prints for an order", () => {
  const line = (itemId: string, price: number, qty: number, extra: object = {}) => ({ itemId, name: "Tee", portion: null, price, qty, ...extra })
  const total = (a: ReturnType<typeof labelAmounts>) => Math.round((a.subTotal - a.discount + a.shipping + a.other) * 100) / 100

  it("uses the shop's SKU and HSN, and its short code when there is none", () => {
    const a = labelAmounts(
      { lines: [line("11111111-2222-3333-4444-555555555555", 399, 2, { gstIncluded: true, gstRate: 5 }), line("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", 249, 1)], discount: 0, deliveryFee: 0, gst: 0, total: 1047 },
      new Map([["11111111-2222-3333-4444-555555555555", { sku: "HS-TEE-BLK", hsn: "6109" }], ["aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee", { gst: 12 }]]),
    )
    expect(a.items.map((i) => [i.sku, i.hsn, i.taxRate])).toEqual([["HS-TEE-BLK", "6109", 5], ["AAAAAAAABB", undefined, 12]])
    expect(a).toMatchObject({ subTotal: 1047, discount: 0, shipping: 0, other: 0 })
  })

  it("shows the coupon, delivery and tip apart, and adds up to what the shopper paid", () => {
    const a = labelAmounts({ lines: [line("a", 500, 2)], discount: 100, deliveryFee: 60, gst: 0, total: 990 }, new Map())
    expect(a).toMatchObject({ subTotal: 1000, discount: 100, shipping: 60, other: 30 })
    expect(total(a)).toBe(990)
  })

  it("puts GST charged on top into the item prices", () => {
    const a = labelAmounts({ lines: [line("a", 100, 1), line("b", 300, 1)], discount: 0, deliveryFee: 0, gst: 20, total: 420 }, new Map())
    expect(a.items.map((i) => i.price)).toEqual([105, 315])
    expect(total(a)).toBe(420)
  })
})

describe("the customer's pincode for a courier", () => {
  it("uses the order's pincode", () => {
    expect(pinOf({ pincode: " 603210 ", address: "Urapakkam" })).toBe("603210")
  })
  it("finds it at the end of the address when the field is empty", () => {
    expect(pinOf({ pincode: null, address: "12, 2nd St, Urapakkam, Chennai 603210" })).toBe("603210")
    expect(pinOf({ pincode: "", address: "Door 600001, Anna Nagar, 600040" })).toBe("600040")
  })
  it("has none when neither holds six digits", () => {
    expect(pinOf({ pincode: "6032", address: "Near the bus stand" })).toBeNull()
    expect(pinOf({ pincode: null, address: null })).toBeNull()
    expect(pinOf({ pincode: null, address: "Phone 9443411709" })).toBeNull()
  })
})

describe("the area of an address, for a rider's map pin", () => {
  it("gives locality names, most specific first, and never the name, house, landmark or numbers", () => {
    expect(localityQueries("Landscare Apsara - 27B, near ration shop, Revathipuram, Narmada Nagar, Urapakkam, Chennai, Ayyancheri, Tamil Nadu 603210")).toEqual(["Revathipuram", "Narmada Nagar", "Urapakkam"])
  })
  it("gives nothing for an address that is only a house and a pincode", () => {
    expect(localityQueries("12/4, 603210")).toEqual([])
    expect(localityQueries(null)).toEqual([])
  })
})

describe("riders for cash on delivery", () => {
  it("are never picked as cheapest or fastest when they cannot be chosen", () => {
    const options: ShipOption[] = [
      { key: "c1", courierId: 1, name: "Amazon Surface", rate: 196, days: "Dec 27", etaDays: 3, quick: false },
      { key: "q0", courierId: null, name: "Shiprocket Quick", rate: 65, days: "about 1 h", etaDays: 1 / 24, quick: true, unavailable: "Riders don't collect cash." },
    ]
    expect(pickOptions(options)).toEqual({ cheapest: "c1", fastest: "c1", usual: null })
  })
})

describe("embedView", () => {
  const urapakkam = { lat: 12.8639, lng: 80.083 }
  const chitlapakkam = { lat: 12.93307, lng: 80.14049 }
  it("zooms so a 13 km trip fits and centres it below the cropped strip", () => {
    const v = embedView(urapakkam, chitlapakkam)
    expect(v.zoom).toBe(11)
    expect(v.lng).toBeCloseTo((urapakkam.lng + chitlapakkam.lng) / 2, 4)
    expect(v.lat).toBeGreaterThan((urapakkam.lat + chitlapakkam.lat) / 2)
  })
  it("zooms in for a short trip and out for a long one, within 3 to 16", () => {
    expect(embedView(urapakkam, { lat: 12.865, lng: 80.084 }).zoom).toBe(16)
    expect(embedView(urapakkam, { lat: 28.61, lng: 77.2 }).zoom).toBeGreaterThanOrEqual(3)
    expect(embedView(urapakkam, { lat: 28.61, lng: 77.2 }).zoom).toBeLessThan(6)
  })
})

describe("volumetricKg and chargeableKg", () => {
  it("weighs a box by its size and charges the heavier, rounded up to half a kilo", () => {
    const small = { weightKg: 1.6, lengthCm: 20, breadthCm: 15, heightCm: 10 }
    expect(volumetricKg(small)).toBe(0.6)
    expect(chargeableKg(small)).toBe(2)
    const bulky = { weightKg: 0.4, lengthCm: 40, breadthCm: 30, heightCm: 20 }
    expect(volumetricKg(bulky)).toBe(4.8)
    expect(chargeableKg(bulky)).toBe(5)
    expect(chargeableKg({ weightKg: 1.5, lengthCm: 10, breadthCm: 10, heightCm: 10 })).toBe(1.5)
  })
})
