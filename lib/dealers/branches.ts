import { z } from "zod"

import type { BusinessSummary } from "../auth/active-business"
import type { BillingState } from "../billing/state"
import { distanceKm, type Point } from "../core/geo/distance"
import { BILLING_CYCLES, SELLABLE_PLAN_KEYS } from "../plans"
import type { IndustryKey } from "../verticals/keys"
import { slugSchema } from "./onboard"

/** Products whose owners can add branches. Others follow once these two have settled. */
export const BRANCH_INDUSTRIES = ["restaurants", "retail"] as const satisfies readonly IndustryKey[]
export const canHaveBranches = (industry: string | null | undefined): boolean => (BRANCH_INDUSTRIES as readonly unknown[]).includes(industry)

export const branchNameSchema = z.string().trim().min(2, "Enter a branch name, like the area it is in.").max(40, "Keep the branch name under 40 characters.")

export const addBranchSchema = z.object({
  /** What the business they already have is called. Asked once, when the first branch is added. */
  mainName: branchNameSchema.optional(),
  name: branchNameSchema,
  slug: slugSchema,
  city: z.string().trim().min(2, "Enter the city.").max(60),
  /** The branch whose catalogue is copied, or null to start empty. */
  copyFrom: z.uuid().nullable(),
  /** Every branch is paid for: the free plan is not offered. */
  plan: z.enum(SELLABLE_PLAN_KEYS),
  cycle: z.enum(BILLING_CYCLES),
})
export type AddBranchInput = z.infer<typeof addBranchSchema>
export type AddBranchDraft = z.input<typeof addBranchSchema>

/** The name customers see on a branch's page, bills and messages: "Anna's Kitchen, Velachery". */
export function branchDisplayName(brand: string, branch: string): string {
  const tail = `, ${branch}`
  return `${brand.slice(0, 80 - tail.length).trim()}${tail}`
}

/** A web address to start from: the main one plus the branch, with only the characters an address may have. */
export function suggestBranchSlug(mainSlug: string, branch: string): string {
  const part = branch.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")
  return part ? `${mainSlug}-${part}`.slice(0, 40).replace(/-+$/, "") : ""
}

/** Where a branch stands on the brand's public page. Without a map pin customers could not be told how far it is, so it waits for one. */
export type BrandPagePlace = "shown" | "hidden" | "no-pin" | "offline"
export function brandPagePlace(b: { hasAccess: boolean; hasPin: boolean; profile: Record<string, unknown> | null }): BrandPagePlace {
  if (b.profile?.brandPageHidden === true) return "hidden"
  if (!b.hasPin) return "no-pin"
  return b.hasAccess ? "shown" : "offline"
}

/** The brand page, on every branch's address. Opened with a plain link: it stands outside the shop's own frame, so it needs a full load. */
export const BRANCHES_PATH = "/branches"

/** Branches with their distance from the customer, nearest first. Ones without a public map point keep their order at the end. */
export function byDistance<T extends { point: Point | null }>(branches: readonly T[], from: Point | null): (T & { km: number | null })[] {
  const measured = branches.map((b) => ({ ...b, km: from && b.point ? distanceKm(from, b.point) : null }))
  return from ? measured.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity) || 0) : measured
}

const day = (d: Date | null) => (d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }) : "")

/** A branch's billing in two short texts: its status, and what happens next. */
export function branchStatus(s: BillingState): { label: string; detail: string; needsPayment: boolean } {
  const until = day(s.accessUntil)
  const needsPayment = ["trial", "active", "grace", "suspended"].includes(s.phase) && !s.hasPaymentMethod
  if (s.cancelling && s.phase !== "suspended") return { label: "Cancelled", detail: `Online until ${until}`, needsPayment }
  switch (s.phase) {
    case "free":
      return { label: "Free", detail: "No end date", needsPayment }
    case "legacy":
      return { label: "Founding", detail: "No end date", needsPayment }
    case "pilot":
      return { label: "Pilot", detail: `Free until ${until}`, needsPayment }
    case "trial":
      return { label: "Free trial", detail: `Ends ${until}`, needsPayment }
    case "active":
      return { label: s.paymentIssue ? "Payment failed" : "Active", detail: `Paid until ${until}`, needsPayment }
    case "grace":
      return { label: "Payment pending", detail: `Was due ${until}`, needsPayment }
    case "suspended":
      return { label: "Offline", detail: `Ended ${until}`, needsPayment }
  }
}

export type BusinessGroup = { brand: string | null; businesses: BusinessSummary[] }

/** The switcher's list: branches of one brand together under its name (main first, then A to Z), everything else on its own. */
export function groupBusinesses(businesses: readonly BusinessSummary[]): BusinessGroup[] {
  const groups: BusinessGroup[] = []
  const brands = new Map<string, BusinessGroup>()
  for (const b of businesses) {
    const known = b.branch && brands.get(b.branch.brandId)
    if (known) known.businesses.push(b)
    else {
      const group: BusinessGroup = { brand: b.branch?.brandName ?? null, businesses: [b] }
      groups.push(group)
      if (b.branch) brands.set(b.branch.brandId, group)
    }
  }
  for (const g of brands.values())
    g.businesses.sort((a, b) => Number(b.branch!.isMain) - Number(a.branch!.isMain) || a.branch!.name.localeCompare(b.branch!.name))
  return groups
}
