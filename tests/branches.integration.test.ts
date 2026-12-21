// Live test: adding a branch. Runs only when TEST_DATABASE_URL points at a DISPOSABLE, migrated database.
import { randomBytes } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { AddBranchInput } from "../lib/dealers/branches"
import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()

describe.skipIf(!url)("branches (live database)", () => {
  let lib: typeof import("../lib/tenant/branches")
  let db: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  type Dealer = typeof import("../lib/db/schema").dealers.$inferSelect
  const tag = randomBytes(3).toString("hex")
  const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
  let n = 0
  let owner: string
  let main: Dealer

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    lib = await import("../lib/tenant/branches")
    ;({ unscopedDb: db, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
  })
  afterAll(async () => {
    await pool?.end()
  })

  const newUser = async () => (await db.insert(s.users).values({ name: "O", email: `br${++n}-${tag}@example.test` }).returning())[0].id
  const dealerRow = async (id: string) => (await db.select().from(s.dealers).where(eq(s.dealers.id, id)))[0]
  const input = (over: Partial<AddBranchInput> = {}): AddBranchInput => ({ mainName: "T Nagar", name: `Branch ${++n}`, slug: `br-${tag}-${n}`, city: "Chennai", copyFrom: null, plan: "starter", cycle: "monthly", ...over })
  const add = async (over: Partial<AddBranchInput> = {}) => {
    const res = await lib.addBranch(owner, main, input(over))
    if (!res.ok) throw new Error(JSON.stringify(res))
    return res.dealerId
  }

  beforeEach(async () => {
    owner = await newUser()
    ;[main] = await db.insert(s.dealers).values({
      slug: `br-main-${tag}-${++n}`, displayName: "Anna's Kitchen", industry: "restaurants", theme, plan: "free", city: "Chennai", phone: "+919876543210",
      profile: { tagline: "Hot food", address: "1 Usman Road", mapsUrl: "https://maps.example/x", photos: ["p"] }, serviceArea: { lat: 13, lng: 80 }, razorpayAccountId: "acc_main",
    }).returning()
    await db.insert(s.dealerUsers).values({ dealerId: main.id, userId: owner, role: "owner" })
  })

  it("makes a separate business on a paid plan with a 7-day trial, owned by the same user", async () => {
    const branch = await dealerRow(await add({ name: "Velachery", plan: "growth" }))
    expect(branch).toMatchObject({ displayName: "Anna's Kitchen, Velachery", industry: "restaurants", plan: "growth", phone: "+919876543210", subscriptionId: null })
    const days = (branch.trialEndsAt!.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.9)
    expect(days).toBeLessThanOrEqual(7)
    const list = await lib.listBranches(owner, main)
    expect(list!.map((b) => [b.name, b.isMain, b.plan])).toEqual([["T Nagar", true, "free"], ["Velachery", false, "growth"]])
    expect((await dealerRow(main.id)).plan).toBe("free")
  })

  it("copies the look and words, never the place or the payment account", async () => {
    const branch = await dealerRow(await add())
    expect(branch.profile).toEqual({ tagline: "Hot food" })
    expect(branch.serviceArea).toBeNull()
    expect(branch.razorpayAccountId).toBeNull()
  })

  it("copies the catalogue as new rows, with counted stock at zero and the home page pointing at them", async () => {
    const [cat, hidden] = await db.insert(s.menuCategories).values([{ dealerId: main.id, name: "Rice" }, { dealerId: main.id, name: "Secret" }]).returning()
    const [plain, counted] = await db.insert(s.menuItems).values([
      { dealerId: main.id, categoryId: cat.id, name: "Biryani", price: 200, imageUrl: "x.jpg", isAvailable: false },
      { dealerId: main.id, categoryId: cat.id, name: "Water", price: 20, stockQuantity: 40 },
    ]).returning()
    await db.update(s.dealers).set({ profile: { homepage: { picks: { title: "Best", productIds: [counted.id, plain.id] }, hiddenCategoryIds: [hidden.id] } } }).where(eq(s.dealers.id, main.id))
    const id = await add({ copyFrom: main.id })
    const items = await db.select().from(s.menuItems).where(eq(s.menuItems.dealerId, id))
    const cats = await db.select().from(s.menuCategories).where(eq(s.menuCategories.dealerId, id))
    const by = (name: string) => items.find((i) => i.name === name)!
    expect(items).toHaveLength(2)
    expect(by("Biryani")).toMatchObject({ price: 200, imageUrl: "x.jpg", stockQuantity: null, isAvailable: true, categoryId: cats.find((c) => c.name === "Rice")!.id })
    expect(by("Water")).toMatchObject({ stockQuantity: 0, isAvailable: false })
    const { homepage } = (await dealerRow(id)).profile as { homepage: { picks: { productIds: string[] }; hiddenCategoryIds: string[] } }
    expect(homepage.picks.productIds).toEqual([by("Water").id, by("Biryani").id])
    expect(homepage.hiddenCategoryIds).toEqual([cats.find((c) => c.name === "Secret")!.id])
    // The original is untouched, and the two are independent.
    await db.update(s.menuItems).set({ price: 250 }).where(eq(s.menuItems.id, by("Biryani").id))
    expect((await db.select().from(s.menuItems).where(eq(s.menuItems.id, plain.id)))[0].price).toBe(200)
    expect((await db.select().from(s.menuItems).where(eq(s.menuItems.id, counted.id)))[0].stockQuantity).toBe(40)
  })

  it("refuses a plan too small for the copied catalogue, and adds nothing", async () => {
    await db.insert(s.menuItems).values(Array.from({ length: 201 }, (_, i) => ({ dealerId: main.id, name: `D${i}`, price: 10 })))
    const res = await lib.addBranch(owner, main, input({ copyFrom: main.id, plan: "starter" }))
    expect(res).toMatchObject({ ok: false, fieldErrors: { plan: expect.stringContaining("201") } })
    expect(await lib.listBranches(owner, main)).toHaveLength(1)
    expect(await db.select().from(s.brandBranches).where(eq(s.brandBranches.dealerId, main.id))).toHaveLength(0)
    await add({ copyFrom: main.id, plan: "growth" })
  })

  it("refuses a taken web address or branch name without leaving anything behind", async () => {
    expect(await lib.addBranch(owner, main, input({ slug: main.slug }))).toMatchObject({ ok: false, fieldErrors: { slug: expect.any(String) } })
    expect(await db.select().from(s.brandBranches).where(eq(s.brandBranches.dealerId, main.id))).toHaveLength(0)
    await add({ name: "Adyar" })
    expect(await lib.addBranch(owner, main, input({ name: "ADYAR" }))).toMatchObject({ ok: false, fieldErrors: { name: expect.any(String) } })
    expect(await lib.listBranches(owner, main)).toHaveLength(2)
  })

  it("is for the owner, and copies only from their own branches", async () => {
    const staff = await newUser()
    await db.insert(s.dealerUsers).values({ dealerId: main.id, userId: staff, role: "staff" })
    expect(await lib.addBranch(staff, main, input())).toMatchObject({ ok: false })
    const [other] = await db.insert(s.dealers).values({ slug: `br-other-${tag}-${++n}`, displayName: "Other", industry: "restaurants", theme }).returning()
    expect(await lib.addBranch(owner, main, input({ copyFrom: other.id }))).toMatchObject({ ok: false, fieldErrors: { copyFrom: expect.any(String) } })
  })

  it("staff of one branch get no access to another", async () => {
    const staff = await newUser()
    await db.insert(s.dealerUsers).values({ dealerId: main.id, userId: staff, role: "staff" })
    const id = await add()
    expect(await db.select().from(s.dealerUsers).where(and(eq(s.dealerUsers.dealerId, id), eq(s.dealerUsers.userId, staff)))).toHaveLength(0)
    expect(await lib.listBranches(staff, main)).toEqual([])
  })

  it("stops another trial while a branch's own trial ended unpaid", async () => {
    const id = await add({ name: "Adyar" })
    await db.update(s.dealers).set({ trialEndsAt: new Date(Date.now() - 86_400_000) }).where(eq(s.dealers.id, id))
    expect(await lib.addBranch(owner, main, input())).toMatchObject({ ok: false, error: expect.stringContaining("Adyar") })
    // A branch that was paid for and later closed does not.
    await db.update(s.dealers).set({ paidThrough: new Date(Date.now() - 86_400_000) }).where(eq(s.dealers.id, id))
    await add()
  })

  it("adds the next one to the same brand, also from another branch", async () => {
    const second = await dealerRow(await add())
    const res = await lib.addBranch(owner, second, input({ name: "Porur" }))
    expect(res.ok).toBe(true)
    const info = await lib.branchInfo((await lib.listBranches(owner, main))!.map((b) => b.id))
    expect(info.size).toBe(3)
    expect(new Set([...info.values()].map((i) => i.brandId)).size).toBe(1)
    expect(res.ok && (await dealerRow(res.dealerId)).displayName).toBe("Anna's Kitchen, Porur")
  })

  it("keeps a branch's phone apart, and the brand name follows the main business", async () => {
    const id = await add()
    expect([await lib.isAddedBranch(main.id), await lib.isAddedBranch(id)]).toEqual([false, true])
    await lib.setBranchPhone(id, "+919812300000")
    expect(await lib.getBranchPhone(id)).toBe("+919812300000")
    expect(await db.select().from(s.userProductPhones).where(eq(s.userProductPhones.userId, owner))).toHaveLength(0)
    await lib.renameBrandOf(id, "Wrong")
    await lib.renameBrandOf(main.id, "Anna's Cafe")
    expect((await lib.branchInfo([id])).get(id)!.brandName).toBe("Anna's Cafe")
  })

  it("two first branches at once leave one brand", async () => {
    const results = await Promise.all([lib.addBranch(owner, main, input()), lib.addBranch(owner, main, input())])
    expect(results.some((r) => r.ok)).toBe(true)
    const ids = results.flatMap((r) => (r.ok ? [r.dealerId] : []))
    const info = await lib.branchInfo([main.id, ...ids])
    expect(new Set([...info.values()].map((i) => i.brandId)).size).toBe(1)
  })

  describe("the brand page", () => {
    const set = (id: string, values: Partial<Dealer>) => db.update(s.dealers).set(values).where(eq(s.dealers.id, id))
    const pin = { lat: 12.98, lng: 80.22, address: "2 Lake Road" }
    const names = async (id: string) => (await lib.brandPage(id))?.branches.map((b) => b.name)

    it("shows online branches with a map pin, from any of them, and nothing private", async () => {
      const id = await add({ name: "Velachery" })
      expect(await lib.brandPage(id)).toMatchObject({ here: "Velachery" }) // the main branch is already a choice
      expect(await lib.brandPage(main.id)).toBeNull()
      await set(id, { serviceArea: pin })
      expect(await names(main.id)).toEqual(["T Nagar", "Velachery"])
      expect(await names(id)).toEqual(["T Nagar", "Velachery"])
      const branch = (await lib.brandPage(main.id))!.branches[1]
      expect(branch).toMatchObject({ point: { lat: 12.98, lng: 80.22 }, address: "2 Lake Road", canOrder: true })
      expect(Object.keys(branch).sort()).toEqual(["address", "canOrder", "directionsUrl", "hours", "isMain", "name", "phone", "point", "slug"])
    })

    it("drops hidden and offline branches, and still offers the others on an offline one", async () => {
      const id = await add({ name: "Velachery" })
      await set(id, { serviceArea: pin })
      await lib.setBrandPageChoice(id, "brandPageHidden", true)
      expect(await lib.brandPage(main.id)).toBeNull()
      expect((await dealerRow(id)).profile).toEqual({ tagline: "Hot food", brandPageHidden: true })
      await lib.setBrandPageChoice(id, "brandPageHidden", false)
      expect(await names(main.id)).toHaveLength(2)
      await set(id, { trialEndsAt: new Date(Date.now() - 30 * 86_400_000) })
      expect(await lib.brandPage(main.id)).toBeNull()
      expect(await names(id)).toEqual(["T Nagar"])
    })

    it("asks first on the main branch only, and a new branch starts without either choice", async () => {
      await set(await add({ name: "Velachery" }), { serviceArea: pin })
      await lib.setBrandPageChoice(main.id, "brandPageFirst", true)
      main = await dealerRow(main.id)
      const third = await add({ name: "Adyar" })
      expect((await dealerRow(third)).profile).toEqual({ tagline: "Hot food" })
      expect((await lib.brandPage(main.id))!.asksFirst).toBe(true)
      expect((await lib.brandPage(third))!.asksFirst).toBe(false)
      expect((await lib.listBranches(owner, main))!.map((b) => [b.name, b.brandPage, b.asksFirst])).toEqual([["T Nagar", "shown", true], ["Velachery", "shown", false], ["Adyar", "no-pin", false]])
    })

    it("never mixes brands", async () => {
      await set(await add({ name: "Velachery" }), { serviceArea: pin })
      const [other] = await db.insert(s.dealers).values({ slug: `br-other-${tag}-${++n}`, displayName: "Other", industry: "restaurants", theme, plan: "free", city: "Chennai", serviceArea: pin }).returning()
      expect(await lib.brandPage(other.id)).toBeNull()
      expect(await names(main.id)).toHaveLength(2)
    })
  })

  it("without the branches table everything else still works", async () => {
    const missing = Object.assign(new Error("x"), { cause: { code: "42P01" } })
    const spy = vi.spyOn(db, "select").mockImplementation(() => { throw missing })
    try {
      expect(await lib.branchInfo([main.id])).toEqual(new Map())
      expect(await lib.listBranches(owner, main)).toBeNull()
      expect(await lib.brandPage(main.id)).toBeNull()
    } finally {
      spy.mockRestore()
    }
  })
})
