/** How a queued message is described to the business. Pure. "Sent" never claims the customer received it. */

export type MessageView = { label: string; tone: "live" | "secondary" | "destructive"; reason: string | null }

const SKIP_REASON: Record<string, string> = {
  sending_off: "WhatsApp updates were off, disconnected or not in your plan.",
  update_off: "This update was turned off.",
  expired: "It became out of date before it could be sent.",
  no_consent: "The customer has not agreed to updates, or replied STOP.",
  order_changed: "The order or booking had already moved on.",
  template_not_approved: "Meta had not approved this message as a customer update.",
}

const META_REASON: Record<number, string> = {
  190: "The connection to Meta expired. Disconnect, then connect again.",
  131026: "WhatsApp could not deliver to this number.",
  131031: "Meta has locked this WhatsApp account.",
  131042: "Meta says payment or tax details on your WhatsApp account are incomplete. Add a payment method in WhatsApp Manager.",
  131045: "This phone number is not set up correctly with Meta.",
  133010: "This phone number is not registered for Meta's WhatsApp API.",
}

export function metaReason(code: number | null): string {
  if (code === null) return "Meta refused the request. Check your account in WhatsApp Manager."
  return META_REASON[code] ?? `Meta error ${code}. Check your account in WhatsApp Manager.`
}

export function messageView(m: { status: string; deliveryStatus: string | null; error: string | null; errorCode: number | null }): MessageView {
  switch (m.status) {
    case "pending":
      return { label: "Waiting to send", tone: "secondary", reason: m.error === "rate_limited" ? "Meta asked us to slow down. Tany will try again." : null }
    case "sending":
      return { label: "Sending", tone: "secondary", reason: null }
    case "sent":
      if (m.deliveryStatus === "read") return { label: "Read", tone: "live", reason: null }
      if (m.deliveryStatus === "delivered") return { label: "Delivered", tone: "live", reason: null }
      return { label: "Sent, not yet delivered", tone: "secondary", reason: null }
    case "failed":
      return { label: "Failed", tone: "destructive", reason: m.error === "rate_limited" ? "Meta's sending limit was reached." : m.error === "internal" ? "Tany could not prepare this message." : metaReason(m.errorCode) }
    case "unknown":
      return { label: "May not have been sent", tone: "destructive", reason: "This may already have been sent. Check before sending it yourself." }
    default:
      return { label: "Not sent", tone: "secondary", reason: (m.error && SKIP_REASON[m.error]) || null }
  }
}
