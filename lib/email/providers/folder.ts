/**
 * A developer's machine: each email is written to .emails/ (git-ignored) as an .html file you can open in a browser and a .txt
 * with its headers, and nothing is sent. The recipient is never written down: the file names the template and time only.
 */
import { randomUUID } from "node:crypto"

import type { EmailProvider, EmailSendResult, OutgoingEmail } from "../provider"

export const EMAIL_FOLDER = ".emails"

export const folderProvider: EmailProvider = {
  name: "folder",
  async send(email: OutgoingEmail): Promise<EmailSendResult> {
    const messageId = `<${randomUUID()}@local.tany>`
    try {
      const { mkdir, writeFile } = await import("node:fs/promises")
      const path = await import("node:path")
      const dir = path.join(process.cwd(), EMAIL_FOLDER)
      await mkdir(dir, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, "-")
      const slug = email.subject.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)
      const base = path.join(dir, `${stamp}-${slug}`)
      const head = [
        `From: "${email.from.name}" <${email.from.email}>`,
        `To: (hidden)`,
        email.replyTo ? `Reply-To: ${email.replyTo}` : null,
        `Subject: ${email.subject}`,
        ...Object.entries(email.headers ?? {}).map(([k, v]) => `${k}: ${v}`),
        ...(email.attachments ?? []).map((a) => `Attachment: ${a.filename} (${a.type})`),
      ].filter(Boolean)
      await writeFile(`${base}.html`, email.html)
      await writeFile(`${base}.txt`, `${head.join("\n")}\n\n${email.text}`)
      console.info(`email written to ${base}.html (not sent)`)
      return { kind: "sent", messageId }
    } catch {
      return { kind: "failed", code: "folder_unwritable" }
    }
  },
}
