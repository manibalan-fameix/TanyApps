"use server"

import { revalidatePath } from "next/cache"

import { getDealerContext } from "@/lib/auth/context"
import { rateLimit } from "@/lib/core/rate-limit"
import { adminUrl } from "@/lib/env"
import { encrypt } from "@/lib/crypto"
import { queueEmailSafely } from "@/lib/email/queue"
import { createInvite, parseContact, revokeInvite } from "@/lib/tenant/invites"
import { canHaveBranches } from "@/lib/dealers/branches"
import { listManagers, setManager } from "@/lib/tenant/managers"
import { removeStaff } from "@/lib/tenant/team"

type Result = { ok: true } | { ok: false; error: string }
export type InviteResult = { ok: true; link: string; expiresAt: string; emailed: boolean } | { ok: false; error: string }

/** Team changes are owner-only, and never run for the in-memory demo dealer. */
async function owner() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") return { ctx: null, error: "Please sign in again." }
  if (ctx.role !== "owner") return { ctx: null, error: "Only the owner can manage the team." }
  if (!ctx.dealerInDb) return { ctx: null, error: "Not available in the local demo account." }
  return { ctx, error: null }
}

/**
 * Invites someone to join as staff or as a manager. The owner chooses who and the role; the person joins by signing in with their own
 * account, so the owner never creates an account or sets anyone's password. The answer is the same whether or not that email or number
 * already has an account anywhere, so the form cannot be used to find out who uses Tany.
 */
export async function inviteTeammate(contact: unknown, role: "staff" | "manager" = "staff"): Promise<InviteResult> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const { ctx } = who
  if (!(await rateLimit(`team:${ctx.user.id}`, 20, 10 * 60_000, { failClosed: true }))) return { ok: false, error: "Too many attempts. Try again in a few minutes." }
  const manager = role === "manager"
  if (manager && !(await managersOffered(ctx.dealer))) return { ok: false, error: NO_MANAGERS }
  const made = await createInvite(ctx.dealer.id, ctx.user.id, contact, new Date(), manager)
  if (!made.ok) return { ok: false, error: made.error === "too_many" ? "You have too many open invitations. Revoke some first." : "Enter a valid email address or 10-digit mobile number." }
  revalidatePath("/settings/team")
  const link = adminUrl(`/invite/${made.token}`)
  // An email address also gets the link by email, from Tany. The link is sealed in the outbox: only its hash is kept anywhere else.
  const invited = parseContact(contact)
  const emailed =
    invited?.kind === "email" &&
    (await queueEmailSafely(ctx.dealer.id, {
      kind: "team-invite",
      to: invited.value,
      recipientType: "staff",
      payload: { inviteId: made.id, linkEnc: encrypt(link, ctx.dealer.id) },
      dedupeKey: `invite:${made.id}`,
      expiresAt: made.expiresAt,
    }))
  return { ok: true, link, expiresAt: made.expiresAt.toISOString(), emailed }
}

const NO_MANAGERS = "Managers are not available here yet."
const managersOffered = async (dealer: { id: string; industry: string }) => canHaveBranches(dealer.industry) && (await listManagers(dealer.id)) !== null

/** Makes a teammate a manager of this shop, or staff again. */
export async function changeRole(userId: string, role: "staff" | "manager"): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  if (typeof userId !== "string" || (role !== "staff" && role !== "manager")) return { ok: false, error: "Choose a role from the list." }
  if (!(await managersOffered(who.ctx.dealer))) return { ok: false, error: NO_MANAGERS }
  const done = await setManager(who.ctx.dealer.id, who.ctx.user.id, userId, role === "manager")
  revalidatePath("/settings/team")
  return done
}

export async function revokeInvitation(inviteId: string): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const done = await revokeInvite(who.ctx.dealer.id, who.ctx.user.id, inviteId)
  revalidatePath("/settings/team")
  return done ? { ok: true } : { ok: false, error: "That invitation is no longer open." }
}

export async function removeTeammate(userId: string): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const { ctx } = who
  const removed = await removeStaff(ctx.dealer.id, ctx.user.id, userId)
  if (!removed.ok) {
    return { ok: false, error: removed.error === "self" ? "You cannot remove yourself." : removed.error === "owner" ? "An owner cannot be removed." : "That person is not on your team." }
  }
  revalidatePath("/settings/team")
  return { ok: true }
}
