// Live test: a table is never booked twice, and comes back when a booking ends. Runs only against a disposable, migrated database.
import { randomBytes } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()
const HOUR = 3_600_000

describe.skipIf(!url)("table bookings (live database)", () => {
  let store: typeof import("../lib/tables/store")
  let slots: typeof import("../lib/experts/slots")
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  const tag = randomBytes(3).toString("hex")
  const day = { open: "11:00", close: "23:00" }
  const businessHours = { mon: day, tue: day, wed: day, thu: day, fri: day, sat: day, sun: day }
  type Dealer = { id: string; businessHours: typeof businessHours; orderSettings: unknown }
  let dealer: Dealer
  let other: Dealer
  let ids: Record<string, string>
  let phones = 0
  const guest = (phone?: string) => ({ name: "Anu", phone: phone ?? `90000${String(++phones).padStart(5, "0")}`, note: "Birthday" })
  /** Eight in the evening, some days from now. */
  const eight = (days: number) => slots.istMidnight(slots.istDate(Date.now() + days * 24 * HOUR)) + 20 * HOUR
  const book = (start: number, names: string[], guests = 2, phone?: string) => store.bookTable(dealer, { start, guests, tableIds: names.map((n) => ids[n]) }, guest(phone))
  const row = async (code: string) => (await unscopedDb.select().from(s.tableBookings).where(and(eq(s.tableBookings.code, code), eq(s.tableBookings.dealerId, dealer.id))))[0]

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    store = await import("../lib/tables/store")
    slots = await import("../lib/experts/slots")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    const make = async (n: string): Promise<Dealer> => ({ id: (await unscopedDb.insert(s.dealers).values({ slug: `tb-${n}-${tag}`, displayName: n, industry: "restaurants", businessHours, theme }).returning({ id: s.dealers.id }))[0].id, businessHours, orderSettings: {} })
    dealer = await make("a")
    other = await make("b")
    expect(await store.addTables(dealer.id, { area: "Hall", seats: 2, prefix: "T", from: 1, count: 2 })).toEqual({ ok: true })
    expect(await store.addTables(dealer.id, { area: "Hall", seats: 4, prefix: "T", from: 3, count: 2 })).toEqual({ ok: true })
    ids = Object.fromEntries((await store.listTables(dealer.id)).map((t) => [t.name, t.id]))
  })
  afterAll(async () => {
    await pool.end()
  })

  it("keeps the order tables were added in, and refuses a name twice without adding any", async () => {
    expect((await store.listTables(dealer.id)).map((t) => t.name)).toEqual(["T1", "T2", "T3", "T4"])
    expect((await store.addTables(dealer.id, { area: "Hall", seats: 2, prefix: "T", from: 4, count: 3 })).ok).toBe(false)
    expect(await store.listTables(dealer.id)).toHaveLength(4)
  })

  it("gives one of many simultaneous guests the table, and leaves nothing of the rest", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => book(eight(2), ["T1"])))
    expect(results.filter((r) => r.ok)).toHaveLength(1)
    for (const r of results) if (!r.ok) expect(r).toMatchObject({ error: store.TABLE_TAKEN, retry: true })
    expect(await unscopedDb.select().from(s.tableBookings).where(eq(s.tableBookings.dealerId, dealer.id))).toHaveLength(1)
  })

  it("settles two groups that want the same joined tables", async () => {
    const results = await Promise.all(Array.from({ length: 20 }, (_, i) => book(eight(3), i % 2 ? ["T3", "T4"] : ["T4", "T3"], 8)))
    expect(results.filter((r) => r.ok)).toHaveLength(1)
  })

  it("seals the guest's details, and shows visitors only which table is taken", async () => {
    const [stored] = await unscopedDb.select().from(s.tableBookings).where(eq(s.tableBookings.dealerId, dealer.id))
    for (const v of [stored.name, stored.phone, stored.note]) expect(v).toMatch(/^v2:/)
    const board = await store.loadBoard(dealer)
    expect(board.holds).toContainEqual([ids.T1, eight(2), eight(2) + 1.5 * HOUR])
    expect(JSON.stringify(board)).not.toMatch(/Anu|"90000\d{5}"|Birthday/)
  })

  it("lets the next sitting follow, but not overlap", async () => {
    expect((await book(eight(2) + HOUR, ["T1"])).ok).toBe(false)
    expect((await book(eight(2) + 1.5 * HOUR, ["T1"])).ok).toBe(true)
  })

  it("gives the table back when the guest cancels, once", async () => {
    const first = await book(eight(4), ["T2"])
    if (!first.ok) throw new Error(first.error)
    expect((await book(eight(4), ["T2"])).ok).toBe(false)
    expect(await store.cancelByGuest(other.id, first.code)).toBe(false) // another restaurant cannot
    expect(await store.cancelByGuest(dealer.id, first.code)).toBe(true)
    expect(await store.cancelByGuest(dealer.id, first.code)).toBe(false)
    expect((await book(eight(4), ["T2"])).ok).toBe(true)
    // Taking the cancelled booking back is refused now that someone else has the table, and changes nothing.
    expect((await store.setStatus(dealer.id, first.id, "confirmed")).ok).toBe(false)
    expect((await row(first.code)).status).toBe("cancelled")
  })

  it("checks again what the guest sent", async () => {
    expect(await book(eight(5) + 60_000, ["T1"])).toMatchObject({ ok: false, retry: true })
    expect(await book(eight(40), ["T1"])).toMatchObject({ ok: false, retry: true })
    expect((await book(eight(5), ["T1"], 4)).ok).toBe(false)
    expect((await book(eight(5), ["T1", "T2"], 2)).ok).toBe(false)
    expect((await book(eight(5), ["T1"], 11)).ok).toBe(false)
    expect((await store.bookTable(other, { start: eight(5), guests: 2, tableIds: [ids.T1] }, guest())).ok).toBe(false) // another restaurant's table
    expect((await store.bookTable({ ...dealer, orderSettings: { tables: { enabled: false } } }, { start: eight(5), guests: 2, tableIds: [ids.T1] }, guest())).ok).toBe(false)
  })

  it("limits the bookings one number can have coming up", async () => {
    const phone = "+91 98765 43210"
    for (const d of [6, 7, 8]) expect((await book(eight(d), ["T1"], 2, phone)).ok).toBe(true)
    expect((await book(eight(9), ["T1"], 2, "9876543210")).ok).toBe(false)
    expect(await store.upcomingFor(dealer.id, "+919876543210")).toHaveLength(3)
  })

  it("waits for the restaurant when it wants to confirm itself, holding the table", async () => {
    const res = await store.bookTable({ ...dealer, orderSettings: { tables: { autoConfirm: false } } }, { start: eight(10), guests: 2, tableIds: [ids.T1] }, guest())
    if (!res.ok) throw new Error(res.error)
    expect((await row(res.code)).status).toBe("new")
    expect((await book(eight(10), ["T1"])).ok).toBe(false)
    expect(await store.setStatus(dealer.id, res.id, "declined")).toEqual({ ok: true })
    expect((await book(eight(10), ["T1"])).ok).toBe(true)
  })

  it("lets staff add and move bookings, keeping the code, and never onto a taken table", async () => {
    const walkIn = await store.saveStaffBooking(dealer, null, { start: eight(11), guests: 3, tableIds: [ids.T3] }, { name: "Walk-in", phone: "", note: "" })
    if (!walkIn.ok) throw new Error(walkIn.error)
    expect((await book(eight(11), ["T3"], 4)).ok).toBe(false)
    const second = await book(eight(11), ["T4"], 4)
    if (!second.ok) throw new Error(second.error)
    expect((await store.saveStaffBooking(dealer, second.id, { start: eight(11), guests: 4, tableIds: [ids.T3] }, guest())).ok).toBe(false)
    expect((await row(second.code)).tables.map((t) => t.name)).toEqual(["T4"])
    const moved = await store.saveStaffBooking(dealer, second.id, { start: eight(11) + 0.5 * HOUR, guests: 4, tableIds: [ids.T4] }, guest())
    expect(moved).toMatchObject({ ok: true, code: second.code })
    expect(await unscopedDb.select().from(s.tableHolds).where(eq(s.tableHolds.bookingId, second.id))).toHaveLength(1)
  })

  it("turns an old request into a booking once it gets a table", async () => {
    const [request] = await unscopedDb.insert(s.tableBookings).values({ dealerId: dealer.id, name: "Ravi", phone: "9000000999", guests: 2, bookingDate: slots.istDate(eight(12)), bookingTime: "20:00" }).returning()
    const res = await store.saveStaffBooking(dealer, request.id, { start: eight(12), guests: 2, tableIds: [ids.T2] }, { name: "Ravi", phone: "9000000999", note: "" })
    if (!res.ok) throw new Error(res.error)
    expect(res.code).toMatch(/^[A-Z0-9]{6}$/)
    expect((await store.bookingByCode(dealer.id, res.code))?.name).toBe("Ravi")
  })

  it("seats walk-ins on the live floor until the table's next booking, and one group only", async () => {
    const now = eight(13)
    const floor = async (at = now) => (await import("../lib/tables/live")).liveTables(await store.loadLiveFloor(dealer, at))
    const state = async (name: string, at = now) => (await floor(at)).find((t) => t.name === name)?.state
    const later = await book(now + HOUR, ["T1"])
    if (!later.ok) throw new Error(later.error)
    const seat = (names: string[], at = now) => store.seatWalkIn(dealer, { guests: 2, tableIds: names.map((n) => ids[n]) }, { name: "Walk-in", phone: "", note: "" }, at)
    const results = await Promise.all(Array.from({ length: 5 }, () => seat(["T1"])))
    const won = results.filter((r) => r.ok)
    expect(won).toHaveLength(1)
    if (!won[0].ok) return
    const saved = await row(won[0].code)
    expect(saved).toMatchObject({ status: "seated", source: "staff", startsAt: new Date(now), endsAt: new Date(now + HOUR) })
    expect([await state("T1"), await state("T3")]).toEqual(["seated", "free"])
    // Guests are told a number and nothing else, and only while the restaurant is open and wants to.
    expect(await store.tablesFreeNow(dealer, now)).toBe(3)
    expect(await store.tablesFreeNow(dealer, now + 5 * HOUR)).toBeNull()
    expect(await store.tablesFreeNow(other, now)).toBeNull()
    for (const tables of [{ showFree: false }, { enabled: false }]) expect(await store.tablesFreeNow({ ...dealer, orderSettings: { tables } }, now)).toBeNull()
    // Still at the table when the next guests are due: staff free it first.
    expect((await floor(now + HOUR)).find((t) => t.name === "T1")).toMatchObject({ state: "seated", booking: { id: saved.id }, next: { id: later.id } })
    expect(await store.setStatus(dealer.id, saved.id, "completed")).toEqual({ ok: true })
    expect(await state("T1", now + HOUR)).toBe("booked")
    expect((await seat(["T1"], now + 50 * 60_000)).ok).toBe(false) // due in ten minutes
    expect((await store.seatWalkIn(other, { guests: 2, tableIds: [ids.T3] }, guest(), now)).ok).toBe(false) // another restaurant's table
    expect((await store.loadLiveFloor(other, now)).bookings).toEqual([])
    expect(await store.setStatus(dealer.id, later.id, "no_show")).toEqual({ ok: true })
  })

  it("keeps a table that has bookings coming up, and lets one go once they are over", async () => {
    expect((await store.removeTable(dealer.id, ids.T2)).ok).toBe(false)
    expect(await store.removeTable(dealer.id, ids.T2, eight(40))).toEqual({ ok: true })
    expect(await store.removeTable(other.id, ids.T1)).toEqual({ ok: true }) // nothing of another restaurant's is touched
    expect((await store.listTables(dealer.id)).map((t) => t.name)).toEqual(["T1", "T3", "T4"])
  })

  it("deleting a restaurant takes its tables and bookings with it", async () => {
    await unscopedDb.delete(s.dealers).where(eq(s.dealers.id, dealer.id))
    expect(await unscopedDb.select().from(s.tableHolds).where(eq(s.tableHolds.dealerId, dealer.id))).toHaveLength(0)
  })
})
