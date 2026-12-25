"use client"

import { useState, useTransition } from "react"
import { toast } from "@/lib/toast"

import {
  connectOwnPaymentGateway,
  disconnectOwnPaymentGateway,
} from "@/app/(admin)/(shell)/settings/payments/actions"
import { PAYMENT_GATEWAY_PROFILES } from "@/lib/core/payments/gateway-profiles"
import { RazorpayConnectButton } from "@/components/settings/razorpay-connect"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { GATEWAY_OPTIONS, GatewayLogo, PaymentGatewayFields, type GatewayForm } from "@/components/settings/payment-gateway-fields"
import { PencilEdit02Icon, Unlink03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export function OwnPaymentGatewayPanel({
  razorpayConnect,
  oauthAccountId,
  needsReconnect,
  connected,
  provider = "razorpay",
  keyId,
  hasWebhookSecret,
  webhookUrl,
}: {
  /** "Connect with Razorpay" is set up, so keys are the second choice. */
  razorpayConnect: boolean
  /** The Razorpay account connected that way, if any. */
  oauthAccountId?: string | null
  /** The owner removed Tany inside Razorpay, or the connection ran out. */
  needsReconnect?: boolean
  connected: boolean
  provider?: string
  keyId?: string
  hasWebhookSecret?: boolean
  /** Where this brand's Razorpay account should send payment events. */
  webhookUrl: string
}) {
  const initialProvider = GATEWAY_OPTIONS.find((option) => option.value === provider)?.value ?? "razorpay"
  const [form, setForm] = useState<GatewayForm>({ provider: initialProvider, credentials: { [PAYMENT_GATEWAY_PROFILES[initialProvider].primaryKey]: oauthAccountId ? "" : (keyId ?? "") } })
  const selectedOption = GATEWAY_OPTIONS.find((option) => option.value === form.provider) ?? GATEWAY_OPTIONS[0]
  const [editing, setEditing] = useState(!connected && !razorpayConnect)
  const [error, setError] = useState("")
  const [pending, start] = useTransition()

  const save = (event: React.FormEvent) => {
    event.preventDefault()
    start(async () => {
      const result = await connectOwnPaymentGateway(form)
      if (result.ok) {
        setError("")
        setEditing(false)
        setForm((current) => ({ ...current, credentials: {} }))
        toast.success(`Your ${selectedOption.label} account is connected.`)
      } else setError(result.error)
    })
  }

  const disconnect = () => {
    start(async () => {
      const result = await disconnectOwnPaymentGateway()
      if (result.ok) {
        setForm({ provider: "razorpay", credentials: {} })
        setEditing(!razorpayConnect)
        toast.success("Your payment gateway was disconnected.")
      } else toast.error(result.error)
    })
  }

  return (
    <div className="grid gap-4 rounded-2xl border p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-3">
            <GatewayLogo value={form.provider} />
            <div>
              <p className="font-medium">Use your own payment gateway</p>
              <p className="mt-1 text-sm text-muted-foreground">Customer payments can use your {selectedOption.label} account instead of Tany&apos;s account.</p>
            </div>
          </div>
        </div>
        {connected ? <Badge variant="live">Connected</Badge> : <Badge variant={needsReconnect ? "destructive" : "secondary"}>{needsReconnect ? "Reconnect needed" : "Not connected"}</Badge>}
      </div>

      {!connected && razorpayConnect ? (
        <div className="grid gap-3 text-sm">
          <p className="text-muted-foreground">
            {needsReconnect
              ? "Razorpay no longer lets Tany use your account, so online payments do not go to it. Connect again to fix this."
              : "Sign in to Razorpay and allow Tany. There are no keys to copy, and payments go straight to your own account."}
          </p>
          <div className="flex flex-wrap gap-2">
            <RazorpayConnectButton size="default" label={needsReconnect ? "Reconnect Razorpay" : undefined} />
            {editing ? null : <Button type="button" variant="ghost" onClick={() => setEditing(true)}><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />Enter keys instead</Button>}
          </div>
        </div>
      ) : null}

      {connected && oauthAccountId ? (
        <div className="grid gap-3 text-sm">
          <p className="text-muted-foreground">Razorpay account: <span className="font-medium text-foreground">{oauthAccountId}</span>{keyId?.startsWith("rzp_test_") ? " · Test mode" : null}</p>
          <Button type="button" variant="ghost" className="w-fit text-destructive hover:text-destructive" disabled={pending} onClick={disconnect}><HugeiconsIcon icon={Unlink03Icon} strokeWidth={2} data-icon="inline-start" />Disconnect</Button>
        </div>
      ) : null}

      {connected && !oauthAccountId ? (
        <div className="grid gap-3 text-sm">
          <p className="text-muted-foreground">Key ID: <span className="font-medium text-foreground">{keyId}</span>{hasWebhookSecret ? " · Webhook configured" : " · Webhook not configured"}</p>
          <div className="flex flex-wrap gap-2">
            {razorpayConnect && provider === "razorpay" ? <RazorpayConnectButton size="default" label="Switch to Connect with Razorpay" /> : null}
            <Button type="button" variant="outline" onClick={() => setEditing(true)}><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />Replace credentials</Button>
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={pending} onClick={disconnect}><HugeiconsIcon icon={Unlink03Icon} strokeWidth={2} data-icon="inline-start" />Disconnect</Button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <form onSubmit={save} className="grid form-grid gap-4">
          <PaymentGatewayFields value={form} onChange={setForm} />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" disabled={pending} className="w-fit"><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />{connected ? "Replace credentials" : "Connect gateway"}</Button>
        </form>
      ) : null}
      <p className="text-xs text-muted-foreground">{form.provider === "razorpay" && (editing || (connected && !oauthAccountId)) ? <>In Razorpay, under Webhooks, add <code className="rounded bg-muted px-1 py-0.5 break-all">{webhookUrl}</code> with your webhook secret and the events payment.captured and order.paid. </> : null}Tany does not receive or store customer card details.</p>
    </div>
  )
}
