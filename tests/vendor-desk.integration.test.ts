// Live test: who a WhatsApp number is in Tany, and what Tany's own number may tell them. Runs only when TEST_DATABASE_URL
// points at a DISPOSABLE, migrated database (see docs/staging/neon-test-database.md).
import { randomBytes, randomInt } from "node:crypto"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()
vi.mock("@/lib/core/rate-limit", () => ({ rateLimit: async () => true }))
vi.mock("../lib/core/rate-limit", () => ({ rateLimit: async () => true }))

describe.skipIf(!url)("vendor desk (live database)", () => {
  let desk: typeof import("../lib/vendor-desk/account")
  let byPhone: typeof import("../lib/tenant/vendor-by-phone")
  let pay: typeof import("../lib/vendor-desk/pay")
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  const tag = randomBytes(3).toString("hex")
  let n = 0
  const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
  const phone = () => `+9198${String(randomInt(10_000_000, 99_999_999))}`

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    process.env.ROOT_DOMAIN = "tany.test"
    delete process.env.RAZORPAY_KEY_ID
    delete process.env.RAZORPAY_KEY_SECRET
    desk = await import("../lib/vendor-desk/account")
    byPhone = await import("../lib/tenant/vendor-by-phone")
    pay = await import("../lib/vendor-desk/pay")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
  })
  afterAll(async () => {
    await pool.end()
  })

  const dealer = async (industry: "motors" | "restaurants" | "retail" = "restaurants", over: Partial<typeof import("../lib/db/schema").dealers.$inferInsert> = {}) => {
    const [d] = await unscopedDb.insert(s.dealers).values({ slug: `desk-${tag}-${++n}`, displayName: `Shop ${n}`, industry, theme, ...over }).returning()
    return d
  }
  const user = async (over: Partial<typeof import("../lib/db/schema").users.$inferInsert> = {}) => {
    const [u] = await unscopedDb.insert(s.users).values({ name: `U${++n}`, email: `u${n}-${tag}@example.test`, ...over }).returning()
    return u
  }
  const member = (dealerId: string, userId: string, role: "owner" | "staff") => unscopedDb.insert(s.dealerUsers).values({ dealerId, userId, role })

  it("does not know a number that is not in Tany", async () => {
    expect(await desk.vendorDeskAccount(phone())).toEqual({ known: false })
  })

  it("gives an owner their plan, billing, prices and order counts, and no customer details", async () => {
    const number = phone()
    const now = new Date()
    const d = await dealer("restaurants", { plan: "growth", trialEndsAt: new Date(now.getTime() + 9 * 86_400_000) })
    const u = await user({ phone: number })
    await member(d.id, u.id, "owner")
    await unscopedDb.insert(s.orders).values({
      dealerId: d.id, code: `C${tag}${n}`, customerName: "Secret Guest", customerPhone: "enc", fulfilment: "pickup",
      lines: [], subtotal: 100, total: 100, status: "new",
    })
    const account = await desk.vendorDeskAccount(number, now)
    expect(account.known).toBe(true)
    if (!account.known) return
    const [shop] = account.shops
    expect(shop).toMatchObject({ id: d.id, name: d.displayName, product: "TanyEats", role: "owner", plan: { key: "growth", label: "Growth" } })
    expect(shop.storeUrl).toContain(d.slug)
    expect(shop.billing).toMatchObject({ phase: "trial", daysLeft: 9, hasPaymentMethod: false })
    expect(shop.prices?.map((p) => p.plan)).toEqual(["starter", "growth", "pro"])
    expect(shop.orders).toMatchObject({ today: 1, open: 1, waiting: 1 })
    expect(JSON.stringify(account)).not.toContain("Secret Guest")
  })

  it("gives staff no billing or prices, and owners come first", async () => {
    const number = phone()
    const mine = await dealer("retail")
    const theirs = await dealer("restaurants")
    const u = await user({ phone: number })
    await member(theirs.id, u.id, "staff")
    await member(mine.id, u.id, "owner")
    const account = await desk.vendorDeskAccount(number)
    if (!account.known) throw new Error("expected a known number")
    expect(account.shops.map((x) => [x.id, x.role])).toEqual([[mine.id, "owner"], [theirs.id, "staff"]])
    expect(account.shops[1].billing).toBeUndefined()
    expect(account.shops[1].prices).toBeUndefined()
  })

  it("a number verified for one product reaches only that product's businesses", async () => {
    const number = phone()
    const eats = await dealer("restaurants")
    const retail = await dealer("retail")
    const u = await user({ phone: phone() })
    await member(eats.id, u.id, "owner")
    await member(retail.id, u.id, "owner")
    await unscopedDb.insert(s.userProductPhones).values({ userId: u.id, industry: "retail", phone: number })
    const shops = await byPhone.vendorMembershipsByPhone(number)
    expect(shops.map((x) => x.dealerId)).toEqual([retail.id])
  })

  it("a payment link is for the owner only, and says so when payments are not set up", async () => {
    const number = phone()
    const d = await dealer("restaurants")
    const owner = await user({ phone: number })
    await member(d.id, owner.id, "owner")
    const staffNumber = phone()
    const staff = await user({ phone: staffNumber })
    await member(d.id, staff.id, "staff")
    expect(await pay.vendorPayLink(staffNumber, d.id, "growth", "monthly")).toMatchObject({ ok: false, reason: "not_owner" })
    expect(await pay.vendorPayLink(phone(), d.id, "growth", "monthly")).toMatchObject({ ok: false, reason: "not_owner" })
    // No Razorpay keys in tests: the owner is told to use the billing page instead of being left waiting.
    expect(await pay.vendorPayLink(number, d.id, "growth", "monthly")).toMatchObject({ ok: false, reason: "unavailable" })
  })

  it("a paid WhatsApp link is applied even without the webhook: the newest authorised link, ignores unpaid and foreign ones, and is safe to repeat", async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY ??= randomBytes(32).toString("base64")
    const { catchUpWhatsAppLinks, WHATSAPP_LINK_ACTION } = await import("../lib/vendor-desk/catch-up")
    const { unscopedDb } = await import("../lib/db/client")
    const s = await import("../lib/db/schema")
    const { scopedDb } = await import("../lib/db/scoped")
    const { audit } = await import("../lib/core/audit")
    const now = new Date()
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    const [d] = await unscopedDb.insert(s.dealers).values({ slug: `desk-catch-${randomBytes(3).toString("hex")}`, displayName: "Catch", industry: "restaurants", theme, plan: "starter", trialEndsAt: new Date(now.getTime() + 5 * 86_400_000) }).returning()
    const link = (id: string) => audit(scopedDb(d.id), { actorType: "system", actorId: "whatsapp-desk", action: WHATSAPP_LINK_ACTION, entity: "subscription", entityId: id, diff: {} })
    const subs: Record<string, { id: string; status: string; current_end: null; notes: Record<string, string> }> = {
      sub_unpaid: { id: "sub_unpaid", status: "created", current_end: null, notes: { dealer_id: d.id, plan: "pro", cycle: "monthly" } },
      sub_foreign: { id: "sub_foreign", status: "authenticated", current_end: null, notes: { dealer_id: "00000000-0000-4000-8000-000000000000", plan: "pro", cycle: "monthly" } },
      sub_paid: { id: "sub_paid", status: "authenticated", current_end: null, notes: { dealer_id: d.id, plan: "growth", cycle: "yearly" } },
    }
    let asked = 0
    const fetchSubscription = async (id: string) => { asked++; return subs[id] ?? null }

    expect(await catchUpWhatsAppLinks(d.id, { now, fetchSubscription })).toBe(false)
    expect(asked).toBe(0)
    await link("sub_paid")
    await new Promise((r) => setTimeout(r, 5))
    await link("sub_foreign")
    await new Promise((r) => setTimeout(r, 5))
    await link("sub_unpaid")
    expect(await catchUpWhatsAppLinks(d.id, { now: new Date(), fetchSubscription })).toBe(true)
    const [after] = await unscopedDb.select().from(s.dealers).where((await import("drizzle-orm")).eq(s.dealers.id, d.id))
    expect([after.subscriptionId, after.plan, after.billingCycle]).toEqual(["sub_paid", "growth", "yearly"])
    asked = 0
    expect(await catchUpWhatsAppLinks(d.id, { now: new Date(), fetchSubscription })).toBe(false)
    expect(asked).toBe(2)
  })
})
