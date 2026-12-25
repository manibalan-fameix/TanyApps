import { afterEach, describe, expect, it, vi } from "vitest"

import { TEST_GSTIN, isValidGstin, tidyName, toGstDetails } from "@/lib/gst/gstin"
import { lookupGstin } from "@/lib/gst/lookup"
import { onboardSchema, toDealerValues } from "@/lib/dealers/onboard"

const sample = {
  gstin: "33AAACC1206D1ZN",
  legal_name: "CENTRAL WAREHOUSING CORPORATION",
  trade_name: "CWC SAIDAPET",
  status: "Active",
  address: "No.4, Thiruvalar Illam, North Avenue, Srinagar Colony, Saidapet, Chennai",
  city: "Saidapet, Chennai",
  pincode: "600015",
  address_details: { city: null, district: null, pincode: "600015" },
}

const reply = (status: number, body: unknown) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

describe("GST numbers", () => {
  it("checks the shape and the check digit, so a typo is never a paid lookup", () => {
    expect(isValidGstin("33AAACC1206D1ZN")).toBe(true)
    expect(isValidGstin(" 27aapfu0939f1zv ")).toBe(true)
    expect(isValidGstin("33AAACC1206D1ZM")).toBe(false)
    expect(isValidGstin("33AAACC1206D1Z")).toBe(false)
    expect(isValidGstin(TEST_GSTIN)).toBe(true)
  })

  it("turns the register's capitals into a readable name and finds the town", () => {
    expect(tidyName("SRI MURUGAN STORES PVT LTD")).toBe("Sri Murugan Stores Pvt Ltd")
    expect(tidyName("Anand & Co")).toBe("Anand & Co")
    const d = toGstDetails("33AAACC1206D1ZN", sample)
    expect(d).toMatchObject({ shopName: "Cwc Saidapet", legalName: "Central Warehousing Corporation", city: "Chennai", active: true })
    expect(toGstDetails("33AAACC1206D1ZN", { ...sample, trade_name: null, address_details: { district: "CHENNAI" } }).shopName).toBe("Central Warehousing Corporation")
  })
})

describe("GST lookup", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("sends the key in a header and reads the answer", async () => {
    vi.stubEnv("GSTINAPI_KEY", "gak_test")
    const fetcher = reply(200, { success: true, gstin: sample.gstin, data: sample })
    const result = await lookupGstin("33aaacc1206d1zn", fetcher)
    expect(result.ok && result.details.city).toBe("Chennai")
    const [url, init] = (fetcher as unknown as ReturnType<typeof vi.fn>).mock.calls[0]
    expect(url).toBe("https://www.gstinapi.in/v1/gstin/33AAACC1206D1ZN?include=profile")
    expect(init.headers["x-api-key"]).toBe("gak_test")
  })

  it("never calls out for a bad number or without a key, and explains a miss", async () => {
    const fetcher = reply(200, {})
    vi.stubEnv("GSTINAPI_KEY", "gak_test")
    expect((await lookupGstin("33AAACC1206D1ZM", fetcher)).ok).toBe(false)
    vi.stubEnv("GSTINAPI_KEY", "")
    expect((await lookupGstin("33AAACC1206D1ZN", fetcher)).ok).toBe(false)
    expect(fetcher).not.toHaveBeenCalled()
    vi.stubEnv("GSTINAPI_KEY", "gak_test")
    const miss = await lookupGstin("33AAACC1206D1ZN", reply(404, { success: false, error: "not found" }))
    expect(miss).toEqual({ ok: false, error: "No business is registered with that GST number." })
  })
})

describe("the full GST record", () => {
  const full = {
    ...sample,
    trade_name: "Kumar Plumbing",
    legal_name: "KUMAR S",
    business_constitution: "Proprietorship",
    city: "Thiruvanmiyur",
    address: "12, Gandhi Street, Thiruvanmiyur",
    address_details: { city: "Thiruvanmiyur", district: "Chennai", state: "Tamil Nadu", pincode: "600041" },
    pincode: "600041",
    nature_of_business: ["Supplier of Services"],
    additional_addresses: [{ address: "4, Beach Road, Kovalam", city: "Kovalam", pincode: "603112", nature: "Supplier of Services" }],
  }

  it("completes the address with district, state and PIN code, once each", () => {
    const r = toGstDetails("33AAACC1206D1ZN", full, new Date("2026-12-21T00:00:00Z"))
    expect(r.address).toBe("12, Gandhi Street, Thiruvanmiyur, Chennai, Tamil Nadu, 600041")
    expect(r).toMatchObject({ city: "Thiruvanmiyur", constitution: "Proprietorship", legalName: "Kumar S", natureOfBusiness: ["Supplier of Services"], lookedUpAt: "2026-12-21T00:00:00.000Z" })
    expect(r.otherAddresses[0].address).toBe("4, Beach Road, Kovalam, 603112")
  })

  it("is sealed under the business's own key: unreadable as text and to any other business", async () => {
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"))
    const { readGst, sealGst } = await import("@/lib/gst/store")
    const record = toGstDetails("33AAACC1206D1ZN", full)
    const stored = sealGst(record, "dealer-a")
    expect(stored.sealed).not.toContain("Gandhi")
    expect(stored.sealed).not.toContain("33AAACC1206D1ZN")
    expect(readGst({ id: "dealer-a", profile: { gst: stored } })?.address).toBe(record.address)
    expect(readGst({ id: "dealer-b", profile: { gst: stored } })).toBeNull()
    expect(readGst({ id: "dealer-a", profile: null })).toBeNull()
  })

  it("keeps the GST number readable for billing, and nothing else", async () => {
    vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"))
    const { readGstin, sealGst } = await import("@/lib/gst/store")
    const stored = sealGst(toGstDetails("33AAACC1206D1ZN", full), "dealer-a")
    expect(Object.keys(stored).sort()).toEqual(["gstin", "savedAt", "sealed"])
    expect(readGstin({ gst: stored })).toBe("33AAACC1206D1ZN")
    expect(readGstin({})).toBe("")
    expect(readGstin(null)).toBe("")
  })
})

describe("signing up with GST", () => {
  const draft = {
    industry: "retail",
    businessType: "grocery",
    displayName: "Sri Murugan Stores",
    slug: "srimurugan",
    city: "Chennai",
    phone: "9876543210",
    hours: { mon: { open: "09:00", close: "20:00" } },
    primary: "#b91c1c",
    accent: "#0f172a",
    radius: "md",
    plan: "starter",
    billingCycle: "monthly",
  }

  it("takes only a valid GST number from the browser, never its details", () => {
    expect(onboardSchema.parse({ ...draft, gstin: "33aaacc1206d1zn" }).gstin).toBe("33AAACC1206D1ZN")
    expect(onboardSchema.safeParse({ ...draft, gstin: "33AAACC1206D1ZM" }).success).toBe(false)
    const parsed = onboardSchema.parse({ ...draft, gstin: "33AAACC1206D1ZN", address: "Home address", gstLegalName: "Someone" })
    expect("address" in parsed || "gstLegalName" in parsed).toBe(false)
    expect("profile" in toDealerValues(parsed)).toBe(false)
  })
})
