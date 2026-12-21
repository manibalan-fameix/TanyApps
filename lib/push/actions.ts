"use server"

import { z } from "zod"

import { getDealerContext } from "../auth/context"
import { industrySession } from "../core/guards"
import { rateLimit } from "../core/rate-limit"
import { safeErrorMessage } from "../core/safe-error"
import { ORDER_INDUSTRIES } from "../verticals"
import { deviceIsOn, forgetBrowser, forgetOthers, pushTableMissing, removeDevice, saveDevice } from "./devices"
import { isPushService, sendPush, vapidKeys } from "./web-push"

/** The products whose news goes to phones: orders, bookings and car leads. */
const PUSH_INDUSTRIES = [...ORDER_INDUSTRIES, "motors"] as const

type Result = { ok: true } | { ok: false; error: string }
const endpoint = z.string().max(1000).refine(isPushService)
const subscription = z.object({ endpoint, p256dh: z.string().regex(/^[\w-]{87}$/), auth: z.string().regex(/^[\w-]{22}$/) })

const signInAgain: Result = { ok: false, error: "Please sign in again." }
const failed: Result = { ok: false, error: "We could not turn alerts on. Please try again." }

/** Whether alerts can be offered here, and whether this browser has them on for the shop that is open. */
export async function pushStatus(current: string | null): Promise<{ key: string; on: boolean } | null> {
  const s = await industrySession(PUSH_INDUSTRIES)
  const keys = vapidKeys()
  if (!s || !keys) return null
  try {
    const valid = endpoint.safeParse(current)
    if (valid.success) await forgetOthers(valid.data, s.userId)
    // Asked even without an address, so a database that cannot hold devices never shows the switch.
    return { key: keys.publicKey, on: await deviceIsOn(s.dealer.id, s.userId, valid.success ? valid.data : "") }
  } catch (error) {
    if (!pushTableMissing(error)) console.error(`push status failed: ${safeErrorMessage(error)}`)
    return null
  }
}

export async function turnPushOn(input: unknown): Promise<Result> {
  const s = await industrySession(PUSH_INDUSTRIES)
  if (!s) return signInAgain
  const parsed = subscription.safeParse(input)
  if (!parsed.success) return { ok: false, error: "This browser's alert service is not supported. Try Chrome, Edge, Firefox or Safari." }
  if (!(await rateLimit(`push:${s.userId}`, 30, 10 * 60_000))) return { ok: false, error: "Too many tries. Try again in a few minutes." }
  try {
    await saveDevice(s.dealer.id, s.userId, parsed.data)
    return { ok: true }
  } catch (error) {
    console.error(`push not turned on: ${safeErrorMessage(error)}`)
    return failed
  }
}

export async function turnPushOff(current: string): Promise<Result> {
  const s = await industrySession(PUSH_INDUSTRIES)
  if (!s) return signInAgain
  await removeDevice(s.dealer.id, s.userId, current)
  return { ok: true }
}

/** A sample alert, to this browser only. */
export async function sendTestPush(input: unknown): Promise<Result> {
  const s = await industrySession(PUSH_INDUSTRIES)
  if (!s) return signInAgain
  const parsed = subscription.safeParse(input)
  if (!parsed.success || !(await deviceIsOn(s.dealer.id, s.userId, parsed.data.endpoint))) return { ok: false, error: "Turn alerts on first." }
  if (!(await rateLimit(`push-test:${s.userId}`, 5, 10 * 60_000))) return { ok: false, error: "Too many tests. Try again in a few minutes." }
  const motors = s.dealer.industry === "motors"
  const result = await sendPush(parsed.data, { title: "Alerts are working", body: `${s.dealer.displayName} · New ${motors ? "leads" : "orders"} will show like this.`, url: motors ? "/leads" : "/orders", tag: "test", loud: motors }, { ttlSeconds: 60 })
  return result === "sent" ? { ok: true } : { ok: false, error: "The alert did not go out. Turn alerts off and on again, then retry." }
}

/** Before signing out: this browser stops hearing about every shop of this person. */
export async function forgetThisBrowser(current: string): Promise<void> {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") return
  await forgetBrowser(current, ctx.user.id).catch(() => {})
}
