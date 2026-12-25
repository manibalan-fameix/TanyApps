"use client"

import { Cancel01Icon, HelpCircleIcon, Notification03Icon, PlayIcon, SentIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState, useSyncExternalStore } from "react"

import { InstallSteps, isInstalled } from "@/components/app/install-app"
import { usePhone } from "@/components/app/phone"
import { type PushState, usePush } from "@/components/app/push-client"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Switch } from "@/components/ui/switch"
import { toast } from "@/lib/toast"

const HELP: Partial<Record<PushState, string>> = {
  unsupported: "This browser cannot show alerts. Open Tany in Chrome, Edge, Firefox or Safari.",
  install: "On an iPhone, alerts work once Tany is on your home screen.",
  blocked: "Alerts are blocked for Tany. Allow notifications for this site in your browser or phone settings, then come back here.",
}

/** The switch on the Notifications page. Nothing is shown where alerts are not set up. */
export function PushCard({ shopId, noun }: { shopId: string; noun: string }) {
  const push = usePush(shopId)
  const [steps, setSteps] = useState(false)
  if (push.state === "hidden") return null
  const on = push.state === "on"
  const flip = async (next: boolean) => {
    const done = await (next ? push.turnOn() : push.turnOff())
    if (!done.ok) toast.error(done.error)
    else toast.success(next ? `New ${noun}s will show on this device` : "Alerts are off on this device")
  }
  const test = async () => {
    const sent = await push.test()
    if (sent.ok) toast.success("Test sent")
    else toast.error(sent.error)
  }
  // A browser that never had alerts first signs up with its maker's service, which was seen to take half a minute.
  const help = push.busy && push.state === "off" ? "Turning on. The first time can take up to a minute." : HELP[push.state]
  return (
    <Card>
      <CardHeader>
        <CardTitle id="push-title">Alerts on this device</CardTitle>
        <CardDescription>Hear about new {noun}s even when Tany is closed. Each person turns this on, on each phone or computer they use.</CardDescription>
        <CardAction>
          <Switch aria-labelledby="push-title" checked={on} disabled={push.busy || (!on && push.state !== "off")} onCheckedChange={flip} />
        </CardAction>
      </CardHeader>
      {on || help ? (
        <CardContent className="grid justify-items-start gap-3 text-sm text-muted-foreground">
          <p>{help ?? `${noun === "lead" ? "Shows the car, the time asked for and your showroom's name" : "Shows the amount, the number of items and your shop's name"}. Customer details are never shown on a locked screen.`}</p>
          {on ? <Button size="sm" variant="outline" disabled={push.busy} onClick={test}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />Send a test</Button> : null}
          {push.state === "install" ? <Button size="sm" onClick={() => setSteps(true)}><HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} data-icon="inline-start" />Show me how</Button> : null}
        </CardContent>
      ) : null}
      <InstallSteps open={steps} onOpenChange={setSteps} after="Open Tany from your home screen and turn alerts on." />
    </Card>
  )
}

const DISMISSED = "tany-push-later"
const noSubscribe = () => () => {}
const wasDismissed = () => {
  try {
    return localStorage.getItem(DISMISSED) === "1"
  } catch {
    return false
  }
}

/** Offers alerts once, on top of the orders on a phone or in the installed app. Closing it is remembered; the switch stays in Notifications. */
export function PushOffer({ shopId, noun }: { shopId: string; noun: string }) {
  const push = usePush(shopId)
  const phone = usePhone()
  const installed = useSyncExternalStore(noSubscribe, isInstalled, () => false)
  const before = useSyncExternalStore(noSubscribe, wasDismissed, () => true)
  const [closed, setClosed] = useState(false)
  const [steps, setSteps] = useState(false)
  if (before || closed || !(phone || installed) || !["off", "install"].includes(push.state)) return null
  const close = () => {
    setClosed(true)
    try {
      localStorage.setItem(DISMISSED, "1")
    } catch {
      // Not remembered: it is offered again next time.
    }
  }
  const start = async () => {
    if (push.state === "install") return setSteps(true)
    const done = await push.turnOn()
    if (done.ok) toast.success(`New ${noun}s will show on this device`)
    else toast.error(done.error)
  }
  return (
    <section aria-label={`New ${noun} alerts`} className="card-surface flex items-center gap-3 p-4">
      <HugeiconsIcon icon={Notification03Icon} strokeWidth={2} className="size-6 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="font-medium">Never miss {noun === "order" ? "an" : "a"} {noun}</p>
        <p className="text-sm text-muted-foreground">Get an alert even when Tany is closed.</p>
      </div>
      <Button size="sm" disabled={push.busy} onClick={start}><HugeiconsIcon icon={PlayIcon} strokeWidth={2} data-icon="inline-start" />{push.busy ? "Turning on…" : "Turn on"}</Button>
      <Button size="icon-sm" variant="ghost" aria-label="Not now" onClick={close}>
        <HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
      </Button>
      <InstallSteps open={steps} onOpenChange={setSteps} after="Open Tany from your home screen and turn alerts on." />
    </section>
  )
}

/** Keeps alerts that were turned on working, from any page. Draws nothing. */
export function PushKeeper({ shopId }: { shopId: string }) {
  usePush(shopId)
  return null
}
