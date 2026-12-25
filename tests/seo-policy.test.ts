import { afterEach, describe, expect, it, vi } from "vitest"
import { canIndex, jsonLd, pilotEnabled, searchEntities, xml } from "../lib/seo/policy"
import { publicPlace } from "../lib/seo/location"
import { categorySlugs } from "../lib/restaurant/storefront"

afterEach(() => vi.unstubAllEnvs())

describe("retail SEO release boundaries", () => {
  const shop = { id: "pilot", industry: "retail", suspended: false, seoEnrolled: true }
  it("requires both enrollment and explicit activation", () => {
    vi.stubEnv("SEO_RETAIL_PILOT_ID", "pilot")
    vi.stubEnv("SEO_RETAIL_PILOT_ENABLED", "")
    expect(pilotEnabled(shop)).toBe(false)
    vi.stubEnv("SEO_RETAIL_PILOT_ENABLED", "1")
    expect(pilotEnabled(shop)).toBe(true)
    for (const change of [{ id: "other" }, { industry: "restaurants" }, { industry: "tanyecom" }, { suspended: true }, { seoEnrolled: false }]) {
      expect(pilotEnabled({ ...shop, ...change })).toBe(false)
    }
  })
  it("covers 12 products and disables the eight planned inventories", () => {
    expect(Object.keys(searchEntities)).toHaveLength(12)
    expect(Object.values(searchEntities).filter(value => value === null)).toHaveLength(8)
  })
  it("keeps staging and local pages out of search", () => {
    for (const domain of ["tanystaging.in", "localhost:3311", ""]) {
      vi.stubEnv("ROOT_DOMAIN", domain)
      expect(canIndex()).toBe(false)
    }
  })
  it("escapes vendor script termination without changing parsed text", () => {
    const payload = { name: '</script><script>alert("x")</script>' }
    expect(jsonLd(payload)).not.toContain("<")
    expect(JSON.parse(jsonLd(payload))).toEqual(payload)
    expect(xml('a<&"\'')).toBe("a&lt;&amp;&quot;&apos;")
  })
  it("keeps operational and unconfirmed locations private", () => {
    expect(publicPlace({ city: "Chennai", lat: 12, lng: 80 })).toBeNull()
    expect(publicPlace(null)).toBeNull()
  })
  it("preserves frozen category paths through renames and reorder", () => {
    const categories = [{ id: "a", name: "Renamed", publicSlug: "pantry" }, { id: "b", name: "Renamed", publicSlug: "tea" }]
    expect([...categorySlugs(categories).values()]).toEqual(["pantry", "tea"])
    expect(categorySlugs(categories.reverse()).get("a")).toBe("pantry")
  })
})
