"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { setBotAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { SwitchRow } from "@/components/admin/switch-row"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { toast } from "@/lib/toast"

const ago = (iso: string) => {
  const minutes = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 60_000))
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`
}

/** The bot's main switch, with how much it has answered. */
export function BotSwitchCard({ on, disabled, answered, lastReplyAt, note }: { on: boolean; disabled: boolean; answered: number; lastReplyAt: string | null; note: string | null }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [value, setValue] = useState(on)
  return (
    <Card>
      <CardContent className="grid gap-3">
        {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
        <SwitchRow
          id="wa-bot-on"
          label="Answer customers automatically"
          hint="Every message to your WhatsApp number gets an answer within seconds, day and night."
          checked={value}
          disabled={disabled || pending}
          onChange={(next) =>
            start(async () => {
              setValue(next)
              const result = await setBotAction(next)
              if (!result.ok) {
                setValue(!next)
                toast.error(result.error)
              } else toast.success(next ? "The bot is answering customers." : "The bot is off.")
              router.refresh()
            })
          }
        />
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant={value ? "live" : "secondary"}>{value ? "On" : "Off"}</Badge>
          <span>{answered ? `${answered.toLocaleString("en-IN")} messages answered` : "No messages answered yet"}</span>
          {lastReplyAt ? <span>· last {ago(lastReplyAt)}</span> : null}
        </div>
      </CardContent>
    </Card>
  )
}
