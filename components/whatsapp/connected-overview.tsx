import { Tick02Icon, WhatsappIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Badge } from "@/components/ui/badge"
import { Separator } from "@/components/ui/separator"
import { DisconnectButton, ResumeButton, SendingSwitch } from "@/components/whatsapp/connection-controls"
import { MetaBillingLink } from "@/components/whatsapp/setup-steps"
import { cn } from "@/lib/utils"

type Props = {
  name: string
  phone: string
  paused: boolean
  pausedReason: string
  updatesOn: boolean
  /** Order messages Meta has approved, of those Tany sends. */
  approved: number
  total: number
  /** Tany's own switch for all businesses. While off, nothing goes out even with updates on. */
  platformSending: boolean
  canEdit: boolean
}

/** The connected number at the top, then what still has to happen before customers get messages, one step per row. */
export function ConnectedOverview({ name, phone, paused, pausedReason, updatesOn, approved, total, platformSending, canEdit }: Props) {
  const allApproved = total > 0 && approved === total
  return (
    <div className="grid gap-6">
      <div className="flex items-center gap-4">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted text-foreground">
          <HugeiconsIcon icon={WhatsappIcon} strokeWidth={2} className="size-5" aria-hidden />
        </span>
        <div className="grid min-w-0 flex-1 gap-0.5">
          <p className="truncate font-medium">{name}</p>
          <p className="truncate text-sm text-muted-foreground">{phone}</p>
        </div>
        <Badge variant={paused ? "destructive" : "live"}>{paused ? "Paused" : "Connected"}</Badge>
      </div>

      <Separator />

      <div className="grid gap-1">
        <h3 className="text-sm font-medium">Before customers get messages</h3>
        <ol className="divide-y">
          <Step n={1} done title="Number connected" hint="Messages go out from this number, under your business name." />
          <Step n={2} title="Pay Meta for messages" hint="Add a card in WhatsApp Manager. Meta charges you directly, separate from your Tany plan.">
            <MetaBillingLink />
          </Step>
          <Step
            n={3}
            done={allApproved}
            title="Meta approves your messages"
            hint={allApproved ? "Every order message can be sent." : "Usually within a few hours. Use Check with Meta below to see the latest."}
          >
            <Badge variant={allApproved ? "live" : "secondary"}>{approved} of {total} approved</Badge>
          </Step>
          {paused ? (
            <Step n={4} title="Sending is paused" hint={pausedReason} tone="destructive">
              <ResumeButton disabled={!canEdit} />
            </Step>
          ) : (
            <Step n={4} done={updatesOn && platformSending} switchRow>
              <SendingSwitch on={updatesOn} disabled={!canEdit} hint={platformSending ? undefined : "Tany has not switched sending on yet, so nothing goes out for now."} />
            </Step>
          )}
        </ol>
      </div>

      <Separator />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">Disconnecting stops all messages. Your history stays.</p>
        <DisconnectButton disabled={!canEdit} />
      </div>
    </div>
  )
}

function Step({ n, done = false, title, hint, tone, switchRow, children }: { n: number; done?: boolean; title?: string; hint?: string; tone?: "destructive"; switchRow?: boolean; children?: React.ReactNode }) {
  return (
    <li className="flex items-start gap-3 py-4 first:pt-3 last:pb-0">
      <span
        aria-label={done ? "Done" : `Step ${n}`}
        className={cn(
          "mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-medium",
          done ? "bg-primary text-primary-foreground" : tone === "destructive" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground",
        )}
      >
        {done ? <HugeiconsIcon icon={Tick02Icon} strokeWidth={2.5} className="size-3.5" aria-hidden /> : n}
      </span>
      {switchRow ? (
        <div className="min-w-0 flex-1">{children}</div>
      ) : (
        <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="grid min-w-0 gap-0.5">
            <p className={cn("text-sm font-medium", tone === "destructive" && "text-destructive")}>{title}</p>
            {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
          </div>
          {children}
        </div>
      )}
    </li>
  )
}
