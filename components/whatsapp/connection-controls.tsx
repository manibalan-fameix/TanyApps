"use client"

import { useRouter } from "next/navigation"
import { useTransition } from "react"

import { disconnectAction, refreshTemplatesAction, resumeAction, setUpdatesAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldContent, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/lib/toast"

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

export function SendingSwitch({ on, disabled }: { on: boolean; disabled: boolean }) {
  const { pending, run } = useRun()
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor="wa-sending">Send order updates</FieldLabel>
        <FieldDescription>Only to customers who ticked the box at checkout.</FieldDescription>
      </FieldContent>
      <Switch id="wa-sending" checked={on} disabled={disabled || pending} onCheckedChange={(checked) => run(() => setUpdatesAction(checked), checked ? "Order updates are on." : "Order updates are off.")} />
    </Field>
  )
}

export function ResumeButton({ disabled }: { disabled: boolean }) {
  const { pending, run } = useRun()
  return <Button className="w-fit" size="sm" disabled={disabled || pending} onClick={() => run(resumeAction, "Sending resumed.")}>I have fixed it, resume</Button>
}

export function RefreshTemplatesButton({ disabled }: { disabled: boolean }) {
  const { pending, run } = useRun()
  return <Button variant="outline" size="sm" disabled={disabled || pending} onClick={() => run(refreshTemplatesAction, "Checked with Meta.")}>{pending ? "Checking..." : "Check with Meta"}</Button>
}

export function DisconnectButton({ disabled }: { disabled: boolean }) {
  const { pending, run } = useRun()
  return (
    <AlertDialog>
      <AlertDialogTrigger render={<Button variant="outline" className="w-fit" disabled={disabled || pending} />}>Disconnect WhatsApp</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Disconnect WhatsApp?</AlertDialogTitle>
          <AlertDialogDescription>Order updates stop and waiting messages are not sent. Tanyverse deletes its access to your WhatsApp account. Your message history stays.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Keep connected</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={() => run(disconnectAction, "WhatsApp disconnected.")}>Disconnect</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
