import { expect, test } from "@playwright/test"

// Opt in against a settled synthetic cohort. Never accepts production hosts.
const origin = process.env.SEO_E2E_ORIGIN
const expected = Number(process.env.SEO_E2E_ITEM_COUNT ?? 68)
test.skip(!origin, "Requires an explicitly selected synthetic SEO tenant")

test("all eligible items are visible without JavaScript and match the canonical sitemap", async ({ browser }) => {
  const host = new URL(origin!).hostname
  expect(host.endsWith(".localhost") || host.endsWith(".tanystaging.in")).toBe(true)
  const context = await browser.newContext({ javaScriptEnabled: false })
  try {
    const page = await context.newPage()
    const linked = new Set<string>()
    const visited = new Set<string>()
    let path: string | null = "/menu"
    while (path) {
      expect(visited.has(path), "pagination must make progress").toBe(false)
      visited.add(path)
      const response = await page.goto(origin + path)
      expect(response?.status()).toBe(200)
      await expect(page.getByRole("heading", { name: "Products", exact: true })).toBeVisible()
      for (const link of await page.locator('a[href^="/dish/"]').all()) {
        await expect(link).toBeVisible()
        linked.add((await link.getAttribute("href"))!)
      }
      const next = page.getByRole("link", { name: "Next products" })
      path = await next.count() ? await next.getAttribute("href") : null
    }
    const locations = (xml: string) => [...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map(match => match[1])
    const index = await context.request.get(origin + "/sitemap.xml")
    expect(index.status()).toBe(200)
    const canonical = new Set<string>()
    for (const shard of locations(await index.text())) {
      expect(new URL(shard).origin).toBe(origin)
      const response = await context.request.get(shard)
      expect(response.status()).toBe(200)
      for (const url of locations(await response.text())) {
        expect(new URL(url).origin).toBe(origin)
        if (new URL(url).pathname.startsWith("/dish/")) canonical.add(new URL(url).pathname)
      }
    }
    expect(linked.size).toBe(expected)
    expect([...linked].sort()).toEqual([...canonical].sort())
    await page.goto(origin + [...linked][0])
    const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)
    expect(data.url).toBe(await page.locator('link[rel="canonical"]').getAttribute("href"))
    await expect(page.getByRole("heading", { name: data.name, exact: true })).toBeVisible()
    expect((await context.request.get(data.image)).status()).toBe(200)
    expect(await (await context.request.get(origin + "/robots.txt")).text()).toContain("Disallow: /")
  } finally {
    await context.close()
  }
})
