// WhatsApp order updates: the rules that need no database and no network.
import { createHmac } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"

import { canUseWhatsApp, metaAppConfig, webhookOverride, whatsappSendingEnabled } from "../lib/whatsapp/config"
import { classifySend } from "../lib/whatsapp/meta"
import { verifyMetaSignature } from "../lib/whatsapp/signature"
import { messageView } from "../lib/whatsapp/status-view"
import { templateStatusFromMeta } from "../lib/whatsapp/templates"
import { type MessageKind, isStopMessage, messageKind, templateFor, templateParameters, updateForChange, updateStillTrue, updatesFor } from "../lib/whatsapp/updates"

afterEach(() => vi.unstubAllEnvs())

describe("which order changes send an update", () => {
  it("treats the stock bot's jump from new to preparing as the confirmation, once", () => {
    expect(updateForChange("new", "confirmed", "pickup")).toBe("confirmed")
    expect(updateForChange("new", "preparing", "delivery")).toBe("confirmed")
    expect(updateForChange("confirmed", "preparing", "delivery")).toBeNull()
  })
  it("sends ready only for collection, and out for delivery only for delivery", () => {
    expect(updateForChange("preparing", "ready", "pickup")).toBe("ready")
    expect(updateForChange("preparing", "ready", "dine_in")).toBe("ready")
    expect(updateForChange("preparing", "ready", "delivery")).toBeNull()
    expect(updateForChange("preparing", "out_for_delivery", "delivery")).toBe("out_for_delivery")
    expect(updateForChange("preparing", "out_for_delivery", "pickup")).toBeNull()
  })
  it("says nothing about an order that was never paid for", () => {
    expect(updateForChange("pending_payment", "new", "delivery")).toBeNull()
    expect(updateForChange("pending_payment", "cancelled", "delivery")).toBeNull()
    expect(updateForChange("new", "cancelled", "delivery")).toBe("cancelled")
    expect(updateForChange("out_for_delivery", "completed", "delivery")).toBe("completed")
  })
  it("drops a message the order has moved past", () => {
    expect(updateStillTrue("confirmed", "preparing")).toBe(true)
    expect(updateStillTrue("confirmed", "cancelled")).toBe(false)
    expect(updateStillTrue("ready", "completed")).toBe(false)
  })
})

describe("templates", () => {
  it("number their variables in order, never start or end with one, and give an example for each", () => {
    for (const kind of ["order", "visit", "online"] as MessageKind[]) for (const key of updatesFor(kind)) {
      const { body, examples, name } = templateFor(kind, key)
      const used = [...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => Number(m[1]))
      expect(used, key).toEqual(used.map((_, i) => i + 1))
      expect(examples, key).toHaveLength(used.length)
      expect(templateParameters(key, { customerName: "A", code: "X", total: 1 }, "B"), key).toHaveLength(used.length)
      expect(body, key).not.toMatch(/^\{\{|\}\}$/)
      expect(body, key).toContain("STOP")
      expect(name, key).toMatch(/^[a-z_]+$/)
    }
  })
  it("speak of a booking for professionals, and never offer an update that cannot happen", () => {
    expect([messageKind("retail", null), messageKind("restaurants"), messageKind("experts", "pet_care"), messageKind("experts", "influencer")]).toEqual(["order", "order", "visit", "online"])
    expect(updatesFor("order")).toHaveLength(5)
    expect(updatesFor("visit")).toEqual(["confirmed", "out_for_delivery", "completed", "cancelled"])
    expect(updatesFor("online")).toEqual(["confirmed", "completed", "cancelled"])
    for (const kind of ["visit", "online"] as MessageKind[]) for (const key of updatesFor(kind)) expect(templateFor(kind, key).body).not.toMatch(/order/i)
    const at = new Date("2026-12-20T05:00:00Z")
    expect(templateParameters("confirmed", { customerName: "Priya", code: "X", total: 699 }, "Pets", at)[3]).toMatch(/Sun.*20 Dec.*10:30/)
    expect(templateParameters("confirmed", { customerName: "Priya", code: "X", total: 4999 }, "Creates")[3]).toBe("4,999")
  })
  it("cleans values Meta would refuse", () => {
    const [name, code, shop, total] = templateParameters("confirmed", { customerName: " Priya\n\t  K ", code: "7KQ2MD", total: 125000 }, "")
    expect([name, code, shop, total]).toEqual(["Priya K", "7KQ2MD", "the shop", "1,25,000"])
  })
  it("are approved only on Meta's word", () => {
    expect(templateStatusFromMeta("APPROVED")).toBe("approved")
    for (const s of ["REJECTED", "PAUSED", "DISABLED"]) expect(templateStatusFromMeta(s)).toBe("rejected")
    for (const s of ["PENDING", "IN_APPEAL", "", undefined]) expect(templateStatusFromMeta(s)).toBe("pending")
  })
})

