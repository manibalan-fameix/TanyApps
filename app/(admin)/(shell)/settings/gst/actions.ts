"use server"

import { revalidatePath } from "next/cache"

import { getDealerContext } from "@/lib/auth/context"
import { rateLimit } from "@/lib/core/rate-limit"
import { recordSecurityEvent } from "@/lib/core/security-audit"
import { lookupGstin } from "@/lib/gst/lookup"
import { deleteGst, readGst, saveGst } from "@/lib/gst/store"

export type GstResult = { ok: true } | { ok: false; error: string }

/** GST details are the owner's alone: a proprietor's record names them and where they live. */
async function owner() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok" || ctx.role !== "owner" || !ctx.dealerInDb) return null
  return ctx
}
const ONLY_OWNER: GstResult = { ok: false, error: "Only the owner can change GST details." }

async function lookUpAndSave(gstin: string, action: "business.gst.saved" | "business.gst.refreshed"): Promise<GstResult> {
  const ctx = await owner()
  if (!ctx) return ONLY_OWNER
  // Each lookup is paid.
  if (!(await rateLimit(`gst-lookup:${ctx.dealer.id}`, 10, 60 * 60_000, { failClosed: true })))
    return { ok: false, error: "Too many lookups. Try again in an hour." }
  const found = await lookupGstin(gstin)
  if (!found.ok) return found
  if (!found.details.active) return { ok: false, error: `This GST number is ${found.details.status.toLowerCase() || "not active"}.` }
  await saveGst(ctx.dealer.id, found.details)
  await recordSecurityEvent({ actorType: "owner", actorId: ctx.user.id, businessId: ctx.dealer.id, action, targetType: "business", targetId: ctx.dealer.id, outcome: "success", metadata: { source: "settings" } })
  revalidatePath("/settings/gst")
  return { ok: true }
}

export async function addGst(raw: string): Promise<GstResult> {
  return lookUpAndSave(String(raw).slice(0, 30), "business.gst.saved")
}

/** Looks the saved number up again, for when the register has changed (new address, new branch). */
export async function refreshGst(): Promise<GstResult> {
  const ctx = await owner()
  if (!ctx) return ONLY_OWNER
  const current = readGst(ctx.dealer)
  if (!current) return { ok: false, error: "There is no GST number to refresh." }
  return lookUpAndSave(current.gstin, "business.gst.refreshed")
}

/** The owner's right to erase it (DPDP Act 2023): it is removed from the business straight away. */
export async function removeGst(): Promise<GstResult> {
  const ctx = await owner()
  if (!ctx) return ONLY_OWNER
  await deleteGst(ctx.dealer.id)
  await recordSecurityEvent({ actorType: "owner", actorId: ctx.user.id, businessId: ctx.dealer.id, action: "business.gst.deleted", targetType: "business", targetId: ctx.dealer.id, outcome: "success" })
  revalidatePath("/settings/gst")
  return { ok: true }
}
