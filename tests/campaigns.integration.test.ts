// Live test: campaigns against a real database. A campaign link only ever counts for, and credits, its own business.
// Runs only when TEST_DATABASE_URL points at a DISPOSABLE, migrated database (see docs/staging/neon-test-database.md).
import { randomBytes } from "node:crypto"
import { eq } from "drizzle-orm"
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest"

import { testDatabaseUrl } from "./support/disposable-db"

const url = testDatabaseUrl()

// The route only needs the caller's address from here; the rest of the module loads the sign-in library.
vi.mock("../lib/core/guards", async () => await import("../lib/core/client-ip"))
const PHONE_UA = "Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36"

describe.skipIf(!url)("campaigns (live database)", () => {
  let unscopedDb: typeof import("../lib/db/client").unscopedDb
  let pool: typeof import("../lib/db/client").pool
  let s: typeof import("../lib/db/schema")
  let credit: typeof import("../lib/share/credit")
  let route: typeof import("../app/api/t/campaign/route")
  const tag = randomBytes(3).toString("hex")
  const shops: { id: string; slug: string; campaignId: string; code: string }[] = []

  beforeAll(async () => {
    vi.stubEnv("DATABASE_URL", url!)
    process.env.ENCRYPTION_KEY ??= randomBytes(32).toString("base64")
    process.env.BLIND_INDEX_KEY ??= randomBytes(32).toString("base64")
    ;({ unscopedDb, pool } = await import("../lib/db/client"))
    s = await import("../lib/db/schema")
    credit = await import("../lib/share/credit")
    route = await import("../app/api/t/campaign/route")
    const theme = { primary: "#1d4ed8", primaryForeground: "#ffffff", accent: "#f59e0b", radius: "md" as const }
    for (const n of ["a", "b"]) {
      const [d] = await unscopedDb.insert(s.dealers).values({ slug: `cm-${n}-${tag}`, displayName: n, industry: "restaurants", theme }).returning()
      // The same code in both shops: a code means nothing outside its own business.
      const [c] = await unscopedDb.insert(s.campaigns).values({ dealerId: d.id, code: "abc234", name: n, content: {} }).returning()
      shops.push({ id: d.id, slug: d.slug, campaignId: c.id, code: c.code })
    }
  })
  afterAll(async () => {
    for (const shop of shops) await unscopedDb.delete(s.dealers).where(eq(s.dealers.id, shop.id))
    await pool.end()
    vi.unstubAllEnvs()
  })

  const visit = (slug: string, body: unknown, ua = PHONE_UA) =>
    route.POST(new Request("http://x/api/t/campaign", { method: "POST", headers: { "x-tenant-slug": slug, "user-agent": ua, "content-type": "application/json" }, body: JSON.stringify(body) }))
  const counts = async (campaignId: string) =>
    Object.fromEntries((await unscopedDb.select().from(s.campaignVisits).where(eq(s.campaignVisits.campaignId, campaignId))).map((r) => [r.source, r.visits]))

  it("counts visits per channel for the business on this address only, and ignores link-preview robots", async () => {
    const [a, b] = shops
    await visit(a.slug, { code: a.code, utmSource: "whatsapp" })
    await visit(a.slug, { code: a.code, utmSource: "whatsapp" })
    await visit(a.slug, { code: a.code, utmSource: "instagram" })
    await visit(a.slug, { code: a.code, utmSource: "whatsapp" }, "WhatsApp/2.23")
    await visit(a.slug, { code: "zzz999" })
    expect(await counts(a.campaignId)).toEqual({ whatsapp: 2, instagram: 1 })
    expect(await counts(b.campaignId)).toEqual({})
  })

  const credited = async (orderCode: string) =>
    (await unscopedDb.select().from(s.campaignOrders).where(eq(s.campaignOrders.orderCode, orderCode))).map((r) => ({ campaignId: r.campaignId, source: r.source }))

  it("credits an order to this business's own campaign, and to nothing for an unknown code", async () => {
    const [a, b] = shops
    await credit.creditCampaign(b.id, `B1${tag}`, { code: "abc234", source: "facebook" })
    await credit.creditCampaign(a.id, `A1${tag}`, { code: "abc234", source: "made-up" })
    await credit.creditCampaign(a.id, `A2${tag}`, { code: "zzz999", source: "whatsapp" })
    await credit.creditCampaign(a.id, `A3${tag}`, undefined)
    expect(await credited(`B1${tag}`)).toEqual([{ campaignId: b.campaignId, source: "facebook" }])
    expect(await credited(`A1${tag}`)).toEqual([{ campaignId: a.campaignId, source: "other" }])
    expect(await credited(`A2${tag}`)).toEqual([])
    expect(await credited(`A3${tag}`)).toEqual([])
  })

  it("keeps an order when its campaign is deleted, and removes its credit and visit counts", async () => {
    const [a] = shops
    const orderCode = `CM${tag}`
    await unscopedDb.insert(s.orders).values({ dealerId: a.id, code: orderCode, customerName: "Guest", customerPhone: "x", fulfilment: "pickup", lines: [], subtotal: 100, total: 100 })
    await credit.creditCampaign(a.id, orderCode, { code: "abc234", source: "whatsapp" })
    await unscopedDb.delete(s.campaigns).where(eq(s.campaigns.id, a.campaignId))
    expect(await unscopedDb.select().from(s.orders).where(eq(s.orders.code, orderCode))).toHaveLength(1)
    expect(await credited(orderCode)).toEqual([])
    expect(await counts(a.campaignId)).toEqual({})
  })
})
