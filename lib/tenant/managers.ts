import { and, eq, inArray, isNotNull } from "drizzle-orm"

import { audit } from "../core/audit"
import { recordSecurityEvent } from "../core/security-audit"
import { unscopedDb, type Db } from "../db/client"
import { dealerUsers, teamManagers } from "../db/schema"
import { scopedDb } from "../db/scoped"

// Which of a shop's staff are managers. Everything tolerates a database without migration 0062: there, nobody is one.

const missingTable = (error: unknown) => {
  const e = error as { code?: string; cause?: { code?: string } }
  return (e?.cause?.code ?? e?.code) === "42P01"
}
async function orWhenMissing<T>(work: () => PromiseLike<T>, fallback: T): Promise<T> {
  try {
    return await work()
  } catch (error) {
    if (missingTable(error)) return fallback
    throw error
  }
}

export const isManager = (dealerId: string, userId: string): Promise<boolean> =>
  orWhenMissing(async () => (await scopedDb(dealerId).teamManagers.count(eq(teamManagers.userId, userId))) > 0, false)

/** Null when the database cannot hold managers yet, so the role is not offered. */
export const listManagers = (dealerId: string): Promise<Set<string> | null> =>
  orWhenMissing(async () => new Set((await scopedDb(dealerId).teamManagers.select(isNotNull(teamManagers.userId))).map((r) => r.userId!)), null)

/** Which of these invitations make their person a manager. */
export const managerInvites = (dealerId: string, inviteIds: string[]): Promise<Set<string>> =>
  inviteIds.length === 0 ? Promise.resolve(new Set()) : orWhenMissing(async () => new Set((await scopedDb(dealerId).teamManagers.select(inArray(teamManagers.inviteId, inviteIds))).map((r) => r.inviteId!)), new Set())

/** Makes a staff member a manager of this shop, or staff again. An owner's role never changes here. */
export async function setManager(dealerId: string, actorId: string, userId: string, manager: boolean): Promise<{ ok: true } | { ok: false; error: string }> {
  return unscopedDb.transaction(async (tx) => {
    const db = scopedDb(dealerId, tx as unknown as Db)
    const [member] = await db.dealerUsers.select(and(eq(dealerUsers.userId, userId), eq(dealerUsers.role, "staff")))
    if (!member) return { ok: false as const, error: "That person is not on your staff." }
    if (manager) await db.teamManagers.insert({ userId }).onConflictDoNothing()
    else await db.teamManagers.delete(eq(teamManagers.userId, userId))
    const role = manager ? "manager" : "staff"
    await audit(db, { actorType: "user", actorId, action: "team.role_changed", entity: "user", entityId: userId, diff: { role } })
    await recordSecurityEvent({ actorType: "owner", actorId, businessId: dealerId, action: "team.role_changed", targetType: "user", targetId: userId, outcome: "success", metadata: { role } }, tx)
    return { ok: true as const }
  })
}
