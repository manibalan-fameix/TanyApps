// "Verify with WhatsApp" against a DISPOSABLE migrated database (docs/staging/neon-test-database.md): a code is started, the
// customer's message arrives at the right number, and the page collects a sign-in proof for that one shop, once.
import { randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()

describe.skipIf(!url)("Verify with WhatsApp (live database)", () => {
  let verify: typeof import("../lib/auth/whatsapp-verify")
  let provider: typeof import("../lib/core/login/otp-provider")
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  let shop = ""
  let other = ""
  const tag = randomBytes(4).toString("hex")
  const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }

  beforeAll(async () => {
    process.env.DATABASE_URL = url
    process.env.AUTH_SECRET = randomBytes(32).toString("base64")
    process.env.ENCRYPTION_KEY = randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY = randomBytes(32).toString("base64")
    verify = await import("../lib/auth/whatsapp-verify")
    provider = await import("../lib/core/login/otp-provider")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    const [a] = await unscopedDb.insert(s.dealers).values({ slug: `wv-a-${tag}`, displayName: "A", industry: "restaurants", theme }).returning()
    const [b] = await unscopedDb.insert(s.dealers).values({ slug: `wv-b-${tag}`, displayName: "B", industry: "restaurants", theme }).returning()
    shop = a.id
    other = b.id
  })
  afterAll(async () => {
    if (shop) await unscopedDb.delete(s.dealers).where(eq(s.dealers.id, shop))
    if (other) await unscopedDb.delete(s.dealers).where(eq(s.dealers.id, other))
    await pool?.end?.()
  })

  it("signs the sender in at the shop, once", async () => {
    const started = await verify.startVerification(shop, "shop")
    expect(await verify.collectVerification(started.challenge, shop)).toEqual({ state: "pending" })
    // Sent to another shop's number, or to Tany's: not this code's number.
    expect((await verify.messageArrived({ from: "+919876543210", text: verify.messageFor("A", started.code), dealerId: other })).matched).toBe(false)
    expect((await verify.messageArrived({ from: "+919876543210", text: verify.messageFor("A", started.code), dealerId: null })).matched).toBe(false)
    const arrived = await verify.messageArrived({ from: "919876543210", text: verify.messageFor("A", started.code), dealerId: shop })
    expect(arrived).toMatchObject({ matched: true, ok: true, dealerId: shop })
    // The number is sealed, not stored in the clear.
    const [row] = await unscopedDb.select().from(s.phoneVerifications).where(eq(s.phoneVerifications.dealerId, shop))
    expect(row.phoneEnc).not.toContain("9876543210")
    // Another shop's page cannot collect it.
    expect(await verify.collectVerification(started.challenge, other)).toEqual({ state: "expired" })
    const collected = await verify.collectVerification(started.challenge, shop)
    expect(collected.state).toBe("verified")
    const proof = collected.state === "verified" ? collected.proof : ""
    expect(await provider.otpServer("whatsapp").verify(proof, shop)).toBe("+919876543210")
    expect(await provider.otpServer("whatsapp").verify(proof, other)).toBeNull()
    // Used once.
    expect(await verify.collectVerification(started.challenge, shop)).toEqual({ state: "expired" })
    expect((await verify.messageArrived({ from: "+919876543210", text: started.code, dealerId: shop })).matched).toBe(false)
  })

  it("takes codes sent to Tany's number only for shops that use it, and Indian numbers only", async () => {
    const started = await verify.startVerification(other, "tany")
    expect(await verify.messageArrived({ from: "+447700900123", text: started.code, dealerId: null })).toMatchObject({ matched: true, ok: false })
    expect((await verify.messageArrived({ from: "+919123456789", text: `hello ${verify.showCode(started.code)}`, dealerId: null })).matched).toBe(true)
    const collected = await verify.collectVerification(started.challenge, other)
    expect(collected.state).toBe("verified")
  })

  it("expires after five minutes", async () => {
    const then = new Date(Date.now() - 6 * 60_000)
    const started = await verify.startVerification(shop, "shop", then)
    expect((await verify.messageArrived({ from: "+919876543210", text: started.code, dealerId: shop })).matched).toBe(false)
  })
})
