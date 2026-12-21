/**
 * Which order changes send a WhatsApp update, the template each one uses, and when a queued message is out of date. Pure.
 * Plan: docs/whatsapp/phase-1-plan.md, sections 4 and 5.7.
 */

import { worksOnline } from "../verticals"

export const UPDATE_KEYS = ["confirmed", "ready", "out_for_delivery", "completed", "cancelled"] as const
export type UpdateKey = (typeof UPDATE_KEYS)[number]

export const isUpdateKey = (value: unknown): value is UpdateKey => (UPDATE_KEYS as readonly unknown[]).includes(value)

/** What a message is about: an order, a professional's visit, or an influencer's online work. */
export type MessageKind = "order" | "visit" | "online"
export const messageKind = (industry?: string | null, businessType?: string | null): MessageKind => (industry !== "experts" ? "order" : worksOnline(industry, businessType) ? "online" : "visit")
export const kindOfOrder = (fulfilment: string): MessageKind => (fulfilment === "visit" || fulfilment === "online" ? fulfilment : "order")

/** The updates a business can ever send: a visit is never collected, and online work never travels. */
export const updatesFor = (kind: MessageKind): UpdateKey[] => UPDATE_KEYS.filter((k) => kind === "order" || (k !== "ready" && (kind === "visit" || k !== "out_for_delivery")))

const BOOKING_LABEL: Partial<Record<UpdateKey, string>> = { confirmed: "Booking confirmed", out_for_delivery: "On the way", completed: "Booking completed", cancelled: "Booking cancelled" }
export const updateLabel = (kind: MessageKind, key: UpdateKey): string => (kind === "order" ? undefined : BOOKING_LABEL[key]) ?? UPDATE_LABEL[key]

export const UPDATE_LABEL: Record<UpdateKey, string> = {
  confirmed: "Order confirmed",
  ready: "Ready to collect",
  out_for_delivery: "Out for delivery",
  completed: "Order completed",
  cancelled: "Order cancelled",
}

/** A queued update older than this is not sent. */
export const UPDATE_LIFETIME_MS = 2 * 60 * 60_000

/** The update an order change sends, or null. `previous` is the status the order really had before the change. */
export function updateForChange(previous: string, next: string, fulfilment: string): UpdateKey | null {
  if (previous === next) return null
  switch (next) {
    // The stock bot moves "new" straight to "preparing", so either one is the first time the shop has accepted the order.
    case "confirmed":
    case "preparing":
      return previous === "new" ? "confirmed" : null
    case "ready":
      return fulfilment === "delivery" || fulfilment === "visit" || fulfilment === "online" ? null : "ready"
    case "out_for_delivery":
      return fulfilment === "delivery" || fulfilment === "visit" ? "out_for_delivery" : null
    case "completed":
      return "completed"
    case "cancelled":
      // An unpaid order that is dropped or expires was never placed, as far as the customer is concerned.
      return previous === "pending_payment" ? null : "cancelled"
    default:
      return null
  }
}

const STILL_TRUE: Record<UpdateKey, readonly string[]> = {
  confirmed: ["confirmed", "preparing", "ready", "out_for_delivery"],
  ready: ["ready"],
  out_for_delivery: ["out_for_delivery"],
  completed: ["completed"],
  cancelled: ["cancelled"],
}

/** Whether the message still describes the order. */
export const updateStillTrue = (update: UpdateKey, orderStatus: string): boolean => STILL_TRUE[update].includes(orderStatus)

export const TEMPLATE_LANGUAGE = "en"

export type TemplateDefinition = { name: string; body: string; examples: string[] }

/**
 * Fixed utility templates, created in each business's own WhatsApp account. {{1}} customer, {{2}} order code, {{3}} business,
 * {{4}} total in rupees. Meta refuses a body that starts or ends with a variable. Changing a body means a new template name.
 */
