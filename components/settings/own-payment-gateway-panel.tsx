"use client"

import { useState, useTransition } from "react"
import { toast } from "@/lib/toast"

import {
  connectOwnPaymentGateway,
  disconnectOwnPaymentGateway,
} from "@/app/(admin)/(shell)/settings/payments/actions"
import { PAYMENT_GATEWAY_PROFILES } from "@/lib/core/payments/gateway-profiles"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { GATEWAY_OPTIONS, GatewayLogo, PaymentGatewayFields, type GatewayForm } from "@/components/settings/payment-gateway-fields"

export function OwnPaymentGatewayPanel({
  connected,
  provider = "razorpay",
  keyId,
  hasWebhookSecret,
  webhookUrl,
}: {
  connected: boolean
  provider?: string
  keyId?: string
  hasWebhookSecret?: boolean
  /** Where this brand's Razorpay account should send payment events. */
  webhookUrl: string
}) {
  const initialProvider = GATEWAY_OPTIONS.find((option) => option.value === provider)?.value ?? "razorpay"
  const [form, setForm] = useState<GatewayForm>({ provider: initialProvider, credentials: { [PAYMENT_GATEWAY_PROFILES[initialProvider].primaryKey]: keyId ?? "" } })
  const selectedOption = GATEWAY_OPTIONS.find((option) => option.value === form.provider) ?? GATEWAY_OPTIONS[0]
  const [editing, setEditing] = useState(!connected)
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
        setEditing(true)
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
              <p className="mt-1 text-sm text-muted-foreground">Customer payments can use your {selectedOption.label} account instead of Tanyverse&apos;s account.</p>
            </div>
          </div>
        </div>
        {connected ? <Badge>Connected</Badge> : <Badge variant="secondary">Not connected</Badge>}
      </div>

      {connected ? (
        <div className="grid gap-3 text-sm">
          <p className="text-muted-foreground">Key ID: <span className="font-medium text-foreground">{keyId}</span>{hasWebhookSecret ? " · Webhook configured" : " · Webhook not configured"}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => setEditing(true)}>Replace credentials</Button>
            <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={pending} onClick={disconnect}>Disconnect</Button>
          </div>
        </div>
      ) : null}

      {editing ? (
        <form onSubmit={save} className="grid max-w-md gap-4">
          <PaymentGatewayFields value={form} onChange={setForm} />
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" disabled={pending} className="w-fit">{connected ? "Replace credentials" : "Connect gateway"}</Button>
        </form>
      ) : null}
      <p className="text-xs text-muted-foreground">{form.provider === "razorpay" ? <>In Razorpay, under Webhooks, add <code className="rounded bg-muted px-1 py-0.5 break-all">{webhookUrl}</code> with your webhook secret and the events payment.captured and order.paid. </> : null}Tanyverse does not receive or store customer card details.</p>
    </div>
  )
}
