import Link from "next/link"
import { redirect } from "next/navigation"

import { EmptyState, PageHeader } from "@/components/admin/page-header"
import { buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { type ChatListItem, type ChatThreadMessage, ChatList, ChatThread, ChatsAutoRefresh } from "@/components/whatsapp/chats"
import { WhatsAppTabs } from "@/components/whatsapp/whatsapp-tabs"
import { scopedDb } from "@/lib/db/scoped"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { cn } from "@/lib/utils"
import { activeBot } from "@/lib/whatsapp/bot"
import { canReply, listConversations, openConversation } from "@/lib/whatsapp/chats"
import { whatsappPageState } from "@/lib/whatsapp/page-state"
import { createWorkspaceLink, messagingWorkspace } from "@/lib/whatsapp/workspace"
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export const metadata = { title: "WhatsApp chats" }
export const dynamic = "force-dynamic"

const DESCRIPTION =
  "Read and answer what customers write to your WhatsApp number. You can type a reply for 24 hours after a customer's last message; after that WhatsApp only allows an approved message. Chats are kept for 90 days."
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function WhatsAppChatsPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const { dealer, manages } = await requireRestaurant()
  const workspace = messagingWorkspace(dealer.id)
  if (workspace) redirect(await createWorkspaceLink(workspace))
  const state = await whatsappPageState(dealer)
  if (!state.available) redirect("/whatsapp")

  const header = (
    <>
      <PageHeader title="WhatsApp" description={DESCRIPTION} />
      <WhatsAppTabs active="/whatsapp/chats" />
    </>
  )
  const page = (body: React.ReactNode) => <div className="flex w-full min-w-0 flex-col gap-6">{header}{body}</div>

  if (!state.connected)
    return page(
      <EmptyState title="Connect your number first" body="Once your WhatsApp number is connected, the messages customers send it appear here and you can answer them.">
        <Link href="/whatsapp" className={buttonVariants({ size: "sm" })}>Go to Setup<HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" /></Link>
      </EmptyState>,
    )
  if (!manages) return page(<EmptyState title="Chats are for the owner and managers" body="Ask the owner to make you a manager if you answer customers on WhatsApp." />)

  const db = scopedDb(dealer.id)
  const { c } = await searchParams
  const [conversations, opened, bot] = await Promise.all([listConversations(db), c && UUID.test(c) ? openConversation(db, c) : null, activeBot(db)])
  const items: ChatListItem[] = conversations.map((x) => ({
    id: x.id,
    name: x.contactName,
    phone: x.contactPhone,
    preview: x.lastPreview,
    at: x.lastMessageAt.toISOString(),
    unread: x.id === opened?.conversation.id ? 0 : x.unread,
  }))
  const messages: ChatThreadMessage[] = (opened?.messages ?? []).map((m) => ({
    id: m.id,
    direction: m.direction === "out" || m.direction === "bot" ? m.direction : "in",
    kind: m.kind,
    body: m.body,
    hasMedia: m.mediaId !== null,
    mime: m.mediaMime,
    status: m.status,
    at: m.createdAt.toISOString(),
  }))

  return page(
    <Card className="grid h-[calc(100dvh-16rem)] min-h-[28rem] grid-cols-1 gap-0 overflow-hidden p-0 md:grid-cols-[20rem_1fr]">
      <ChatsAutoRefresh />
      <div className={cn("min-h-0 overflow-y-auto md:border-r", opened && "max-md:hidden")}>
        <ChatList items={items} activeId={opened?.conversation.id ?? null} />
      </div>
      <div className={cn("flex min-h-0 flex-col", !opened && "max-md:hidden")}>
        {opened ? (
          <ChatThread
            key={opened.conversation.id}
            info={{ id: opened.conversation.id, name: opened.conversation.contactName, phone: opened.conversation.contactPhone, botOff: opened.conversation.botOff, canReply: canReply(opened.conversation) && state.inPlan }}
            messages={messages}
            botAvailable={bot !== null}
          />
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-center text-sm text-muted-foreground">{items.length ? "Choose a chat to read it and reply." : "Chats appear here when customers write to your number."}</div>
        )}
      </div>
    </Card>,
  )
}
