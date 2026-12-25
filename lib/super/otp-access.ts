import { eq, inArray } from "drizzle-orm"

import { blocksTableMissing } from "../auth/otp-access"
import { recordSecurityEvent } from "../core/security-audit"
import { unscopedDb } from "../db/client"
import { dealerUsers, dealers, userProductPhones, users, vendorOtpBlocks } from "../db/schema"
import { requireSuperAdmin, superAdminActor } from "./guard"

export type OtpAccessRow = {
  id: string
  name: string
  phone: string
  business: string
  businessId: string
  role: string
  access: "allowed" | "blocked"
  blockedBy: string
  blockedAt: string
}

export type OtpAccess = {
  rows: OtpAccessRow[]
  /** False until migration 0058 is applied: the list shows, but nobody can be blocked yet. */
  ready: boolean
}

/** Vendors' own numbers (shop owners and staff) and whether each may get WhatsApp codes. Never shops' customers: they are not in `users`. */
export async function loadOtpAccess(): Promise<OtpAccess> {
  await requireSuperAdmin()
  const [people, productPhones, memberships] = await Promise.all([
    unscopedDb.select({ id: users.id, name: users.name, phone: users.phone }).from(users),
    unscopedDb.select({ userId: userProductPhones.userId, phone: userProductPhones.phone }).from(userProductPhones),
    unscopedDb
      .select({ userId: dealerUsers.userId, role: dealerUsers.role, businessId: dealers.id, business: dealers.displayName })
      .from(dealerUsers)
      .innerJoin(dealers, eq(dealers.id, dealerUsers.dealerId)),
  ])
  let ready = true
  const blocks = await unscopedDb.select().from(vendorOtpBlocks).catch((error: unknown) => {
    if (!blocksTableMissing(error)) throw error
    ready = false
    return []
  })
  const blocked = new Map(blocks.map((b) => [b.phone, b]))

  const rows = people.flatMap((person): OtpAccessRow[] => {
    const phones = new Set([person.phone, ...productPhones.filter((p) => p.userId === person.id).map((p) => p.phone)].filter((p): p is string => Boolean(p)))
    const mine = memberships.filter((m) => m.userId === person.id)
    return [...phones].map((phone) => {
      const block = blocked.get(phone)
      return {
        id: `${person.id}:${phone}`,
        name: person.name ?? "",
        phone,
        business: mine.map((m) => m.business).join(", "),
        businessId: mine[0]?.businessId ?? "",
        role: mine.some((m) => m.role === "owner") ? "owner" : mine.length ? "staff" : "no business",
        access: block ? "blocked" : "allowed",
        blockedBy: block?.blockedBy ?? "",
        blockedAt: block?.blockedAt.toISOString() ?? "",
      }
    })
  })
  return { rows, ready }
}

/** Stops or allows WhatsApp codes for one vendor's number. The change and its security record are saved together, or not at all. */
export async function setOtpAccess(phone: string, access: "allowed" | "blocked"): Promise<{ ok: true } | { ok: false; error: string }> {
  const actor = await superAdminActor()
  // Only a number a vendor already uses, so this list never collects anyone else's.
  const [byUser, byProduct] = await Promise.all([
    unscopedDb.select({ id: users.id }).from(users).where(eq(users.phone, phone)),
    unscopedDb.select({ id: userProductPhones.userId }).from(userProductPhones).where(eq(userProductPhones.phone, phone)),
  ])
  const ids = [...new Set([...byUser, ...byProduct].map((r) => r.id))]
  if (!ids.length) return { ok: false, error: "No vendor uses that number any more." }
  const [membership] = await unscopedDb.select({ businessId: dealerUsers.dealerId }).from(dealerUsers).where(inArray(dealerUsers.userId, ids)).limit(1)
  try {
    await unscopedDb.transaction(async (tx) => {
      const changed =
        access === "blocked"
          ? await tx.insert(vendorOtpBlocks).values({ phone, blockedBy: actor.email }).onConflictDoNothing().returning({ phone: vendorOtpBlocks.phone })
          : await tx.delete(vendorOtpBlocks).where(eq(vendorOtpBlocks.phone, phone)).returning({ phone: vendorOtpBlocks.phone })
      if (!changed.length) return // already so: nothing to record
      // The trail names the person by id; a phone number is never written to it.
      await recordSecurityEvent(
        { actorType: "super_admin", actorId: actor.uid, actorLabel: actor.email, businessId: membership?.businessId ?? null, action: access === "blocked" ? "vendor_codes.block" : "vendor_codes.allow", targetType: "user", targetId: ids[0], outcome: "success" },
        tx,
      )
    })
    return { ok: true }
  } catch (error) {
    if (blocksTableMissing(error)) return { ok: false, error: "This needs a database update (migration 0058) first." }
    throw error
  }
}
