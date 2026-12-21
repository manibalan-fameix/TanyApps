"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"

import { getDealerContext } from "@/lib/auth/context"
import { leads } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { LEAD_STAGES } from "@/lib/leads/labels"

const input = z.object({ id: z.string().uuid(), status: z.enum(LEAD_STAGES) })

/** The dealer comes from the session, and the update only ever touches that dealer's own leads. */
export async function setLeadStatus(id: string, status: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok" || !ctx.dealerInDb || ctx.dealer.industry !== "motors") return { ok: false, error: "Sign in again to change this lead." }
  const parsed = input.safeParse({ id, status })
  if (!parsed.success) return { ok: false, error: "Lead not found." }
  const changed = await scopedDb(ctx.dealer.id).leads.update({ status: parsed.data.status }, eq(leads.id, parsed.data.id)).returning({ id: leads.id })
  if (changed.length === 0) return { ok: false, error: "Lead not found." }
  // The bell on every screen counts new leads.
  revalidatePath("/", "layout")
  return { ok: true }
}
