import { z } from "zod"
import { getPublicDealer } from "../tenant/dealer"
import { siteUrl } from "../tenant/domains"
import { scopedDb } from "../db/scoped"
import { robotsResponse, robotsTxt } from "../tenant/robots"
import { canIndex, pilotEnabled, shardSize, xml } from "./policy"

const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9"
const first = "00000000-0000-0000-0000-000000000000"
const last = "ffffffff-ffff-ffff-ffff-ffffffffffff"
const cursor = z.string().regex(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
const response = (body: string, type: string, status = 200) => new Response(body, {
  status, headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" },
})

function document(element: string, entries: string[]) {
  return response(
    `<?xml version="1.0" encoding="UTF-8"?><${element} xmlns="${namespace}">${entries.join("")}</${element}>`,
    "application/xml",
  )
}

export async function discovery(slug: string, kind: "robots" | "index" | "shard", range = "") {
  const dealer = await getPublicDealer(slug)
  const root = process.env.ROOT_DOMAIN ?? ""
  // Shops outside the SEO pilot get the standard storefront rules (lib/tenant/robots), as on staging and production.
  if (kind === "robots" && dealer && !pilotEnabled(dealer)) return robotsResponse("subdomain", root)
  if (!dealer || !pilotEnabled(dealer)) return response("Not found", "text/plain", 404)
  const origin = await siteUrl(slug, "")
  if (kind === "robots") {
    return response(robotsTxt("subdomain", root) + (canIndex() ? `Sitemap: ${origin}/sitemap.xml\n` : ""), "text/plain")
  }
  const db = scopedDb(dealer.id)
  if (kind === "index") {
    // Keyset boundaries are immutable values, so deletions never shift subsequent shards.
    const entries: string[] = []
    let after = first
    while (after !== last) {
      const rows = await db.publicItemIds(shardSize, after)
      const through = rows.length === shardSize ? rows[rows.length - 1].id : last
      entries.push(`<sitemap><loc>${xml(origin)}/sitemaps/${after}_${through}.xml</loc></sitemap>`)
      after = through
    }
    return document("sitemapindex", entries)
  }
  const [after, through, extra] = range.split("_")
  if (extra || !cursor.safeParse(after).success || !cursor.safeParse(through).success || after >= through) {
    return response("Not found", "text/plain", 404)
  }
  const paths = after === first ? ["/", "/menu"] : []
  // A range can grow after its index was fetched. Continue bounded reads to avoid losing insertions.
  let position = after
  do {
    const rows = await db.publicItemIds(shardSize, position, through)
    paths.push(...rows.map(({ id }) => "/dish/" + id))
    if (paths.length > 49000) return response("Inventory changed; reload the sitemap index", "text/plain", 503)
    if (rows.length < shardSize) break
    position = rows[rows.length - 1].id
  } while (position < through)
  return document("urlset", paths.map(path => `<url><loc>${xml(origin + path)}</loc></url>`))
}
