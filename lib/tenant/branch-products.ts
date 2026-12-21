import { eq } from "drizzle-orm"

import { billingState, effectivePlanKey } from "../billing/state"
import { audit } from "../core/audit"
import { type dealers, menuCategories, menuItems } from "../db/schema"
import { type ScopedDb, scopedDb, scopedTransaction } from "../db/scoped"
import { planSend, type SendOptions, type SendPlan } from "../dealers/branch-send"
import { type PlanKey, catalogueLimit } from "../plans"

type Dealer = typeof dealers.$inferSelect

// Sending products from one branch to another. The caller has checked that the signed-in user owns both (listBranches). Each branch is
// read and written through its own scopedDb.

async function plan(from: string, to: ScopedDb, itemIds: string[], options: SendOptions) {
  const source = scopedDb(from)
  const [items, fromCategories, there, toCategories] = [
    await source.menuItems.select(),
    await source.menuCategories.select(),
    await to.menuItems.select(),
    await to.menuCategories.select(),
  ]
  const names = (rows: { id: string; name: string }[]) => new Map(rows.map((c) => [c.id, c.name]))
  return { plan: planSend(new Set(itemIds), items, there, options, { source: names(fromCategories), target: names(toCategories) }), count: there.length, categories: toCategories }
}

/** How many more products the branch's plan allows. Null means no limit. */
const roomFor = (branch: Dealer, count: number) => {
  const limit = catalogueLimit(branch.industry, effectivePlanKey(branch) as PlanKey)
  return limit === null ? null : Math.max(0, limit - count)
}
/** Why the missing products cannot be added to this branch, if they cannot. */
function refusal(branch: Dealer, adding: number, count: number): string | null {
  if (adding === 0) return null
  if (!billingState(branch).hasAccess) return "This branch is offline, so nothing can be added to it."
  const room = roomFor(branch, count)
  return room !== null && adding > room ? `Its plan has room for ${room} more, not ${adding}.` : null
}

export type SendPreview = { change: number; add: number; unchanged: number; missing: number; unclear: string[]; problem: string | null; /** Its billing software also sets prices, so it can change them back. */ erp: boolean }

const counts = (p: SendPlan) => ({ change: p.change.length, add: p.add.length, unchanged: p.unchanged, missing: p.missing.length })

/** What sending would do, without doing it. */
export async function previewSend(from: string, branch: Dealer, itemIds: string[], options: SendOptions): Promise<SendPreview> {
  const to = scopedDb(branch.id)
  const { plan: p, count } = await plan(from, to, itemIds, options)
  return { ...counts(p), unclear: p.unclear.slice(0, 5), problem: refusal(branch, p.add.length, count), erp: options.prices && (await to.erpItemLinks.count()) > 0 }
}

export type SendResult = { ok: true; changed: number; added: number } | { ok: false; error: string }

/** Sends the products to one branch, all or none of them. */
export async function sendProducts(from: string, branch: Dealer, itemIds: string[], options: SendOptions, actorId: string): Promise<SendResult> {
  return scopedTransaction(branch.id, async (db) => {
    const { plan: p, count, categories } = await plan(from, db, itemIds, options)
    const problem = refusal(branch, p.add.length, count)
    if (problem) return { ok: false as const, error: problem }

    const key = (name: string) => name.trim().toLowerCase()
    const known = new Map(categories.map((c) => [key(c.name), c.id]))
    const categoryId = async (name: string | null) => {
      if (name === null) return null
      const id = known.get(key(name))
      if (id) return id
      const [made] = await db.menuCategories.insert({ name, sortOrder: known.size }).returning({ id: menuCategories.id })
      known.set(key(name), made.id)
      return made.id
    }
    for (const c of p.change) await db.menuItems.update({ ...c.patch, ...(c.category ? { categoryId: await categoryId(c.category) } : {}) }, eq(menuItems.id, c.id))
    for (const a of p.add) await db.menuItems.insert({ ...a.item, categoryId: await categoryId(a.category) })
    if (p.change.length || p.add.length)
      await audit(db, { actorType: "user", actorId, action: "menu.received_from_branch", entity: "business", entityId: from, diff: { changed: p.change.length, added: p.add.length, ...options } })
    return { ok: true as const, changed: p.change.length, added: p.add.length }
  })
}
