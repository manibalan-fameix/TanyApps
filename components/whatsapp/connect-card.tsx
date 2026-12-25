"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { connectAction } from "@/app/(admin)/(shell)/whatsapp/actions"
import { loadMetaSdk, openSignup, type SignupConfig } from "@/components/whatsapp/meta-signup"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { toast } from "@/lib/toast"
import { Link04Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export function ConnectCard({ config, disabled }: { config: SignupConfig; disabled: boolean }) {
  const router = useRouter()
  const [understood, setUnderstood] = useState(false)
  const [ready, setReady] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [pending, start] = useTransition()
  const facebook = useRef<Awaited<ReturnType<typeof loadMetaSdk>> | null>(null)

  useEffect(() => {
    if (disabled) return
    let active = true
    loadMetaSdk(config).then(
      (loaded) => {
        if (!active) return
        facebook.current = loaded
        setReady(true)
      },
      () => active && setBlocked(true),
    )
    return () => {
      active = false
    }
  }, [config, disabled])

  const connect = () => {
    if (!facebook.current) return
    // The window must open during the click itself, so this runs before any waiting.
    const signup = openSignup(facebook.current, config)
    start(async () => {
      const chosen = await signup
      if (!chosen) {
        console.warn("whatsapp connect: Meta's window closed without a sign-up code")
        toast.info("Meta's window was closed before setup finished. If no window appeared, allow pop-ups and try again.")
        return
      }
      const result = await connectAction(chosen)
      if (!result.ok) toast.error(result.error)
      else {
        toast.success("WhatsApp connected.", { description: "Now add your payment method in Meta." })
        router.refresh()
      }
    })
  }

  return (
    <div className="grid gap-4">
      <Alert>
        <AlertTitle>Before you connect</AlertTitle>
        <AlertDescription>
          <p>The number you connect may stop working in the WhatsApp Business app on your phone. You read and answer customers&apos; messages on the Chats tab here instead.</p>
          <p>Chats are kept for 90 days.</p>
        </AlertDescription>
      </Alert>
      <Field orientation="horizontal">
        <Checkbox id="wa-understood" checked={understood} disabled={disabled} onCheckedChange={(checked) => setUnderstood(checked === true)} />
        <FieldLabel htmlFor="wa-understood" className="font-normal">I understand, and this number can be used this way.</FieldLabel>
      </Field>
      {blocked ? <p className="text-sm text-destructive">Meta could not be loaded. Turn off ad or tracker blockers for this page, then reload.</p> : null}
      <Button className="w-fit" disabled={disabled || !understood || !ready || pending} onClick={connect}><HugeiconsIcon icon={Link04Icon} strokeWidth={2} data-icon="inline-start" />
        {pending ? "Connecting..." : "Connect with Meta"}
      </Button>
    </div>
  )
}
