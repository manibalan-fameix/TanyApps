"use client"

import { SwitchRow } from "@/components/admin/switch-row"
import { useRouter } from "next/navigation"
import { useTransition } from "react"

import { disconnectAction, refreshTemplatesAction, resumeAction, setUpdatesAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { toast } from "@/lib/toast"
import { PlayIcon, RefreshIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

type Action = () => Promise<{ ok: true } | { ok: false; error: string }>

function useRun() {
  const router = useRouter()
  const [pending, start] = useTransition()
  const run = (action: Action, done: string) =>
    start(async () => {
      const result = await action()
      if (result.ok) toast.success(done)
      else toast.error(result.error)
      router.refresh()
    })
  return { pending, run }
}

export function SendingSwitch({ on, disabled, hint }: { on: boolean; disabled: boolean; hint?: string }) {
  const { pending, run } = useRun()
  return (
    <SwitchRow id="wa-sending" label="Send updates to customers" hint={["Only to customers who ticked the box at checkout.", hint].filter(Boolean).join(" ")} checked={on} disabled={disabled || pending} onChange={(checked) => run(() => setUpdatesAction(checked), checked ? "Updates are on." : "Updates are off.")} />
  )
}

export function ResumeButton({ disabled }: { disabled: boolean }) {
  const { pending, run } = useRun()
  return <Button className="w-fit" size="sm" disabled={disabled || pending} onClick={() => run(resumeAction, "Sending resumed.")}><HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />I have fixed it, resume</Button>
}

export function RefreshTemplatesButton({ disabled }: { disabled: boolean }) {
  const { pending, run } = useRun()
  return <Button variant="outline" size="sm" disabled={disabled || pending} onClick={() => run(refreshTemplatesAction, "Checked with Meta.")}><HugeiconsIcon icon={RefreshIcon} strokeWidth={2} data-icon="inline-start" />{pending ? "Checking..." : "Check with Meta"}</Button>
}

export function DisconnectButton({ disabled }: { disabled: boolean }) {
  const { pending, run } = useRun()
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" size="sm" className="w-fit" disabled={disabled || pending} />}>Disconnect WhatsApp</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect WhatsApp?</AlertDialogTitle>
          <AlertDialogDescription>Updates stop and waiting messages are not sent. Tany deletes its access to your WhatsApp account. Your message history stays.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep connected</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => run(disconnectAction, "WhatsApp disconnected.")}>Disconnect</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
