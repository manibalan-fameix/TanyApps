"use client"

import { ArrowLeft01Icon, File01Icon, Location01Icon, SendIcon, SentIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { sendChatAction, setChatBotAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { SwitchRow } from "@/components/admin/switch-row"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Button, buttonVariants } from "@/components/ui/button"
import { Message, MessageContent, MessageFooter } from "@/components/ui/message"
import { MessageScroller, MessageScrollerButton, MessageScrollerContent, MessageScrollerItem, MessageScrollerProvider, MessageScrollerViewport } from "@/components/ui/message-scroller"
import { Textarea } from "@/components/ui/textarea"
import { toast } from "@/lib/toast"
import { cn } from "@/lib/utils"

export type ChatListItem = { id: string; name: string; phone: string; preview: string; at: string; unread: number }
export type ChatThreadMessage = { id: string; direction: "in" | "out" | "bot"; kind: string; body: string; hasMedia: boolean; mime: string | null; status: string; at: string }
export type ChatThreadInfo = { id: string; name: string; phone: string; botOff: boolean; canReply: boolean }

const TIME = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })
const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })
const DAY_LONG = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Kolkata" })
const sameDay = (a: Date, b: Date) => DAY.format(a) === DAY.format(b)
const when = (iso: string) => {
  const d = new Date(iso)
  return sameDay(d, new Date()) ? TIME.format(d) : DAY.format(d)
}
const STATUS: Record<string, string> = { sent: "Sent", delivered: "Delivered", read: "Read", failed: "Not sent", unknown: "Sending" }

/** New messages appear without reloading: the screen asks the server again every few seconds while it is open. */
export function ChatsAutoRefresh({ seconds = 5 }: { seconds?: number }) {
  const router = useRouter()
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible") router.refresh()
    }
    const timer = window.setInterval(tick, seconds * 1000)
    document.addEventListener("visibilitychange", tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener("visibilitychange", tick)
    }
  }, [router, seconds])
  return null
}

