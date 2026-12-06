import { NextResponse, type NextRequest } from "next/server"

import { customDomainOrigin, getRootDomain } from "./lib/env"
import { looksLikeShortCode } from "./lib/slug"
import { TENANT_HEADER, type HostTarget, classifyHost, devLanSlug, isLocalNetworkIp, normalizeHost } from "./lib/tenant/host"
import { classifySource, deviceOf, isBot } from "./lib/analytics/events"
import { recordEvent } from "./lib/analytics/track"
import { robotsResponse } from "./lib/tenant/robots"
import { resolveCustomDomain, resolvePrimaryHost, resolveShortLink } from "./lib/tenant/lookup"

const notFound = () => new NextResponse("Not found", { status: 404 })

/**
 * Tenant resolution (Next 16 "proxy", formerly middleware).
 *   <slug>.<root>      -> /sites/<slug>/...   (app/(tenant)/sites/[dealer])
 *   verified custom    -> /sites/<slug>/...  (and <slug>.<root> pages redirect to it once the owner makes it the main address)
 *   app.<root>         -> admin routes as-is
 *   <root>, www.<root> -> marketing page only
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  // /sites/* exists only as a rewrite target. A direct hit would bypass host resolution.
  if (pathname === "/sites" || pathname.startsWith("/sites/")) return notFound()

  const root = getRootDomain()
  if (!root) return NextResponse.next() // unconfigured (e.g. first run): no tenant routing

  const headers = new Headers(request.headers)
  headers.delete(TENANT_HEADER) // never trust a client-supplied tenant

  // Dev only: a phone on the same Wi-Fi reaches the dev server by the Mac's LAN IP, which would otherwise look like a custom domain.
  // It gets the same view as http://localhost:3000.
  if (process.env.NODE_ENV === "development" && isLocalNetworkIp(request.headers.get("host"))) {
    return NextResponse.next({ request: { headers } })
  }

  const lanSlug = process.env.NODE_ENV === "development" ? devLanSlug(request.headers.get("host")) : null
  const target: HostTarget = lanSlug ? { kind: "subdomain", slug: lanSlug } : classifyHost(request.headers.get("host"), root)

  // Fixed text per environment and host kind: no rendering, no database.
  if (pathname === "/robots.txt" && target.kind !== "invalid") return robotsResponse(target.kind, normalizeHost(root))

  switch (target.kind) {
    case "invalid":
      return notFound()

    case "marketing":
      if (["/", "/about", "/pricing", "/contact", "/privacy", "/terms", "/refund-policy", "/delivery-policy", "/data-deletion"].includes(pathname)) return NextResponse.next()
      // Dev only: also serve admin on the bare root (http://localhost:3000/login), because
      // Google OAuth reliably accepts http://localhost redirect URIs but not app.localhost.
      if (process.env.NODE_ENV === "development") return NextResponse.next({ request: { headers } })
      return notFound()

    case "admin":
      if (pathname === "/") return NextResponse.redirect(new URL("/dashboard", request.url))
      return NextResponse.next({ request: { headers } })

    case "subdomain":
    case "custom": {
      const slug = target.kind === "subdomain" ? target.slug : await resolveCustomDomain(target.hostname)
      if (!slug) return notFound()

      // Pages only: API calls from tabs already open on the default address keep working. Temporary (307), never permanent,
      // because browsers must come back if the domain stops working or the plan ends.
      if (target.kind === "subdomain" && !lanSlug && (request.method === "GET" || request.method === "HEAD") && !pathname.startsWith("/api/")) {
        const primary = await resolvePrimaryHost(slug)
        if (primary) return NextResponse.redirect(`${customDomainOrigin(primary)}${pathname}${request.nextUrl.search}`, 307)
      }
      headers.set(TENANT_HEADER, slug)

      // Public tenant endpoints (leads, views) resolve the dealer from the header.
      if (pathname.startsWith("/api/t/")) return NextResponse.next({ request: { headers } })
      if (pathname.startsWith("/api/")) return notFound()

      const url = request.nextUrl.clone()

      // Short share link: /k7x2m -> 301 to the canonical car URL (query string, e.g. UTM, is kept).
      const segment = pathname.slice(1)
      if (looksLikeShortCode(segment)) {
        const link = await resolveShortLink(slug, segment)
        if (link) {
          const ua = request.headers.get("user-agent")
          // A tap on a shared link. Link-preview fetchers (WhatsApp, Facebook) are skipped inside isBot.
          if (!isBot(ua)) {
            await recordEvent({
              event: "share_click",
              dealerId: link.dealerId,
              carSlug: link.carSlug,
              source: classifySource(url.searchParams.get("utm_source"), request.headers.get("referer")),
              device: deviceOf(ua),
              country: request.headers.get("cf-ipcountry") ?? "",
            })
          }
          url.pathname = `/${link.carSlug}`
          return NextResponse.redirect(url, 301)
        }
      }

      url.pathname = `/sites/${slug}${pathname === "/" ? "" : pathname}`
      return NextResponse.rewrite(url, { request: { headers } })
    }
  }
}

export const config = {
  // Skip Next internals and static files (anything with an extension).
  // /api/upload does its own dealer check and takes request bodies larger than the proxy passes on.
  // /robots.txt is listed separately because it has an extension; the proxy answers it directly.
  matcher: ["/robots.txt", "/((?!_next/|api/upload/|.*\\.[a-zA-Z0-9]+$).*)"],
}
