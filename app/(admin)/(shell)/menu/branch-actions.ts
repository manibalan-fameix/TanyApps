"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { getDealerContext } from "@/lib/auth/context"
import { rateLimit } from "@/lib/core/rate-limit"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { MAX_SEND, SEND_BATCH, sendOptionsSchema } from "@/lib/dealers/branch-send"
import { previewSend, sendProducts, type SendPreview, type SendResult } from "@/lib/tenant/branch-products"
import { listBranches } from "@/lib/tenant/branches"
import { getDealerById } from "@/lib/tenant/dealer"

type Fail = { ok: false; error: string }
const FAILED: Fail = { ok: false, error: "Something went wrong. Please try again." }

/** The open branch and the other branches its owner may send to. Prices of another branch are the owner's decision only. */
async function owner(): Promise<{ userId: string; from: string; others: { id: string; name: string }[] } | Fail> {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") return { ok: false, error: "Please sign in again." }
  if (ctx.role !== "owner" || !ctx.dealerInDb || ctx.devBypass) return { ok: false, error: "Only the owner can send products to other branches." }
  const branches = (await listBranches(ctx.user.id, ctx.dealer)) ?? []
  return { userId: ctx.user.id, from: ctx.dealer.id, others: branches.filter((b) => b.id !== ctx.dealer.id).map(({ id, name }) => ({ id, name })) }
}

const ids = (max: number) => z.array(z.uuid()).min(1).max(max)

export type BranchPreview = { id: string; name: string } & SendPreview

/** What sending would do in each of the other branches. Changes nothing. */
export async function previewBranches(itemIds: string[], options: unknown): Promise<{ ok: true; branches: BranchPreview[] } | Fail> {
  const who = await owner()
  if ("ok" in who) return who
  const chosen = ids(MAX_SEND).safeParse(itemIds)
  const opts = sendOptionsSchema.safeParse(options)
  if (!chosen.success || !opts.success) return { ok: false, error: "Choose what to send." }
  if (!(await rateLimit(`branch-preview:${who.userId}`, 60, 60_000))) return { ok: false, error: "Too many tries. Wait a minute." }
  try {
    const out: BranchPreview[] = []
    for (const b of who.others) {
      const branch = await getDealerById(b.id)
      if (branch) out.push({ ...b, ...(await previewSend(who.from, branch, chosen.data, opts.data)) })
    }
    return { ok: true, branches: out }
  } catch (error) {
    console.error(`branch preview failed: ${safeErrorMessage(error)}`)
    return FAILED
  }
}

/** Sends up to SEND_BATCH products to one branch. */
export async function sendToBranch(branchId: string, itemIds: string[], options: unknown): Promise<SendResult> {
  const who = await owner()
  if ("ok" in who) return who
  const chosen = ids(SEND_BATCH).safeParse(itemIds)
  const opts = sendOptionsSchema.safeParse(options)
  if (!chosen.success || !opts.success) return { ok: false, error: "Choose what to send." }
  // The id comes from the browser, so it only counts if it is one of this owner's other branches.
  const branch = who.others.some((b) => b.id === branchId) ? await getDealerById(branchId) : null
  if (!branch) return { ok: false, error: "Branch not found." }
  if (!(await rateLimit(`branch-send:${who.userId}`, 300, 60_000))) return { ok: false, error: "Too many changes. Wait a minute." }
  try {
    const sent = await sendProducts(who.from, branch, chosen.data, opts.data, who.userId)
    if (sent.ok) revalidatePath("/", "layout")
    return sent
  } catch (error) {
    console.error(`send to branch failed: ${safeErrorMessage(error)}`)
    return FAILED
  }
}
