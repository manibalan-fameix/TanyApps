import { NextResponse } from "next/server"

import { getDealerContext } from "@/lib/auth/context"
import { encryptJson } from "@/lib/crypto"
import { adminUrl } from "@/lib/env"
import { ZOHO_SCOPES, zohoOAuthReady } from "@/lib/erp/zoho-oauth"
import { ORDER_INDUSTRIES } from "@/lib/verticals"

export const dynamic = "force-dynamic"

/** "Sign in with Zoho": sends the owner to Zoho with a state that names their shop and expires in 10 minutes. */
export async function GET(req: Request) {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok" || ctx.role !== "owner" || !ctx.dealerInDb || !(ORDER_INDUSTRIES as readonly string[]).includes(ctx.dealer.industry)) return NextResponse.redirect(adminUrl("/settings/erp?error=owner"))
  if (!zohoOAuthReady()) return NextResponse.redirect(adminUrl("/settings/erp?error=zoho_not_set_up"))
  const product = new URL(req.url).searchParams.get("product") === "inventory" ? "zoho_inventory" : "zoho_books"
  const state = encryptJson({ d: ctx.dealer.id, u: ctx.user.id, p: product, e: Date.now() + 10 * 60_000 })
  const params = new URLSearchParams({
    scope: ZOHO_SCOPES[product],
    client_id: process.env.ZOHO_CLIENT_ID!,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    redirect_uri: adminUrl("/api/erp/zoho/callback"),
    state,
  })
  return NextResponse.redirect(`https://accounts.zoho.in/oauth/v2/auth?${params}`)
}
