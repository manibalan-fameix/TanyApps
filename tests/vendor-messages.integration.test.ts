// Live test of the vendor message job with a fake messaging service. Runs only against a DISPOSABLE migrated database.
import { randomBytes } from "node:crypto"
import { eq, like } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { VendorMessageResult } from "../lib/whatsapp/workspace"
import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()
// 11:30 in India today, so reminders may go out whatever time the test runs.
const now = new Date(`${new Date().toISOString().slice(0, 10)}T06:00:00Z`)
const inDays = (n: number) => new Date(now.getTime() + n * 86_400_000)

describe.skipIf(!url)("vendor messages (live database, fake service)", () => {
  let send: typeof import("../lib/vendor-messages/send")
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  const tag = randomBytes(3).toString("hex")
  const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
  let n = 0
  const numbers: string[] = []

  // A business with audit entries cannot be deleted: the trail is permanent. Its orders go, so the job finds nothing left over.
  const clean = async () => {
    const left = await unscopedDb.select({ id: s.dealers.id }).from(s.dealers).where(like(s.dealers.slug, "vm-%"))
    for (const { id } of left) {
      await unscopedDb.delete(s.orders).where(eq(s.orders.dealerId, id))
      await unscopedDb.delete(s.dealers).where(eq(s.dealers.id, id)).catch(() => {})
    }
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY ??= randomBytes(32).toString("base64")
    send = await import("../lib/vendor-messages/send")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    await clean()
  })
  beforeEach(() => {
    numbers.length = 0
    vi.stubEnv("VENDOR_MESSAGES_ENABLED", "true")
    vi.stubEnv("TANY_MESSAGING_API_URL", "https://messaging.test")
    vi.stubEnv("MESSAGING_SERVICE_SECRET", "x".repeat(40))
    vi.stubEnv("WHATSAPP_OTP_BUSINESS_ID", "tany-platform")
    vi.spyOn(console, "error").mockImplementation(() => {})
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await clean()
    await pool.end()
  })

  const vendor = async (over: Partial<typeof import("../lib/db/schema").dealers.$inferInsert> = {}) => {
    const phone = `+919${String(Date.now()).slice(-6)}${String(++n).padStart(3, "0")}`
    const [u] = await unscopedDb.insert(s.users).values({ name: "Karthik", phone }).returning()
    const [d] = await unscopedDb.insert(s.dealers).values({ slug: `vm-${tag}-${n}`, displayName: "Saravana Mess", industry: "restaurants", theme, plan: "free", createdAt: now, ...over }).returning()
    await unscopedDb.insert(s.dealerUsers).values({ dealerId: d.id, userId: u.id, role: "owner" })
    numbers.push(phone)
    vi.stubEnv("VENDOR_MESSAGES_ONLY_TO", numbers.join(","))
    return { d, phone }
  }
  const run = async (answer: VendorMessageResult = { kind: "sent" }) => {
    const sent: unknown[][] = []
    const result = await send.sendVendorMessages(now, { deliver: async (_, ...args) => (sent.push(args), answer) })
    return { sent, result }
  }
  const rows = (id: string) => unscopedDb.select().from(s.notifications).where(eq(s.notifications.dealerId, id))

  it("welcomes a new restaurant once, and keeps the number sealed", async () => {
    const { d, phone } = await vendor()
    expect((await run()).sent).toEqual([[phone, "eats_welcome_free", ["Karthik", "Saravana Mess"]]])
    expect((await run()).sent).toEqual([])
    const [row] = await rows(d.id)
    expect(row).toMatchObject({ status: "sent", event: "vendor.welcome", recipientType: "operator", payload: {} })
    expect(JSON.stringify(row)).not.toContain(phone.slice(3))
  })
  it("sends one message when two runs overlap", async () => {
    await vendor()
    const [a, b] = await Promise.all([run(), run()])
    expect(a.sent.length + b.sent.length).toBe(1)
  })
  it("tries again when nothing went out, and never after an unclear answer", async () => {
    const { d } = await vendor()
    expect((await run({ kind: "not_sent", reason: "409 TEMPLATE_NOT_APPROVED" })).sent).toHaveLength(1)
    expect(await rows(d.id)).toHaveLength(0)
    expect((await run({ kind: "unknown", reason: "no_answer" })).sent).toHaveLength(1)
    expect((await run()).sent).toHaveLength(0)
    expect((await rows(d.id))[0].status).toBe("unknown")
  })
  it("reminds about a trial that is about to end, once, and leaves old businesses unwelcomed", async () => {
    const { phone } = await vendor({ plan: "growth", trialEndsAt: inDays(2), createdAt: inDays(-28) })
    expect((await run()).sent.map((a) => [a[0], a[1]])).toEqual([[phone, "eats_trial_ending_no_card"]])
    expect((await run()).sent).toEqual([])
  })
  it("skips a number that is not on the list, and one the Tany team has stopped", async () => {
    const a = await vendor()
    vi.stubEnv("VENDOR_MESSAGES_ONLY_TO", "+919000000001")
    expect((await run()).sent).toEqual([])
    vi.stubEnv("VENDOR_MESSAGES_ONLY_TO", a.phone)
    await unscopedDb.insert(s.vendorOtpBlocks).values({ phone: a.phone, blockedBy: "test@tany.in" })
    expect((await run()).sent).toEqual([])
  })
  it("does nothing when off, or without a list outside production", async () => {
    await vendor()
    vi.stubEnv("VENDOR_MESSAGES_ONLY_TO", "")
    expect((await run()).result).toMatch(/VENDOR_MESSAGES_ONLY_TO/)
    vi.stubEnv("VENDOR_MESSAGES_ENABLED", "")
    expect((await run()).result).toMatch(/off/)
  })
  const expert = async (over: Partial<typeof import("../lib/db/schema").orders.$inferInsert> = {}) => {
    const { d, phone } = await vendor({ industry: "experts", businessType: "pet_care", displayName: "Tany Pets Care" })
    const at = new Date(now.getTime() + 26 * 3_600_000)
    const code = `VM${tag}${n}`.toUpperCase()
    const [o] = await unscopedDb.insert(s.orders).values({
      dealerId: d.id, code, customerName: "Meena Devi", customerPhone: "sealed", fulfilment: "visit", address: "12 Lake View Road", pincode: "600042",
      lines: [{ itemId: d.id, name: "Full Grooming", qty: 1, price: 999 }] as never, subtotal: 999, total: 999, status: "confirmed", createdAt: now, ...over,
    }).returning()
    await unscopedDb.insert(s.appointments).values({ dealerId: d.id, orderId: o.id, startsAt: at, endsAt: new Date(at.getTime() + 3_600_000), busyUntil: new Date(at.getTime() + 5_400_000) })
    return { d, o, code, phone }
  }
  const alerts = async (how: (deps: { deliver: never }) => Promise<string>, answer: VendorMessageResult = { kind: "sent" }) => {
    const sent: unknown[][] = []
    const result = await how({ deliver: (async (_: unknown, ...args: unknown[]) => (sent.push(args), answer)) as never })
    return { sent, result }
  }

  it("alerts the owner once about a booking, at once or from the job, without the customer's details", async () => {
    const b = await import("../lib/vendor-messages/booking-alert")
    const { d, code, phone } = await expert()
    const first = await alerts((deps) => b.sendBookingAlert(d.id, code, now, deps))
    expect(first.sent).toHaveLength(1)
    expect(first.sent[0].slice(0, 2)).toEqual([phone, "expert_new_booking"])
    expect(JSON.stringify(first.sent)).not.toMatch(/Meena|Lake/)
    expect((await alerts((deps) => b.sendBookingAlert(d.id, code, now, deps))).sent).toEqual([])
    expect((await alerts((deps) => b.sendWaitingBookingAlerts(now, deps))).sent).toEqual([])
    expect(await rows(d.id)).toHaveLength(1)
  })
  it("tries a booking again from the job when the template was not ready, for an hour", async () => {
    const b = await import("../lib/vendor-messages/booking-alert")
    const { d, code } = await expert()
    await alerts((deps) => b.sendBookingAlert(d.id, code, now, deps), { kind: "not_sent", reason: "409 TEMPLATE_NOT_APPROVED" })
    expect(await rows(d.id)).toHaveLength(0)
    expect((await alerts((deps) => b.sendWaitingBookingAlerts(new Date(now.getTime() + 61 * 60_000), deps))).sent).toEqual([])
    expect((await alerts((deps) => b.sendWaitingBookingAlerts(new Date(now.getTime() + 5 * 60_000), deps))).sent).toHaveLength(1)
  })
  it("stays quiet about an unpaid booking, and to a number not on the list", async () => {
    const b = await import("../lib/vendor-messages/booking-alert")
    const unpaid = await expert({ status: "pending_payment" })
    expect((await alerts((deps) => b.sendBookingAlert(unpaid.d.id, unpaid.code, now, deps))).sent).toEqual([])
    const other = await expert()
    vi.stubEnv("VENDOR_MESSAGES_ONLY_TO", "+919000000001")
    expect((await alerts((deps) => b.sendBookingAlert(other.d.id, other.code, now, deps))).sent).toEqual([])
  })
  it.each([["confirmed", true, "Confirmed"], ["left for the owner, when the service is no longer offered", false, "Waiting for you to accept"]])("goes out by itself when a booking is placed and %s", async (_, offered, says) => {
    const { runStockBot } = await import("../lib/restaurant/auto-confirm")
    const { d, o, code, phone } = await expert({ status: "new", createdAt: new Date() })
    if (offered) {
      const [item] = await unscopedDb.insert(s.menuItems).values({ dealerId: d.id, name: "Full Grooming", price: 999 } as never).returning()
      await unscopedDb.update(s.orders).set({ lines: o.lines.map((l) => ({ ...l, itemId: item.id })) }).where(eq(s.orders.id, o.id))
    }
    const calls: { url: string; body: { phone: string; template: string; parameters: string[] } }[] = []
    vi.stubGlobal("fetch", async (url: unknown, init?: { body?: string }) => {
      calls.push({ url: String(url), body: JSON.parse(init?.body ?? "{}") })
      return Response.json({ version: 1, data: { sent: true } })
    })
    try {
      await runStockBot(d.id, code)
      await vi.waitFor(async () => expect((await rows(d.id))[0]?.status).toBe("sent"))
    } finally {
      vi.unstubAllGlobals()
    }
    const alert = calls.filter((c) => c.url.endsWith("/businesses/tany-platform/vendor-message"))
    expect(alert).toHaveLength(1)
    expect(alert[0].body).toMatchObject({ phone, template: "expert_new_booking" })
    expect(alert[0].body.parameters[5]).toBe(says)
    expect((await unscopedDb.select().from(s.orders).where(eq(s.orders.id, o.id)))[0].status).toBe(offered ? "confirmed" : "new")
  })
  it("is never picked up by the shops' own sender", async () => {
    const { d } = await vendor()
    await run({ kind: "unknown", reason: "no_answer" })
    expect((await rows(d.id)).every((r) => r.status !== "pending")).toBe(true)
  })
})
