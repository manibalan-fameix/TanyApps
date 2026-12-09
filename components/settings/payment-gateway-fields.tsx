"use client"

import { PAYMENT_GATEWAY_PROFILES } from "@/lib/core/payments/gateway-profiles"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

export const GATEWAY_OPTIONS = [
  { value: "razorpay", label: "Razorpay", mark: "R", color: "#2563eb" },
  { value: "cashfree", label: "Cashfree Payments", mark: "CF", color: "#16a34a" },
  { value: "payu", label: "PayU", mark: "P", color: "#7c3aed" },
  { value: "ccavenue", label: "CCAvenue", mark: "CC", color: "#dc2626" },
  { value: "phonepe", label: "PhonePe Payment Gateway", mark: "पे", color: "#673ab7" },
  { value: "paytm", label: "Paytm Payment Gateway", mark: "P", color: "#0284c7" },
  { value: "easebuzz", label: "Easebuzz", mark: "E", color: "#ea580c" },
  { value: "billdesk", label: "BillDesk", mark: "B", color: "#0891b2" },
  { value: "juspay", label: "Juspay", mark: "J", color: "#0f766e" },
  { value: "stripe", label: "Stripe India", mark: "S", color: "#635bff" },
] as const
const RAZORPAY_LOGO_URL = "https://d6xcmfyh68wv8.cloudfront.net/newsroom-content/uploads/2021/02/white.png"
const CASHFREE_LOGO_URL = "https://upload.wikimedia.org/wikipedia/commons/4/47/Cashfree-logo-dark.svg"
const CCAVENUE_LOGO_URL = "https://www.ccavenue.com/images_mcpg/cc-footer-logo.png"
const PHONEPE_LOGO_URL = "/brand/payment-gateways/phonepe.png"
const PAYTM_LOGO_URL = "/brand/payment-gateways/paytm.png"

export type GatewayValue = (typeof GATEWAY_OPTIONS)[number]["value"]

export function GatewayLogo({ value, size = "default" }: { value: GatewayValue; size?: "small" | "default" }) {
  const option = GATEWAY_OPTIONS.find((item) => item.value === value) ?? GATEWAY_OPTIONS[0]
  if (value === "razorpay") {
    return (
      <span aria-label="Razorpay" className={size === "small" ? "flex h-6 w-24 shrink-0 items-center justify-center rounded-md bg-[#192839] px-1.5" : "flex h-10 w-36 items-center justify-center rounded-lg bg-[#192839] px-2"}>
        {/* The official brand asset is intentionally kept as an external image; optimizing it would require copying a trademark asset into the app. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={RAZORPAY_LOGO_URL} alt="Razorpay" className="h-auto w-full" />
      </span>
    )
  }
  if (value === "cashfree") {
    return (
      <span aria-label="Cashfree Payments" className={size === "small" ? "flex h-6 w-24 shrink-0 items-center justify-center rounded-md bg-white px-1.5" : "flex h-10 w-36 items-center justify-center rounded-lg bg-white px-2"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={CASHFREE_LOGO_URL} alt="Cashfree Payments" className="h-auto w-full" />
      </span>
    )
  }
  if (value === "payu") {
    return (
      <span aria-label="PayU" className={size === "small" ? "flex h-8 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-white" : "flex h-12 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-white"}>
        {/* Cropped from the supplied PayU India PNG so the wordmark fills the selector slot. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/payment-gateways/payu.png" alt="PayU" className="h-full w-full object-contain" />
      </span>
    )
  }
  if (value === "ccavenue") {
    return (
      <span aria-label="CCAvenue" className={size === "small" ? "flex h-6 w-24 shrink-0 items-center justify-center rounded-md bg-white px-1.5" : "flex h-10 w-36 items-center justify-center rounded-lg bg-white px-2"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={CCAVENUE_LOGO_URL} alt="CCAvenue" className="h-auto w-full" />
      </span>
    )
  }
  if (value === "phonepe") {
    return (
      <span aria-label="PhonePe Payment Gateway" className={size === "small" ? "flex h-6 w-24 shrink-0 items-center justify-center rounded-md bg-white" : "flex h-10 w-36 shrink-0 items-center justify-center rounded-lg bg-white"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={PHONEPE_LOGO_URL} alt="PhonePe Payment Gateway" className="h-full w-full object-contain" />
      </span>
    )
  }
  if (value === "paytm") {
    return (
      <span aria-label="Paytm Payment Gateway" className={size === "small" ? "flex h-6 w-24 shrink-0 items-center justify-center rounded-md bg-white" : "flex h-10 w-36 shrink-0 items-center justify-center rounded-lg bg-white"}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={PAYTM_LOGO_URL} alt="Paytm Payment Gateway" className="h-full w-full object-contain" />
      </span>
    )
  }
  return (
    <span
      aria-hidden="true"
      className={size === "small" ? "flex size-6 shrink-0 items-center justify-center rounded-md text-[10px] font-bold text-white" : "flex size-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white"}
      style={{ backgroundColor: option.color }}
    >
      {option.mark}
    </span>
  )
}

export type GatewayForm = { provider: GatewayValue; credentials: Record<string, string> }

/** The gateway choice and its credential fields, shared by Settings → Payments and onboarding. */
export function PaymentGatewayFields({ value, onChange }: { value: GatewayForm; onChange: (value: GatewayForm) => void }) {
  const setField = (key: string, next: string) => onChange({ ...value, credentials: { ...value.credentials, [key]: next } })
  return (
    <>
      <div className="grid gap-2">
        <Label htmlFor="gateway-provider">Payment gateway</Label>
        <Select items={GATEWAY_OPTIONS} value={value.provider} onValueChange={(provider) => onChange({ provider: provider as GatewayValue, credentials: {} })}>
          <SelectTrigger id="gateway-provider" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>
            {GATEWAY_OPTIONS.map((option) => <SelectItem key={option.value} value={option.value}><GatewayLogo value={option.value} size="small" /><span>{option.label}</span></SelectItem>)}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Leading payment providers commonly used by Indian businesses.</p>
      </div>
      {PAYMENT_GATEWAY_PROFILES[value.provider].fields.map((field) => (
        <div className="grid gap-2" key={field.key}>
          <Label htmlFor={`gateway-${field.key}`}>{field.label}</Label>
          {field.type === "select" ? (
            <Select items={field.options} value={value.credentials[field.key] ?? ""} onValueChange={(next) => setField(field.key, String(next))}>
              <SelectTrigger id={`gateway-${field.key}`} className="w-full"><SelectValue placeholder={`Select ${field.label.toLowerCase()}`} /></SelectTrigger>
              <SelectContent>{field.options?.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
            </Select>
          ) : (
            <Input id={`gateway-${field.key}`} type={field.secret ? "password" : "text"} value={value.credentials[field.key] ?? ""} onChange={(event) => setField(field.key, event.target.value)} placeholder={field.placeholder} autoComplete={field.secret ? "new-password" : undefined} required />
          )}
          {field.secret && <p className="text-xs text-muted-foreground">Encrypted at rest and never shown again.</p>}
        </div>
      ))}
      {value.provider !== "razorpay" ? (
        <p className="text-sm text-muted-foreground">Checkout works with Razorpay for now. We save these details, but your customers&apos; payments will not use this gateway yet.</p>
      ) : null}
    </>
  )
}
