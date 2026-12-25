"use client"

import { Copy01Icon, Key01Icon, PencilEdit02Icon, Tick02Icon, Unlink03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { choosePickup, connectShiprocket, disconnectShiprocket, resetWebhookToken } from "@/app/(admin)/(shell)/settings/shipping/actions"
import { Badge } from "@/components/ui/badge"
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { toast } from "@/lib/toast"

const API_USERS_URL = "https://app.shiprocket.in/seller/settings/additional-settings/api-users"
const WEBHOOKS_URL = "https://app.shiprocket.in/seller/settings/additional-settings/webhooks"
const PICKUPS_URL = "https://app.shiprocket.in/seller/settings/company-setup/pickup-addresses"
const LABELS_URL = "https://app.shiprocket.in/seller/settings/company-setup/label-settings"

/** One part of the card, divided from the one above it by a line, like the Payments screen. */
function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-3 border-t pt-6">
      <h2 className="type-subsection">{title}</h2>
      {children}
    </section>
  )
}

export type PickupOption = { name: string; label: string }

function Copyable({ label, value }: { label: string; value: string }) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-md bg-muted px-2 py-1.5 text-xs">{value}</code>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void navigator.clipboard?.writeText(value).then(() => toast.success(`${label} copied`), () => toast.error("Could not copy. Select it and copy by hand."))}
        >
          <HugeiconsIcon icon={Copy01Icon} data-icon="inline-start" />
          Copy
        </Button>
      </div>
    </Field>
  )
}

