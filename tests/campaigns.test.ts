import { afterEach, describe, expect, it, vi } from "vitest"

import { checkoutSchema } from "../lib/restaurant/orders"
import { ATTRIBUTION_DAYS, recallCampaign, rememberCampaign } from "../lib/share/attribution"
import { CAMPAIGN_CODE_RE, MAX_ITEMS, campaignSchema, readContent, starterCaption, summariseCampaigns } from "../lib/share/campaign"
import { facebookShareUrl, mediaKeyOf, shareMessage, trackedLink, whatsappShareUrl } from "../lib/share/links"
import { isMissingTable } from "../lib/share/missing-tables"
import { wrapLines } from "../lib/share/poster"
import { generateShortCode } from "../lib/short-code"

const ID = "11111111-1111-4111-8111-111111111111"

describe("share links", () => {
  it("tags the link with the app and keeps its other parts", () => {
    expect(trackedLink("https://anna.tany.in/s/abc234", "whatsapp")).toBe("https://anna.tany.in/s/abc234?utm_source=whatsapp")
    expect(trackedLink("https://anna.tany.in/offers?x=1", "instagram")).toBe("https://anna.tany.in/offers?x=1&utm_source=instagram")
  })

  it("puts the link after the caption, or alone", () => {
    expect(shareMessage("  Weekend special ", "https://a.in/")).toBe("Weekend special\n\nhttps://a.in/")
    expect(shareMessage("  ", "https://a.in/")).toBe("https://a.in/")
  })

  it("encodes messages, and gives Facebook the link only", () => {
    expect(whatsappShareUrl("a & b\nc")).toBe("https://wa.me/?text=a%20%26%20b%0Ac")
    const facebook = new URL(facebookShareUrl("https://a.in/?utm_source=facebook"))
    expect([...facebook.searchParams.keys()]).toEqual(["u"])
    expect(facebook.searchParams.get("u")).toBe("https://a.in/?utm_source=facebook")
  })

  it("finds a business photo's storage key in its address", () => {
    expect(mediaKeyOf(`https://media.example/dealers/${ID}/menu/a.jpg?v=2`)).toBe(`dealers/${ID}/menu/a.jpg`)
    expect(mediaKeyOf("https://images.example/photo.jpg")).toBeNull()
  })
})

describe("campaign content", () => {
  it("needs a name and a headline, and limits the listings", () => {
    expect(campaignSchema.safeParse({ name: "a", headline: "Hello" }).success).toBe(false)
    expect(campaignSchema.safeParse({ name: "Sale", headline: "Sale", itemIds: Array(MAX_ITEMS + 1).fill(ID) }).success).toBe(false)
    expect(campaignSchema.parse({ name: "Sale", headline: "Sale", couponCode: " welcome10 " }).couponCode).toBe("WELCOME10")
  })

  it("still opens a saved campaign that no longer fits the shape", () => {
    expect(readContent({ template: "gone" }, "Old one")).toMatchObject({ name: "Old one", headline: "Old one", template: "spotlight" })
  })

  it("writes a caption from the business's own facts, in the chosen language", () => {
    const facts = { businessName: "Anna Stores", headline: "Weekend special", subline: "", items: [{ name: "Rice", price: "₹60" }, { name: "Dal", price: null }], offer: { code: "SAVE10", text: "10% off" }, action: { en: "Order online", ta: "ஆன்லைனில் ஆர்டர் செய்யுங்கள்" } }
    const en = starterCaption(facts, "en")
    expect(en).toContain("• Rice — ₹60\n• Dal\n")
    expect(en).toContain("10% off. Use code SAVE10")
    expect(en.endsWith("👉 Order online:")).toBe(true)
    expect(starterCaption(facts, "ta")).toContain("கூப்பன் குறியீடு: SAVE10")
  })

  it("makes link codes the public page accepts", () => {
    for (let i = 0; i < 50; i++) expect(generateShortCode(6)).toMatch(CAMPAIGN_CODE_RE)
  })
})

describe("campaign results", () => {
  it("adds up visits by channel and only counts real orders", () => {
    const results = summariseCampaigns(
      [{ campaignId: "a", source: "whatsapp", visits: 5 }, { campaignId: "a", source: "instagram", visits: 2 }, { campaignId: "a", source: "nonsense", visits: 1 }],
      [{ campaignId: "a", status: "new", total: 300 }, { campaignId: "a", status: "completed", total: 200 }, { campaignId: "a", status: "cancelled", total: 900 }, { campaignId: "a", status: "pending_payment", total: 900 }, { campaignId: null, status: "new", total: 900 }],
    )
    expect(results.get("a")).toEqual({ visits: 8, bySource: { whatsapp: 5, instagram: 2, other: 1 }, orders: 2, revenue: 500 })
    expect(results.size).toBe(1)
  })
})

describe("crediting an order", () => {
  afterEach(() => vi.unstubAllGlobals())
  const stubStorage = () => {
    const store = new Map<string, string>()
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) })
  }

  it("remembers the campaign for a limited time", () => {
    stubStorage()
    rememberCampaign({ code: "abc234", source: "whatsapp" }, 0)
    expect(recallCampaign(ATTRIBUTION_DAYS * 86_400_000)).toEqual({ code: "abc234", source: "whatsapp" })
    expect(recallCampaign(ATTRIBUTION_DAYS * 86_400_000 + 1)).toBeNull()
  })

  it("never stops an order over a bad value", () => {
    const order = { name: "Ravi", phone: "9876543210", fulfilment: "pickup", lines: [{ itemId: ID, portion: null, qty: 1 }] }
    const bad = checkoutSchema.safeParse({ ...order, campaign: { code: 42 } })
    expect(bad.success).toBe(true)
    expect(bad.success && bad.data.campaign).toBeUndefined()
  })
})

describe("poster text", () => {
  // One unit per visible character.
  const measure = (s: string) => [...new Intl.Segmenter().segment(s)].length

  it("wraps on words and ends cut-off text with an ellipsis", () => {
    expect(wrapLines(measure, "fresh rice every day", 10, 3)).toEqual(["fresh rice", "every day"])
    expect(wrapLines(measure, "fresh rice every single day", 10, 2)).toEqual(["fresh rice", "every…"])
    expect(wrapLines(measure, "   ", 10, 2)).toEqual([])
  })

  it("splits a long Tamil word between whole letters, never between a letter and its sign", () => {
    const word = "செய்யுங்கள்"
    const lines = wrapLines(measure, word, 3, 10)
    expect(lines.join("")).toBe(word)
    for (const line of lines) expect(line).not.toMatch(/^\p{M}/u)
  })
})

describe("before the database update", () => {
  it("recognises a missing table, even when wrapped, and nothing else", () => {
    expect(isMissingTable({ code: "42P01" })).toBe(true)
    expect(isMissingTable(new Error("query failed", { cause: { code: "42P01" } }))).toBe(true)
    expect(isMissingTable({ code: "42703" })).toBe(false)
    expect(isMissingTable(undefined)).toBe(false)
  })
})
