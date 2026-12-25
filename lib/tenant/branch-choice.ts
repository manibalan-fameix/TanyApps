import { cookies, headers } from "next/headers"

import { isBot } from "../analytics/events"

/** Set on the main branch's address once a customer chose that branch, so its home page stops asking. */
export const BRANCH_CHOSEN_COOKIE = "tany-branch"
/** On the link home after choosing, for a browser that keeps no cookies: without it the customer would be asked again for ever. */
export const CHOSEN_PARAM = "branch"

/**
 * Whether to show the branches before this home page. Only when the page itself is being opened, never for a tap on Home inside the
 * shop: that customer is already in this branch. Search engines and link previews always get the shop.
 */
export async function shouldChooseBranch(search: Record<string, string | string[] | undefined>): Promise<boolean> {
  if (search[CHOSEN_PARAM] !== undefined) return false
  const h = await headers()
  if (h.get("sec-fetch-dest") !== "document" || isBot(h.get("user-agent"))) return false
  return !(await cookies()).has(BRANCH_CHOSEN_COOKIE)
}
