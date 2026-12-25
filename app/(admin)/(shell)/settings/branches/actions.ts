"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"

import type { Checkout } from "@/app/(admin)/(shell)/settings/billing/actions"
import { ACTIVE_BUSINESS_COOKIE } from "@/lib/auth/active-business"
import { getDealerContext } from "@/lib/auth/context"
import { createTrialSubscription } from "@/lib/billing/razorpay"
import { mapDealerSubdomain } from "@/lib/cloudflare/domains"
import { rateLimit } from "@/lib/core/rate-limit"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { addBranchSchema, branchNameSchema, canHaveBranches } from "@/lib/dealers/branches"
import { BRANCH_TRIAL_DAYS } from "@/lib/plans"
import { addBranch, listBranches, renameBranch, setBrandPageChoice } from "@/lib/tenant/branches"

async function owner() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") return { error: "Please sign in again." }
  if (ctx.devBypass || !ctx.dealerInDb) return { error: "Not available in the local demo account." }
  if (ctx.role !== "owner") return { error: "Only the owner can manage branches." }
  if (!canHaveBranches(ctx.dealer.industry)) return { error: "Branches are not available for this product yet." }
  return { userId: ctx.user.id, dealer: ctx.dealer }
}

export type CreateBranchResult = { ok: true; checkout: Checkout | null } | { ok: false; error?: string; fieldErrors?: Record<string, string> }

/** Adds a branch, opens it, and prepares the payment for its own plan. */
export async function createBranch(input: unknown): Promise<CreateBranchResult> {
  const who = await owner()
  if ("error" in who) return { ok: false, error: who.error }
  const parsed = addBranchSchema.safeParse(input)
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {}
    for (const issue of parsed.error.issues) fieldErrors[String(issue.path[0])] ??= issue.message
    return { ok: false, fieldErrors }
  }
  if (!(await rateLimit(`add-branch:${who.userId}`, 10, 10 * 60_000))) return { ok: false, error: "Too many attempts. Try again in a few minutes." }

  let added
  try {
    added = await addBranch(who.userId, who.dealer, parsed.data)
  } catch (error) {
    console.error(`add branch failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Something went wrong. Please try again." }
  }
  if (!added.ok) return added

  // Open the new branch: the payment that follows is confirmed for the business that is open.
  ;(await cookies()).set(ACTIVE_BUSINESS_COOKIE, added.dealerId, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" })
  // The branch exists from here on. Neither its address nor its payment being unavailable may undo it: both can be done again.
  const mapped = await mapDealerSubdomain(parsed.data.slug)
  if (!mapped.ok && !mapped.skipped) console.error(`subdomain mapping failed for ${parsed.data.slug}: ${mapped.reason}`)
  let checkout: Checkout | null = null
  try {
    checkout = await createTrialSubscription({ dealerId: added.dealerId, industry: who.dealer.industry, plan: parsed.data.plan, cycle: parsed.data.cycle, trialDays: BRANCH_TRIAL_DAYS })
  } catch (error) {
    console.error(`subscription setup failed for ${parsed.data.slug}: ${safeErrorMessage(error)}`)
  }
  return { ok: true, checkout }
}

export async function saveBranchName(branchId: string, name: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const who = await owner()
  if ("error" in who) return { ok: false, error: who.error! }
  const parsed = branchNameSchema.safeParse(name)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message }
  // The id comes from the browser, so it only counts if it is one of this owner's branches.
  const mine = await listBranches(who.userId, who.dealer)
  if (!mine?.some((b) => b.linked && b.id === branchId)) return { ok: false, error: "Branch not found." }
  const saved = await renameBranch(branchId, parsed.data)
  if (saved.ok) revalidatePath("/", "layout")
  return saved
}

type Saved = { ok: true } | { ok: false; error: string }

/** Shows a branch on the brand's public page, or takes it off. Its own page stays online either way. */
export async function saveBranchShown(branchId: string, shown: boolean): Promise<Saved> {
  const who = await owner()
  if ("error" in who) return { ok: false, error: who.error! }
  const mine = await listBranches(who.userId, who.dealer)
  if (typeof shown !== "boolean" || !mine?.some((b) => b.linked && b.id === branchId)) return { ok: false, error: "Branch not found." }
  await setBrandPageChoice(branchId, "brandPageHidden", !shown)
  revalidatePath("/settings/branches")
  return { ok: true }
}

/** Whether the main branch's home page asks customers to choose a branch first. */
export async function saveAsksFirst(on: boolean): Promise<Saved> {
  const who = await owner()
  if ("error" in who) return { ok: false, error: who.error! }
  const main = (await listBranches(who.userId, who.dealer))?.find((b) => b.linked && b.isMain)
  if (typeof on !== "boolean" || !main) return { ok: false, error: "Add a second branch first." }
  await setBrandPageChoice(main.id, "brandPageFirst", on)
  revalidatePath("/settings/branches")
  return { ok: true }
}