export function ShiprocketPanel({
  account,
  pickups,
  pickupError,
  webhookUrl,
  referralUrl,
}: {
  account: { login: string; pickupLocation: string; status: string; webhookToken: string } | null
  pickups: PickupOption[]
  /** Set when Shiprocket could not list the pickup addresses just now. */
  pickupError: string
  webhookUrl: string
  /** Tany's Shiprocket referral link, for shops without an account. */
  referralUrl: string
}) {
  const router = useRouter()
  const [editing, setEditing] = useState(!account)
  const [email, setEmail] = useState(account?.login ?? "")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [pending, start] = useTransition()
  const [ask, setAsk] = useState<{ title: string; label: string; destructive?: boolean; go: () => void } | null>(null)
  const failed = account?.status === "failed"

  const connect = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const result = await connectShiprocket({ email, password })
      if (!result.ok) return setError(result.error)
      setError("")
      setPassword("")
      setEditing(false)
      toast.success("Shiprocket is connected.")
      router.refresh()
    })
  }

  const run = (action: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string) =>
    start(async () => {
      const result = await action()
      if (!result.ok) return void toast.error(result.error)
      toast.success(success)
      router.refresh()
    })

  return (
    <div className="grid gap-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-medium">Shiprocket</p>
          <p className="mt-1 text-sm text-muted-foreground">Book couriers for your delivery orders from your own Shiprocket account. Charges come from your Shiprocket wallet, and tracking updates come back to Tany.</p>
        </div>
        {account ? <Badge variant={failed ? "destructive" : "live"}>{failed ? "Reconnect needed" : "Connected"}</Badge> : <Badge variant="secondary">Not connected</Badge>}
      </div>

      {account && !editing ? (
        <PanelSection title="Account">
          <FieldGroup className="grid form-grid">
            <Field>
              <FieldLabel>API user</FieldLabel>
              <p className="text-sm">{account.login}</p>
              {failed ? <FieldDescription className="text-destructive">Shiprocket stopped accepting this API user. Enter it again.</FieldDescription> : null}
            </Field>
            <Field>
              <FieldLabel htmlFor="pickup">Pickup address</FieldLabel>
              {pickups.length > 0 ? (
                <Select items={pickups.map((p) => ({ value: p.name, label: p.label }))} value={account.pickupLocation || null} onValueChange={(name) => name && run(() => choosePickup(String(name)), "Pickup address saved")}>
                  <SelectTrigger id="pickup" className="w-full" disabled={pending}>
                    <SelectValue placeholder="Choose where couriers collect from" />
                  </SelectTrigger>
                  <SelectContent>
                    {pickups.map((p) => (
                      <SelectItem key={p.name} value={p.name}>{p.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-sm text-muted-foreground">{pickupError || <>Shiprocket has no pickup address switched on. <a className="underline" href={PICKUPS_URL} target="_blank" rel="noreferrer">Open Pick Up Addresses in Shiprocket</a>, add one or turn on its Status switch, then reload this page.</>}</p>
              )}
            </Field>
            <div className="form-wide flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />Change API user</Button>
              <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={pending} onClick={() => setAsk({ title: "Disconnect Shiprocket? Parcels already booked stay in your Shiprocket account.", label: "Disconnect", destructive: true, go: () => run(disconnectShiprocket, "Shiprocket disconnected") })}><HugeiconsIcon icon={Unlink03Icon} strokeWidth={2} data-icon="inline-start" />
                Disconnect
              </Button>
            </div>
          </FieldGroup>
        </PanelSection>
      ) : null}

      {editing ? (
        <PanelSection title={account ? "Change API user" : "Connect your account"}>
          <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
            <li>
              In Shiprocket, open <a className="underline" href={API_USERS_URL} target="_blank" rel="noreferrer">Settings → API → API Users</a> and tap Add New API User.
            </li>
            <li>Use an email that is not your Shiprocket login, and give it a password.</li>
            <li>Enter that email and password here.</li>
          </ol>
          <form onSubmit={connect}>
            <FieldGroup className="grid form-grid">
              <Field>
                <FieldLabel htmlFor="sr-email">API user email</FieldLabel>
                <Input id="sr-email" type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </Field>
              <Field>
                <FieldLabel htmlFor="sr-password">API user password</FieldLabel>
                <Input id="sr-password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <FieldDescription>Encrypted with your business&apos;s own key and never shown again.</FieldDescription>
              </Field>
              {error ? <p className="form-wide text-sm text-destructive">{error}</p> : null}
              {account ? (
                <Button type="button" variant="ghost" className="w-fit" onClick={() => setEditing(false)}>Cancel</Button>
              ) : null}
              <Button type="submit" className="w-fit" disabled={pending}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />{account ? "Save API user" : "Connect Shiprocket"}</Button>
            </FieldGroup>
          </form>
          {!account && referralUrl ? (
            <p className="text-sm text-muted-foreground">
              No Shiprocket account yet? <a className="underline" href={referralUrl} target="_blank" rel="noreferrer">Create one free</a>, finish its KYC, then come back here.
            </p>
          ) : null}
        </PanelSection>
      ) : null}

      {account && !editing ? (
        <PanelSection title="Your labels">
          <p className="text-sm text-muted-foreground">
            Shiprocket prints the label you stick on each parcel. Once, in Shiprocket, open <a className="underline" href={LABELS_URL} target="_blank" rel="noreferrer">Settings → Company Setup → Label Settings</a> and tap Edit on Standard Label: add your logo, your customer care phone and email, and your own state in the line about disputes. Tany fills in the items with your SKU, HSN and GST rate.
          </p>
        </PanelSection>
      ) : null}

      {account && !editing ? (
        <PanelSection title="Tracking updates">
          <p className="text-sm text-muted-foreground">
            In Shiprocket, open <a className="underline" href={WEBHOOKS_URL} target="_blank" rel="noreferrer">Settings → Webhooks</a>, switch it on, paste this address and token, choose <span className="font-medium text-foreground">x-api-key</span> as the token type, then Save. Tany then moves orders to Out for delivery and Completed by itself.
          </p>
          <FieldGroup className="grid form-grid">
            <Copyable label="Webhook address" value={webhookUrl} />
            <Copyable label="Token" value={account.webhookToken} />
            <Button type="button" variant="ghost" size="sm" className="w-fit" disabled={pending} onClick={() => setAsk({ title: "Make a new token? Paste it into Shiprocket again, or tracking updates stop.", label: "Make new token", go: () => run(resetWebhookToken, "New token made. Paste it into Shiprocket.") })}><HugeiconsIcon icon={Key01Icon} strokeWidth={2} data-icon="inline-start" />
              New token
            </Button>
          </FieldGroup>
        </PanelSection>
      ) : null}

      <AlertDialog open={ask !== null} onOpenChange={(open) => { if (!open) setAsk(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Go back</AlertDialogCancel>
            <Button type="button" variant={ask?.destructive ? "destructive" : "default"} onClick={() => { const go = ask?.go; setAsk(null); go?.() }}>
              {ask?.label}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
