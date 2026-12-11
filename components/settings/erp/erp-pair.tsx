"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useSyncExternalStore, useTransition } from "react"

import { approveErpDevice, denyErpDevice } from "@/app/(admin)/(shell)/settings/erp/actions"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { PairingView } from "@/lib/erp/devices"
import { AGENT_PROVIDERS, ERP_PROFILES, agentReader, isAgentProvider, type AgentProvider } from "@/lib/erp/profiles"
import { toast } from "@/lib/toast"

import { ErpMark } from "./erp-mark"

/** Turns what the owner types into the ACDE-2347 form, as they type. */
const formatCode = (v: string) => {
  const raw = v.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8)
  return raw.length > 4 ? `${raw.slice(0, 4)}-${raw.slice(4)}` : raw
}

/** The software the owner last opened in the connect sheet, so the approval page can start with it. */
export const SOFTWARE_HINT_KEY = "tany-connect-software"

const noSubscribe = () => () => {}

/** "Got a code? Enter it": for an owner who approves from another device, like their phone. */
export function EnterCodeForm({ initial = "" }: { initial?: string }) {
  const router = useRouter()
  const [value, setValue] = useState(initial)
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.replace("-", "").length === 8) router.push(`/settings/erp/pair?code=${encodeURIComponent(value)}`)
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="erp-pair-code">Code shown in Tany Connect</Label>
        <Input id="erp-pair-code" value={value} onChange={(e) => setValue(formatCode(e.target.value))} placeholder="ACDE-2347" autoComplete="off" spellCheck={false} className="w-40 font-mono tracking-widest uppercase" />
      </div>
      <Button type="submit" variant="outline" disabled={value.replace("-", "").length !== 8}>Continue</Button>
    </form>
  )
}

/**
 * Approve or refuse a shop computer. On the same network as the computer (the usual case: the owner downloaded Tany Connect on
 * it and the browser opened by itself) it is one press. From anywhere else, the owner types the code from the computer's
 * screen, so a link someone sent cannot connect a stranger's computer to the shop.
 */
