import { createECDH, createPublicKey, verify } from "node:crypto"
import { readFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { newLeadPush, newOrderPush } from "../lib/push/message"
import { encryptForBrowser, isPushService, sendPush, vapidHeader, vapidKeys } from "../lib/push/web-push"

// The worked example in RFC 8291, appendix A.
const RFC = {
  ours: { pub: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8", priv: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw" },
  browser: { p256dh: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4", auth: "BTBZMqHH6r4Tts7J_aSIgg" },
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body: "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
}
const jwk = (pub: string, d?: string) => {
  const point = Buffer.from(pub, "base64url")
  return { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url"), ...(d ? { d } : {}) }
}
const pair = createECDH("prime256v1")
pair.generateKeys()
const keys = { publicKey: pair.getPublicKey("base64url"), privateKey: pair.getPrivateKey().toString("base64url").padStart(43, "A") }
const to = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", ...RFC.browser }

beforeEach(() => {
  vi.stubEnv("VAPID_PUBLIC_KEY", keys.publicKey)
  vi.stubEnv("VAPID_PRIVATE_KEY", keys.privateKey)
  vi.stubEnv("VAPID_SUBJECT", "https://shop.test")
})
afterEach(() => vi.unstubAllEnvs())

describe("web push", () => {
  it("encrypts exactly as the standard's own example", async () => {
    const ecdh = { name: "ECDH", namedCurve: "P-256" }
    const fixed = {
      keys: { publicKey: await crypto.subtle.importKey("jwk", jwk(RFC.ours.pub), ecdh, true, []), privateKey: await crypto.subtle.importKey("jwk", jwk(RFC.ours.pub, RFC.ours.priv), ecdh, true, ["deriveBits"]) },
      salt: new Uint8Array(Buffer.from(RFC.salt, "base64url")),
    }
    expect(Buffer.from(await encryptForBrowser(RFC.browser, "When I grow up, I want to be a watermelon", fixed)).toString("base64url")).toBe(RFC.body)
  })
  it("signs for one push service, for at most a day", async () => {
    const now = Date.now()
    const [, token, k] = /^vapid t=(.+), k=(.+)$/.exec(await vapidHeader(to.endpoint, keys, "https://shop.test", now))!
    const [head, claims, signature] = token.split(".")
    expect(k).toBe(keys.publicKey)
    expect(JSON.parse(Buffer.from(claims, "base64url").toString())).toEqual({ aud: "https://fcm.googleapis.com", sub: "https://shop.test", exp: Math.floor(now / 1000) + 43_200 })
    expect(verify("sha256", Buffer.from(`${head}.${claims}`), { key: createPublicKey({ key: jwk(keys.publicKey), format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(signature, "base64url"))).toBe(true)
  })
  it("only ever calls the browser makers' push services", async () => {
    for (const good of [to.endpoint, "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-pn1p.notify.windows.com/w/?token=x"]) expect(isPushService(good), good).toBe(true)
    const bad = ["http://fcm.googleapis.com/x", "https://localhost/x", "https://169.254.169.254/x", "https://fcm.googleapis.com.evil.test/x", "https://evil.test/fcm.googleapis.com", "https://fcm.googleapis.com:8443/x", "https://a@fcm.googleapis.com/x", "https://evilnotify.windows.com/", "nonsense"]
    const fetcher = vi.fn()
    for (const endpoint of bad) {
      expect(isPushService(endpoint), endpoint).toBe(false)
      expect(await sendPush({ ...to, endpoint }, {}, { ttlSeconds: 1 }, fetcher)).toBe("refused")
    }
    expect(fetcher).not.toHaveBeenCalled()
  })
  it("reads the push service's answer", async () => {
    const answer = (status: number) => sendPush(to, { title: "x" }, { ttlSeconds: 60, topic: "t" }, (async () => new Response(null, { status })) as typeof fetch)
    expect(await Promise.all([201, 404, 410, 429, 503, 400, 403, 302].map(answer))).toEqual(["sent", "gone", "gone", "busy", "busy", "refused", "refused", "refused"])
    expect(await sendPush(to, {}, { ttlSeconds: 60 }, (async () => { throw new Error("offline") }) as typeof fetch)).toBe("busy")
  })
  it("is off without a proper key pair", () => {
    vi.stubEnv("VAPID_PRIVATE_KEY", "short")
    expect(vapidKeys()).toBeNull()
  })
})

describe("what an alert says", () => {
  const shop = { id: "s1", name: "Marina Spice Kitchen" }
  const order = { id: "o1", code: "AB12CD", status: "preparing", fulfilment: "delivery", total: 1320, paymentStatus: "paid", lines: [{ qty: 2 }, { qty: 1 }], startsAt: null }
  it("has the amount, the shop and the work, and leads to the order", () => {
    expect(newOrderPush(shop, order)).toEqual({ title: "New order · ₹1,320", body: "Marina Spice Kitchen · 3 items · Delivery · Paid", url: "/open-order?shop=s1&order=o1", tag: "order-o1" })
  })
  it("says when someone has to act", () => {
    expect(newOrderPush(shop, { ...order, status: "new", paymentStatus: "pending", lines: [{ qty: 1 }], fulfilment: "pickup" }).body).toBe("Marina Spice Kitchen · 1 item · Pickup · Waiting for you to confirm")
  })
  it("shows a visit's time", () => {
    const p = newOrderPush(shop, { ...order, fulfilment: "visit", startsAt: new Date("2026-12-21T05:30:00Z") })
    expect(p.title).toBe("New booking · ₹1,320")
    expect(p.body).toMatch(/21.*11(:00)?/)
  })
  it("never carries the customer", () => {
    const row = { ...order, customerName: "Lavanya", customerPhone: "+919000000004", address: "12 Beach Road", note: "ring twice" }
    expect(JSON.stringify(newOrderPush(shop, row))).not.toMatch(/Lavanya|9000000004|Beach|ring/)
  })
})

describe("what a lead alert says", () => {
  const lead = { id: "l1", source: "test_drive" as const, car: "2017 Maruti Swift VXI", preferredAt: new Date("2026-12-21T05:30:00Z") }
  const shop = { id: "s1", name: "Sri Motors" }
  it("has the car, the time and the showroom, and opens the lead", () => {
    const p = newLeadPush(shop, lead)
    expect(p).toMatchObject({ title: "New test drive request", url: "/open-order?shop=s1&lead=l1", tag: "lead-l1", loud: true })
    expect(p.body).toMatch(/^2017 Maruti Swift VXI · .*21.*11(:00)? am · Sri Motors$/i)
    expect(newLeadPush(shop, { ...lead, source: "enquiry", preferredAt: null })).toMatchObject({ title: "New enquiry", body: "2017 Maruti Swift VXI · Sri Motors" })
  })
  it("never carries the buyer or the question", () => {
    expect(JSON.stringify(newLeadPush(shop, { ...lead, name: "Lavanya", phone: "+919000000004", message: "any dents" } as typeof lead))).not.toMatch(/Lavanya|9000000004|dents/)
  })
})

describe("the service worker", () => {
  /** Runs public/sw.js with a stand-in browser. */
  const worker = (windows: object[] = []) => {
    const on: Record<string, (e: object) => void> = {}
    const shown: [string, { body: string; silent: boolean; data: { url: string } }][] = []
    const opened: string[] = []
    const self = {
      addEventListener: (name: string, fn: (e: object) => void) => (on[name] = fn),
      location: { origin: "https://app.test" },
      registration: { showNotification: async (...a: (typeof shown)[number]) => void shown.push(a) },
      clients: { matchAll: async () => windows, openWindow: async (u: string) => void opened.push(u) },
    }
    new Function("self", "caches", "fetch", readFileSync("public/sw.js", "utf8"))(self, {}, fetch)
    const fire = async (name: string, event: object) => {
      let work: Promise<unknown> = Promise.resolve()
      on[name]({ ...event, waitUntil: (p: Promise<unknown>) => (work = p) })
      await work
    }
    return { fire, shown, opened }
  }
  const click = (url: string) => ({ notification: { close: () => {}, data: { url } } })

  it("shows the order, quietly while the app is on screen, and something even when it cannot read it", async () => {
    const closed = worker()
    await closed.fire("push", { data: { json: () => ({ title: "New order", body: "b", url: "/open-order?x", tag: "t" }) } })
    expect(closed.shown[0]).toMatchObject(["New order", { body: "b", silent: false, data: { url: "/open-order?x" } }])
    const open = worker([{ visibilityState: "visible" }])
    await open.fire("push", { data: { json: () => { throw new Error("bad") } } })
    expect(open.shown[0]).toMatchObject(["New order", { silent: true, data: { url: "/orders" } }])
  })
  it("sounds for a lead even while the app is on screen", async () => {
    const open = worker([{ visibilityState: "visible" }])
    await open.fire("push", { data: { json: () => ({ title: "New enquiry", body: "b", url: "/leads", tag: "l", loud: true }) } })
    expect(open.shown[0][1].silent).toBe(false)
  })
  it("opens the order in the app's window, or a new one, and never another site", async () => {
    const navigate = vi.fn(async () => ({}))
    const open = worker([{ visibilityState: "hidden", focus: async () => {}, navigate }])
    await open.fire("notificationclick", click("/open-order?o=1"))
    expect(navigate).toHaveBeenCalledWith("https://app.test/open-order?o=1")
    expect(open.opened).toEqual([])
    const closed = worker()
    await closed.fire("notificationclick", click("https://evil.test/x"))
    expect(closed.opened).toEqual(["https://app.test/orders"])
  })
})
