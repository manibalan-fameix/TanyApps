import type { HostTarget } from "./host"

/**
 * robots.txt, answered by the proxy before any page renders and without a database lookup: the rules depend only on the
 * environment and the kind of host. It guides well-behaved crawlers only; it is not access control (admin pages still need
 * a session). Only production (ROOT_DOMAIN tany.in) may be indexed; staging and other copies exclude everything.
 */
const DISALLOW_ALL = "User-agent: *\nDisallow: /\n"
// Shoppers' own pages (cart, checkout, orders, profile) are private: not worth crawling and never cached for search.
const PRIVATE = ["/api/", "/account", "/addresses", "/cart", "/checkout", "/favourites", "/my", "/o/", "/profile", "/settings", "/track-order"]
const STOREFRONT = `User-agent: *\nAllow: /\n${PRIVATE.map((p) => `Disallow: ${p}\n`).join("")}`

export function robotsTxt(kind: HostTarget["kind"], rootDomain: string): string {
  if (rootDomain !== "tany.in") return DISALLOW_ALL
  return kind === "subdomain" || kind === "custom" || kind === "marketing" ? STOREFRONT : DISALLOW_ALL
}

export function robotsResponse(kind: HostTarget["kind"], rootDomain: string): Response {
  return new Response(robotsTxt(kind, rootDomain), {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" },
  })
}
