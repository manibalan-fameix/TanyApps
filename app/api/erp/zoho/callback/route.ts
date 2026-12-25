import { NextResponse } from "next/server"

import { getDealerContext } from "@/lib/auth/context"
import { decryptJson } from "@/lib/crypto"
import { adminUrl } from "@/lib/env"
import { testAndSave } from "@/lib/erp/connect"
import { ErpError } from "@/lib/erp/types"
import { exchangeZohoCode, zohoOAuthReady } from "@/lib/erp/zoho-oauth"

export const dynamic = "force-dynamic"

type State = { d: string; u: string; p: "zoho_books" | "zoho_inventory"; e: number }

const back = (query: Record<string, string>) => NextResponse.redirect(adminUrl(`/settings/erp?${new URLSearchParams(query)}`))

/** Zoho sends the owner back here. The state must be ours, fresh, and for the shop and person signed in now. */
export async function GET(req: Request) {
  const url = new URL(req.url)
  if (url.searchParams.get("error")) return back({ error: "zoho_denied" })
  const code = url.searchParams.get("code")
  const accountsServer = url.searchParams.get("accounts-server") ?? "https://accounts.zoho.in"
  let state: State
  try {
    state = decryptJson<State>(url.searchParams.get("state") ?? "")
  } catch {
    return back({ error: "zoho_state" })
  }
  const ctx = await getDealerContext()
  if (!code || !zohoOAuthReady() || state.e < Date.now() || ctx.status !== "ok" || ctx.role !== "owner" || ctx.dealer.id !== state.d || ctx.user.id !== state.u) return back({ error: "zoho_state" })
  try {
    const credentials = await exchangeZohoCode(code, accountsServer, adminUrl("/api/erp/zoho/callback"))
    const result = await testAndSave(ctx.dealer.id, state.p, credentials)
    return result.ok ? back({ connected: state.p }) : back({ error: "zoho_failed", message: result.error })
  } catch (error) {
    return back({ error: "zoho_failed", message: error instanceof ErpError ? error.message : "Could not connect Zoho. Try again." })
  }
}
