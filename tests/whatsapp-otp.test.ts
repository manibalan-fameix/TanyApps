import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

const isOtpBlocked = vi.hoisted(() => vi.fn(async () => false))
vi.mock("@/lib/auth/otp-access", () => ({ isOtpBlocked }))

import { demoPhones } from "@/lib/auth/demo-otp"
import { checkOtp, indianMobile, provenPhone, sendCustomerOtp, sendOtp } from "@/lib/auth/whatsapp-otp"
import { otpServer } from "@/lib/core/login/otp-provider"
import { resetMemoryLimiter } from "@/lib/core/rate-limit"
import { deliverSignInCode, signInCodeSender, signInCodeWorkspace } from "@/lib/whatsapp/workspace"

const PHONE = "9876543210"
let code = ""
const deliver = vi.fn(async (_s: unknown, _p: string, c: string): Promise<string | null> => {
  code = c
  return null
})
const wrong = () => (code === "000000" ? "111111" : "000000")

async function send(purpose: "login" | "number" | "pair" = "login", phone = PHONE, ip = "1.1.1.1") {
  const sent = await sendOtp(phone, purpose, ip, deliver)
  if (!sent.ok) throw new Error(sent.error)
  return sent.challenge
}

beforeEach(() => {
  resetMemoryLimiter()
  deliver.mockClear()
  isOtpBlocked.mockReset().mockResolvedValue(false)
  vi.stubEnv("AUTH_SECRET", "test-secret-for-whatsapp-codes")
  vi.stubEnv("TANY_MESSAGING_API_URL", "https://messaging.example")
  vi.stubEnv("MESSAGING_SERVICE_SECRET", "s".repeat(40))
  vi.stubEnv("WHATSAPP_OTP_BUSINESS_ID", "tany-team")
  vi.spyOn(console, "error").mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe("WhatsApp codes for vendors", () => {
  it("sends a six-digit code to an Indian mobile and turns the right code into a proof", async () => {
    const challenge = await send()
    expect(deliver).toHaveBeenCalledWith(expect.objectContaining({ businessId: "tany-team", origin: "https://messaging.example" }), "+919876543210", expect.stringMatching(/^\d{6}$/))
    const checked = await checkOtp(challenge, code)
    expect(checked.ok && (await provenPhone(checked.proof, "login"))).toBe("+919876543210")
  })

  it("never puts the code in what the browser holds", async () => {
    const challenge = await send()
    const claims = JSON.parse(Buffer.from(challenge.split(".")[1], "base64url").toString())
    expect(Object.keys(claims).sort()).toEqual(["aud", "exp", "hash", "id", "phone", "purpose"])
    expect(claims.hash).not.toContain(code)
  })

  it("keeps a proof to the purpose it was made for, and a challenge is not a proof", async () => {
    const challenge = await send("pair")
    const checked = await checkOtp(challenge, code)
    if (!checked.ok) throw new Error(checked.error)
    expect(await provenPhone(checked.proof, "login")).toBeNull()
    expect(await provenPhone(checked.proof, "pair")).toBe("+919876543210")
    expect(await provenPhone(challenge, "pair")).toBeNull()
  })

  it("stops after five wrong tries, even with the right code", async () => {
    const challenge = await send()
    for (let i = 0; i < 5; i++) expect(await checkOtp(challenge, wrong())).toMatchObject({ ok: false, error: expect.stringMatching(/not right/) })
    expect(await checkOtp(challenge, code)).toMatchObject({ ok: false, error: expect.stringMatching(/Too many/) })
  })

  it("accepts a code once", async () => {
    const challenge = await send()
    expect((await checkOtp(challenge, code)).ok).toBe(true)
    expect(await checkOtp(challenge, code)).toMatchObject({ ok: false, error: expect.stringMatching(/already used/) })
  })

  it("refuses an expired, altered or foreign challenge", async () => {
    const challenge = await send()
    expect((await checkOtp(`${challenge.slice(0, -4)}AAAA`, code)).ok).toBe(false)
    vi.stubEnv("AUTH_SECRET", "another-secret")
    expect((await checkOtp(challenge, code)).ok).toBe(false)
    vi.stubEnv("AUTH_SECRET", "test-secret-for-whatsapp-codes")
    vi.useFakeTimers({ now: Date.now() + 6 * 60_000, toFake: ["Date"] })
    expect(await checkOtp(challenge, code)).toMatchObject({ ok: false, error: expect.stringMatching(/expired/) })
  })

  it("limits how often a number and a connection can ask", async () => {
    await send()
    expect((await sendOtp(PHONE, "login", "2.2.2.2", deliver)).ok).toBe(false)
    expect(deliver).toHaveBeenCalledTimes(1)
    for (let i = 1; i < 30; i++) await send("login", `98765${String(i).padStart(5, "0")}`)
    expect(await sendOtp("9123456789", "login", "1.1.1.1", deliver)).toMatchObject({ ok: false, error: expect.stringMatching(/Too many/) })
  })

  it("sends nothing abroad and says so when Meta refuses", async () => {
    expect(indianMobile("+14155550123")).toBeNull()
    expect((await sendOtp("+14155550123", "login", "1.1.1.1", deliver)).ok).toBe(false)
    expect(deliver).not.toHaveBeenCalled()
    expect(await sendOtp(PHONE, "login", "1.1.1.1", async () => "502 SEND_FAILED")).toMatchObject({ ok: false, error: expect.stringMatching(/could not send/) })
  })

  it("fails, with no other channel, when WhatsApp is not set up; only a development server logs the code", async () => {
    vi.stubEnv("WHATSAPP_OTP_BUSINESS_ID", "")
    expect(signInCodeWorkspace()).toBeNull()
    vi.stubEnv("NODE_ENV", "production")
    expect(await sendOtp(PHONE, "login", "1.1.1.1", deliver)).toMatchObject({ ok: false, error: expect.stringMatching(/not set up/) })
    vi.stubEnv("NODE_ENV", "development")
    const log = vi.spyOn(console, "info").mockImplementation(() => {})
    expect(await sendOtp(PHONE, "login", "1.1.1.1", deliver)).toMatchObject({ ok: true, local: true })
    expect(log).toHaveBeenCalledWith(expect.stringMatching(/\d{6}$/))
    expect(deliver).not.toHaveBeenCalled()
  })

  it("stops a number the Tany team blocked, before sending and after", async () => {
    const challenge = await send()
    isOtpBlocked.mockResolvedValue(true)
    expect(await checkOtp(challenge, code)).toMatchObject({ ok: false, error: expect.stringMatching(/turned off/) })
    expect(await sendOtp("9123456780", "login", "1.1.1.1", deliver)).toMatchObject({ ok: false, error: expect.stringMatching(/turned off/) })
    expect(deliver).toHaveBeenCalledTimes(1)
  })

  it("hands the code to the messaging service with a credential for that business only, and reads its answer", async () => {
    const fetcher = vi.fn(async () => Response.json({ version: 1, data: { sent: true } }))
    vi.stubGlobal("fetch", fetcher)
    const workspace = signInCodeWorkspace()!
    expect(await deliverSignInCode(workspace, "+919876543210", "012345")).toBeNull()
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://messaging.example/api/integration/v1/businesses/tany-team/sign-in-code")
    expect(JSON.parse(init.body as string)).toEqual({ phone: "+919876543210", code: "012345" })
    const claims = (init.headers as Record<string, string>).Authorization.replace("Bearer ", "").split(".")[0]
    expect(JSON.parse(Buffer.from(claims, "base64url").toString()).scope).toEqual({ kind: "business", businessId: "tany-team" })

    fetcher.mockResolvedValueOnce(Response.json({ error: "NO_AUTH_TEMPLATE" }, { status: 409 }))
    expect(await deliverSignInCode(workspace, "+919876543210", "012345")).toBe("409 NO_AUTH_TEMPLATE")
    fetcher.mockRejectedValueOnce(new Error("network"))
    expect(await deliverSignInCode(workspace, "+919876543210", "012345")).toBe("no_answer")
  })

  it("asks the messaging service about its sender without sending, and says which kind of problem there is", async () => {
    const data = {
      ready: true, problem: null, sender: "tany-team", template: { name: "tany_login_code", language: "en" },
      number: { name: "Tany", phone: "+91 98765 43210", status: "approved", quality: "high" }, last7Days: { sent: 1, delivered: 2, read: 3, failed: 0 },
    }
    const fetcher = vi.fn(async () => Response.json({ version: 1, data: { ...data, extra: "dropped" } }))
    vi.stubGlobal("fetch", fetcher)
    const workspace = signInCodeWorkspace()!
    expect(await signInCodeSender(workspace)).toEqual({ ok: true, data })
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit]
    expect(init.method).toBeUndefined()
    expect(init.body).toBeUndefined()

    const answers: [Response, string][] = [
      [new Response(null, { status: 405 }), "outdated"],
      [new Response(null, { status: 404 }), "outdated"],
      [Response.json({ error: "x" }, { status: 401 }), "refused"],
      [Response.json({ error: "x" }, { status: 503 }), "no_answer"],
      [Response.json({ version: 1, data: { ready: "yes" } }), "no_answer"],
    ]
    for (const [response, reason] of answers) {
      fetcher.mockResolvedValueOnce(response as never)
      expect(await signInCodeSender(workspace)).toEqual({ ok: false, reason })
    }
    fetcher.mockRejectedValueOnce(new Error("network"))
    expect(await signInCodeSender(workspace)).toEqual({ ok: false, reason: "no_answer" })
  })

  it("gives a demo number its fixed code on a development server, without sending a message", async () => {
    vi.stubEnv("WHATSAPP_OTP_TEST_NUMBERS", "9876543210:123456")
    vi.stubEnv("NODE_ENV", "development")
    const challenge = await send()
    expect(deliver).not.toHaveBeenCalled()
    expect((await checkOtp(challenge, "000000")).ok).toBe(false)
    expect((await checkOtp(challenge, "123456")).ok).toBe(true)
    await send("login", "9123456780", "2.2.2.2")
    expect(deliver).toHaveBeenCalledTimes(1)
  })

  it("ignores demo numbers on a deployed site", async () => {
    vi.stubEnv("WHATSAPP_OTP_TEST_NUMBERS", "9876543210:123456")
    vi.stubEnv("NODE_ENV", "production")
    await send()
    expect(deliver).toHaveBeenCalledTimes(1)
    expect(demoPhones()).toEqual([])
    expect(await otpServer("demo").verify("+919876543210:123456")).toBeNull()
  })

  it("lets a demo number through customer sign-in on a development server, with the right code only", async () => {
    vi.stubEnv("WHATSAPP_OTP_TEST_NUMBERS", "9876543210:123456")
    vi.stubEnv("NODE_ENV", "development")
    expect(await otpServer("demo").verify("+919876543210:123456")).toBe("+919876543210")
    for (const proof of ["+919876543210:000000", "+919123456780:123456", "+919876543210:", "+919876543210", "undefined:undefined"]) expect(await otpServer("demo").verify(proof)).toBeNull()
  })
})

describe("WhatsApp codes for a shop's customers (sent from the shop's own number)", () => {
  const SHOP = "11111111-1111-4111-8111-111111111111"
  const OTHER = "22222222-2222-4222-8222-222222222222"
  let customerCode = ""
  const shopDeliver = vi.fn(async (_phone: string, c: string) => {
    customerCode = c
    return "sent" as const
  })

  it("signs in at that shop only", async () => {
    const sent = await sendCustomerOtp(PHONE, SHOP, "2.2.2.2", shopDeliver)
    expect(sent.ok).toBe(true)
    expect(shopDeliver).toHaveBeenCalledWith("+919876543210", expect.stringMatching(/^\d{6}$/))
    const checked = await checkOtp(sent.ok ? sent.challenge : "", customerCode)
    expect(checked.ok).toBe(true)
    const proof = checked.ok ? checked.proof : ""
    expect(await otpServer("whatsapp").verify(proof, SHOP)).toBe("+919876543210")
    expect(await otpServer("whatsapp").verify(proof, OTHER)).toBeNull()
    expect(await otpServer("whatsapp").verify(proof)).toBeNull()
    // Not a vendor sign-in either.
    expect(await provenPhone(proof, "login")).toBeNull()
  })

  it("a vendor's proof is no customer proof", async () => {
    const checked = await checkOtp(await send(), code)
    expect(await otpServer("whatsapp").verify(checked.ok ? checked.proof : "", SHOP)).toBeNull()
  })

  it("tells the page to offer SMS when the shop cannot send", async () => {
    const off = await sendCustomerOtp(PHONE, SHOP, "2.2.2.2", async () => "off")
    expect(off).toMatchObject({ ok: false, off: true })
    resetMemoryLimiter()
    const failed = await sendCustomerOtp(PHONE, SHOP, "2.2.2.2", async () => "failed")
    expect(failed).toMatchObject({ ok: false, off: true })
  })

  it("rejects a wrong code and numbers outside India", async () => {
    const sent = await sendCustomerOtp(PHONE, SHOP, "2.2.2.2", shopDeliver)
    const wrongCode = customerCode === "000000" ? "111111" : "000000"
    expect((await checkOtp(sent.ok ? sent.challenge : "", wrongCode)).ok).toBe(false)
    expect((await sendCustomerOtp("+441234567890", SHOP, "2.2.2.2", shopDeliver)).ok).toBe(false)
  })
})