describe("send results", () => {
  it("retries only when Meta clearly did not take the message", () => {
    expect(classifySend(200, { messages: [{ id: "wamid.1" }] })).toEqual({ kind: "sent", messageId: "wamid.1" })
    expect(classifySend(429, null)).toEqual({ kind: "retry", code: null })
    expect(classifySend(400, { error: { code: 130429 } })).toEqual({ kind: "retry", code: 130429 })
  })
  it("calls anything unclear unknown, so it is never sent twice", () => {
    expect(classifySend(200, {})).toEqual({ kind: "unknown" })
    expect(classifySend(500, { error: { code: 130429 } })).toEqual({ kind: "unknown" })
    expect(classifySend(502, null)).toEqual({ kind: "unknown" })
  })
  it("spots problems with the whole account", () => {
    expect(classifySend(400, { error: { code: 131042 } })).toEqual({ kind: "failed", code: 131042, account: true })
    expect(classifySend(401, { error: { code: 190 } })).toEqual({ kind: "failed", code: 190, account: true })
    expect(classifySend(400, { error: { code: 131026 } })).toEqual({ kind: "failed", code: 131026, account: false })
  })
})

describe("STOP", () => {
  it("is the whole message, not a word inside one", () => {
    for (const t of ["STOP", " stop. ", "Stop!", "unsubscribe"]) expect(isStopMessage(t), t).toBe(true)
    for (const t of ["please don't stop", "stop by at 5", "", "ok"]) expect(isStopMessage(t), t).toBe(false)
  })
})

describe("what the business is told", () => {
  const base = { status: "sent", deliveryStatus: null, error: null, errorCode: null }
  it("does not call an accepted message delivered", () => {
    expect(messageView(base).label).toBe("Sent, not yet delivered")
    expect(messageView({ ...base, deliveryStatus: "delivered" }).label).toBe("Delivered")
  })
  it("warns before a manual resend when the result is unknown", () => {
    expect(messageView({ ...base, status: "unknown" }).reason).toMatch(/may already have been sent/i)
  })
  it("explains the billing failure", () => {
    expect(messageView({ ...base, status: "failed", errorCode: 131042 }).reason).toMatch(/payment or tax/i)
  })
})

describe("settings are off unless set", () => {
  it("needs the exact word true, a listed business and a complete Meta app", () => {
    vi.stubEnv("WHATSAPP_SENDING_ENABLED", "1")
    expect(whatsappSendingEnabled()).toBe(false)
    vi.stubEnv("WHATSAPP_PILOT_DEALER_IDS", "")
    expect(canUseWhatsApp("11111111-1111-4111-8111-111111111111")).toBe(false)
    vi.stubEnv("WHATSAPP_PILOT_DEALER_IDS", "22222222-2222-4222-8222-222222222222")
    expect(canUseWhatsApp("11111111-1111-4111-8111-111111111111")).toBe(false)
    vi.stubEnv("WHATSAPP_PILOT_DEALER_IDS", "all")
    expect(canUseWhatsApp("11111111-1111-4111-8111-111111111111")).toBe(true)
    vi.stubEnv("META_APP_ID", "123456")
    vi.stubEnv("META_EMBEDDED_SIGNUP_CONFIG_ID", "654321")
    vi.stubEnv("META_APP_SECRET", "")
    expect(metaAppConfig()).toBeNull()
  })
})

describe("webhook signature", () => {
  const sign = (body: string, secret: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`
  it("accepts only Meta's signature of these exact bytes", async () => {
    expect(await verifyMetaSignature("{}", sign("{}", "s"), "s")).toBe(true)
    expect(await verifyMetaSignature("{ }", sign("{}", "s"), "s")).toBe(false)
    expect(await verifyMetaSignature("{}", sign("{}", "other"), "s")).toBe(false)
    expect(await verifyMetaSignature("{}", null, "s")).toBe(false)
    expect(await verifyMetaSignature("{}", sign("{}", ""), "")).toBe(false)
  })
})

describe("webhook route", () => {
  const route = () => import("../app/api/webhooks/whatsapp/route")
  const url = "http://app.test/api/webhooks/whatsapp"
  it("answers Meta's check only with the configured token", async () => {
    const { GET } = await route()
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "")
    expect((await GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=&hub.challenge=7`))).status).toBe(403)
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "right")
    expect((await GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=7`))).status).toBe(403)
    const ok = await GET(new Request(`${url}?hub.mode=subscribe&hub.verify_token=right&hub.challenge=7`))
    expect([ok.status, await ok.text()]).toEqual([200, "7"])
  })
  it("refuses events without a secret or a good signature", async () => {
    const { POST } = await route()
    vi.stubEnv("META_APP_SECRET", "")
    expect((await POST(new Request(url, { method: "POST", body: "{}" }))).status).toBe(503)
    vi.stubEnv("META_APP_SECRET", "s")
    expect((await POST(new Request(url, { method: "POST", body: "{}", headers: { "x-hub-signature-256": `sha256=${"0".repeat(64)}` } }))).status).toBe(401)
  })
  it("gives Meta Tany's own webhook address only where Meta can reach it", () => {
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "a-long-random-string")
    vi.stubEnv("ROOT_DOMAIN", "localhost:3000")
    expect(webhookOverride()).toBeNull()
    vi.stubEnv("ROOT_DOMAIN", "example.com")
    expect(webhookOverride()).toEqual({ url: "https://app.example.com/api/webhooks/whatsapp", verifyToken: "a-long-random-string" })
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "")
    expect(webhookOverride()).toBeNull()
  })
})
