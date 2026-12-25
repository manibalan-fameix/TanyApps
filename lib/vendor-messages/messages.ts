/**
 * What Tany tells a vendor on WhatsApp, and when. Pure. Account messages are TanyEats only for now; booking alerts are TanyExpert.
 *
 * The wording lives in the messaging service (lib/templates/vendor-templates.ts there), approved by Meta. The order of `parameters`
 * must match {{1}}, {{2}}, ... in that template.
 */
import { type BillingInput, billingState, effectivePlanKey } from "../billing/state"
import { type BillingCycle, SELLABLE_PLAN_KEYS, type SellablePlanKey, getPlan, priceFor } from "../plans"

export type VendorEvent = "welcome" | "trial_ending" | "new_booking"
export type VendorMessage = { template: string; parameters: string[] }

export type VendorAccount = BillingInput & {
  industry: string
  displayName: string
  ownerName: string | null
  plan: string
  billingCycle: string
  nextPlan: string | null
  nextBillingCycle: string | null
  nextPlanStartsAt: Date | null
}

/** A business older than this is past its welcome, so switching the messages on never welcomes existing vendors. */
export const WELCOME_WINDOW_MS = 24 * 60 * 60_000
export const TRIAL_NOTICE_MS = 3 * 86_400_000

const IST = "Asia/Kolkata"
const day = (d: Date) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: IST }).format(d)
const short = (text: string, max: number) => text.replace(/\s+/g, " ").trim().slice(0, max).trim()
const firstName = (name: string | null) => short(name ?? "", 60).split(" ")[0] || "there"
const business = (a: VendorAccount) => short(a.displayName, 80) || "your restaurant"

/** Reminders go out between 9 in the morning and 8 in the evening, India time. */
export function reminderHours(now: Date): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: IST }).format(now))
  return hour >= 9 && hour < 20
}

export function welcomeMessage(a: VendorAccount, now = new Date()): VendorMessage | null {
  if (a.industry !== "restaurants") return null
  const { phase, accessUntil } = billingState(a, now)
  if (phase === "free") return { template: "eats_welcome_free", parameters: [firstName(a.ownerName), business(a)] }
  if (phase === "trial" && accessUntil) return { template: "eats_welcome_trial", parameters: [firstName(a.ownerName), business(a), getPlan(effectivePlanKey(a, now)).label, day(accessUntil)] }
  return null
}

/** Null when there is nothing to say: not on a trial, not ending yet, already paid, or cancelled. */
export function trialEndingMessage(a: VendorAccount, now = new Date()): VendorMessage | null {
  if (a.industry !== "restaurants") return null
  const state = billingState(a, now)
  if (state.phase !== "trial" || !state.accessUntil || state.cancelling) return null
  if (state.accessUntil.getTime() - now.getTime() > TRIAL_NOTICE_MS) return null
  const ends = day(state.accessUntil)
  if (!state.hasPaymentMethod) return { template: "eats_trial_ending_no_card", parameters: [business(a), ends] }
  // The plan in force on the day of the charge: one bought during the trial may be waiting to take over.
  const plan = effectivePlanKey(a, state.accessUntil)
  if (!(SELLABLE_PLAN_KEYS as readonly string[]).includes(plan)) return null
  const cycle = a.nextPlan === plan && a.nextBillingCycle ? a.nextBillingCycle : a.billingCycle
  const amount = priceFor(a.industry, plan as SellablePlanKey, cycle as BillingCycle).toLocaleString("en-IN")
  return { template: "eats_trial_ending_charge", parameters: [business(a), ends, getPlan(plan).label, amount] }
}

// ---------- TanyExpert: a new booking ----------

/** An alert later than this is no longer news: the owner has seen the booking, or will when they next open Tany. */
export const BOOKING_ALERT_WINDOW_MS = 60 * 60_000

export type BookingForAlert = {
  code: string
  fulfilment: string
  status: string
  lines: { name: string; qty: number; portion?: string | null }[]
  pincode: string | null
  /** When the visit starts. Null for online work. */
  startsAt: Date | null
}

const moment = (d: Date) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: IST }).format(d)
/** A long list is cut with a mark, so the owner knows there is more to read in Tany. */
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 3).trim()}...` : text)

/**
 * The customer's name, number, address and note are never in it: this leaves Tany through a shared number, and a business's customer
 * details are only ever shown in its own Tany account. The pincode is enough to judge the travel.
 * Null when there is nothing to announce: not paid for yet, already cancelled or under way, or not a booking.
 */
export function newBookingMessage(business: string, o: BookingForAlert): VendorMessage | null {
  if (o.status !== "new" && o.status !== "confirmed") return null
  const services = clip(o.lines.map((l) => `${l.qty > 1 ? `${l.qty} x ` : ""}${l.name}${l.portion ? ` (${l.portion})` : ""}`).join(", ").replace(/\s+/g, " ").trim(), 150)
  const name = short(business, 80) || "your business"
  if (!services) return null
  if (o.fulfilment === "online") return { template: "expert_new_request", parameters: [o.code, name, services] }
  if (o.fulfilment !== "visit" || !o.startsAt) return null
  return {
    template: "expert_new_booking",
    parameters: [o.code, name, services, moment(o.startsAt), short(o.pincode ?? "", 10) || "See booking", o.status === "confirmed" ? "Confirmed" : "Waiting for you to accept"],
  }
}
