import { BRANCH_CHOSEN_COOKIE, CHOSEN_PARAM } from "@/lib/tenant/branch-choice"

export const dynamic = "force-dynamic"

/** "Order from this branch" for the main one: remembers the choice for a month, so its home page does not ask again. */
export function GET() {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : ""
  return new Response(null, {
    status: 303,
    headers: {
      location: `/?${CHOSEN_PARAM}=chosen`,
      "set-cookie": `${BRANCH_CHOSEN_COOKIE}=1; Path=/; Max-Age=${30 * 86_400}; HttpOnly; SameSite=Lax${secure}`,
      "cache-control": "private, no-store",
    },
  })
}
