/**
 * Each kind of email Tany sends, and how a queued one is rebuilt at the moment of sending: who it is from, which template, and its
 * values, read fresh (a revoked invitation is not sent, a renamed shop shows its new name). A kind that is no longer true is skipped.
 */
import { and, eq, gt, isNull } from "drizzle-orm"

import { decrypt } from "../crypto"
import { unscopedDb } from "../db/client"
import { dealers, teamInvites } from "../db/schema"
import type { ScopedDb } from "../db/scoped"
import { managerInvites } from "../tenant/managers"
import { shopSender, tanyLogoUrl, tanySender } from "./config"
import type { EmailAddress } from "./provider"
import type { TemplateKey, TemplateProps } from "./render"
import type { EmailBrand } from "./ui"

export type EmailKind = "team-invite" | "test"

export type Ready<K extends TemplateKey = TemplateKey> = { from: EmailAddress; replyTo?: string; template: K; props: TemplateProps<K> }
export type Prepared = Ready | { skip: string }

type Row = { template: string; payload: Record<string, unknown>; expiresAt: Date | null }

const tanyBrand = (): EmailBrand => ({ name: "Tany", logoUrl: tanyLogoUrl() })

async function shop(dealerId: string) {
  const [row] = await unscopedDb.select({ name: dealers.displayName, logoUrl: dealers.logoUrl, theme: dealers.theme }).from(dealers).where(eq(dealers.id, dealerId)).limit(1)
  return row ?? null
}

const dateIn = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" })

const BUILDERS: Record<EmailKind, (db: ScopedDb, row: Row, now: Date) => Promise<Prepared>> = {
  /** Tany tells an invited person about the invitation. Sent only while it is still open. */
  async "team-invite"(db, row, now) {
    const inviteId = typeof row.payload.inviteId === "string" ? row.payload.inviteId : ""
    const linkEnc = typeof row.payload.linkEnc === "string" ? row.payload.linkEnc : ""
    if (!inviteId || !linkEnc) return { skip: "bad_payload" }
    const [invite] = await db.teamInvites.select(and(eq(teamInvites.id, inviteId), isNull(teamInvites.acceptedAt), isNull(teamInvites.revokedAt), gt(teamInvites.expiresAt, now))!, { limit: 1 })
    if (!invite) return { skip: "invite_closed" }
    const business = await shop(db.dealerId)
    if (!business) return { skip: "no_business" }
    const manager = (await managerInvites(db.dealerId, [invite.id])).has(invite.id)
    return {
      from: tanySender(),
      template: "team-invite",
      props: { brand: tanyBrand(), businessName: business.name, manager, link: decrypt(linkEnc, db.dealerId), expiresOn: dateIn(invite.expiresAt) },
    }
  },

  /** Proves sending works, in Tany's look or the shop's own. */
  async test(db, row, now) {
    const asShop = row.payload.as === "shop"
    const business = asShop ? await shop(db.dealerId) : null
    if (asShop && !business) return { skip: "no_business" }
    const sentAt = now.toLocaleString("en-IN", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Kolkata" })
    return business
      ? { from: shopSender(business.name), template: "test", props: { brand: { name: business.name, logoUrl: business.logoUrl, color: business.theme.primary }, sentAt } }
      : { from: tanySender(), template: "test", props: { brand: tanyBrand(), sentAt } }
  },
}

export const isEmailKind = (key: string): key is EmailKind => Object.hasOwn(BUILDERS, key)

export async function prepareEmail(db: ScopedDb, row: Row, now: Date): Promise<Prepared> {
  if (!isEmailKind(row.template)) return { skip: "unknown_kind" }
  if (row.expiresAt && row.expiresAt <= now) return { skip: "expired" }
  return BUILDERS[row.template](db, row, now)
}
