import { NextResponse } from "next/server"

import { getDealerContext } from "@/lib/auth/context"
import { rateLimit } from "@/lib/core/rate-limit"
import { encryptJson } from "@/lib/crypto"
import { adminUrl, getRootDomain, protocolFor } from "@/lib/env"
import { GOOGLE_CALENDAR_CALLBACK, googleAuthorizeUrl, googleCalendarConfig } from "@/lib/experts/google"

export const dynamic = "force-dynamic"

/** "Connect with Google": sends the owner to Google's account list, with a state that names their business and expires in 15 minutes. */
export async function GET(req: Request) {
  // On a developer's machine the admin is also open at the bare root (localhost:3000), and the session belongs to that address.
  const root = getRootDomain()
  const local = root && protocolFor(root) === "http" ? `http://${root}` : null
  const base = local && req.headers.get("host") === root ? local : adminUrl("")
  const back = (result: string) => NextResponse.redirect(`${base}/settings/calendar?google=${result}`)

  const ctx = await getDealerContext()
  if (ctx.status === "anonymous") return NextResponse.redirect(`${base}/login`)
  if (ctx.status !== "ok" || ctx.role !== "owner" || !ctx.dealerInDb || ctx.dealer.industry !== "experts") return back("owner")
  const config = googleCalendarConfig()
  if (!config) return back("unavailable")
  if (!(await rateLimit(`google-calendar:${ctx.user.id}`, 10, 10 * 60_000))) return back("limited")

  // Google accepts http only for plain "localhost", never app.localhost. The callback goes on to `b` from there.
  const redirectUri = `${local ?? base}${GOOGLE_CALENDAR_CALLBACK}`
  const state = encryptJson({ k: "google-calendar", d: ctx.dealer.id, u: ctx.user.id, b: base, r: redirectUri, e: Date.now() + 15 * 60_000 })
  return NextResponse.redirect(googleAuthorizeUrl(config, { redirectUri, state }))
}
