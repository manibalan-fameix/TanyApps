// The auto-reply bot's decisions and the template rules, without a database or Meta.
import { describe, expect, it } from "vitest"

import { readIncoming } from "../lib/whatsapp/bot"
import { DEFAULT_SETTINGS, type WhatsAppBotRule, botWords, checkRule, decide, isStartOffers, isStopOffers, mentions, menuRows, normalise } from "../lib/whatsapp/bot-brain"
import { type WhatsAppTemplateContent, cleanContent, draftFromStarter, fillBody, metaComponents, starterProduct, templateNameFrom, validateTemplate, vendorStarters } from "../lib/whatsapp/template-model"
import { isStopMessage } from "../lib/whatsapp/updates"

const rule = (over: Partial<WhatsAppBotRule> = {}): WhatsAppBotRule => ({ id: "r1", keywords: ["delivery area"], reply: "5 km", menuTitle: "Delivery area", enabled: true, ...over })
const state = (over: Partial<Parameters<typeof decide>[1]> = {}) => ({ settings: { ...DEFAULT_SETTINGS }, rules: [] as WhatsAppBotRule[], openNow: true as boolean | null, firstToday: true, ...over })
const ask = (text: string, over: Partial<Parameters<typeof decide>[1]> = {}, choice: string | null = null) => decide({ text, choice }, state(over))

describe("reading a customer's words", () => {
  it("drops punctuation and emoji and keeps other scripts", () => {
    expect(normalise("  Hi!!  👋 Where's my ORDER? ")).toBe("hi where s my order")
    expect(normalise("வணக்கம்!")).toBe("வணக்கம்")
  })
  it("matches whole words and phrases only", () => {
    expect(mentions("do you have delivery area info", "delivery area")).toBe(true)
    expect(mentions("this is high quality", "hi")).toBe(false)
    expect(mentions("hi there", "hi")).toBe(true)
  })
})

describe("what the bot answers", () => {
  it("greets with the menu", () => {
    expect(ask("Hello")).toBe("menu")
    expect(ask("vanakkam")).toBe("menu")
    expect(ask("")).toBe("menu") // a picture or voice note
  })
  it("knows the everyday questions", () => {
    expect(ask("where is my order")).toBe("orders")
    expect(ask("Price list please")).toBe("catalogue")
    expect(ask("what are your timings")).toBe("hours")
    expect(ask("your address?")).toBe("contact")
    expect(ask("any offers today")).toBe("offers_on")
  })
  it("puts the shop's own rules first", () => {
    expect(ask("what is your delivery area", { rules: [rule()] })).toBe("rule:r1")
    expect(ask("what is your delivery area", { rules: [rule({ enabled: false })] })).not.toBe("rule:r1")
  })
  it("follows a tapped choice exactly, and ignores choices that no longer exist", () => {
    expect(ask("anything", {}, "hours")).toBe("hours")
    expect(ask("x", { rules: [rule()] }, "rule:r1")).toBe("rule:r1")
    expect(ask("x", { rules: [] }, "rule:gone")).toBe("fallback")
  })
  it("sends the away note once when closed, then answers normally", () => {
    expect(ask("hi", { openNow: false, firstToday: true })).toBe("away")
    expect(ask("hi", { openNow: false, firstToday: false })).toBe("menu")
    expect(ask("hi", { openNow: false, firstToday: true, settings: { ...DEFAULT_SETTINGS, awayEnabled: false } })).toBe("menu")
    expect(ask("where is my order", { openNow: false, firstToday: true })).toBe("orders")
  })
  it("falls back to the menu for a built-in answer the owner turned off", () => {
    expect(ask("timings", { settings: { ...DEFAULT_SETTINGS, hours: false } })).toBe("menu")
    expect(ask("offers", { settings: { ...DEFAULT_SETTINGS, offers: false } })).toBe("fallback")
  })
  it("tells STOP, STOP OFFERS and asking for offers apart", () => {
    expect(isStopMessage("STOP")).toBe(true)
    expect(isStopMessage("Stop offers")).toBe(false)
    expect(isStopOffers("Stop offers")).toBe(true)
    expect(ask("stop offers")).toBe("offers_off")
    expect(isStartOffers("send offers")).toBe(true)
  })
  it("says it did not understand anything else", () => {
    expect(ask("asdfgh")).toBe("fallback")
  })
})

describe("the bot's menu", () => {
  const w = botWords("order", "dishes", "Menu", "Anbu")
  it("lists the answers that are on and up to five of the shop's rules, at most ten rows", () => {
    const rules = Array.from({ length: 8 }, (_, i) => rule({ id: `r${i}`, menuTitle: `Rule ${i}`, keywords: [`k${i}`] }))
    const rows = menuRows(DEFAULT_SETTINGS, rules, w, false)
    expect(rows.map((r) => r.id).slice(0, 5)).toEqual(["catalogue", "orders", "hours", "contact", "offers_on"])
    expect(rows).toHaveLength(10)
    expect(rows.every((r) => r.title.length <= 24)).toBe(true)
  })
  it("does not offer offers to someone who already has them", () => {
    expect(menuRows(DEFAULT_SETTINGS, [], w, true).some((r) => r.id === "offers_on")).toBe(false)
  })
  it("says bookings for professionals", () => {
    expect(botWords("visit", "services", "Services", "Dr K").Orders).toBe("My bookings")
  })
})

