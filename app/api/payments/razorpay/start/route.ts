import { NextResponse } from "next/server"

import { getDealerContext } from "@/lib/auth/context"
import { rateLimit } from "@/lib/core/rate-limit"
import { RAZORPAY_OAUTH_CALLBACK, razorpayAuthorizeUrl, razorpayOAuthConfig } from "@/lib/core/payments/razorpay-oauth"
import { encryptJson } from "@/lib/crypto"
import { adminUrl, getRootDomain, isLocalRoot } from "@/lib/env"

export const dynamic = "force-dynamic"

/** "Connect with Razorpay": sends the owner to Razorpay with a state that names their business and expires in 2 hours (a new account is created in between). */
export async function GET(req: Request) {
  // On a developer's machine the admin is also open at the bare root (localhost:3000), and the session belongs to that address.
  const root = getRootDomain()
  const base = root && isLocalRoot(root) && req.headers.get("host") === root ? `http://${root}` : adminUrl("")
  // `?for=onboarding`: opened in its own tab before the business exists, so the state names only the person.
  const onboarding = new URL(req.url).searchParams.get("for") === "onboarding"
  const back = (error: string) => NextResponse.redirect(onboarding ? `${base}/onboarding/razorpay?result=${error}` : `${base}/settings/payments?razorpay=${error}`)

  const ctx = await getDealerContext()
  if (ctx.status === "anonymous") return NextResponse.redirect(`${base}/login`)
  if (!onboarding && (ctx.status !== "ok" || ctx.role !== "owner" || !ctx.dealerInDb)) return back("owner")
  const config = razorpayOAuthConfig()
  if (!config) return back("unavailable")
  if (!(await rateLimit(`razorpay-oauth:${ctx.user.id}`, 10, 10 * 60_000))) return back("limited")

  const redirectUri = `${base}${RAZORPAY_OAUTH_CALLBACK}`
  const state = encryptJson({ k: "razorpay", d: onboarding || ctx.status !== "ok" ? null : ctx.dealer.id, u: ctx.user.id, b: base, e: Date.now() + 2 * 60 * 60_000 })
  return NextResponse.redirect(razorpayAuthorizeUrl(config, { redirectUri, state }))
}