export function PairApproval({ code, pairing, shopName, current, replacesComputer }: { code: string; pairing: PairingView | null; shopName: string; current: { provider: string; label: string; agent: AgentProvider | null } | null; replacesComputer: boolean }) {
  const router = useRouter()
  // Without a shop computer yet, start from the software the owner picked in the connect sheet (null while rendering on the server).
  const hint = useSyncExternalStore(noSubscribe, () => window.localStorage.getItem(SOFTWARE_HINT_KEY), () => null)
  const [picked, setSoftware] = useState<AgentProvider | null>(null)
  const software: AgentProvider = picked ?? current?.agent ?? (hint && isAgentProvider(hint) ? hint : "tally")
  const label = ERP_PROFILES[software].label
  const replacing = current && current.provider !== software ? current.label : null
  const [typed, setTyped] = useState("")
  const [done, setDone] = useState<"approved" | "denied" | null>(null)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  if (!code) {
    return (
      <div className="grid gap-4">
        <p className="text-sm text-muted-foreground">Open Tany Connect on your shop computer. It shows an 8-letter code; enter it here.</p>
        <EnterCodeForm />
      </div>
    )
  }
  if (!pairing) {
    return (
      <div className="grid gap-4">
        <Alert variant="destructive">
          <AlertTitle>We could not find that code</AlertTitle>
          <AlertDescription>Check it against the code shown in Tany Connect, and try again.</AlertDescription>
        </Alert>
        <EnterCodeForm />
      </div>
    )
  }
  if (done === "approved" || pairing.status === "claimed" || pairing.status === "approved") {
    return (
      <div className="grid gap-3">
        <Alert>
          <AlertTitle>{pairing.deviceName} is connected to {shopName}</AlertTitle>
          <AlertDescription>Tany Connect is now reading Tally. You can close this tab. Next, choose where online sales are booked.</AlertDescription>
        </Alert>
        <Button className="w-fit" render={<Link href="/settings/erp" />} nativeButton={false}>Open Tally settings</Button>
      </div>
    )
  }
  if (done === "denied" || pairing.status === "denied") return <p className="text-sm text-muted-foreground">This computer was not connected. Nothing was shared with it.</p>
  if (pairing.expired) {
    return (
      <div className="grid gap-4">
        <Alert variant="destructive">
          <AlertTitle>This code has expired</AlertTitle>
          <AlertDescription>Codes last 15 minutes. Close Tany Connect and open it again for a new one.</AlertDescription>
        </Alert>
        <EnterCodeForm />
      </div>
    )
  }

  const needsTyping = !pairing.sameNetwork
  const typedOk = typed.replace("-", "") === pairing.userCode.replace("-", "")

  const approve = () =>
    start(async () => {
      setError("")
      const result = await approveErpDevice(pairing.userCode, software)
      if (!result.ok) return setError(result.error)
      toast.success(`${result.deviceName} is connected.`)
      setDone("approved")
      router.refresh()
    })
  const deny = () =>
    start(async () => {
      await denyErpDevice(pairing.userCode)
      setDone("denied")
    })

  return (
    <div className="grid max-w-xl gap-5" data-testid="erp-pair">
      <div className="flex items-start gap-3">
        <ErpMark provider={software} />
        <div className="min-w-0">
          <p className="font-medium">Connect &ldquo;{pairing.deviceName}&rdquo; to {shopName}?</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{[pairing.os, pairing.agentVersion ? `Tany Connect ${pairing.agentVersion}` : ""].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      {needsTyping ? (
        <Alert variant="destructive">
          <AlertTitle>This computer is on a different internet connection from you</AlertTitle>
          <AlertDescription>
            That is fine if you are approving from your phone. Only continue if you installed Tany Connect yourself, just now, on your shop computer. Type the code that computer shows.
          </AlertDescription>
        </Alert>
      ) : (
        <div className="grid gap-1 rounded-lg border p-4">
          <p className="text-sm text-muted-foreground">Check this matches the code in Tany Connect</p>
          <p className="font-mono text-2xl font-semibold tracking-widest">{pairing.userCode}</p>
        </div>
      )}

      {needsTyping ? (
        <div className="grid gap-1.5">
          <Label htmlFor="erp-pair-typed">Code shown on the shop computer</Label>
          <Input id="erp-pair-typed" value={typed} onChange={(e) => setTyped(formatCode(e.target.value))} placeholder="ACDE-2347" autoComplete="off" spellCheck={false} className="w-40 font-mono tracking-widest uppercase" />
        </div>
      ) : null}

      <div className="grid gap-1.5">
        <Label htmlFor="erp-pair-software">Software on that computer</Label>
        <Select
          items={AGENT_PROVIDERS.map((p) => ({ value: p, label: ERP_PROFILES[p].label }))}
          value={software}
          onValueChange={(v) => { if (v && isAgentProvider(String(v))) setSoftware(String(v) as AgentProvider) }}
        >
          <SelectTrigger id="erp-pair-software" className="w-full sm:w-72"><SelectValue /></SelectTrigger>
          <SelectContent>
            {AGENT_PROVIDERS.map((p) => <SelectItem key={p} value={p}>{ERP_PROFILES[p].label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <ul className="grid list-disc gap-1 pl-5 text-sm text-muted-foreground">
        {agentReader(software) === "tally" ? (
          <li>It reads items, prices and stock from Tally and books accepted online orders as Tally sales bills.</li>
        ) : (
          <li>It reads items, prices and stock from the stock report {label} saves into a folder on that computer. Online orders are not entered in {label}: bill them there as usual.</li>
        )}
        <li>It only connects out to Tanyverse. Nothing on the internet can reach your computer.</li>
        <li>You can remove it any time from Settings → ERP & billing software.</li>
      </ul>

      {replacing ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">This replaces your {replacing} connection. Its item links and history are removed; your products stay.</p> : null}
      {replacesComputer ? <p className="text-sm text-muted-foreground">Another computer is connected now. It stops syncing when this one connects.</p> : null}
      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={approve} disabled={pending || (needsTyping && !typedOk)}>{pending ? "Connecting…" : "Approve"}</Button>
        <Button type="button" variant="outline" onClick={deny} disabled={pending}>This wasn&apos;t me</Button>
      </div>
    </div>
  )
}
