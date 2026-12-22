// Live test: managers, combined sales and sending products between branches. Runs only on a DISPOSABLE, migrated database.
import { randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()
const state = vi.hoisted(() => ({ ctx: null as unknown }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/core/rate-limit", () => ({ rateLimit: async () => true }))
vi.mock("@/lib/auth/context", () => ({ getDealerContext: async () => state.ctx }))
vi.mock("../lib/auth/context", () => ({ getDealerContext: async () => state.ctx }))

describe.skipIf(!url)("branches together (live database)", () => {
  let db: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  let managers: typeof import("../lib/tenant/managers")
  let invites: typeof import("../lib/tenant/invites")
  let team: typeof import("../lib/tenant/team")
  let sales: typeof import("../lib/tenant/branch-sales")
  let menu: typeof import("../app/(admin)/(shell)/menu/branch-actions")
  let settings: typeof import("../lib/restaurant/admin-actions")
  type Dealer = typeof import("../lib/db/schema").dealers.$inferSelect
  const tag = randomBytes(3).toString("hex")
  const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
  let n = 0
  let owner: string
  let main: Dealer
  let branch: Dealer

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    ;({ unscopedDb: db, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    managers = await import("../lib/tenant/managers")
    invites = await import("../lib/tenant/invites")
    team = await import("../lib/tenant/team")
    sales = await import("../lib/tenant/branch-sales")
    menu = await import("../app/(admin)/(shell)/menu/branch-actions")
    settings = await import("../lib/restaurant/admin-actions")
  }, 60_000)
  afterAll(async () => { await pool?.end() })

  const email = () => `p3-${++n}-${tag}@example.test`
  const newUser = async (address = email()) => (await db.insert(s.users).values({ name: "P", email: address }).returning())[0].id
  const shop = async (userId: string, over: Partial<Dealer> = {}) => {
    const [d] = await db.insert(s.dealers).values({ slug: `p3-${tag}-${++n}`, displayName: `Shop ${n}`, industry: "restaurants", theme, plan: "free", city: "Chennai", ...over }).returning()
    await db.insert(s.dealerUsers).values({ dealerId: d.id, userId, role: "owner" })
    return d
  }
  const as = (userId: string, dealer: Dealer, role: "owner" | "manager" | "staff" = "owner") => { state.ctx = { status: "ok", user: { id: userId }, dealer, role, dealerInDb: true } }
  const items = (d: Dealer) => db.select().from(s.menuItems).where(eq(s.menuItems.dealerId, d.id))
  const addItem = async (d: Dealer, over: Partial<typeof s.menuItems.$inferInsert> = {}) => (await db.insert(s.menuItems).values({ dealerId: d.id, name: "Dosa", price: 100, ...over }).returning())[0]
  const order = (d: Dealer, total: number, over: Partial<typeof s.orders.$inferInsert> = {}) =>
    db.insert(s.orders).values({ dealerId: d.id, code: `${tag}${++n}`, customerName: "x", customerPhone: "x", fulfilment: "pickup", lines: [{ itemId: "i", name: "Dosa", qty: 2, price: total / 2 }] as never, subtotal: total, total, ...over })

  beforeEach(async () => {
    owner = await newUser()
    main = await shop(owner)
    branch = await shop(owner)
    const [brand] = await db.insert(s.brands).values({ name: "B", industry: "restaurants" }).returning()
    await db.insert(s.brandBranches).values([{ dealerId: main.id, brandId: brand.id, name: "Main", isMain: true }, { dealerId: branch.id, brandId: brand.id, name: "Second" }])
    as(owner, main)
  }, 30_000)

  it("a manager is made, undone, kept to one shop, and gone with the membership", async () => {
    const person = await newUser()
    await db.insert(s.dealerUsers).values([{ dealerId: main.id, userId: person, role: "staff" }, { dealerId: branch.id, userId: person, role: "staff" }])
    expect(await managers.setManager(main.id, owner, person, true)).toEqual({ ok: true })
    expect([await managers.isManager(main.id, person), await managers.isManager(branch.id, person)]).toEqual([true, false])
    expect((await managers.setManager(main.id, owner, owner, true)).ok).toBe(false)
    expect((await managers.setManager(main.id, owner, await newUser(), true)).ok).toBe(false)
    expect(await team.removeStaff(main.id, owner, person)).toEqual({ ok: true })
    await db.insert(s.dealerUsers).values({ dealerId: main.id, userId: person, role: "staff" })
    expect(await managers.isManager(main.id, person)).toBe(false)
  })

  it("a manager invitation makes a manager, and never promotes someone already on the team", async () => {
    const address = email()
    const person = await newUser(address)
    const made = await invites.createInvite(main.id, owner, address, new Date(), true)
    if (!made.ok) throw new Error(made.error)
    expect(await invites.peekInvite(made.token)).toMatchObject({ manager: true })
    expect((await invites.listOpenInvites(main.id))[0].manager).toBe(true)
    expect(await invites.acceptInvite(made.token, person, { email: address, phone: null })).toMatchObject({ ok: true })
    expect(await managers.isManager(main.id, person)).toBe(true)

    await managers.setManager(main.id, owner, person, false)
    const again = await invites.createInvite(main.id, owner, address, new Date(), true)
    if (again.ok) await invites.acceptInvite(again.token, person, { email: address, phone: null })
    expect(await managers.isManager(main.id, person)).toBe(false)

    const plain = email()
    const staff = await newUser(plain)
    const usual = await invites.createInvite(main.id, owner, plain)
    if (usual.ok) await invites.acceptInvite(usual.token, staff, { email: plain, phone: null })
    expect(await managers.isManager(main.id, staff)).toBe(false)
  })

  it("a manager changes shop settings, staff do not, and neither sends products to other branches", async () => {
    const area = { lat: 13.04, lng: 80.23, address: "1 Road", radiusKm: 5 }
    as(owner, main, "staff")
    expect((await settings.saveServiceArea(area)).ok).toBe(false)
    as(owner, main, "manager")
    expect(await settings.saveServiceArea(area)).toEqual({ ok: true })
    const item = await addItem(main)
    expect((await menu.previewBranches([item.id], { prices: true, details: false, addMissing: false })).ok).toBe(false)
    expect((await menu.sendToBranch(branch.id, [item.id], { prices: true, details: false, addMissing: false })).ok).toBe(false)
  })

  it("adds up each branch's placed orders by Indian day, and best sellers across them", async () => {
    const now = new Date()
    const other = await shop(await newUser())
    await order(main, 100)
    await order(main, 900, { status: "cancelled" })
    await order(main, 900, { status: "pending_payment" })
    await order(branch, 300)
    await order(branch, 50, { createdAt: new Date(now.getTime() - 10 * 86_400_000) })
    await order(other, 5000)
    const r = await sales.branchSales([main.id, branch.id], new Date(now.getTime() - 86_400_000), new Date(now.getTime() - 20 * 86_400_000))
    expect(r.days.map((d) => [d.dealerId, d.orders, d.revenue]).sort((a, b) => Number(a[2]) - Number(b[2]))).toEqual([[main.id, 1, 100], [branch.id, 1, 300]])
    expect(r.days[0].day).toBe(new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10))
    expect([...r.previous]).toEqual([[branch.id, 50]])
    expect(r.products).toEqual([{ name: "Dosa", qty: 4, revenue: 400 }])
  })

  it("previews without changing anything, then sends prices and adds what is missing with its category", async () => {
    const [cat] = await db.insert(s.menuCategories).values({ dealerId: main.id, name: "Tiffin" }).returning()
    const dosa = await addItem(main, { price: 120, categoryId: cat.id, stockQuantity: 9 })
    const idli = await addItem(main, { name: "Idli", price: 40, categoryId: cat.id, stockQuantity: 9, isFeatured: true })
    const there = await addItem(branch, { price: 100, isAvailable: false, stockQuantity: 0 })
    const options = { prices: true, details: false, addMissing: true }
    const seen = await menu.previewBranches([dosa.id, idli.id], options)
    expect(seen).toMatchObject({ ok: true, branches: [{ name: "Second", change: 1, add: 1, unchanged: 0, problem: null, erp: false }] })
    expect((await items(branch)).map((i) => i.price)).toEqual([100])

    expect(await menu.sendToBranch(branch.id, [dosa.id, idli.id], options)).toEqual({ ok: true, changed: 1, added: 1 })
    const now = await items(branch)
    expect(now.find((i) => i.id === there.id)).toMatchObject({ price: 120, isAvailable: false, stockQuantity: 0, categoryId: null })
    const added = now.find((i) => i.name === "Idli")!
    expect(added).toMatchObject({ price: 40, stockQuantity: null, isFeatured: false })
    expect((await db.select().from(s.menuCategories).where(eq(s.menuCategories.id, added.categoryId!)))[0]).toMatchObject({ dealerId: branch.id, name: "Tiffin" })
    expect(await menu.sendToBranch(branch.id, [dosa.id, idli.id], options)).toEqual({ ok: true, changed: 0, added: 0 })
  })

  it("refuses a branch of someone else, products of someone else, and more than the plan holds", async () => {
    const stranger = await shop(await newUser())
    const mine = await addItem(main, { price: 1 })
    const theirs = await addItem(stranger, { name: "Secret", price: 7 })
    const options = { prices: true, details: false, addMissing: true }
    expect(await menu.sendToBranch(stranger.id, [mine.id], options)).toEqual({ ok: false, error: "Branch not found." })
    expect(await menu.sendToBranch(main.id, [mine.id], options)).toEqual({ ok: false, error: "Branch not found." })
    expect(await menu.sendToBranch(branch.id, [theirs.id], options)).toEqual({ ok: true, changed: 0, added: 0 })
    expect(await items(branch)).toHaveLength(0)
    const { catalogueLimit } = await import("../lib/plans")
    const limit = catalogueLimit("restaurants", "free")!
    await db.insert(s.menuItems).values(Array.from({ length: limit }, (_, i) => ({ dealerId: branch.id, name: `Full ${i}`, price: 1 })))
    const full = await menu.sendToBranch(branch.id, [mine.id], options)
    expect(full).toMatchObject({ ok: false, error: expect.stringContaining("room for 0 more") })
    expect(await items(branch)).toHaveLength(limit)
  })

  it("before migration 0062 nobody is a manager and nothing breaks", async () => {
    const missing = Object.assign(new Error("x"), { cause: { code: "42P01" } })
    const spy = vi.spyOn(db, "select").mockImplementation(() => { throw missing })
    try {
      expect(await managers.isManager(main.id, owner)).toBe(false)
      expect(await managers.listManagers(main.id)).toBeNull()
      expect(await managers.managerInvites(main.id, [main.id])).toEqual(new Set())
    } finally { spy.mockRestore() }
  })

  it("recognises the database's own answer for a missing table", async () => {
    // The real driver error, not a made-up one: this is what a database without 0062 says.
    const error = await db.execute("select 1 from team_managers_not_there").then(() => null, (e: unknown) => e)
    const spy = vi.spyOn(db, "select").mockImplementation(() => { throw error })
    try { expect(await managers.isManager(main.id, owner)).toBe(false) } finally { spy.mockRestore() }
  })
})
