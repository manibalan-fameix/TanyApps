import { eq } from "drizzle-orm"

import { industrySession } from "@/lib/core/guards"
import { safeErrorMessage } from "@/lib/core/safe-error"
import { decrypt } from "@/lib/crypto"
import { whatsappChatMessages } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { ORDER_INDUSTRIES } from "@/lib/verticals"
import { downloadMedia } from "@/lib/whatsapp/meta"

export const dynamic = "force-dynamic"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** Shown in the page. Anything else downloads, so a file a customer sent can never run as part of Tany. */
const INLINE = /^(image\/(jpeg|png|webp)|audio\/(ogg|mpeg|mp4|aac|amr)|video\/(mp4|3gpp))(;|$)/

/** A picture, voice note or file a customer sent, fetched from Meta for the signed-in business that received it. Never stored. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const session = await industrySession(ORDER_INDUSTRIES)
  if (!session || !session.manages) return new Response("Not found", { status: 404 })
  if (!UUID.test(id)) return new Response("Not found", { status: 404 })
  const db = scopedDb(session.dealer.id)
  const [message] = await db.whatsappChatMessages.select(eq(whatsappChatMessages.id, id), { limit: 1 })
  const [account] = await db.whatsappAccounts.select(undefined, { limit: 1 })
  if (!message?.mediaId || !account?.tokenEnc) return new Response("Not found", { status: 404 })
  try {
    const media = await downloadMedia(message.mediaId, decrypt(account.tokenEnc, session.dealer.id))
    if (!media) return new Response("Not found", { status: 404 })
    const inline = INLINE.test(media.type)
    return new Response(media.body, {
      headers: {
        "Content-Type": inline ? media.type : "application/octet-stream",
        "Content-Disposition": inline ? "inline" : "attachment",
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        ...(media.size ? { "Content-Length": String(media.size) } : {}),
      },
    })
  } catch (error) {
    console.error(`whatsapp media failed: ${safeErrorMessage(error)}`)
    return new Response("Not available", { status: 502 })
  }
}
