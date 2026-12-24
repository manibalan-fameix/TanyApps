/**
 * The one place that knows which service delivers mail. Everything else hands over a finished email (subject, HTML, text) and gets
 * back one of four answers. Switching to another service (Amazon SES, say) means adding a file next to these and a name in
 * lib/email/config.ts: the templates, the outbox and the sender stay as they are.
 */
import { emailProviderName } from "./config"
import { cloudflareApiProvider } from "./providers/cloudflare-api"
import { cloudflareBindingProvider } from "./providers/cloudflare-binding"
import { folderProvider } from "./providers/folder"

export type EmailAddress = { name: string; email: string }

export type EmailAttachment = { filename: string; type: string; content: string /* base64 */ }

export type OutgoingEmail = {
  from: EmailAddress
  to: string
  replyTo?: string
  subject: string
  html: string
  text: string
  /** Only headers the provider allows (List-Unsubscribe, List-Unsubscribe-Post, X-*). */
  headers?: Record<string, string>
  attachments?: EmailAttachment[]
}

/**
 * sent        the provider took it (taken, not yet delivered).
 * retry       busy or briefly unavailable: try again later.
 * suppressed  the provider refuses this address (an earlier hard bounce or a spam complaint): never try it again.
 * failed      refused for a reason a retry cannot fix (bad address, domain not set up).
 * unknown     no clear answer (a timeout): it may have gone, so it is not sent again.
 */
export type EmailSendResult =
  | { kind: "sent"; messageId: string }
  | { kind: "retry"; code: string }
  | { kind: "suppressed"; code: string }
  | { kind: "failed"; code: string }
  | { kind: "unknown"; code: string }

export type EmailProvider = { name: string; send(email: OutgoingEmail): Promise<EmailSendResult> }

export function emailProvider(): EmailProvider {
  switch (emailProviderName()) {
    case "cloudflare":
      return cloudflareBindingProvider
    case "cloudflare-api":
      return cloudflareApiProvider
    case "folder":
      return folderProvider
  }
}

const RETRY = new Set(["E_RATE_LIMIT_EXCEEDED", "E_DAILY_LIMIT_EXCEEDED", "E_EMAIL_SENDING_NOT_READY", "E_INTERNAL_SERVER_ERROR"])

/** What one of Cloudflare's error codes means for us. The REST API's numeric codes are mapped to the same names first. */
export function resultForCloudflareCode(code: string): EmailSendResult {
  if (RETRY.has(code)) return { kind: "retry", code }
  if (code === "E_RECIPIENT_SUPPRESSED") return { kind: "suppressed", code }
  return { kind: "failed", code }
}
