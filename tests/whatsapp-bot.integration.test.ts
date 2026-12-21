// The auto-reply bot and a business's own templates end to end against a real database, with Meta simulated. Runs only when
// TEST_DATABASE_URL points at a disposable, migrated database. No test reaches Meta: every fetch is answered here.
import { createHmac, randomBytes } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()

describe.skipIf(!url)("WhatsApp bot and own templates (live database, simulated Meta)", () => {
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  let scopedDb: typeof import("../lib/db/scoped").scopedDb
  let encrypt: typeof import("../lib/crypto").encrypt
  let hooks: typeof import("../lib/whatsapp/webhook")
  let botSettings: typeof import("../lib/whatsapp/bot-settings")
  let custom: typeof import("../lib/whatsapp/custom-templates")
  let sender: typeof import("../lib/whatsapp/sender")
  let queue: typeof import("../lib/whatsapp/queue")

  const tag = randomBytes(4).toString("hex")
  const digits = () => String(Math.floor(Math.random() * 1e12)).padStart(12, "1")
  const A = { id: "", waba: `93${digits()}`, phone: `83${digits()}`, token: `token-A-${randomBytes(20).toString("hex")}` }
  const B = { id: "", waba: `94${digits()}`, phone: `84${digits()}`, token: `token-B-${randomBytes(20).toString("hex")}` }
  const realFetch = globalThis.fetch
  type Sent = { to?: string; type?: string; text?: { body: string }; interactive?: { type: string; body: { text: string }; action: { buttons?: { reply: { id: string } }[]; sections?: { rows: { id: string; title: string }[] }[] } }; template?: { name: string; components?: { parameters: { text: string }[] }[] } }
  let sent: Sent[] = []
  let calls: string[] = []
  let templateAnswer: () => Response
  let nextId = 0

  const fakeMeta = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = new URL(String(input))
    expect(u.origin).toBe("https://graph.facebook.com")
    const path = u.pathname.replace(/^\/v[\d.]+\//, "")
    calls.push(`${init?.method ?? "GET"} ${path}${u.search}`)
    if (path.endsWith("/messages")) {
      const body = JSON.parse(String(init?.body)) as Sent & { status?: string }
      if (body.status === "read") return Response.json({ success: true })
      sent.push(body)
      return Response.json({ messages: [{ id: `wamid.${tag}.${++nextId}` }] })
    }
    if (path === `${A.waba}/message_templates`) return init?.method === "DELETE" ? Response.json({ success: true }) : templateAnswer()
    if (/^tpl\d+$/.test(path)) return init?.method === "POST" ? Response.json({ success: true }) : Response.json({ id: path, status: "APPROVED", category: "MARKETING" })
    throw new Error(`unexpected Meta call ${path}`)
  }) as typeof fetch

  const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
  const ALWAYS_OPEN = Object.fromEntries(["mon", "tue", "wed", "thu", "fri", "sat", "sun"].map((d) => [d, { open: "00:00", close: "23:59" }]))
  const NEVER_OPEN = { mon: { open: "03:00", close: "03:01" } }

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    Object.assign(process.env, { META_APP_SECRET: "app-secret", WHATSAPP_SENDING_ENABLED: "true" })
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    ;({ scopedDb } = await import("../lib/db/scoped"))
    ;({ encrypt } = await import("../lib/crypto"))
    hooks = await import("../lib/whatsapp/webhook")
    botSettings = await import("../lib/whatsapp/bot-settings")
    custom = await import("../lib/whatsapp/custom-templates")
    sender = await import("../lib/whatsapp/sender")
    queue = await import("../lib/whatsapp/queue")
    const rows = await unscopedDb
      .insert(s.dealers)
      .values([
        { slug: `bot-a-${tag}`, displayName: "Anbu Stores", industry: "retail", plan: "growth", phone: "+919811111111", theme, businessHours: ALWAYS_OPEN, profile: { address: "12 Anna Salai, Chennai" } },
        { slug: `bot-b-${tag}`, displayName: "Shop B", industry: "restaurants", plan: "growth", theme },
      ])
      .returning({ id: s.dealers.id })
    A.id = rows[0].id
    B.id = rows[1].id
    process.env.WHATSAPP_PILOT_DEALER_IDS = `${A.id},${B.id}`
    for (const who of [A, B])
      await unscopedDb.insert(s.whatsappAccounts).values({ dealerId: who.id, status: "connected", wabaId: who.waba, phoneNumberId: who.phone, tokenEnc: encrypt(who.token, who.id) })
    await unscopedDb.insert(s.menuItems).values([
      { dealerId: A.id, name: "Basmati rice 5 kg", price: 650, isFeatured: true },
      { dealerId: A.id, name: "Sold out thing", price: 10, isAvailable: false },
    ])
  })
  afterAll(async () => {
    globalThis.fetch = realFetch
    process.env.WHATSAPP_SENDING_ENABLED = "false"
    await pool.end()
  })
  beforeEach(() => {
    sent = []
    calls = []
    templateAnswer = () => Response.json({ id: `tpl${++nextId}`, status: "PENDING", category: "MARKETING" })
    globalThis.fetch = fakeMeta
    process.env.WHATSAPP_SENDING_ENABLED = "true"
  })

  const now = () => Math.floor(Date.now() / 1000)
  const randomPhone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`
  let msgId = 0
  const incoming = (from: string, message: object, who = A) =>
    hooks.handleWhatsAppEvents({ entry: [{ id: who.waba, changes: [{ field: "messages", value: { metadata: { phone_number_id: who.phone }, messages: [{ from: `91${from}`, id: `wamid.in.${tag}.${++msgId}`, timestamp: String(now()), ...message }] } }] }] })
  const say = (from: string, text: string, who = A) => incoming(from, { type: "text", text: { body: text } }, who)
  const tap = (from: string, id: string, title = id) => incoming(from, { type: "interactive", interactive: { type: "list_reply", list_reply: { id, title } } })
  const bot = async (who = A) => (await unscopedDb.select().from(s.whatsappBots).where(eq(s.whatsappBots.dealerId, who.id)))[0]

  it("with the bot off, answers once a day that the number only sends updates", async () => {
    const phone = randomPhone()
    await say(phone, "hi")
    await say(phone, "hello?")
    expect(sent).toHaveLength(1)
    expect(sent[0].text?.body).toMatch(/only sends updates from Anbu Stores/)
  })

  it("greets with the menu, answers a tap from the shop's own data, and keeps no message", async () => {
    await botSettings.setBotEnabled(A.id, true)
    const phone = randomPhone()
    await say(phone, "Vanakkam!")
    expect(sent[0]).toMatchObject({ to: `91${phone}`, type: "interactive" })
    expect(sent[0].interactive?.type).toBe("list")
    expect(sent[0].interactive?.body.text).toMatch(/Welcome to Anbu Stores/)
    expect(sent[0].interactive?.action.sections?.[0].rows.map((r) => r.id)).toEqual(["catalogue", "orders", "hours", "contact", "offers_on"])
    // It marks the message read, so the customer sees it was seen.
    expect(calls.filter((c) => c.endsWith("/messages")).length).toBe(2)

    await tap(phone, "catalogue", "See products")
    expect(sent[1].interactive?.body.text).toContain("Basmati rice 5 kg - ₹650")
    expect(sent[1].interactive?.body.text).not.toContain("Sold out")
    await tap(phone, "contact")
    expect(sent[2].interactive?.body.text).toContain("12 Anna Salai")
    const row = await bot()
    expect(row.counts).toMatchObject({ menu: 1, catalogue: 1, contact: 1 })
    expect(JSON.stringify(row)).not.toContain(phone)
  })

  it("finds the customer's own orders by number, and nobody else's", async () => {
    const phone = randomPhone()
    await scopedDb(A.id).orders.insert({ code: `OB${tag}`.toUpperCase(), customerName: "Priya", customerPhone: `+91${phone}`, fulfilment: "pickup", lines: [], subtotal: 650, total: 650, paymentMethod: "cod", status: "ready" } as Parameters<ReturnType<typeof scopedDb>["orders"]["insert"]>[0])
    await say(phone, "where is my order")
    expect(sent[0].interactive?.body.text).toContain(`OB${tag}`.toUpperCase())
    await say(randomPhone(), "where is my order")
    expect(sent[1].interactive?.body.text).toMatch(/could not find a recent order/)
  })

  it("answers with the shop's own keyword reply first", async () => {
    await botSettings.saveRule(A.id, { keywords: ["Delivery area", "do you deliver"], reply: "We deliver within 5 km.", menuTitle: "Delivery area", enabled: true })
    await expect(botSettings.saveRule(A.id, { keywords: ["do you deliver"], reply: "x", menuTitle: "", enabled: true })).rejects.toThrow(/already a keyword/)
    await say(randomPhone(), "Hi, do you deliver to Adyar?")
    expect(sent[0].interactive?.body.text).toBe("We deliver within 5 km.")
    expect(sent[0].interactive?.action.buttons?.map((b) => b.reply.id)).toEqual(["menu"])
    const rule = (await bot()).rules[0]
    expect((await bot()).counts[`rule:${rule.id}`]).toBe(1)
  })

  it("ignores Meta delivering the same message twice, and a customer flooding the number", async () => {
    const phone = randomPhone()
    const twice = { entry: [{ id: A.waba, changes: [{ field: "messages", value: { metadata: { phone_number_id: A.phone }, messages: [{ from: `91${phone}`, id: `wamid.dup.${tag}`, timestamp: String(now()), type: "text", text: { body: "hi" } }] } }] }] }
    await hooks.handleWhatsAppEvents(twice)
    await hooks.handleWhatsAppEvents(twice)
    expect(sent).toHaveLength(1)
    for (let i = 0; i < 20; i++) await say(phone, "hi")
    expect(sent.length).toBeLessThanOrEqual(12)
  })

  it("sends the away note once while the shop is closed", async () => {
    await unscopedDb.update(s.dealers).set({ businessHours: NEVER_OPEN }).where(eq(s.dealers.id, A.id))
    try {
      const phone = randomPhone()
      await say(phone, "hi")
      await say(phone, "hi")
      expect(sent[0].interactive?.body.text).toMatch(/closed right now/)
      expect(sent[1].interactive?.type).toBe("list")
    } finally {
      await unscopedDb.update(s.dealers).set({ businessHours: ALWAYS_OPEN }).where(eq(s.dealers.id, A.id))
    }
  })

  it("records offers consent from the bot, and STOP OFFERS and STOP take it away", async () => {
    const phone = randomPhone()
    await tap(phone, "offers_on", "Get offers")
    const optin = async () => (await scopedDb(A.id).notificationOptins.select())[0] && (await scopedDb(A.id).notificationOptins.select()).find((o) => o.source === "whatsapp_bot" && o.recipientEnc)
    const first = await optin()
    expect(first?.offersAt).toBeTruthy()
    expect(first?.recipientEnc).toMatch(/^v2:/)
    expect(await custom.audienceSize(scopedDb(A.id), "marketing")).toBeGreaterThanOrEqual(1)
    await say(phone, "Stop offers")
    expect(sent.at(-1)?.text?.body).toMatch(/not get offers/)
    const rows = await scopedDb(A.id).notificationOptins.select()
    expect(rows.some((o) => o.offersAt)).toBe(false)
  })

  it("does nothing for a business whose plan has no WhatsApp, and never touches another business", async () => {
    await unscopedDb.update(s.dealers).set({ plan: "starter" }).where(eq(s.dealers.id, A.id))
    try {
      await say(randomPhone(), "hi")
      // Without the bot, the once-a-day note still goes.
      expect(sent.every((m) => m.type === "text")).toBe(true)
    } finally {
      await unscopedDb.update(s.dealers).set({ plan: "growth" }).where(eq(s.dealers.id, A.id))
    }
    expect(await bot(B)).toBeUndefined()
  })

  it("a template: draft, Meta's rules, review, approval by webhook, then sent to consenting customers only", async () => {
    const content = { header: "", body: "Hi {{1}}, enjoy {{2}} off at Anbu Stores this week.", footer: "Reply STOP to stop offers", buttons: [{ type: "QUICK_REPLY" as const, text: "Show me" }, { type: "QUICK_REPLY" as const, text: "Stop offers" }], examples: ["Priya", "20%"] }
    await expect(custom.saveTemplate(A.id, { name: "Bad Name", category: "marketing", language: "en", content })).rejects.toThrow(/lowercase/)
    const id = await custom.saveTemplate(A.id, { name: `offer_${tag}`, category: "marketing", language: "en", content })
    await expect(custom.saveTemplate(A.id, { name: `offer_${tag}`, category: "marketing", language: "en", content })).rejects.toThrow(/already have a template/)

    await custom.submitTemplate(A.id, id)
    const posted = calls.find((c) => c.startsWith(`POST ${A.waba}/message_templates`))
    expect(posted).toBeTruthy()
    const row = async () => (await scopedDb(A.id).whatsappMessageTemplates.select(eq(s.whatsappMessageTemplates.id, id)))[0]
    expect(await row()).toMatchObject({ status: "pending" })
    await expect(custom.sendToCustomers(A.id, id, [{ source: "name" }, { source: "text", text: "20%" }])).rejects.toThrow(/not approved/)
    await expect(custom.saveTemplate(A.id, { id, name: `offer_${tag}`, category: "marketing", language: "en", content })).rejects.toThrow(/Create a new template/)

    await hooks.handleWhatsAppEvents({ entry: [{ id: A.waba, changes: [{ field: "message_template_status_update", value: { event: "APPROVED", message_template_name: `offer_${tag}`, message_template_language: "en", reason: "NONE" } }] }] })
    expect((await row()).status).toBe("approved")

    // One customer asked for offers through the bot; one only agreed to order updates at checkout.
    const wantsOffers = randomPhone()
    const updatesOnly = randomPhone()
    await tap(wantsOffers, "offers_on", "Get offers")
    await queue.recordConsent(scopedDb(A.id), updatesOnly, "checkout")
    await scopedDb(A.id).orders.insert({ code: `OC${tag}`.toUpperCase(), customerName: "Kavya Raman", customerPhone: `+91${wantsOffers}`, fulfilment: "pickup", lines: [], subtotal: 1, total: 1, paymentMethod: "cod", status: "completed" } as Parameters<ReturnType<typeof scopedDb>["orders"]["insert"]>[0])
    sent = []

    const queued = await custom.sendToCustomers(A.id, id, [{ source: "name" }, { source: "text", text: "20%" }])
    expect(queued).toBe(1)
    await expect(custom.sendToCustomers(A.id, id, [{ source: "name" }, { source: "text", text: "20%" }])).rejects.toThrow(/last 12 hours/)
    const outbox = await unscopedDb.select().from(s.notifications).where(and(eq(s.notifications.dealerId, A.id), eq(s.notifications.template, `custom:${id}`)))
    expect(outbox).toHaveLength(1)
    expect(JSON.stringify(outbox[0])).not.toContain(wantsOffers)
    expect(JSON.stringify(outbox[0])).not.toContain("Kavya")

    expect(await sender.sendOne(scopedDb(A.id), outbox[0].id, new Date())).toBe("sent")
    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({ to: `91${wantsOffers}`, type: "template" })
    expect(sent[0].template?.name).toBe(`offer_${tag}`)
    expect(sent[0].template?.components?.[0].parameters.map((p) => p.text)).toEqual(["Kavya", "20%"])

    await custom.removeTemplate(A.id, id)
    expect(calls.some((c) => c.startsWith(`DELETE ${A.waba}/message_templates?name=offer_${tag}`))).toBe(true)
    expect(await row()).toBeUndefined()
  })

  it("re-checks consent when sending: a customer who sent STOP after the send was queued gets nothing", async () => {
    templateAnswer = () => Response.json({ id: `tpl${++nextId}`, status: "APPROVED", category: "UTILITY" })
    const content = { header: "", body: "Hi {{1}}, Anbu Stores will be closed on {{2}} for the festival.", footer: "", buttons: [], examples: ["Priya", "Monday"] }
    const id = await custom.saveTemplate(A.id, { name: `closed_${tag}`, category: "utility", language: "en", content })
    await custom.submitTemplate(A.id, id)
    const phone = randomPhone()
    await queue.recordConsent(scopedDb(A.id), phone, "checkout")
    await custom.sendToCustomers(A.id, id, [{ source: "name" }, { source: "text", text: "Monday" }])
    await say(phone, "STOP")
    // Everyone else in the audience still gets it; this customer does not.
    const mine = await unscopedDb.select().from(s.notifications).where(and(eq(s.notifications.dealerId, A.id), eq(s.notifications.template, `custom:${id}`)))
    expect(mine.length).toBeGreaterThan(1)
    for (const m of mine) await sender.sendOne(scopedDb(A.id), m.id, new Date())
    const templates = sent.filter((m) => m.type === "template")
    expect(templates.length).toBe(mine.filter((m) => m.status === "pending").length)
    expect(templates.some((m) => m.to === `91${phone}`)).toBe(false)
  })

  it("rejects a webhook with a bad signature before reading it", async () => {
    const { verifyMetaSignature } = await import("../lib/whatsapp/signature")
    const body = JSON.stringify({ entry: [] })
    const good = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`
    expect(await verifyMetaSignature(body, good, "app-secret")).toBe(true)
    expect(await verifyMetaSignature(body, "sha256=00", "app-secret")).toBe(false)
  })
})
