import { NextResponse, type NextRequest } from "next/server"
import { z } from "zod"

import { ACTIVE_BUSINESS_COOKIE } from "@/lib/auth/active-business"
import { getDealerContext } from "@/lib/auth/context"

const uuid = z.string().uuid()

/**
 * Where a new-order or new-lead alert leads. Someone who runs several shops is taken to the right one first. The shop in the address is only ever
 * matched against the signed-in person's own; the page then looks the order or lead up inside that shop.
 */
export async function GET(request: NextRequest) {
  // A path, not a full address, so it stays on whatever host the person is on.
  const go = (path: string) => new NextResponse(null, { status: 307, headers: { Location: path } })
  const shop = uuid.safeParse(request.nextUrl.searchParams.get("shop"))
  const order = uuid.safeParse(request.nextUrl.searchParams.get("order"))
  const lead = uuid.safeParse(request.nextUrl.searchParams.get("lead"))
  const home = lead.success ? "/leads" : "/orders"
  const ctx = await getDealerContext()
  if (ctx.status === "anonymous") return go("/login")
  if (ctx.status !== "ok" || !shop.success || !(order.success || lead.success)) return go(home)
  const mine = ctx.businesses?.some((b) => b.id === shop.data) ?? false
  if (!mine && ctx.dealer.id !== shop.data) return go(home)
  const response = go(lead.success ? `/leads?lead=${lead.data}` : `/orders?order=${order.data}`)
  if (mine) response.cookies.set(ACTIVE_BUSINESS_COOKIE, shop.data, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" })
  return response
}
