// Live test of new-order alerts with a stand-in push service. Runs only against a DISPOSABLE migrated database.
import { createECDH, randomBytes } from "node:crypto"
import { eq, like } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()
const keyPair = () => {
  const pair = createECDH("prime256v1")
  pair.generateKeys()
  return { pub: pair.getPublicKey("base64url"), priv: pair.getPrivateKey().toString("base64url").padStart(43, "A") }
}

describe.skipIf(!url)("new-order alerts (live database, stand-in push service)", () => {
  let push: typeof import("../lib/push/new-order")
  let leadPush: typeof import("../lib/push/new-lead")
  let devices: typeof import("../lib/push/devices")
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  const tag = randomBytes(3).toString("hex")
  const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
  let n = 0
  const clean = async () => {
    for (const { id } of await unscopedDb.select({ id: s.dealers.id }).from(s.dealers).where(like(s.dealers.slug, "push-%"))) {
      await unscopedDb.delete(s.orders).where(eq(s.orders.dealerId, id))
      await unscopedDb.delete(s.leads).where(eq(s.leads.dealerId, id))
      await unscopedDb.delete(s.cars).where(eq(s.cars.dealerId, id))
      await unscopedDb.delete(s.dealers).where(eq(s.dealers.id, id)).catch(() => {})
    }
  }
  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY ??= randomBytes(32).toString("base64")
    push = await import("../lib/push/new-order")
    leadPush = await import("../lib/push/new-lead")
    devices = await import("../lib/push/devices")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    await clean()
  })
  beforeEach(() => {
    const k = keyPair()
    vi.stubEnv("VAPID_PUBLIC_KEY", k.pub)
    vi.stubEnv("VAPID_PRIVATE_KEY", k.priv)
    vi.stubEnv("VAPID_SUBJECT", "https://shop.test")
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await clean()
    await pool.end()
  })

  const person = async () => (await unscopedDb.insert(s.users).values({ name: "Karthik" }).returning())[0].id
  const shop = async (userId: string) => {
    const [d] = await unscopedDb.insert(s.dealers).values({ slug: `push-${tag}-${++n}`, displayName: "Saravana Mess", industry: "restaurants", theme }).returning()
    await unscopedDb.insert(s.dealerUsers).values({ dealerId: d.id, userId, role: "owner" })
    return d.id
  }
  const browser = () => ({ endpoint: `https://fcm.googleapis.com/fcm/send/${randomBytes(8).toString("hex")}`, p256dh: keyPair().pub, auth: randomBytes(16).toString("base64url") })
  const order = async (dealerId: string, over: object = {}) =>
    (await unscopedDb.insert(s.orders).values({ dealerId, code: randomBytes(3).toString("hex").toUpperCase(), customerName: "Lavanya", customerPhone: "+919000000004", fulfilment: "pickup", paymentMethod: "cod", status: "preparing", subtotal: 100, total: 100, lines: [{ itemId: randomBytes(4).toString("hex"), name: "Dosa", price: 100, qty: 1 }], ...over } as typeof s.orders.$inferInsert).returning())[0]
  const service = (status: number | ((url: string) => number) = 201) => {
    const calls: string[] = []
    return { calls, deps: { wait: async () => {}, fetcher: (async (u: string) => (calls.push(u), new Response(null, { status: typeof status === "number" ? status : status(u) }))) as unknown as typeof fetch } }
  }
  const rows = (dealerId: string) => unscopedDb.select().from(s.pushDevices).where(eq(s.pushDevices.dealerId, dealerId))

  it("tells every device of that shop once, and no other shop", async () => {
    const [a, b] = [await person(), await person()]
    const [one, two] = [await shop(a), await shop(b)]
    const [phone, laptop, other] = [browser(), browser(), browser()]
    await devices.saveDevice(one, a, phone)
    await devices.saveDevice(one, a, laptop)
    await devices.saveDevice(two, b, other)
    const o = await order(one)
    const svc = service()
    // The customer's browser and the payment webhook can report the same order at the same moment.
    await Promise.all([push.pushNewOrder(one, o.code, new Date(), svc.deps), push.pushNewOrder(one, o.code, new Date(), svc.deps)])
    await push.pushWaitingOrders(new Date(), svc.deps)
    expect(svc.calls.sort()).toEqual([phone.endpoint, laptop.endpoint].sort())
  })
  it("goes out by itself when an order is placed, and never stops the order", async () => {
    const u = await person()
    const d = await shop(u)
    const phone = browser()
    await devices.saveDevice(d, u, phone)
    const { runStockBot } = await import("../lib/restaurant/auto-confirm")
    const svc = service()
    vi.stubGlobal("fetch", svc.deps.fetcher)
    await runStockBot(d, (await order(d, { status: "new" })).code)
    await vi.waitFor(() => expect(svc.calls).toEqual([phone.endpoint]))
    vi.stubGlobal("fetch", () => { throw new Error("offline") })
    await expect(runStockBot(d, (await order(d, { status: "new" })).code)).resolves.toBeUndefined()
    await new Promise((done) => setTimeout(done, 2_000)) // its second try, so nothing is left running
    vi.unstubAllGlobals()
    // The scheduled job then tells them about the order that could not go out.
    const later = service()
    await push.pushWaitingOrders(new Date(), later.deps)
    expect(later.calls).toEqual([phone.endpoint])
  })
  it("tells a showroom about a new lead once, again later if nobody could hear, and not once it is dealt with", async () => {
    const { scopedDb } = await import("../lib/db/scoped")
    const u = await person()
    const d = await shop(u)
    await unscopedDb.update(s.dealers).set({ industry: "motors" }).where(eq(s.dealers.id, d))
    const phone = browser()
    await devices.saveDevice(d, u, phone)
    const code = randomBytes(3).toString("hex")
    const [car] = await unscopedDb.insert(s.cars).values({ dealerId: d, shortCode: code, slug: `car-${code}`, status: "live", year: 2017 }).returning()
    const lead = async (over: object = {}) => (await scopedDb(d).leads.insert({ carId: car.id, name: "Lavanya", phone: "x", source: "enquiry", message: "Any dents?", consentAt: new Date(), ...over } as never).returning())[0]
    const first = await lead()
    // The buyer's words are sealed in the table, and open for the showroom.
    expect((await unscopedDb.select().from(s.leads).where(eq(s.leads.id, first.id)))[0].message).not.toContain("dents")
    expect((await scopedDb(d).leads.select(eq(s.leads.id, first.id)))[0].message).toBe("Any dents?")

    const down = service(503)
    await leadPush.pushNewLead(d, first.id, new Date(), down.deps)
    expect(down.calls).toEqual([phone.endpoint, phone.endpoint])
    const up = service()
    await leadPush.pushWaitingLeads(new Date(), up.deps)
    await leadPush.pushWaitingLeads(new Date(), up.deps)
    expect(await leadPush.pushNewLead(d, first.id, new Date(), up.deps)).toBe("already sent")
    expect(up.calls).toEqual([phone.endpoint])

    const svc = service()
    expect(await leadPush.pushNewLead(d, (await lead({ status: "contacted" })).id, new Date(), svc.deps)).toBe("nothing to send")
    expect(await leadPush.pushNewLead(d, (await lead({ source: "hold", status: "won" })).id, new Date(), svc.deps)).toBe("1 of 1 sent")
  })
  it("says nothing about an order that is not paid for or was cancelled", async () => {
    const u = await person()
    const d = await shop(u)
    const phone = browser()
    await devices.saveDevice(d, u, phone)
    const svc = service()
    for (const status of ["pending_payment", "cancelled"]) await push.pushNewOrder(d, (await order(d, { status })).code, new Date(), svc.deps)
    await push.pushWaitingOrders(new Date(), svc.deps)
    expect(svc.calls).not.toContain(phone.endpoint)
  })
  it("forgets an address that is gone, and keeps the rest", async () => {
    const u = await person()
    const d = await shop(u)
    const [old, good] = [browser(), browser()]
    await devices.saveDevice(d, u, old)
    await devices.saveDevice(d, u, good)
    expect(await push.pushNewOrder(d, (await order(d)).code, new Date(), service((x) => (x === old.endpoint ? 410 : 201)).deps)).toBe("1 of 2 sent")
    expect((await devices.shopDevices(d)).map((x) => x.endpoint)).toEqual([good.endpoint])
  })
  it("tries a busy service again, then leaves the order for the next run", async () => {
    const u = await person()
    const d = await shop(u)
    await devices.saveDevice(d, u, browser())
    const o = await order(d)
    const down = service(503)
    await push.pushNewOrder(d, o.code, new Date(), down.deps)
    expect(down.calls).toHaveLength(2)
    const up = service()
    await push.pushWaitingOrders(new Date(), up.deps)
    await push.pushWaitingOrders(new Date(), up.deps)
    expect(up.calls).toHaveLength(1)
    // Old news is not sent.
    const late = await order(d)
    await push.pushWaitingOrders(new Date(late.createdAt.getTime() + push.PUSH_WINDOW_MS + 1000), up.deps)
    expect(up.calls).toHaveLength(1)
  })
  it("keeps the address sealed, and one browser to one person", async () => {
    const [a, b] = [await person(), await person()]
    const [one, two] = [await shop(a), await shop(a)]
    await unscopedDb.insert(s.dealerUsers).values({ dealerId: one, userId: b, role: "staff" })
    const shared = browser()
    await devices.saveDevice(one, a, shared)
    await devices.saveDevice(two, a, shared)
    expect(JSON.stringify(await rows(one))).not.toContain(shared.endpoint.slice(-16))
    await devices.saveDevice(one, b, shared) // b signs in on a's phone
    expect((await rows(one)).map((r) => r.userId)).toEqual([b])
    expect(await rows(two)).toEqual([])
  })
  it("stops when the person signs out or leaves the team", async () => {
    const [a, b] = [await person(), await person()]
    const [one, two] = [await shop(a), await shop(a)]
    const phone = browser()
    await devices.saveDevice(one, a, phone)
    await devices.saveDevice(two, a, phone)
    await devices.forgetBrowser(phone.endpoint, a)
    expect([...(await rows(one)), ...(await rows(two))]).toEqual([])
    await unscopedDb.insert(s.dealerUsers).values({ dealerId: one, userId: b, role: "staff" })
    await devices.saveDevice(one, b, browser())
    await unscopedDb.delete(s.dealerUsers).where(eq(s.dealerUsers.userId, b))
    expect(await rows(one)).toEqual([])
  })
  it("keeps the ten devices used last", async () => {
    const u = await person()
    const d = await shop(u)
    for (let i = 0; i < 12; i++) await devices.saveDevice(d, u, browser())
    expect(await rows(d)).toHaveLength(10)
  })
})