export const TEMPLATES: Record<UpdateKey, TemplateDefinition> = {
  confirmed: {
    name: "tany_order_confirmed",
    body: "Hi {{1}}, your order {{2}} from {{3}} is confirmed. Order total: Rs {{4}}. Reply STOP to stop these updates.",
    examples: ["Priya", "7KQ2MD", "Sri Murugan Stores", "640"],
  },
  ready: {
    name: "tany_order_ready",
    body: "Hi {{1}}, your order {{2}} from {{3}} is ready. Reply STOP to stop these updates.",
    examples: ["Priya", "7KQ2MD", "Sri Murugan Stores"],
  },
  out_for_delivery: {
    name: "tany_order_out_for_delivery",
    body: "Hi {{1}}, your order {{2}} from {{3}} is on the way. Reply STOP to stop these updates.",
    examples: ["Priya", "7KQ2MD", "Sri Murugan Stores"],
  },
  completed: {
    name: "tany_order_completed",
    body: "Hi {{1}}, your order {{2}} from {{3}} is complete. Thank you. Reply STOP to stop these updates.",
    examples: ["Priya", "7KQ2MD", "Sri Murugan Stores"],
  },
  cancelled: {
    name: "tany_order_cancelled",
    body: "Hi {{1}}, your order {{2}} from {{3}} has been cancelled. Please contact the shop if you have questions. Reply STOP to stop these updates.",
    examples: ["Priya", "7KQ2MD", "Sri Murugan Stores"],
  },
}

/** Professionals: {{1}} customer, {{2}} booking code, {{3}} business, and for a confirmed booking {{4}} when the visit is, or the total of online work. */
const BOOKING_TEMPLATES: Partial<Record<UpdateKey, TemplateDefinition>> = {
  confirmed: {
    name: "tany_booking_confirmed",
    body: "Hi {{1}}, your booking {{2}} with {{3}} is confirmed for {{4}}. Reply STOP to stop these updates.",
    examples: ["Priya", "U9U4FF", "Tany Pets Care", "Sun, 20 Dec, 10:30 am"],
  },
  out_for_delivery: {
    name: "tany_booking_on_the_way",
    body: "Hi {{1}}, for your booking {{2}}, {{3}} is on the way to you. Reply STOP to stop these updates.",
    examples: ["Priya", "U9U4FF", "Tany Pets Care"],
  },
  completed: {
    name: "tany_booking_completed",
    body: "Hi {{1}}, your booking {{2}} with {{3}} is complete. Thank you. Reply STOP to stop these updates.",
    examples: ["Priya", "U9U4FF", "Tany Pets Care"],
  },
  cancelled: {
    name: "tany_booking_cancelled",
    body: "Hi {{1}}, your booking {{2}} with {{3}} has been cancelled. Please contact them if you have questions. Reply STOP to stop these updates.",
    examples: ["Priya", "U9U4FF", "Tany Pets Care"],
  },
}
const ONLINE_CONFIRMED: TemplateDefinition = {
  name: "tany_request_accepted",
  body: "Hi {{1}}, your request {{2}} to {{3}} is accepted. Total: Rs {{4}}. Reply STOP to stop these updates.",
  examples: ["Priya", "EFZ3QC", "Priya Creates", "4,999"],
}
export const templateFor = (kind: MessageKind, key: UpdateKey): TemplateDefinition =>
  (kind === "online" && key === "confirmed" ? ONLINE_CONFIRMED : kind === "order" ? undefined : BOOKING_TEMPLATES[key]) ?? TEMPLATES[key]

/** The message as a customer would read it, with sample values. */
export const previewOf = ({ body, examples }: TemplateDefinition): string => body.replace(/\{\{(\d+)\}\}/g, (_, n) => examples[Number(n) - 1] ?? "")

const visitTime = (at: Date) => new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" }).format(at)

/** Meta refuses a variable with line breaks, tabs or long runs of spaces, and an empty one. */
export function templateValue(value: string, fallback: string, max = 60): string {
  const clean = value.replace(/\s+/g, " ").trim()
  return Array.from(clean || fallback).slice(0, max).join("")
}

export function templateParameters(update: UpdateKey, order: { customerName: string; code: string; total: number }, businessName: string, visitAt: Date | null = null): string[] {
  const base = [templateValue(order.customerName, "there"), order.code, templateValue(businessName, "the shop")]
  return update === "confirmed" ? [...base, visitAt ? visitTime(visitAt) : order.total.toLocaleString("en-IN")] : base
}

/** A customer asking to stop: the whole message is the word, in any case, with optional punctuation. */
export const isStopMessage = (text: string): boolean => /^\s*(stop|unsubscribe)\s*[.!]*\s*$/i.test(text)
