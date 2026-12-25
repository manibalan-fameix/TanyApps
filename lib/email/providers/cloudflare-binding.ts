/**
 * Cloudflare Email Sending through the Worker's `EMAIL` binding (`send_email` in wrangler.jsonc). No API key: the binding is the
 * permission. https://developers.cloudflare.com/email-service/api/send-emails/workers-api/
 */
import type { EmailProvider, EmailSendResult, OutgoingEmail } from "../provider"
import { resultForCloudflareCode } from "../provider"

type SendEmailBinding = {
  send(message: {
    to: string
    from: { name: string; email: string }
    replyTo?: string
    subject: string
    html: string
    text: string
    headers?: Record<string, string>
    attachments?: { content: string; filename: string; type: string; disposition: "attachment" }[]
  }): Promise<{ messageId: string }>
}

async function binding(): Promise<SendEmailBinding | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare")
    return (getCloudflareContext().env as { EMAIL?: SendEmailBinding }).EMAIL ?? null
  } catch {
    return null
  }
}

export const cloudflareBindingProvider: EmailProvider = {
  name: "cloudflare",
  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    const EMAIL = await binding()
    if (!EMAIL) return { kind: "failed", code: "no_binding" }
    try {
      const { messageId } = await EMAIL.send({
        to: email.to,
        from: email.from,
        replyTo: email.replyTo,
        subject: email.subject,
        html: email.html,
        text: email.text,
        headers: email.headers,
        attachments: email.attachments?.map((a) => ({ ...a, disposition: "attachment" as const })),
      })
      return { kind: "sent", messageId }
    } catch (error) {
      const code = (error as { code?: unknown }).code
      // No code: a malformed message (TypeError), which a retry won't fix. A network-level failure has no code either, but the
      // binding runs inside Cloudflare, so that is rare; it is counted as unknown so it is never sent twice.
      if (typeof code === "string") return resultForCloudflareCode(code)
      return error instanceof TypeError ? { kind: "failed", code: "invalid_message" } : { kind: "unknown", code: "no_answer" }
    }
  },
}
