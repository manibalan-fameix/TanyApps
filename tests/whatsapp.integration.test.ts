// WhatsApp order updates end to end against a real database, with Meta simulated. Runs only when TEST_DATABASE_URL points at a
// disposable, migrated database. No test reaches Meta: every fetch is answered here.
import { createHmac, randomBytes } from "node:crypto"
import { and, eq, sql } from "drizzle-orm"
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()

describe.skipIf(!url)("WhatsApp order updates (live database, simulated Meta)", () => {
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  let scopedDb: typeof import("../lib/db/scoped").scopedDb
  let connect: typeof import("../lib/whatsapp/connect")
  let queue: typeof import("../lib/whatsapp/queue")
  let sender: typeof import("../lib/whatsapp/sender")
  let hooks: typeof import("../lib/whatsapp/webhook")
  let moves: typeof import("../lib/restaurant/order-moves")
  let stock: typeof import("../lib/restaurant/stock-server")
  let bot: typeof import("../lib/restaurant/auto-confirm")

  const tag = randomBytes(4).toString("hex")
  const digits = () => String(Math.floor(Math.random() * 1e12)).padStart(12, "1")
  const A = { id: "", waba: `91${digits()}`, phone: `81${digits()}`, token: `token-A-${randomBytes(20).toString("hex")}` }
  const B = { id: "", waba: `92${digits()}`, phone: `82${digits()}`, token: `token-B-${randomBytes(20).toString("hex")}` }
  const realFetch = globalThis.fetch
  type Sent = { url: string; body: { to?: string; type?: string; text?: { body: string }; template?: { name: string; components: { parameters: { text: string }[] }[] } } }
  let sent: Sent[] = []
  let calls: string[] = []
  let pins: string[] = []
  /** What Meta answers when a number is registered, and how it describes the number. */
  let registerAnswer: () => Response = () => Response.json({ success: true })
  let platform = "NOT_APPLICABLE"
  /** What Meta answers to the next message sends. */
  let sendAnswer: () => Promise<Response> | Response
  let nextId = 0
  const accepted = () => Response.json({ messages: [{ id: `wamid.${tag}.${++nextId}` }] })

  function fakeMeta(who: typeof A): typeof fetch {
    return (async (input: RequestInfo | URL, init?: RequestInit) => {
      const u = new URL(String(input))
      expect(u.origin).toBe("https://graph.facebook.com")
      const path = u.pathname.replace(/^\/v[\d.]+\//, "")
      calls.push(`${init?.method ?? "GET"} ${path}`)
      if (path === "oauth/access_token") return Response.json({ access_token: who.token })
      if (path === "debug_token") return Response.json({ data: { app_id: "123456", is_valid: true, scopes: ["whatsapp_business_management", "whatsapp_business_messaging"], granular_scopes: [{ scope: "whatsapp_business_management", target_ids: [who.waba] }] } })
      if (path === `${who.waba}/phone_numbers`) return Response.json({ data: [{ id: who.phone, display_phone_number: "+91 90000 00000", verified_name: "Shop", platform_type: platform }] })
      if (path === `${who.phone}/register`) {
        pins.push(JSON.parse(String(init?.body)).pin)
        return registerAnswer()
      }
      if (path === `${who.waba}/subscribed_apps`) return Response.json({ success: true })
      if (path === `${who.waba}/message_templates`) return init?.method === "POST" ? Response.json({ id: `tpl${++nextId}`, status: "PENDING", category: "UTILITY" }) : Response.json({ data: [] })
      if (path.endsWith("/messages")) {
        sent.push({ url: u.pathname, body: JSON.parse(String(init?.body)) })
        return sendAnswer()
      }
      throw new Error(`unexpected Meta call ${path}`)
    }) as typeof fetch
  }

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    Object.assign(process.env, { META_APP_ID: "123456", META_EMBEDDED_SIGNUP_CONFIG_ID: "654321", META_APP_SECRET: "app-secret", WHATSAPP_SENDING_ENABLED: "true" })
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    ;({ scopedDb } = await import("../lib/db/scoped"))
    connect = await import("../lib/whatsapp/connect")
    queue = await import("../lib/whatsapp/queue")
    sender = await import("../lib/whatsapp/sender")
    hooks = await import("../lib/whatsapp/webhook")
    moves = await import("../lib/restaurant/order-moves")
    stock = await import("../lib/restaurant/stock-server")
    bot = await import("../lib/restaurant/auto-confirm")
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    const rows = await unscopedDb.insert(s.dealers).values([
      { slug: `wa-a-${tag}`, displayName: "Shop A", industry: "retail", plan: "growth", phone: "+919811111111", theme },
      { slug: `wa-b-${tag}`, displayName: "Shop B", industry: "restaurants", plan: "growth", theme },
    ]).returning({ id: s.dealers.id })
    A.id = rows[0].id
    B.id = rows[1].id
    process.env.WHATSAPP_PILOT_DEALER_IDS = `${A.id},${B.id}`
  })
  afterAll(async () => {
    globalThis.fetch = realFetch
    process.env.WHATSAPP_SENDING_ENABLED = "false"
    await pool.end()
  })
  beforeEach(async () => {
    sent = []
    calls = []
    pins = []
    platform = "NOT_APPLICABLE"
    registerAnswer = () => Response.json({ success: true })
    sendAnswer = accepted
    globalThis.fetch = fakeMeta(A)
    // Each test starts with nothing waiting.
    for (const id of [A.id, B.id]) if (id) await unscopedDb.delete(s.notifications).where(eq(s.notifications.dealerId, id))
    process.env.WHATSAPP_SENDING_ENABLED = "true"
  })

  const account = async (who: typeof A) => (await unscopedDb.select().from(s.whatsappAccounts).where(eq(s.whatsappAccounts.dealerId, who.id)))[0]
  const outbox = (who = A) => unscopedDb.select().from(s.notifications).where(and(eq(s.notifications.dealerId, who.id), eq(s.notifications.channel, "whatsapp")))
  const orderRow = async (id: string) => (await unscopedDb.select().from(s.orders).where(eq(s.orders.id, id)))[0]
  const messages = (value: object, who = A) => ({ entry: [{ id: who.waba, changes: [{ field: "messages", value: { metadata: { phone_number_id: who.phone }, ...value } }] }] })
  const randomPhone = () => `9${String(Math.floor(Math.random() * 1e9)).padStart(9, "0")}`

  async function order(opts: { consent?: boolean; fulfilment?: string; status?: string; who?: typeof A; phone?: string } = {}) {
    const who = opts.who ?? A
    const phone = opts.phone ?? randomPhone()
    const [dish] = await unscopedDb.insert(s.menuItems).values({ dealerId: who.id, name: `Item ${randomBytes(3).toString("hex")}`, price: 100, stockQuantity: 10 }).returning()
    const lines = [{ itemId: dish.id, name: dish.name, portion: null, price: 100, qty: 1 }]
    const placed = await stock.placeOrderAtomically(who.id, { lines, order: { customerName: "Priya", customerPhone: phone, fulfilment: opts.fulfilment ?? "pickup", lines, subtotal: 100, total: 640, paymentMethod: "cod", status: opts.status ?? "new" } })
    if (!placed.ok) throw new Error(placed.error)
    if (opts.consent !== false) await queue.recordConsent(scopedDb(who.id), phone, "checkout")
    const [row] = await scopedDb(who.id).orders.select(eq(s.orders.code, placed.code))
    return { ...row, phone, e164: `+91${phone}` }
  }
  const confirm = (o: { id: string; status: string; fulfilment: string }, who = A) => moves.moveOrder(who.id, o, { status: "confirmed", updatedAt: new Date() })

  it("explains a number whose PIN Tany does not know, and connects nothing", async () => {
    registerAnswer = () => Response.json({ error: { code: 133005, message: "Two step verification PIN mismatch" } }, { status: 400 })
    await expect(connect.connectWhatsApp(A.id, { code: "signup-code-123" })).rejects.toThrow(/two-step verification/)
    expect(await account(A)).toBeUndefined()
    expect(calls.some((c) => c.endsWith("/subscribed_apps"))).toBe(false)
  })

  it("connects: stores the token encrypted, submits the five messages, and leaves sending off until Meta approves", async () => {
    await connect.connectWhatsApp(A.id, { code: "signup-code-123", wabaId: A.waba, phoneNumberId: A.phone })
    const row = await account(A)
    expect(row).toMatchObject({ status: "connected", wabaId: A.waba, phoneNumberId: A.phone, updatesEnabled: false })
    expect(row.tokenEnc).toMatch(/^v2:/)
    expect(JSON.stringify(row)).not.toContain(A.token)
    // The number is turned on before Meta is asked to send Tany its events, with a PIN that is the same every time.
    expect(pins).toEqual([connect.phonePin(A.phone)])
    expect(pins[0]).toMatch(/^\d{6}$/)
    expect(calls.indexOf(`POST ${A.phone}/register`)).toBeLessThan(calls.indexOf(`POST ${A.waba}/subscribed_apps`))
    const templates = await scopedDb(A.id).whatsappTemplates.select()
    expect(templates.map((t) => t.status)).toEqual(Array(5).fill("pending"))
    await expect(connect.setUpdatesEnabled(A.id, true)).rejects.toThrow(/not approved/)
  })

  it("does not let a second business take the same number", async () => {
    globalThis.fetch = fakeMeta({ ...A, id: B.id })
    await expect(connect.connectWhatsApp(B.id, { code: "signup-code-123" })).rejects.toThrow(/already connected to another business/)
    expect(await account(B)).toBeUndefined()
  })

  it("approves a message only when Meta's webhook says so, then lets the owner turn sending on", async () => {
    const templates = await scopedDb(A.id).whatsappTemplates.select()
    await hooks.handleWhatsAppEvents({ entry: [{ id: A.waba, changes: templates.map((t) => ({ field: "message_template_status_update", value: { event: "APPROVED", message_template_name: t.name, message_template_language: "en", reason: "NONE" } })) }] })
    expect((await scopedDb(A.id).whatsappTemplates.select()).every((t) => t.status === "approved")).toBe(true)
    await connect.setUpdatesEnabled(A.id, true)
    expect((await account(A)).updatesEnabled).toBe(true)
  })

  it("queues once for a double tap, and stores no number, name or total in the clear", async () => {
    const o = await order()
    const results = await Promise.all([confirm(o), confirm(o), confirm(o)])
    expect(results.filter(Boolean)).toHaveLength(1)
    // The stock bot and a later step must not add a second confirmation.
    await queue.queueOrderUpdate(scopedDb(A.id), o.id, "confirmed")
    const rows = await outbox()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ template: "confirmed", status: "pending", payload: { orderId: o.id } })
    const stored = JSON.stringify(rows[0])
    for (const secret of [o.phone, "Priya", "640"]) expect(stored).not.toContain(`"${secret}`)
    expect(stored).not.toContain(o.phone)
  })

  it("sends only on Growth and above: a downgrade stops updates at once and an upgrade brings them back", async () => {
    const plan = (key: string) => unscopedDb.update(s.dealers).set({ plan: key }).where(eq(s.dealers.id, A.id))
    const waiting = await order()
    await confirm(waiting)
    const [queued] = await outbox()
    try {
      for (const key of ["free", "starter"]) {
        await plan(key)
        expect(await queue.whatsappActive(A.id)).toBe(false)
        expect(await confirm(await order())).toBe(true)
      }
      expect(await outbox()).toHaveLength(1)
      // One queued before the downgrade is not sent after it.
      expect(await sender.sendOne(scopedDb(A.id), queued.id, new Date())).toBe("skipped")
      expect(sent).toHaveLength(0)
      await plan("starter")
      await expect(connect.connectWhatsApp(A.id, { code: "signup-code-123" })).rejects.toThrow(/Growth plan/)
      await plan("pro")
      expect(await queue.whatsappActive(A.id)).toBe(true)
    } finally {
      await plan("growth")
    }
  })

  it("queues nothing without consent", async () => {
    expect(await confirm(await order({ consent: false }))).toBe(true)
    expect(await outbox()).toHaveLength(0)
  })

  it("confirms through the stock bot, which skips the confirmed status", async () => {
    const o = await order()
    expect(await bot.autoConfirmOrder(A.id, o.code)).toEqual({ outcome: "preparing" })
    expect((await outbox()).map((r) => r.template)).toEqual(["confirmed"])
  })

  it("tells the customer about a cancellation, but not about an unpaid order that expired", async () => {
    const paid = await order()
    expect(await stock.cancelAndRestock(A.id, { id: paid.id }, ["new"], "cancelled")).toBe(true)
    const unpaid = await order({ status: "pending_payment" })
    expect(await stock.cancelAndRestock(A.id, { id: unpaid.id }, ["pending_payment"], "expired unpaid")).toBe(true)
    expect((await outbox()).map((r) => r.payload.orderId)).toEqual([paid.id])
  })

  it("never blocks the order when queueing fails inside the database", async () => {
    const o = await order()
    const fn = `wa_fail_${tag}`
    await unscopedDb.execute(sql.raw(`create function ${fn}() returns trigger language plpgsql as $$ begin raise exception 'boom'; end $$`))
    await unscopedDb.execute(sql.raw(`create trigger ${fn} before insert on notifications for each row when (new.dealer_id = '${A.id}') execute function ${fn}()`))
    try {
      expect(await confirm(o)).toBe(true)
      expect(await bot.autoConfirmOrder(A.id, (await order()).code)).toEqual({ outcome: "preparing" })
      expect(await stock.cancelAndRestock(A.id, { id: (await order()).id }, ["new"], "cancelled")).toBe(true)
    } finally {
      await unscopedDb.execute(sql.raw(`drop trigger ${fn} on notifications`))
      await unscopedDb.execute(sql.raw(`drop function ${fn}()`))
    }
    expect((await orderRow(o.id)).status).toBe("confirmed")
    expect(await outbox()).toHaveLength(0)
  })

  it("does nothing at all with the global switch off", async () => {
    process.env.WHATSAPP_SENDING_ENABLED = "false"
    const o = await order()
    expect(await confirm(o)).toBe(true)
    expect(await outbox()).toHaveLength(0)
    expect(await sender.sendDueUpdates()).toBe("sending is off")
    expect(calls).toEqual([])
  })

  async function queued() {
    const o = await order()
    await confirm(o)
    return o
  }

  it("sends the approved template from the business's own number, once, even with two runs at the same time", async () => {
    const o = await queued()
    await Promise.all([sender.sendDueUpdates(), sender.sendDueUpdates()])
    expect(sent).toHaveLength(1)
    expect(sent[0].url).toContain(`/${A.phone}/messages`)
    expect(sent[0].body).toMatchObject({ to: o.e164.slice(1), type: "template", template: { name: "tany_order_confirmed" } })
    expect(sent[0].body.template!.components[0].parameters.map((p) => p.text)).toEqual(["Priya", o.code, "Shop A", "640"])
    const [row] = await outbox()
    expect(row.status).toBe("sent")
    expect(row.providerRef).toBeNull()
    expect(row.providerRefEnc).toMatch(/^v2:/)
    expect(JSON.stringify(row)).not.toContain(`wamid.${tag}`)
  })

  it("lets only one of two senders holding the same row send it", async () => {
    await queued()
    const [row] = await outbox()
    const outcomes = await Promise.all([sender.sendOne(scopedDb(A.id), row.id, new Date()), sender.sendOne(scopedDb(A.id), row.id, new Date())])
    expect(outcomes.sort()).toEqual(["sent", "taken"])
    expect(sent).toHaveLength(1)
  })

  it("never sends again when it cannot tell whether Meta took the message", async () => {
    await queued()
    sendAnswer = () => Promise.reject(new Error("timeout"))
    await sender.sendDueUpdates()
    expect((await outbox())[0].status).toBe("unknown")
    sendAnswer = accepted
    await sender.sendDueUpdates(new Date(Date.now() + 60 * 60_000))
    expect(sent).toHaveLength(1)
  })

  it("marks a send interrupted by a crash as unknown instead of sending it", async () => {
    await queued()
    await unscopedDb.update(s.notifications).set({ status: "sending", claimedAt: new Date(Date.now() - 10 * 60_000) }).where(eq(s.notifications.dealerId, A.id))
    await sender.sendDueUpdates()
    expect((await outbox())[0].status).toBe("unknown")
    expect(sent).toHaveLength(0)
  })

  it("retries a rate limit later, and gives up after five attempts", async () => {
    await queued()
    sendAnswer = () => Response.json({ error: { code: 130429 } }, { status: 400 })
    let now = new Date()
    await sender.sendDueUpdates(now)
    let [row] = await outbox()
    expect(row).toMatchObject({ status: "pending", attempts: 1 })
    expect(row.nextAttemptAt.getTime()).toBeGreaterThan(now.getTime())
    await sender.sendDueUpdates(now)
    expect(sent).toHaveLength(1)
    for (let i = 0; i < 6; i++) {
      now = new Date(now.getTime() + 16 * 60_000)
      await sender.sendDueUpdates(now)
    }
    ;[row] = await outbox()
    expect(row).toMatchObject({ status: "failed", attempts: 5 })
    expect(sent).toHaveLength(5)
  })

  it("skips a message that is out of date, revoked, no longer true, or whose template Meta moved to marketing", async () => {
    const expired = await queued()
    await unscopedDb.update(s.notifications).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(s.notifications.dealerId, A.id))
    await sender.sendDueUpdates()
    const revoked = await queued()
    await queue.revokeConsent(scopedDb(A.id), revoked.phone)
    const moved = await queued()
    await stock.cancelAndRestock(A.id, { id: moved.id }, ["confirmed"], "cancelled")
    await unscopedDb.delete(s.notifications).where(and(eq(s.notifications.dealerId, A.id), eq(s.notifications.template, "cancelled")))
    await sender.sendDueUpdates()
    const why = async (id: string) => (await outbox()).find((r) => r.payload.orderId === id)?.error
    expect(await why(expired.id)).toBe("expired")
    expect(await why(revoked.id)).toBe("no_consent")
    expect(await why(moved.id)).toBe("order_changed")
    await hooks.handleWhatsAppEvents({ entry: [{ id: A.waba, changes: [{ field: "template_category_update", value: { message_template_name: "tany_order_confirmed", message_template_language: "en", new_category: "MARKETING" } }] }] })
    const marketing = await queued()
    await sender.sendDueUpdates()
    expect(await why(marketing.id)).toBe("template_not_approved")
    expect(sent).toHaveLength(0)
    await unscopedDb.update(s.whatsappTemplates).set({ category: "utility" }).where(eq(s.whatsappTemplates.dealerId, A.id))
  })

  it("pauses the business on a billing refusal and keeps the rest waiting until the owner resumes", async () => {
    await queued()
    await queued()
    sendAnswer = () => Response.json({ error: { code: 131042 } }, { status: 400 })
    await sender.sendDueUpdates()
    expect(sent).toHaveLength(1)
    expect(await account(A)).toMatchObject({ status: "paused", lastErrorCode: 131042 })
    expect((await outbox()).map((r) => r.status).sort()).toEqual(["failed", "pending"])
    expect(await confirm(await order())).toBe(true)
    expect(await outbox()).toHaveLength(2)
    await connect.resumeSending(A.id)
    sendAnswer = accepted
    await sender.sendDueUpdates()
    expect((await outbox()).map((r) => r.status).sort()).toEqual(["failed", "sent"])
  })

  it("moves delivery status only forward, and asks Meta again for a receipt that beats the send", async () => {
    await queued()
    await sender.sendDueUpdates()
    const id = `wamid.${tag}.${nextId}`
    const receipt = (status: string, extra: object = {}) => hooks.handleWhatsAppEvents(messages({ statuses: [{ id, status, timestamp: String(Math.floor(Date.now() / 1000)), ...extra }] }))
    for (const step of ["read", "delivered", "sent", "read"]) await receipt(step)
    await receipt("failed", { errors: [{ code: 131026 }] })
    expect((await outbox())[0]).toMatchObject({ status: "sent", deliveryStatus: "read", errorCode: null })
    const unknownReceipt = messages({ statuses: [{ id: "wamid.not-ours", status: "delivered" }] })
    expect(await hooks.handleWhatsAppEvents(unknownReceipt)).toEqual({ retry: false })
    await unscopedDb.update(s.notifications).set({ status: "sending", claimedAt: new Date() }).where(eq(s.notifications.dealerId, A.id))
    expect(await hooks.handleWhatsAppEvents(unknownReceipt)).toEqual({ retry: true })
  })

  it("shows a delivery failure, and pauses when it is an account problem", async () => {
    await queued()
    await sender.sendDueUpdates()
    await hooks.handleWhatsAppEvents(messages({ statuses: [{ id: `wamid.${tag}.${nextId}`, status: "failed", errors: [{ code: 131042 }] }] }))
    expect((await outbox())[0]).toMatchObject({ status: "failed", deliveryStatus: "failed", errorCode: 131042 })
    expect((await account(A)).status).toBe("paused")
    await connect.resumeSending(A.id)
  })

  it("handles every STOP in a batch, and one business's events never touch another", async () => {
    const [one, two] = [await queued(), await queued()]
    await queue.recordConsent(scopedDb(B.id), one.phone, "checkout")
    const stop = (phone: string) => ({ from: `91${phone}`, type: "text", text: { body: "STOP" }, timestamp: String(Math.floor(Date.now() / 1000)) })
    await hooks.handleWhatsAppEvents(messages({ messages: [stop(one.phone), stop(two.phone)] }))
    expect((await outbox()).map((r) => [r.status, r.error])).toEqual([["skipped", "no_consent"], ["skipped", "no_consent"]])
    const optins = (id: string) => scopedDb(id).notificationOptins.select()
    const { phoneHash } = await import("../lib/crypto/blind-index")
    expect((await optins(B.id)).find((o) => o.recipientHash === phoneHash(one.e164))?.revokedAt).toBeNull()
    expect((await optins(A.id)).find((o) => o.recipientHash === phoneHash(one.e164))?.revokedAt).toBeInstanceOf(Date)
    // Agreeing again at checkout turns updates back on.
    await queue.recordConsent(scopedDb(A.id), one.phone, "checkout")
    expect((await optins(A.id)).find((o) => o.recipientHash === phoneHash(one.e164))?.revokedAt).toBeNull()
  })

  it("answers another message once a day, with the shop's phone number, and stores none of the text", async () => {
    const from = `91${randomPhone()}`
    const hello = () => hooks.handleWhatsAppEvents(messages({ messages: [{ from, type: "text", text: { body: "my secret question" }, timestamp: String(Math.floor(Date.now() / 1000)) }] }))
    await hello()
    await hello()
    expect(sent).toHaveLength(1)
    expect(sent[0].body.text?.body).toContain("+919811111111")
    expect(JSON.stringify(await outbox())).not.toContain("secret question")
  })

  it("deletes message records after 90 days", async () => {
    await queued()
    await unscopedDb.update(s.notifications).set({ createdAt: new Date(Date.now() - 91 * 86_400_000) }).where(eq(s.notifications.dealerId, A.id))
    await sender.sendDueUpdates()
    expect(await outbox()).toHaveLength(0)
    expect(sent).toHaveLength(0)
  })

  it("accepts a signed batch through the webhook route", async () => {
    const { POST } = await import("../app/api/webhooks/whatsapp/route")
    const body = JSON.stringify(messages({ statuses: [] }))
    const signature = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`
    expect((await POST(new Request("http://app.test/api/webhooks/whatsapp", { method: "POST", body, headers: { "x-hub-signature-256": signature } }))).status).toBe(200)
  })

  it("keeps one business's account, templates and messages invisible to another", async () => {
    await queued()
    expect(await scopedDb(B.id).whatsappAccounts.select()).toHaveLength(0)
    expect(await scopedDb(B.id).whatsappTemplates.select()).toHaveLength(0)
    expect(await scopedDb(B.id).notifications.select(eq(s.notifications.channel, "whatsapp"))).toHaveLength(0)
    await expect(connect.disconnectWhatsApp(B.id)).rejects.toThrow(/no WhatsApp connection/)
    await sender.sendDueUpdates()
    expect(sent.every((m) => m.url.includes(A.phone))).toBe(true)
  })

  it("disconnects: forgets the token, frees the number, unsubscribes and sends nothing more", async () => {
    await queued()
    await connect.disconnectWhatsApp(A.id)
    expect(await account(A)).toMatchObject({ status: "disconnected", tokenEnc: null, phoneNumberId: null, updatesEnabled: false })
    expect(calls).toContain(`DELETE ${A.waba}/subscribed_apps`)
    expect((await outbox())[0].status).toBe("skipped")
    await sender.sendDueUpdates()
    expect(sent).toHaveLength(0)
    // The number can now be connected by another business.
    globalThis.fetch = fakeMeta({ ...A, id: B.id })
    await connect.connectWhatsApp(B.id, { code: "signup-code-123" })
    expect((await account(B)).phoneNumberId).toBe(A.phone)
    await connect.disconnectWhatsApp(B.id)
  })

  it("sends a professional's customers booking wording with the time of the visit, and never an order message", async () => {
    const C = { id: "", waba: `93${digits()}`, phone: `83${digits()}`, token: `token-C-${randomBytes(20).toString("hex")}` }
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    C.id = (await unscopedDb.insert(s.dealers).values({ slug: `wa-c-${tag}`, displayName: "Groomer C", industry: "experts", businessType: "pet_care", plan: "growth", theme }).returning({ id: s.dealers.id }))[0].id
    const before = process.env.WHATSAPP_PILOT_DEALER_IDS
    process.env.WHATSAPP_PILOT_DEALER_IDS = "all"
    try {
      globalThis.fetch = fakeMeta(C)
      platform = "CLOUD_API"
      await connect.connectWhatsApp(C.id, { code: "signup-code-123" })
      expect(pins).toEqual([])
      const db = scopedDb(C.id)
      expect((await db.whatsappTemplates.select()).map((t) => t.name).sort()).toEqual(["tany_booking_cancelled", "tany_booking_completed", "tany_booking_confirmed", "tany_booking_on_the_way"])
      await db.whatsappTemplates.update({ status: "approved" }, eq(s.whatsappTemplates.language, "en"))
      await connect.setUpdatesEnabled(C.id, true)

      const o = await order({ who: C, fulfilment: "visit" })
      await db.appointments.insert({ orderId: o.id, startsAt: new Date("2026-12-20T05:00:00Z"), endsAt: new Date("2026-12-20T06:00:00Z"), busyUntil: new Date("2026-12-20T06:00:00Z") })
      await confirm(o, C)
      await sender.sendDueUpdates()
      expect(sent).toHaveLength(1)
      expect(sent[0].body.template!.name).toBe("tany_booking_confirmed")
      expect(sent[0].body.template!.components[0].parameters.map((p) => p.text)).toEqual(["Priya", o.code, "Groomer C", expect.stringMatching(/Sun.*20 Dec.*10:30/)])
      // Wording saved for another kind of business is not sent with values that do not fit it.
      await db.whatsappTemplates.update({ name: "tany_order_completed" }, eq(s.whatsappTemplates.updateKey, "completed"))
      await unscopedDb.update(s.orders).set({ status: "completed" }).where(eq(s.orders.id, o.id))
      await queue.queueOrderUpdate(db, o.id, "completed")
      await sender.sendDueUpdates()
      expect(sent).toHaveLength(1)
    } finally {
      process.env.WHATSAPP_PILOT_DEALER_IDS = before
    }
  })
})