describe("checking a rule", () => {
  it("needs a keyword or a menu title, and a reply", () => {
    expect(checkRule({ keywords: [], reply: "x", menuTitle: "" })).toMatch(/keyword/)
    expect(checkRule({ keywords: ["a"], reply: " ", menuTitle: "" })).toMatch(/reply/)
    expect(checkRule({ keywords: [], reply: "x", menuTitle: "Payment" })).toBeNull()
  })
})

describe("reading Meta's incoming messages", () => {
  it("reads text, list and button taps, and template buttons", () => {
    expect(readIncoming({ type: "text", text: { body: "hi" } })).toEqual({ text: "hi", choice: null })
    expect(readIncoming({ type: "interactive", interactive: { type: "list_reply", list_reply: { id: "hours", title: "Opening hours" } } })).toEqual({ text: "Opening hours", choice: "hours" })
    expect(readIncoming({ type: "interactive", interactive: { type: "button_reply", button_reply: { id: "menu", title: "Menu" } } })).toEqual({ text: "Menu", choice: "menu" })
    expect(readIncoming({ type: "button", button: { text: "Stop offers", payload: "x" } })).toEqual({ text: "Stop offers", choice: null })
    expect(readIncoming({ type: "image", image: {} })).toEqual({ text: "", choice: null })
  })
})

describe("templates", () => {
  const good = { name: "festive_offer", category: "marketing", language: "en", content: { header: "", body: "Hi {{1}}, enjoy {{2}} off at our shop this week.", footer: "Reply STOP to stop offers", buttons: [] as WhatsAppTemplateContent["buttons"], examples: ["Priya", "20%"] } }
  it("uses the team's starters for each kind of shop, and every one passes Meta's rules once filled in", () => {
    expect(starterProduct("restaurants")).toBe("eats")
    expect(starterProduct("retail")).toBe("retail")
    expect(vendorStarters("experts")).toEqual([])
    for (const industry of ["restaurants", "retail"]) {
      const starters = vendorStarters(industry)
      expect(starters.length).toBeGreaterThan(3)
      for (const st of starters) expect(validateTemplate(draftFromStarter(st, { url: "https://anbu.tany.in/", phone: "+919876543210" })), st.key).toEqual([])
    }
  })
  it("gives a starter's website button the shop's own link", () => {
    const st = vendorStarters("retail").find((x) => x.buttons.some((b) => b.type === "URL"))!
    const draft = draftFromStarter(st, { url: "https://anbu.tany.in/", phone: null })
    expect(draft.content.buttons.find((b) => b.type === "URL")).toMatchObject({ url: "https://anbu.tany.in/" })
  })
  it("accepts a good message", () => {
    expect(validateTemplate(good)).toEqual([])
  })
  it("refuses what Meta refuses", () => {
    const fields = (content: Partial<typeof good.content>, over: object = {}) => validateTemplate({ ...good, ...over, content: { ...good.content, ...content } }).map((i) => i.field)
    expect(fields({}, { name: "Festive Offer" })).toContain("name")
    expect(fields({ body: "{{1}} is here, come and see the shop today." })).toContain("body")
    expect(fields({ body: "Hi {{1}}, enjoy {{3}} off this week at our shop." })).toContain("body")
    expect(fields({ examples: ["Priya"] })).toContain("examples")
    expect(fields({ header: "Hi {{1}}" })).toContain("header")
    expect(fields({ buttons: [{ type: "URL", text: "Shop", url: "http://x.in" }] })).toContain("buttons")
    expect(fields({ buttons: [{ type: "PHONE_NUMBER", text: "Call", phoneNumber: "98765" }] })).toContain("buttons")
    expect(fields({ buttons: Array.from({ length: 11 }, (_, i) => ({ type: "QUICK_REPLY" as const, text: `b${i}` })) })).toContain("buttons")
    expect(fields({}, { language: "fr" })).toContain("language")
  })
  it("builds Meta's components in order", () => {
    const parts = metaComponents({ ...good.content, header: "Hello", buttons: [{ type: "QUICK_REPLY", text: "Show me" }, { type: "URL", text: "Order", url: "https://a.tany.in" }] })
    expect(parts.map((p) => p.type)).toEqual(["HEADER", "BODY", "FOOTER", "BUTTONS"])
    expect(parts[1]).toMatchObject({ example: { body_text: [["Priya", "20%"]] } })
  })
  it("tidies drafts and fills previews", () => {
    expect(cleanContent({ ...good.content, examples: ["Priya", "20%", "extra"], buttons: [{ type: "QUICK_REPLY", text: " " }] })).toMatchObject({ examples: ["Priya", "20%"], buttons: [] })
    expect(fillBody(good.content.body, ["Priya"])).toBe("Hi Priya, enjoy {{2}} off at our shop this week.")
    expect(templateNameFrom("Diwali Offer!")).toBe("diwali_offer")
  })
})
