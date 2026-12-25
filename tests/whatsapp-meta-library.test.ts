import { describe, expect, it } from "vitest"

import { addBlocker, callNumber, customiseBlocker, draftFromLibrary, industryLabel, usecaseLabel, libraryButtonInputs, matchesSearch, parseLibraryTemplate, topicLabel } from "@/lib/whatsapp/meta-library"
import snapshot from "@/lib/whatsapp/meta-library-snapshot.json"

const delivery = {
  name: "delivery_update_1",
  language: "en_US",
  category: "UTILITY",
  topic: "ORDER_MANAGEMENT",
  usecase: "DELIVERY_UPDATE",
  industry: ["E_COMMERCE"],
  body: "Hi {{1}}, your order {{2}} is on its way.",
  body_params: ["John", "#12345"],
  body_param_types: ["TEXT", "TEXT"],
  footer: "An adult must be home to accept this package.",
  buttons: [{ type: "URL", text: "Track order", url: "https://www.example.com" }],
  id: "27409864305319588",
}
const shop = { url: "https://copper-potz.tany.in/", phone: "98765 43210" }

describe("Meta template library", () => {
  it("reads Meta's answer", () => {
    const t = parseLibraryTemplate(delivery)!
    expect(t).toMatchObject({ name: "delivery_update_1", category: "utility", bodyParams: ["John", "#12345"], restricted: false })
    expect(t.buttons).toEqual([{ type: "URL", text: "Track order", url: "https://www.example.com" }])
    expect(parseLibraryTemplate({ ...delivery, category: "MARKETING" })).toBeNull()
    expect(parseLibraryTemplate({ name: "x" })).toBeNull()
  })

  it("adds a plain utility template as it is, with the shop's link", () => {
    const t = parseLibraryTemplate(delivery)!
    expect(addBlocker(t)).toBeNull()
    expect(libraryButtonInputs(t, shop)).toEqual([{ type: "URL", url: { base_url: "https://copper-potz.tany.in/" } }])
    const draft = draftFromLibrary(t, shop)
    expect(draft.content.buttons).toEqual([{ type: "URL", text: "Track order", url: "https://copper-potz.tany.in/" }])
    expect(draft.content.examples).toEqual(["John", "#12345"])
  })

  it("refuses what Tany cannot send", () => {
    const auth = parseLibraryTemplate({ ...delivery, category: "AUTHENTICATION", buttons: [] })!
    expect(addBlocker(auth)).toMatch(/one-time codes/)
    const pay = parseLibraryTemplate({ ...delivery, buttons: [{ type: "ORDER_DETAILS", text: "Review and pay" }], attributes: ["ACCESS_RESTRICTED"] })!
    expect(customiseBlocker(pay)).toMatch(/Review and pay/)
    const heading = parseLibraryTemplate({ ...delivery, header: "Payment of {{1}} due", header_params: ["$12.34"] })!
    expect(addBlocker(heading)).toMatch(/heading/)
    expect(customiseBlocker(heading)).toBeNull()
    expect(draftFromLibrary(heading, shop).content.header).toBe("Payment of $12.34 due")
  })

  it("writes call numbers the way Meta wants", () => {
    expect(callNumber("98765 43210")).toBe("+919876543210")
    expect(callNumber("+44 20 7946 0958")).toBe("+442079460958")
    expect(callNumber("")).toBe("")
  })

  it("names topics like WhatsApp Manager and searches the words", () => {
    expect(topicLabel("ORDER_MANAGEMENT")).toBe("Order management")
    expect(topicLabel("LEGAL_REGULATORY_COMPLIANCE")).toBe("Legal/regulatory compliance")
    expect(usecaseLabel("FRAUD_AWARENESS")).toBe("Fraud awareness")
    expect(usecaseLabel("APPOINTMENT_SCHEDULEING")).toBe("Appointment scheduling")
    expect(industryLabel("E_COMMERCE")).toBe("E-commerce")
    const t = parseLibraryTemplate(delivery)!
    expect(matchesSearch(t, "on its way")).toBe(true)
    expect(matchesSearch(t, "delivery update")).toBe(true)
    expect(matchesSearch(t, "refund")).toBe(false)
  })

  it("keeps a saved copy of every template language Tany sends in", () => {
    const parsed = (snapshot.templates as unknown[]).map(parseLibraryTemplate)
    expect(parsed.every(Boolean)).toBe(true)
    for (const code of ["en", "en_US", "en_GB", "hi", "ta", "te", "kn", "ml"]) expect(parsed.filter((t) => t!.language === code).length).toBeGreaterThan(100)
  })
})
