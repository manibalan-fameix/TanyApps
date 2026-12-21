import { NextResponse } from "next/server"

import { getDealerContext } from "@/lib/auth/context"
import { holdRazorpay } from "@/lib/core/payments/pending-razorpay"
import { exchangeRazorpayCode, RAZORPAY_OAUTH_CALLBACK, razorpayOAuthConfig } from "@/lib/core/payments/razorpay-oauth"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { decryptJson } from "@/lib/crypto"
import { adminUrl } from "@/lib/env"
import { saveRazorpayOAuth } from "@/lib/tenant/payment-gateway"

export const dynamic = "force-dynamic"

/** `d` is null during onboarding, when there is no business yet. */
type State = { k: string; d: string | null; u: string; b: string; e: number }

/** Razorpay sends the owner back here. The state must be ours, fresh, and for the business and person signed in now. */
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams
  let state: State
  try {
    state = decryptJson<State>(query.get("state") ?? "")
  } catch {
    return NextResponse.redirect(adminUrl("/settings/payments?razorpay=expired"))
  }
  if (state.k !== "razorpay") return NextResponse.redirect(adminUrl("/settings/payments?razorpay=expired"))
  // `b` is an address this app wrote into the encrypted state, never one from the request.
  const back = (result: string) => NextResponse.redirect(state.d ? `${state.b}/settings/payments?razorpay=${result}` : `${state.b}/onboarding/razorpay?result=${result}`)

  const denied = query.get("error")
  if (denied) return back(denied === "access_denied" ? "denied" : "not_ready")
  const code = query.get("code")
  const config = razorpayOAuthConfig()
  const ctx = await getDealerContext()
  if (!code || !config || state.e < Date.now() || ctx.status === "anonymous" || ctx.user.id !== state.u) return back("expired")
  if (state.d && (ctx.status !== "ok" || ctx.role !== "owner" || ctx.dealer.id !== state.d)) return back("expired")
  try {
    const tokens = await exchangeRazorpayCode(config, { code, redirectUri: `${state.b}${RAZORPAY_OAUTH_CALLBACK}` })
    if (state.d) await saveRazorpayOAuth(state.d, tokens)
    else await holdRazorpay(ctx.user.id, tokens)
    return back("connected")
  } catch (error) {
    console.error(`connect with razorpay failed: ${safeErrorMessage(error)}`)
    return back("failed")
  }
}
