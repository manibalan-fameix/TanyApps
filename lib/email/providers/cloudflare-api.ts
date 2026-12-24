/**
 * Cloudflare Email Sending through its REST API, for a developer's machine (the Worker binding only exists inside Cloudflare).
 * Needs CLOUDFLARE_EMAIL_API_TOKEN (permission "Email Sending Write") and R2_ACCOUNT_ID or CLOUDFLARE_ACCOUNT_ID. It sends real mail:
 * use your own test addresses. https://developers.cloudflare.com/api/resources/email_sending/methods/send/
 */
import type { EmailProvider, EmailSendResult, OutgoingEmail } from "../provider"
import { resultForCloudflareCode } from "../provider"

/** The REST API's numeric codes, as the binding's names, so both are read the same way. */
const NAMES: Record<number, string> = {
  10004: "E_RATE_LIMIT_EXCEEDED",
  10206: "E_EMAIL_SENDING_NOT_READY",
  10002: "E_INTERNAL_SERVER_ERROR",
  10100: "E_INTERNAL_SERVER_ERROR",
  10205: "E_RECIPIENT_SUPPRESSED",
  10202: "E_VALIDATION_ERROR",
  10200: "E_CONTENT_TOO_LARGE",
  10204: "E_SENDER_DOMAIN_NOT_CONFIGURED",
  10207: "E_ACCOUNT_SUSPENDED",
  10208: "E_RECIPIENT_PLAN_RESTRICTED",
}

type Answer = { success?: boolean; errors?: { code?: number | null }[]; result?: { message_id?: string } | null }

export const cloudflareApiProvider: EmailProvider = {
  name: "cloudflare-api",
  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    const token = process.env.CLOUDFLARE_EMAIL_API_TOKEN?.trim()
    const account = (process.env.CLOUDFLARE_ACCOUNT_ID || process.env.R2_ACCOUNT_ID)?.trim()
    if (!token || !account) return { kind: "failed", code: "not_configured" }
    let res: Response
    try {
      res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/email/sending/send`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: { address: email.from.email, name: email.from.name },
          to: email.to,
          reply_to: email.replyTo,
          subject: email.subject,
          html: email.html,
          text: email.text,
          headers: email.headers,
          attachments: email.attachments?.map((a) => ({ ...a, disposition: "attachment" })),
        }),
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      return { kind: "unknown", code: "no_answer" }
    }
    const answer = (await res.json().catch(() => ({}))) as Answer
    if (res.ok && answer.success && answer.result?.message_id) return { kind: "sent", messageId: answer.result.message_id }
    const numeric = answer.errors?.[0]?.code
    if (typeof numeric === "number" && NAMES[numeric]) return resultForCloudflareCode(NAMES[numeric])
    if (res.status === 429 || res.status >= 500) return { kind: "retry", code: `http_${res.status}` }
    return { kind: "failed", code: typeof numeric === "number" ? `cf_${numeric}` : `http_${res.status}` }
  },
}
