/**
 * Which order changes send a WhatsApp update, the template each one uses, and when a queued message is out of date. Pure.
 * Plan: docs/whatsapp/phase-1-plan.md, sections 4 and 5.7.
 */

export const UPDATE_KEYS = ["confirmed", "ready", "out_for_delivery", "completed", "cancelled"] as const
export type UpdateKey = (typeof UPDATE_KEYS)[number]

export const isUpdateKey = (value: unknown): value is UpdateKey => (UPDATE_KEYS as readonly unknown[]).includes(value)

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
      return fulfilment === "delivery" || fulfilment === "visit" ? null : "ready"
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

/** Meta refuses a variable with line breaks, tabs or long runs of spaces, and an empty one. */
export function templateValue(value: string, fallback: string, max = 60): string {
  const clean = value.replace(/\s+/g, " ").trim()
  return Array.from(clean || fallback).slice(0, max).join("")
}

export function templateParameters(update: UpdateKey, order: { customerName: string; code: string; total: number }, businessName: string): string[] {
  const base = [templateValue(order.customerName, "there"), order.code, templateValue(businessName, "the shop")]
  return update === "confirmed" ? [...base, order.total.toLocaleString("en-IN")] : base
}

/** A customer asking to stop: the whole message is the word, in any case, with optional punctuation. */
export const isStopMessage = (text: string): boolean => /^\s*(stop|unsubscribe)\s*[.!]*\s*$/i.test(text)
