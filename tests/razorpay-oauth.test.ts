import { createHmac } from "node:crypto"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

type Row = { dealerId: string; provider: string; keyId: string; secretEnc: string; webhookSecretEnc: string | null; credentialsEnc: string; status: string }
const h = vi.hoisted(() => ({ rows: [] as Row[], ctx: {} as Record<string, unknown>, orderDealer: null as string | null, applyOrderPayment: vi.fn(), jar: new Map<string, string>() }))

// One gateway row is enough: every query here is for one business or for all of them.
vi.mock("@/lib/db/client", async () => {
  const { getTableName } = await import("drizzle-orm")
  return {
    unscopedDb: {
      select: () => ({
        from: (table: never) => {
          const rows = () => Promise.resolve(getTableName(table) === "dealer_payment_gateways" ? h.rows.filter((r) => r.status === "connected") : getTableName(table) === "orders" && h.orderDealer ? [{ dealerId: h.orderDealer }] : [])
          return { where: () => Object.assign(rows(), { limit: rows }) }
        },
      }),
      insert: () => ({ values: (v: Row) => ({ onConflictDoUpdate: async () => void (h.rows = [v]) }) }),
      update: () => ({ set: (v: Partial<Row>) => ({ where: async () => void Object.assign(h.rows[0], v) }) }),
      delete: () => ({ where: async () => void (h.rows = []) }),
    },
  }
})
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (k: string) => (h.jar.has(k) ? { value: h.jar.get(k) } : undefined), set: (k: string, v: string) => void h.jar.set(k, v), delete: (k: string) => void h.jar.delete(k) }) }))
vi.mock("@/lib/auth/context", () => ({ getDealerContext: async () => h.ctx }))
vi.mock("@/lib/core/rate-limit", () => ({ rateLimit: async () => true }))
vi.mock("@/lib/restaurant/payments", () => ({ applyOrderPayment: h.applyOrderPayment }))
vi.mock("@/lib/bookings/service", () => ({ applyBookingPayment: vi.fn() }))
vi.mock("@/lib/core/payment-exceptions", () => ({ clearException: vi.fn(), recordException: vi.fn() }))

import { GET as callback } from "../app/api/payments/razorpay/callback/route"
import { GET as start } from "../app/api/payments/razorpay/start/route"
import { POST as webhook } from "../app/api/webhooks/razorpay/oauth/route"
import { heldRazorpay } from "../lib/core/payments/pending-razorpay"
import { createFoodOrder } from "../lib/route/razorpay"
import { verifyPaymentFor } from "../lib/route/brand-razorpay"
import { disconnectDealerPaymentGateway, getBrandRazorpay, getDealerPaymentGateway, renewRazorpayConnections, saveRazorpayOAuth } from "../lib/tenant/payment-gateway"

const DEALER = "6f1c1b0e-6a3f-4a55-9d0b-0d4b6d0c1a11"
const DAY = 86_400_000
const tokens = (n: number, days = 90) => ({ publicToken: `rzp_test_oauth_${n}`, accessToken: `access-${n}`, refreshToken: `refresh-${n}`, accountId: "acc_1", expiresAt: Date.now() + days * DAY })
const sign = (secret: string, body: string) => createHmac("sha256", secret).update(body).digest("hex")

let calls: { path: string; auth?: string; body?: Record<string, string> }[] = []
let refuse: string[] = []
let publicToken = "rzp_test_oauth_2"

beforeEach(() => {
  calls = []
  refuse = []
  publicToken = "rzp_test_oauth_2"
  h.rows = []
  h.jar.clear()
  h.orderDealer = null
  h.ctx = { status: "ok", role: "owner", dealerInDb: true, dealer: { id: DEALER }, user: { id: "user-1" } }
  h.applyOrderPayment.mockReset().mockResolvedValue({ found: true, applied: true })
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"))
  vi.stubEnv("ROOT_DOMAIN", "tanystaging.in")
  vi.stubEnv("RAZORPAY_KEY_ID", "")
  vi.stubEnv("RAZORPAY_KEY_SECRET", "")
  vi.stubEnv("RAZORPAY_OAUTH_CLIENT_ID", "client-1")
  vi.stubEnv("RAZORPAY_OAUTH_CLIENT_SECRET", "app-secret")
  vi.stubEnv("RAZORPAY_OAUTH_MODE", "test")
  vi.stubEnv("RAZORPAY_OAUTH_WEBHOOK_SECRET", "app-hook")
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname
    calls.push({ path, auth: (init.headers as Record<string, string>).authorization, body: init.body ? JSON.parse(String(init.body)) : undefined })
    if (refuse.includes(path)) return Response.json({ error: { description: "refused" } }, { status: 401 })
    if (path === "/token") return Response.json({ public_token: publicToken, access_token: "access-2", refresh_token: "refresh-2", razorpay_account_id: "acc_1", expires_in: 7_862_400 })
    if (path === "/v1/payments/pay_1") return Response.json({ id: "pay_1", order_id: "order_1", status: "captured" })
    return Response.json({ id: "order_1", items: [] })
  }))
})
afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const begin = async () => new URL((await start(new Request("https://app.tanystaging.in/api/payments/razorpay/start"))).headers.get("location")!)
const finish = async (query: Record<string, string>) => (await callback(new Request(`https://app.tanystaging.in/api/payments/razorpay/callback?${new URLSearchParams(query)}`))).headers.get("location")

