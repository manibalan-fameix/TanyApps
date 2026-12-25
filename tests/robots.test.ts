// robots.txt is answered by the proxy from fixed text. Staging and other copies must never invite indexing, and
// production must keep shoppers' private pages and the dashboard out of search.
import { describe, expect, it } from "vitest"

import { robotsResponse, robotsTxt } from "../lib/tenant/robots"

describe("robotsTxt", () => {
  it("excludes everything outside production", () => {
    for (const kind of ["subdomain", "custom", "admin", "marketing"] as const) expect(robotsTxt(kind, "tanystaging.in")).toBe("User-agent: *\nDisallow: /\n")
  })
  it("excludes the dashboard host in production", () => expect(robotsTxt("admin", "tany.in")).toBe("User-agent: *\nDisallow: /\n"))
  it("allows storefronts but not private shopper pages", () => {
    for (const kind of ["subdomain", "custom"] as const) {
      const text = robotsTxt(kind, "tany.in")
      expect(text).toContain("Allow: /\n")
      for (const p of ["/api/", "/cart", "/checkout", "/account", "/profile", "/track-order"]) expect(text).toContain(`Disallow: ${p}\n`)
    }
  })
  it("is plain text and cacheable", () => {
    const r = robotsResponse("subdomain", "tany.in")
    expect(r.status).toBe(200)
    expect(r.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(r.headers.get("cache-control")).toBe("public, max-age=3600")
  })
})
