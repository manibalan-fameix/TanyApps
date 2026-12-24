"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"

import { getDealerContext } from "@/lib/auth/context"
import { recordSecurityEventBestEffort } from "@/lib/core/security-audit"
import { rateLimit } from "@/lib/core/rate-limit"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { login, pickupLocations, ShiprocketError } from "@/lib/shipping/shiprocket-api"
import { deleteShippingAccount, getShippingAccount, newWebhookToken, saveShippingAccount, setPickupLocation, withShiprocket } from "@/lib/shipping/store"

type Result = { ok: true } | { ok: false; error: string }

/** The API user is a key to the shop's Shiprocket wallet, so only the owner connects, changes or removes it. */
async function owner() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") return { ctx: null, error: "Please sign in again." }
  if (ctx.role !== "owner") return { ctx: null, error: "Only the owner can change the Shiprocket connection." }
  if (!ctx.dealerInDb) return { ctx: null, error: "Not available in the local demo account." }
  return { ctx, error: null }
}

const connectSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("Enter the API user's email.")),
  password: z.string().min(1, "Enter the API user's password.").max(200),
})

export async function connectShiprocket(input: unknown): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const { ctx } = who
  if (!(await rateLimit(`shiprocket-connect:${ctx.dealer.id}`, 6, 10 * 60_000))) return { ok: false, error: "Too many attempts. Try again in a few minutes." }
  const parsed = connectSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details." }
  try {
    const token = await login(parsed.data.email, parsed.data.password)
    const places = await pickupLocations(token).catch(() => [])
    const current = await getShippingAccount(ctx.dealer.id)
    const keep = current && places.some((p) => p.name === current.pickupLocation) ? current.pickupLocation : (places.find((p) => p.active)?.name ?? "")
    await saveShippingAccount(ctx.dealer.id, { login: parsed.data.email, password: parsed.data.password, token, pickupLocation: keep })
  } catch (error) {
    if (error instanceof ShiprocketError && (error.status === 400 || error.signedOut)) {
      // Shiprocket's own words (never the password), so a refusal that is not about the password can be told apart.
      console.error(`shiprocket connect refused: ${error.status} ${safeErrorMessage(error, 160)}`)
      return { ok: false, error: `Shiprocket did not accept this email and password (Shiprocket says: "${safeErrorMessage(error, 160)}"). Use an API user (Settings → API → API Users in Shiprocket), not your own login.` }
    }
    console.error(`shiprocket connect failed: ${safeErrorMessage(error)}`)
    return { ok: false, error: "Could not reach Shiprocket right now. Please try again." }
  }
  await recordSecurityEventBestEffort({ actorType: "owner", actorId: ctx.user.id, businessId: ctx.dealer.id, action: "shipping.connect", targetType: "shipping_account", outcome: "success" })
  revalidatePath("/settings/shipping")
  return { ok: true }
}

export async function choosePickup(name: string): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  const { ctx } = who
  try {
    const places = await withShiprocket(ctx.dealer.id, pickupLocations)
    if (!places.some((p) => p.name === name)) return { ok: false, error: "That pickup address is not in your Shiprocket account." }
  } catch (error) {
    return { ok: false, error: error instanceof ShiprocketError && error.status === 401 ? error.message : "Could not reach Shiprocket right now." }
  }
  await setPickupLocation(ctx.dealer.id, name)
  revalidatePath("/settings/shipping")
  return { ok: true }
}

export async function resetWebhookToken(): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  await newWebhookToken(who.ctx.dealer.id)
  await recordSecurityEventBestEffort({ actorType: "owner", actorId: who.ctx.user.id, businessId: who.ctx.dealer.id, action: "shipping.webhook_token_reset", targetType: "shipping_account", outcome: "success" })
  revalidatePath("/settings/shipping")
  return { ok: true }
}

export async function disconnectShiprocket(): Promise<Result> {
  const who = await owner()
  if (!who.ctx) return { ok: false, error: who.error }
  await deleteShippingAccount(who.ctx.dealer.id)
  await recordSecurityEventBestEffort({ actorType: "owner", actorId: who.ctx.user.id, businessId: who.ctx.dealer.id, action: "shipping.disconnect", targetType: "shipping_account", outcome: "success" })
  revalidatePath("/settings/shipping")
  return { ok: true }
}