describe("connecting", () => {
  it("sends the owner to Razorpay and saves what comes back, encrypted", async () => {
    const url = await begin()
    expect(url.origin + url.pathname).toBe("https://auth.razorpay.com/authorize")
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ client_id: "client-1", response_type: "code", scope: "read_write", redirect_uri: "https://app.tanystaging.in/api/payments/razorpay/callback" })
    expect(await finish({ code: "c1", state: url.searchParams.get("state")! })).toBe("https://app.tanystaging.in/settings/payments?razorpay=connected")
    expect(calls[0].body).toMatchObject({ grant_type: "authorization_code", code: "c1", mode: "test", redirect_uri: "https://app.tanystaging.in/api/payments/razorpay/callback" })
    expect(JSON.stringify(h.rows)).not.toMatch(/access-2|refresh-2/)
    expect(await getBrandRazorpay(DEALER)).toEqual({ keyId: "rzp_test_oauth_2", keySecret: "app-secret", accessToken: "access-2", webhookSecret: null })
    expect((await getDealerPaymentGateway(DEALER))?.oauthAccountId).toBe("acc_1")
  })
  it("refuses a made-up state, another person, another business and staff", async () => {
    const state = (await begin()).searchParams.get("state")!
    const ok = h.ctx
    expect(await finish({ code: "c1", state: "nonsense" })).toContain("razorpay=expired")
    for (const wrong of [{ user: { id: "user-2" } }, { dealer: { id: "other" } }, { role: "staff" }]) {
      h.ctx = { ...ok, ...wrong }
      expect(await finish({ code: "c1", state })).toContain("razorpay=expired")
    }
    expect(calls).toEqual([])
    expect(h.rows).toEqual([])
  })
  it("saves nothing when the owner says no, or when the token is for live money on a test setup", async () => {
    const state = (await begin()).searchParams.get("state")!
    expect(await finish({ error: "access_denied", state })).toContain("razorpay=denied")
    expect(await finish({ error: "merchant _rejected", state })).toContain("razorpay=not_ready")
    publicToken = "rzp_live_oauth_2"
    expect(await finish({ code: "c1", state })).toContain("razorpay=failed")
    expect(h.rows).toEqual([])
  })
})

describe("connecting during onboarding", () => {
  it("holds the approval, encrypted, for that person only, and saves no gateway yet", async () => {
    h.ctx = { status: "no-dealer", user: { id: "user-1" } }
    const url = new URL((await start(new Request("https://app.tanystaging.in/api/payments/razorpay/start?for=onboarding"))).headers.get("location")!)
    const state = url.searchParams.get("state")!
    expect(await finish({ error: "access_denied", state })).toBe("https://app.tanystaging.in/onboarding/razorpay?result=denied")
    expect(await finish({ code: "c1", state })).toBe("https://app.tanystaging.in/onboarding/razorpay?result=connected")
    expect(h.rows).toEqual([])
    const [cookie] = [...h.jar.values()]
    expect(cookie).not.toMatch(/access-2|refresh-2/)
    expect((await heldRazorpay("user-1"))?.accessToken).toBe("access-2")
    expect(await heldRazorpay("user-2")).toBeNull()
  })
  it("refuses another person's approval", async () => {
    h.ctx = { status: "no-dealer", user: { id: "user-1" } }
    const state = new URL((await start(new Request("https://app.tanystaging.in/api/payments/razorpay/start?for=onboarding"))).headers.get("location")!).searchParams.get("state")!
    h.ctx = { status: "no-dealer", user: { id: "user-2" } }
    expect(await finish({ code: "c1", state })).toContain("result=expired")
    expect(h.jar.size).toBe(0)
  })
})

