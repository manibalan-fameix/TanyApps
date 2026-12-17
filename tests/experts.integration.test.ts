// Live test: bookings never overlap, and a cancelled one gives its time back. Runs only against a disposable, migrated database.
import { randomBytes } from "node:crypto"
import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()
const HOUR = 3_600_000

describe.skipIf(!url)("professional's calendar (live database)", () => {
  let stock: typeof import("../lib/restaurant/stock-server")
  let bot: typeof import("../lib/restaurant/auto-confirm")
  let store: typeof import("../lib/experts/store")
  let slots: typeof import("../lib/experts/slots")
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  const tag = randomBytes(3).toString("hex")
  const day = { open: "09:00", close: "18:00" }
  const businessHours = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }
  let dealer: { id: string; businessHours: typeof businessHours }
  let other: typeof dealer
  let service: string
  let otherService: string
  /** Ten in the morning, some days from now. */
  let ten: (days: number) => number

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    stock = await import("../lib/restaurant/stock-server")
    bot = await import("../lib/restaurant/auto-confirm")
    store = await import("../lib/experts/store")
    slots = await import("../lib/experts/slots")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    const make = async (n: string) => ({ id: (await unscopedDb.insert(s.dealers).values({ slug: `ex-${n}-${tag}`, displayName: n, industry: "experts", businessType: "pet_care", businessHours, theme }).returning({ id: s.dealers.id }))[0].id, businessHours })
    dealer = await make("a")
    other = await make("b")
    service = (await unscopedDb.insert(s.menuItems).values({ dealerId: dealer.id, name: "Grooming", price: 1000, details: { durationMinutes: 60 } }).returning())[0].id
    otherService = (await unscopedDb.insert(s.menuItems).values({ dealerId: other.id, name: "Grooming", price: 1000, details: { durationMinutes: 60 } }).returning())[0].id
    ten = (days) => slots.istMidnight(slots.istDate(Date.now() + days * 24 * HOUR)) + 10 * HOUR
  })
  afterAll(async () => {
    await pool.end()
  })

  async function book(start: number, who = dealer) {
    const visit = await store.checkVisit(who, start, 60)
    if (!visit) return { ok: false as const, error: "not offered" }
    return place(visit, who)
  }
  async function place(visit: import("../lib/experts/store").Visit, who = dealer) {
    const lines = [{ itemId: who === dealer ? service : otherService, name: "Grooming", portion: null, price: 1000, qty: 1 }]
    return stock.placeOrderAtomically(who.id, { lines, order: { customerName: "Anu", customerPhone: "+919000000001", address: "12 Main Road", fulfilment: "visit", lines, subtotal: 1000, total: 1000, paymentMethod: "cod", status: "new" }, visit })
  }
  const row = async (code: string) => (await unscopedDb.select().from(s.orders).where(and(eq(s.orders.code, code), eq(s.orders.dealerId, dealer.id))))[0]

  it("gives one of many simultaneous customers the time, and tells the rest", async () => {
    const visit = (await store.checkVisit(dealer, ten(2), 60))!
    const results = await Promise.all(Array.from({ length: 6 }, () => place(visit)))
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    for (const r of results) if (!r.ok) expect(r.error).toBe(store.TIME_TAKEN)
    expect(await unscopedDb.select().from(s.orders).where(eq(s.orders.dealerId, dealer.id))).toHaveLength(1) // the losers left nothing behind
  })

  it("stops offering a booked time, and the travel time around it", async () => {
    const starts = (await store.freeDays(dealer, 60)).find((d) => d.date === slots.istDate(ten(2)))!.starts
    expect(starts).not.toContain(ten(2))
    expect(starts).not.toContain(ten(2) + HOUR) // travel takes until 11:30
    expect(starts).toContain(ten(2) + 1.5 * HOUR)
  })

  it("keeps each business's calendar apart", async () => {
    expect((await book(ten(2), other)).ok).toBe(true)
  })

  it("gives the time back when a booking is cancelled, for someone else to take", async () => {
    const first = await book(ten(3))
    if (!first.ok) throw new Error(first.error)
    expect((await book(ten(3))).ok).toBe(false)
    expect(await stock.cancelAndRestock(dealer.id, { code: first.code }, ["new"], "cancelled")).toBe(true)
    expect((await store.appointmentOf(dealer.id, (await row(first.code)).id))?.isActive).toBe(false)
    expect((await book(ten(3))).ok).toBe(true)
  })

  it("confirms a booking by itself, unless the owner wants to decide", async () => {
    const a = await book(ten(4))
    if (!a.ok) throw new Error(a.error)
    expect(await bot.autoConfirmOrder(dealer.id, a.code)).toEqual({ outcome: "confirmed" })
    await store.saveBookingRules(dealer.id, { ...(await store.bookingRules(dealer.id)), autoConfirm: false })
    const b = await book(ten(5))
    if (!b.ok) throw new Error(b.error)
    expect(await bot.autoConfirmOrder(dealer.id, b.code)).toEqual({ outcome: "skipped" })
    expect((await row(b.code)).status).toBe("new")
  })

  it("leaves a booking to the owner when its distance could not be checked", async () => {
    await store.saveBookingRules(other.id, { ...(await store.bookingRules(other.id)), autoConfirm: true })
    await unscopedDb.update(s.dealers).set({ serviceArea: { lat: 13.04, lng: 80.23, address: "", radiusKm: 15 } }).where(eq(s.dealers.id, other.id))
    const a = await book(ten(9), other) // no map point and no pincode to check
    if (!a.ok) throw new Error(a.error)
    expect(await bot.autoConfirmOrder(other.id, a.code)).toEqual({ outcome: "held", problems: [expect.stringContaining("how far away")] })
    await unscopedDb.update(s.orders).set({ latitude: 13.05, longitude: 80.24 }).where(and(eq(s.orders.code, a.code), eq(s.orders.dealerId, other.id)))
    expect((await bot.autoConfirmOrder(other.id, a.code)).outcome).toBe("confirmed")
  })

  it("moves a booking, but never onto another one", async () => {
    const a = await book(ten(6))
    if (!a.ok) throw new Error(a.error)
    const id = (await row(a.code)).id
    expect((await store.moveVisit(dealer.id, id, ten(5))).ok).toBe(false)
    expect((await store.moveVisit(dealer.id, id, ten(6) + 2 * HOUR)).ok).toBe(true)
    expect((await store.appointmentOf(dealer.id, id))?.sequence).toBe(1)
    expect((await store.moveVisit(other.id, id, ten(7))).ok).toBe(false) // not their booking
  })

  it("does not let customers book blocked time, until it is opened again", async () => {
    const visit = (await store.checkVisit(dealer, ten(8), 60))!
    expect(await store.blockTime(dealer.id, ten(8) - HOUR, ten(8) + 3 * HOUR, "Dentist")).toEqual({ ok: true, bookings: 0 })
    expect((await book(ten(8))).ok).toBe(false)
    expect(await place(visit)).toEqual({ ok: false, error: store.TIME_TAKEN }) // blocked between choosing and booking
    const [blocked] = await unscopedDb.select().from(s.appointments).where(and(eq(s.appointments.dealerId, dealer.id), isNull(s.appointments.orderId)))
    expect(blocked.note).not.toContain("Dentist") // sealed
    await store.unblockTime(other.id, blocked.id)
    expect((await book(ten(8))).ok).toBe(false) // another business cannot open it
    await store.unblockTime(dealer.id, blocked.id)
    expect((await book(ten(8))).ok).toBe(true)
  })

  it("makes one private calendar link, and the old one stops working when it is replaced", async () => {
    expect(await store.feedToken(dealer.id)).toBeNull()
    const first = await store.newFeedToken(dealer.id)
    expect(await store.feedToken(dealer.id)).toBe(first)
    expect(await store.isFeedToken(dealer.id, first)).toBe(true)
    expect(await store.isFeedToken(other.id, first)).toBe(false)
    const second = await store.newFeedToken(dealer.id)
    expect(await store.isFeedToken(dealer.id, first)).toBe(false)
    expect(await store.isFeedToken(dealer.id, second)).toBe(true)
    const [saved] = await unscopedDb.select().from(s.expertSettings).where(eq(s.expertSettings.dealerId, dealer.id))
    expect(JSON.stringify(saved)).not.toContain(second) // only a hash and a sealed copy are kept
  })
})
