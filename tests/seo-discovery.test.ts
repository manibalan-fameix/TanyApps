import { afterEach, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({
  dealer: vi.fn(), origin: vi.fn(), count: vi.fn(), ids: vi.fn(),
}))
vi.mock("../lib/tenant/dealer", () => ({ getPublicDealer: mocks.dealer }))
vi.mock("../lib/tenant/domains", () => ({ siteUrl: mocks.origin }))
vi.mock("../lib/db/scoped", () => ({ scopedDb: () => ({ publicItemCount: mocks.count, publicItemIds: mocks.ids }) }))
import { discovery } from "../lib/seo/discovery"

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks() })
function setup() {
  vi.stubEnv("SEO_RETAIL_PILOT_ID", "pilot")
  vi.stubEnv("SEO_RETAIL_PILOT_ENABLED", "1")
  vi.stubEnv("ROOT_DOMAIN", "tanystaging.in")
  mocks.dealer.mockResolvedValue({id:"pilot",industry:"retail",slug:"shop",seoEnrolled:true,suspended:false})
  mocks.origin.mockResolvedValue("https://shop.example.test")
  mocks.count.mockResolvedValue(1)
  mocks.ids.mockResolvedValue([{id:"item"}])
}
it("uses the chosen domain and never caches discovery responses", async () => {
  setup()
  const response = await discovery("shop","index")
  expect(response.headers.get("Cache-Control")).toBe("private, no-store")
  expect(await response.text()).toContain("https://shop.example.test/sitemaps/")
})
it("denies suspended and foreign tenants before reading inventory", async () => {
  setup()
  for(const change of [{suspended:true},{id:"other"}]) {
    mocks.dealer.mockResolvedValue({id:"pilot",industry:"retail",seoEnrolled:true,suspended:false,...change})
    expect((await discovery("shop","index")).status).toBe(404)
  }
  expect(mocks.ids).not.toHaveBeenCalled()
})
it("uses bounded keyset reads and rejects invalid ranges", async () => {
  setup()
  const first = "00000000-0000-0000-0000-000000000000"
  const last = "ffffffff-ffff-ffff-ffff-ffffffffffff"
  await discovery("shop","index")
  expect(mocks.ids).toHaveBeenCalledWith(5000, first)
  expect((await discovery("shop","shard","13")).status).toBe(404)
  const response = await discovery("shop","shard",first+"_"+last)
  expect(await response.text()).toContain("/dish/item")
  expect(mocks.ids).toHaveBeenCalledWith(5000, first, last)
})
it("blocks staging robots while allowing synthetic sitemap inspection", async () => {
  setup()
  expect(await (await discovery("shop","robots")).text()).toBe("User-agent: *\nDisallow: /\n")
})
