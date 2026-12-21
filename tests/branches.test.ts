import { beforeEach, describe, expect, it, vi } from "vitest"

import { adminNav } from "../components/admin/nav-config"
import type { BusinessSummary } from "../lib/auth/active-business"
import { billingState } from "../lib/billing/state"
import { addBranchSchema, brandPagePlace, branchDisplayName, branchStatus, byDistance, canHaveBranches, groupBusinesses, suggestBranchSlug } from "../lib/dealers/branches"
import { slugSchema } from "../lib/dealers/onboard"

const request = vi.hoisted(() => ({ headers: new Headers(), cookies: new Set<string>() }))
vi.mock("next/headers", () => ({ headers: async () => request.headers, cookies: async () => request.cookies }))

const base = { name: "Velachery", slug: "annas-velachery", city: "Chennai", copyFrom: null, plan: "starter", cycle: "monthly" }

describe("adding a branch", () => {
  it("is for TanyEats and TanyRetail only, in the menu too", () => {
    const has = (industry: "restaurants" | "retail" | "motors" | "cabs" | "experts") => JSON.stringify(adminNav(industry)).includes("/settings/branches")
    for (const k of ["restaurants", "retail"] as const) expect([canHaveBranches(k), has(k)]).toEqual([true, true])
    for (const k of ["motors", "cabs", "experts"] as const) expect([canHaveBranches(k), has(k)]).toEqual([false, false])
  })
  it("never accepts the free plan", () => {
    expect(addBranchSchema.safeParse(base).success).toBe(true)
    expect(addBranchSchema.safeParse({ ...base, plan: "free" }).success).toBe(false)
    expect(addBranchSchema.safeParse({ ...base, plan: "scale" }).success).toBe(false)
  })
  it("suggests a usable web address, also for long names", () => {
    expect(suggestBranchSlug("annas", "Anna Nagar (West)")).toBe("annas-anna-nagar-west")
    expect(slugSchema.safeParse(suggestBranchSlug("a-very-long-restaurant-name-in-chennai", "Velachery Main Road")).success).toBe(true)
    expect(suggestBranchSlug("annas", "வேளச்சேரி")).toBe("")
  })
  it("keeps the branch in a name that has to be shortened", () => {
    expect(branchDisplayName("Anna's Kitchen", "Velachery")).toBe("Anna's Kitchen, Velachery")
    const long = branchDisplayName("A".repeat(80), "Velachery")
    expect(long).toHaveLength(80)
    expect(long.endsWith(", Velachery")).toBe(true)
  })
})

describe("the switcher's list", () => {
  const b = (id: string, branch?: { brandId: string; name: string; isMain?: boolean }): BusinessSummary => ({
    id, name: id, industry: "restaurants", logoUrl: null, branch: branch && { isMain: false, brandName: "Anna's", ...branch },
  })
  it("puts a brand's branches together, main first", () => {
    const groups = groupBusinesses([b("z", { brandId: "1", name: "Zoo" }), b("cars"), b("main", { brandId: "1", name: "T Nagar", isMain: true }), b("a", { brandId: "1", name: "Adyar" })])
    expect(groups.map((g) => [g.brand, g.businesses.map((x) => x.id)])).toEqual([["Anna's", ["main", "a", "z"]], [null, ["cars"]]])
  })
})

describe("branch billing status", () => {
  const now = new Date()
  const days = (n: number) => new Date(now.getTime() + n * 86_400_000)
  const status = (over: object) => branchStatus(billingState({ slug: "s", plan: "starter", trialEndsAt: days(-30), paidThrough: null, subscriptionStatus: null, ...over }, now))
  it("says when a branch still needs a payment", () => {
    expect(status({ trialEndsAt: days(5) })).toMatchObject({ label: "Free trial", needsPayment: true })
    expect(status({ trialEndsAt: days(5), subscriptionStatus: "authenticated" })).toMatchObject({ label: "Free trial", needsPayment: false })
    expect(status({})).toMatchObject({ label: "Offline", needsPayment: true })
    expect(status({ paidThrough: days(9), subscriptionStatus: "active" })).toMatchObject({ label: "Active", needsPayment: false })
    expect(status({ plan: "free", trialEndsAt: null })).toMatchObject({ label: "Free", needsPayment: false })
  })
})

describe("the brand page", () => {
  it("lists a branch once it is online with a map pin, unless the owner hid it", () => {
    const b = { hasAccess: true, hasPin: true, profile: null }
    expect(brandPagePlace(b)).toBe("shown")
    expect(brandPagePlace({ ...b, hasPin: false })).toBe("no-pin")
    expect(brandPagePlace({ ...b, hasAccess: false })).toBe("offline")
    expect(brandPagePlace({ ...b, hasPin: false, profile: { brandPageHidden: true } })).toBe("hidden")
  })

  it("puts the nearest first, branches without a public point last, and keeps the order until a place is known", () => {
    const list = [{ name: "Far", point: { lat: 13.08, lng: 80.27 } }, { name: "No point", point: null }, { name: "Also none", point: null }, { name: "Near", point: { lat: 12.98, lng: 80.22 } }]
    expect(byDistance(list, null).map((b) => b.name)).toEqual(["Far", "No point", "Also none", "Near"])
    const sorted = byDistance(list, { lat: 12.97, lng: 80.22 })
    expect(sorted.map((b) => b.name)).toEqual(["Near", "Far", "No point", "Also none"])
    expect(sorted[0].km).toBeCloseTo(1.1, 1)
  })

  describe("asking for a branch first", () => {
    beforeEach(() => {
      request.headers = new Headers({ "sec-fetch-dest": "document", "user-agent": "Mozilla/5.0 (iPhone) Safari/604.1" })
      request.cookies = new Set()
    })
    const asks = async (search = {}) => (await import("../lib/tenant/branch-choice")).shouldChooseBranch(search)

    it("asks a customer opening the address", async () => expect(await asks({ utm_source: "whatsapp" })).toBe(true))
    it("does not ask again once a branch is chosen, even when cookies are off", async () => {
      const { GET } = await import("../app/(tenant)/sites/[dealer]/branches/open/route")
      const res = GET()
      expect(res.status).toBe(303)
      expect(await asks(Object.fromEntries(new URL(res.headers.get("location")!, "https://x.test").searchParams))).toBe(false)
      request.cookies = new Set([res.headers.get("set-cookie")!.split("=")[0]])
      expect(await asks()).toBe(false)
    })
    it("leaves taps inside the shop, search engines and link previews alone", async () => {
      request.headers.set("user-agent", "WhatsApp/2.23")
      expect(await asks()).toBe(false)
      request.headers = new Headers({ "sec-fetch-dest": "empty", "user-agent": "Mozilla/5.0 Safari/604.1" })
      expect(await asks()).toBe(false)
    })
  })
})
