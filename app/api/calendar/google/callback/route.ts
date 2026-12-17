import { NextResponse } from "next/server"

import { getDealerContext } from "@/lib/auth/context"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { decryptJson } from "@/lib/crypto"
import { adminUrl } from "@/lib/env"
import { exchangeGoogleCode, googleCalendarConfig } from "@/lib/experts/google"
import { syncBookingsSoon } from "@/lib/experts/google-sync"
import { connectGoogle } from "@/lib/experts/store"

export const dynamic = "force-dynamic"

type State = { k: string; d: string; u: string; b: string; r: string; e: number }

/** Google sends the owner back here. The state must be ours, fresh, and for the business and person signed in now. */
export async function GET(req: Request) {
  const { search, searchParams: query, pathname } = new URL(req.url)
  let state: State
  try {
    state = decryptJson<State>(query.get("state") ?? "")
  } catch {
    return NextResponse.redirect(adminUrl("/settings/calendar?google=expired"))
  }
  if (state.k !== "google-calendar") return NextResponse.redirect(adminUrl("/settings/calendar?google=expired"))
  // `b` and `r` are addresses this app wrote into the encrypted state, never ones from the request.
  const back = (result: string) => NextResponse.redirect(`${state.b}/settings/calendar?google=${result}`)
  // Development only: back from localhost to app.localhost, where the session is.
  if (!state.r.startsWith(`${state.b}/`) && req.headers.get("host") !== new URL(state.b).host) return NextResponse.redirect(`${state.b}${pathname}${search}`)

  if (query.get("error")) return back(query.get("error") === "access_denied" ? "denied" : "failed")
  const code = query.get("code")
  const config = googleCalendarConfig()
  const ctx = await getDealerContext()
  if (!code || !config || state.e < Date.now() || ctx.status !== "ok" || ctx.user.id !== state.u || ctx.role !== "owner" || ctx.dealer.id !== state.d) return back("expired")
  try {
    const account = await exchangeGoogleCode(config, { code, redirectUri: state.r })
    if (!account.ok) return back(account.error)
    await connectGoogle(state.d, { ...account, name: ctx.dealer.displayName })
    syncBookingsSoon(state.d)
    return back("connected")
  } catch (error) {
    console.error(`connect google calendar failed: ${safeErrorMessage(error)}`)
    return back("failed")
  }
}
