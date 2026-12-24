import { describe, expect, it, vi } from "vitest"

import { systemPrompt } from "../lib/assistant/agent"
import { forSpeech } from "../lib/assistant/speech"
import { FUNCTIONS, customerTag, runFunction, type ToolContext } from "../lib/assistant/tools"
import { generateTurn } from "../lib/ai/gemini"
import { PLANS } from "../lib/plans"

describe("business assistant", () => {
  it("comes with Pro and above only", () => {
    expect(PLANS.free.assistant).toBe(false)
    expect(PLANS.starter.assistant).toBe(false)
    expect(PLANS.growth.assistant).toBe(false)
    expect(PLANS.pro.assistant).toBe(true)
    expect(PLANS.scale.assistant).toBe(true)
  })

  it("gives each customer a stable code that does not contain the phone", async () => {
    const a = await customerTag("shop-1", "+91 94434 11709")
    expect(a).toMatch(/^C:[0-9a-z]{1,5}$/)
    expect(await customerTag("shop-1", "9443411709")).toBe(a)
    expect(await customerTag("shop-2", "9443411709")).not.toBe(a)
    expect(a).not.toContain("9443")
  })

  it("offers every change only as a proposal", () => {
    const names = FUNCTIONS.map((f) => f.name)
    const writes = names.filter((n) => !["business_overview", "sales_report", "list_orders", "get_order", "find_products", "top_customers", "customer_orders", "list_coupons"].includes(n))
    expect(writes.length).toBeGreaterThan(0)
    for (const n of writes) expect(n).toMatch(/^propose_/)
  })

  it("refuses a proposal for something that does not exist, without a card", async () => {
    const none = { select: vi.fn(async () => []), count: vi.fn(async () => 0) }
    const ctx = { db: { orders: none, menuItems: none, coupons: none }, dealerId: "d", industry: "restaurants", businessType: null, now: new Date(), people: new Map(), proposals: [] } as unknown as ToolContext
    expect(await runFunction(ctx, "propose_order_status", { code: "ABC123", status: "ready" })).toHaveProperty("error")
    expect(await runFunction(ctx, "propose_price", { product_id: "not-an-id", price: 90 })).toHaveProperty("error")
    expect(ctx.proposals).toHaveLength(0)
  })

  it("tells the model to use codes for customers and never claim a change is done", () => {
    const p = systemPrompt({ shop: "Copper Potz", industry: "restaurants", businessType: null, now: new Date("2026-12-24T06:00:00Z") })
    expect(p).toContain("2026-12-24")
    expect(p).toContain("[C:7k2qd]")
    expect(p).toMatch(/never say it is done/)
    expect(p).toContain("guests")
  })

  it("says rupees and the brand the right way", () => {
    expect(forSpeech("Tany made ₹12,400 today", "en")).toBe("Thani made 12,400 rupees today")
    expect(forSpeech("Tany: ₹500", "ta")).toBe("தனி: 500 ரூபாய்")
    expect(forSpeech("I'm TanyTozy", "en")).toBe("I'm Thani Tozy")
    expect(forSpeech("நான் TanyTozy", "ta")).toBe("நான் தனி டோஸி")
  })

  it("sends functions to Gemini and reads back the calls", async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ candidates: [{ finishReason: "STOP", content: { parts: [{ functionCall: { name: "business_overview", args: {} } }] } }] })))
    const turn = await generateTurn(fetchFn as unknown as typeof fetch, "key", "m", { system: "s", contents: [{ role: "user", parts: [{ text: "hi" }] }], functions: FUNCTIONS, maxOutputTokens: 100 })
    expect(turn?.calls).toEqual([{ name: "business_overview", args: {} }])
    const sent = JSON.parse((fetchFn.mock.calls[0] as unknown as [string, RequestInit])[1].body as string)
    expect(sent.tools[0].functionDeclarations.length).toBe(FUNCTIONS.length)
  })
})