export function ChatList({ items, activeId }: { items: ChatListItem[]; activeId: string | null }) {
  if (!items.length)
    return <p className="p-6 text-sm text-muted-foreground">No chats yet. When a customer writes to your WhatsApp number, the conversation appears here.</p>
  return (
    <ul className="divide-y">
      {items.map((c) => (
        <li key={c.id}>
          <Link
            href={`/whatsapp/chats?c=${c.id}`}
            scroll={false}
            aria-current={c.id === activeId ? "true" : undefined}
            className="flex items-center gap-3 px-4 py-3 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted aria-[current]:bg-muted"
          >
            <Avatar>
              <AvatarFallback>{(c.name || "#").slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="flex items-center justify-between gap-2">
                <span className={cn("truncate text-sm", c.unread ? "font-semibold" : "font-medium")}>{c.name || c.phone}</span>
                <span className="shrink-0 text-xs text-muted-foreground">{when(c.at)}</span>
              </span>
              <span className="flex items-center justify-between gap-2">
                <span className={cn("truncate text-xs", c.unread ? "text-foreground" : "text-muted-foreground")}>{c.preview}</span>
                {c.unread ? <Badge className="shrink-0">{c.unread > 99 ? "99+" : c.unread}</Badge> : null}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function MediaBody({ m }: { m: ChatThreadMessage }) {
  const src = `/api/whatsapp/media/${m.id}`
  if (!m.hasMedia) return null
  if (m.kind === "image" || m.kind === "sticker")
    // eslint-disable-next-line @next/next/no-img-element -- fetched from Meta through Tany for the signed-in shop; never stored
    return <a href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt={m.kind === "sticker" ? "Sticker" : "Photo from the customer"} loading="lazy" className="max-h-72 max-w-full rounded-2xl object-contain" /></a>
  if (m.kind === "audio") return <audio controls preload="none" src={src} className="w-64 max-w-full" />
  if (m.kind === "video") return <video controls preload="none" src={src} className="max-h-72 max-w-full rounded-2xl" />
  return (
    <a href={src} className={buttonVariants({ variant: "outline", size: "sm" })}>
      <HugeiconsIcon icon={File01Icon} strokeWidth={2} data-icon="inline-start" aria-hidden />
      Download file
    </a>
  )
}

function LocationBody({ body }: { body: string }) {
  const lines = body.split("\n")
  const at = lines.find((l) => /^-?\d+\.\d+,-?\d+\.\d+$/.test(l))
  const place = lines.filter((l) => l !== at).join(", ")
  return (
    <span className="grid gap-1">
      {place ? <span>{place}</span> : null}
      {at ? (
        <a href={`https://www.google.com/maps/search/?api=1&query=${at}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
          <HugeiconsIcon icon={Location01Icon} strokeWidth={2} className="size-4" aria-hidden />
          Open in Maps
        </a>
      ) : null}
    </span>
  )
}

export function ChatThread({ info, messages, botAvailable }: { info: ChatThreadInfo; messages: ChatThreadMessage[]; botAvailable: boolean }) {
  const router = useRouter()
  const [draft, setDraft] = useState("")
  const [sending, startSend] = useTransition()
  const [botPending, startBot] = useTransition()
  const input = useRef<HTMLTextAreaElement>(null)

  const send = () => {
    const text = draft.trim()
    if (!text || sending) return
    startSend(async () => {
      const result = await sendChatAction(info.id, text)
      if (!result.ok) toast.error(result.error)
      else setDraft("")
      router.refresh()
      input.current?.focus()
    })
  }

  const setBot = (on: boolean) =>
    startBot(async () => {
      const result = await setChatBotAction(info.id, on)
      if (!result.ok) toast.error(result.error)
      else toast.success(on ? "Auto-reply is on for this chat." : "Auto-reply is off for this chat. Only you answer here.")
      router.refresh()
    })

  return (
    <MessageScrollerProvider>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-3 border-b px-4 py-3">
          <Link href="/whatsapp/chats" scroll={false} aria-label="All chats" className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "md:hidden")}>
            <HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />
          </Link>
          <Avatar>
            <AvatarFallback>{(info.name || "#").slice(0, 1).toUpperCase()}</AvatarFallback>
          </Avatar>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="truncate text-sm font-medium">{info.name || info.phone}</span>
            {info.name ? <a href={`tel:${info.phone}`} className="truncate text-xs text-muted-foreground">{info.phone}</a> : null}
          </span>
          {botAvailable ? (
            <div className="shrink-0">
              <SwitchRow id={`bot-${info.id}`} label="Auto-reply" checked={!info.botOff} disabled={botPending} onChange={setBot} className="items-center" />
            </div>
          ) : null}
        </div>

        <MessageScroller className="min-h-0 flex-1">
          <MessageScrollerViewport>
            <MessageScrollerContent className="justify-end gap-3 px-4 py-4">
              {messages.map((m, i) => {
                const mine = m.direction !== "in"
                const d = new Date(m.at)
                const newDay = i === 0 || !sameDay(d, new Date(messages[i - 1].at))
                return (
                  <MessageScrollerItem key={m.id}>
                    {newDay ? <p className="py-1 text-center text-xs text-muted-foreground">{sameDay(d, new Date()) ? "Today" : DAY_LONG.format(d)}</p> : null}
                    <Message align={mine ? "end" : "start"}>
                      <MessageContent>
                        <Bubble align={mine ? "end" : "start"} variant={m.status === "failed" ? "destructive" : m.direction === "out" ? "default" : m.direction === "bot" ? "tinted" : "secondary"}>
                          <MediaBody m={m} />
                          {m.kind === "location" ? (
                            <BubbleContent><LocationBody body={m.body} /></BubbleContent>
                          ) : m.body ? (
                            <BubbleContent className="whitespace-pre-wrap">{m.body}</BubbleContent>
                          ) : !m.hasMedia ? (
                            <BubbleContent className="italic">This kind of message can only be seen on WhatsApp.</BubbleContent>
                          ) : null}
                        </Bubble>
                        <MessageFooter className="gap-1.5 px-1 font-normal">
                          {m.direction === "bot" ? <span>Auto-reply ·</span> : null}
                          <span>{TIME.format(d)}</span>
                          {mine ? <span>· {STATUS[m.status] ?? m.status}</span> : null}
                        </MessageFooter>
                      </MessageContent>
                    </Message>
                  </MessageScrollerItem>
                )
              })}
            </MessageScrollerContent>
          </MessageScrollerViewport>
          <MessageScrollerButton />
        </MessageScroller>

        {info.canReply ? (
          <form
            className="flex items-end gap-2 border-t p-3"
            onSubmit={(e) => {
              e.preventDefault()
              send()
            }}
          >
            <Textarea
              ref={input}
              value={draft}
              maxLength={4096}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send()
                }
              }}
              placeholder="Type a reply"
              aria-label="Reply"
              className="max-h-40 min-h-10 py-2"
              rows={1}
            />
            <Button type="submit" size="icon" disabled={sending || !draft.trim()} aria-label="Send">
              <HugeiconsIcon icon={SendIcon} strokeWidth={2} />
            </Button>
          </form>
        ) : (
          <div className="grid gap-2 border-t p-4 text-sm">
            <p className="text-muted-foreground">More than 24 hours have passed since this customer last wrote, so WhatsApp only allows an approved message now. When they write again, you can reply freely.</p>
            <Link href="/whatsapp/templates" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit")}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />Send an approved message</Link>
          </div>
        )}
      </div>
    </MessageScrollerProvider>
  )
}
