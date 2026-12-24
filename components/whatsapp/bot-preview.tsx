"use client"

// The admin side's "WhatsApp Preview" panel (the team's automations builder), answering with the shop's real bot as it stands on
// screen, unsaved changes included. It shows what the customer sees, so it keeps WhatsApp's own look. Nothing is sent or stored.
import { Menu01Icon, Message01Icon, RotateClockwiseIcon, SentIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useRef, useState, useTransition } from "react"

import { previewBotAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { toast } from "@/lib/toast"
import type { BotReply } from "@/lib/whatsapp/bot"
import type { WhatsAppBotSettings } from "@/lib/whatsapp/bot-brain"
import { cn } from "@/lib/utils"

type Choice = { id: string; title: string }
type Entry = { from: "customer"; text: string } | { from: "shop"; reply: BotReply }
export type PreviewRule = { id?: string; name: string; keywords: string[]; reply: string; menuTitle: string; enabled: boolean }

/** WhatsApp's own bold (*word*). */
function Formatted({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\*[^*\n]+\*)/g).map((part, i) => (/^\*[^*\n]+\*$/.test(part) ? <strong key={i}>{part.slice(1, -1)}</strong> : <span key={i}>{part}</span>))}
    </>
  )
}

function Bubble({ entry, onChoose }: { entry: Entry; onChoose?: (choice: Choice) => void }) {
  const customer = entry.from === "customer"
  const choices: Choice[] = entry.from === "shop" ? (entry.reply.type === "list" ? entry.reply.rows : entry.reply.type === "buttons" ? entry.reply.buttons : []) : []
  return (
    <div className={cn("flex animate-in fade-in slide-in-from-bottom-1 duration-200 motion-reduce:animate-none", customer ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[88%] overflow-hidden rounded-2xl px-3 py-2 shadow-sm", customer ? "rounded-br-sm bg-[#d9fdd3] text-zinc-900" : "rounded-bl-sm bg-white text-zinc-900")}>
        <p className="whitespace-pre-line break-words text-sm leading-5">{entry.from === "customer" ? entry.text : <Formatted text={entry.reply.body} />}</p>
        <p className="mt-1 text-right text-[10px] text-zinc-500">10:24 AM</p>
        {entry.from === "shop" && entry.reply.type === "list" ? (
          <p className="-mx-3 mt-2 flex items-center justify-center gap-1.5 border-t border-zinc-200 px-3 py-2 text-sm font-medium text-[#027eb5]">
            <HugeiconsIcon icon={Menu01Icon} className="size-4" />
            {entry.reply.button}
          </p>
        ) : null}
        {choices.map((c) => (
          <button
            key={c.id}
            type="button"
            disabled={!onChoose}
            onClick={() => onChoose?.(c)}
            className="-mx-3 flex min-h-10 w-[calc(100%+1.5rem)] items-center justify-center border-t border-zinc-200 px-3 text-sm font-medium text-[#027eb5] transition-colors enabled:hover:bg-sky-50 disabled:cursor-default"
          >
            {c.title}
          </button>
        ))}
      </div>
    </div>
  )
}

export function BotPreview({
  shopName,
  title,
  sample,
  settings,
  rule,
  closed = false,
}: {
  shopName: string
  title?: string
  /** The customer's first message, sent when the preview opens or restarts. */
  sample?: string
  settings?: Partial<WhatsAppBotSettings>
  rule?: PreviewRule
  closed?: boolean
}) {
  const [entries, setEntries] = useState<Entry[]>([])
  const [text, setText] = useState("")
  const [pending, start] = useTransition()
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Scrolls the chat only, never the page around it.
    const chat = end.current?.parentElement
    if (entries.length && chat) chat.scrollTo({ top: chat.scrollHeight, behavior: "smooth" })
  }, [entries])

  const ask = (said: string, choice: string | null, fresh = false) =>
    start(async () => {
      setEntries((e) => [...(fresh ? [] : e), { from: "customer", text: said }])
      setText("")
      // The draft as it is when the customer writes: typing in the form does not restart the chat.
      const result = await previewBotAction({ text: choice ? "" : said, choice, settings, rule: rule && rule.keywords.length + rule.reply.length ? rule : undefined, closed })
      if (result.ok) setEntries((e) => [...e, { from: "shop", reply: result.reply }])
      else toast.error(result.error)
    })

  const restart = () => (sample ? ask(sample, null, true) : setEntries([]))
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !sample) return
    started.current = true
    ask(sample, null, true)
    // Only the first open sends the sample; Restart sends it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <section aria-label="WhatsApp Preview" className="overflow-hidden rounded-xl bg-card shadow-sm ring-1 ring-foreground/10">
      <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div>
          <h3 className="font-semibold">WhatsApp Preview</h3>
          <p className="mt-1 text-xs text-muted-foreground">Try it like your customer would</p>
          {title ? <p className="mt-2 text-sm font-medium">{title}</p> : null}
        </div>
        <Button size="sm" variant="ghost" disabled={pending} onClick={restart} aria-label="Restart preview">
          <HugeiconsIcon icon={RotateClockwiseIcon} strokeWidth={2} data-icon="inline-start" />
          Restart
        </Button>
      </div>
      <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/15">
          <HugeiconsIcon icon={Message01Icon} className="size-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{shopName}</p>
          <p className="text-xs text-white/75">Business account</p>
        </div>
      </div>
      <div className="max-h-[60vh] min-h-80 space-y-3 overflow-y-auto bg-[#efe7dd] p-4">
        <p className="text-center text-[11px] text-zinc-500">Today</p>
        {entries.map((entry, i) => (
          <Bubble key={i} entry={entry} onChoose={pending ? undefined : (c) => ask(c.title, c.id)} />
        ))}
        {pending ? <p className="text-xs text-zinc-500">typing...</p> : null}
        <div ref={end} />
      </div>
      <form
        className="flex gap-2 border-t p-3"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) ask(text.trim(), null)
        }}
      >
        <Input aria-label="Message" placeholder="Type a message..." value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" size="sm" disabled={pending || !text.trim()}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />Send</Button>
      </form>
      <p className="border-t px-4 py-3 text-xs text-muted-foreground">Preview only — nothing is sent</p>
    </section>
  )
}
