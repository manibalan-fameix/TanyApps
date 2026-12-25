// Labels that once leaked internal values into the UI: "null" in the sidebar's recent cars, and sealed customer ciphertext in the
// Tany team's activity feed. Sealed values must stay sealed (shown as a neutral label), never decrypted for display.
import { describe, expect, it } from "vitest"

import { recentCarLabel } from "../lib/cars/title"
import { protectedName, protectedText } from "../lib/super/format"

describe("recentCarLabel", () => {
  it("shows year and plate prefix", () => expect(recentCarLabel(2019, "tn91", "New car")).toBe("2019 TN91"))
  it("drops a missing half instead of printing null", () => {
    expect(recentCarLabel(2021, null, "New car")).toBe("2021")
    expect(recentCarLabel(null, "tn09", "New car")).toBe("TN09")
  })
  it("falls back for a draft with neither", () => expect(recentCarLabel(null, null, "New car")).toBe("New car"))
})

describe("activity labels never show sealed values", () => {
  const sealed = "v2:HaX80vfbDfOvNqPM:YUOsE2XnEXBEp5yMflEJFw==:cNbtN2O/nYWPKWC8l1U="
  it("hides a sealed name", () => {
    expect(protectedName(sealed)).toBe("Protected customer")
    expect(protectedName("v1:abc:def:ghi")).toBe("Protected customer")
  })
  it("keeps a plain (legacy) name and labels an empty one", () => {
    expect(protectedName("Manibalan")).toBe("Manibalan")
    expect(protectedName("")).toBe("Customer")
    expect(protectedName(null)).toBe("Customer")
  })
  it("hides a sealed message and trims a plain one", () => {
    expect(protectedText(sealed, 80)).toBe("Message protected")
    expect(protectedText("x".repeat(100), 80)).toHaveLength(80)
    expect(protectedText(null, 80)).toBe("")
  })
})