describe("taking payments", () => {
  beforeEach(() => saveRazorpayOAuth(DEALER, tokens(1)))

  it("makes orders with the access token and checks payments with the application's secret", async () => {
    await createFoodOrder({ amount: 10, receipt: "A", linkedAccountId: "acc_x", notes: {}, brand: await getBrandRazorpay(DEALER) })
    expect(calls[0]).toMatchObject({ path: "/v1/orders", auth: "Bearer access-1" })
    expect(calls[0].body).not.toHaveProperty("transfers")
    expect(await verifyPaymentFor(DEALER, { orderId: "order_1", paymentId: "pay_1", signature: sign("app-secret", "order_1|pay_1") })).toBe(true)
    expect(await verifyPaymentFor(DEALER, { orderId: "order_1", paymentId: "pay_1", signature: sign("access-1", "order_1|pay_1") })).toBe(false)
  })
  it("fails rather than using another account when the application is not set up", async () => {
    vi.stubEnv("RAZORPAY_OAUTH_CLIENT_SECRET", "")
    await expect(getBrandRazorpay(DEALER)).rejects.toThrow()
  })
})

describe("keeping access", () => {
  it("renews a month early and leaves newer connections alone", async () => {
    await saveRazorpayOAuth(DEALER, tokens(1, 60))
    expect(await renewRazorpayConnections()).toEqual({ renewed: 0, failed: 0 })
    await saveRazorpayOAuth(DEALER, tokens(1, 20))
    expect(await renewRazorpayConnections()).toEqual({ renewed: 1, failed: 0 })
    expect(calls[0].body).toMatchObject({ grant_type: "refresh_token", refresh_token: "refresh-1" })
    expect((await getBrandRazorpay(DEALER))?.accessToken).toBe("access-2")
  })
  it("keeps a working token when renewal fails, and asks to reconnect once it has run out", async () => {
    refuse = ["/token"]
    await saveRazorpayOAuth(DEALER, tokens(1, 2))
    expect((await getBrandRazorpay(DEALER))?.accessToken).toBe("access-1")
    expect(await renewRazorpayConnections()).toEqual({ renewed: 0, failed: 1 })
    expect(h.rows[0].status).toBe("connected")
    await saveRazorpayOAuth(DEALER, tokens(1, -1))
    await expect(getBrandRazorpay(DEALER)).rejects.toThrow()
    await renewRazorpayConnections()
    expect(h.rows[0].status).toBe("revoked")
  })
  it("tells Razorpay when the owner disconnects, and disconnects even if Razorpay refuses", async () => {
    refuse = ["/revoke"]
    await saveRazorpayOAuth(DEALER, tokens(1))
    await disconnectDealerPaymentGateway(DEALER)
    expect(calls[0]).toMatchObject({ path: "/revoke", body: { token: "access-1", token_type_hint: "access_token" } })
    expect(h.rows).toEqual([])
  })
})

describe("the application's webhook", () => {
  beforeEach(() => saveRazorpayOAuth(DEALER, tokens(1)))
  const send = (event: object, secret = "app-hook") => {
    const body = JSON.stringify(event)
    return webhook(new Request("https://app.test/hook", { method: "POST", body, headers: { "x-razorpay-signature": sign(secret, body) } }))
  }
  const paid = (id = "pay_1") => ({ event: "payment.captured", account_id: "acc_1", payload: { payment: { entity: { id, order_id: "order_1" } } } })

  it("applies a payment to the business its order belongs to", async () => {
    h.orderDealer = DEALER
    expect((await send(paid())).status).toBe(200)
    expect(h.applyOrderPayment).toHaveBeenCalledWith("order_1", "pay_1", expect.any(Date), DEALER)
  })
  it("ignores other sales and refuses a wrong secret", async () => {
    expect((await send(paid())).status).toBe(200)
    h.orderDealer = DEALER
    expect((await send(paid(), "wrong")).status).toBe(400)
    expect(h.applyOrderPayment).not.toHaveBeenCalled()
  })
  it("switches off a business that removed Tany, but not one that has connected again", async () => {
    const revoked = { event: "account.app.authorization_revoked", account_id: "acc_1", contains: [] }
    await send(revoked)
    expect(h.rows[0].status).toBe("connected")
    refuse = ["/v1/payments"]
    await send({ ...revoked, account_id: "acc_other" })
    expect(h.rows[0].status).toBe("connected")
    await send(revoked)
    expect(h.rows[0].status).toBe("revoked")
  })
})
