import { getVertical } from "@/lib/verticals"
import { redirect } from "next/navigation"

import { PaymentsPanel } from "@/components/settings/payments-panel"
import { SettingsPage } from "@/components/settings/settings-page"
import { RAZORPAY_RESULTS } from "@/components/settings/razorpay-connect"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { razorpayOAuthConfig } from "@/lib/core/payments/razorpay-oauth"
import { adminUrl } from "@/lib/env"
import { getDealerContext } from "@/lib/auth/context"
import { customerPaymentsEnabled } from "@/lib/core/payments/customer-payments"
import { getDealerRouteAccount } from "@/lib/tenant/route"
import { getDealerPaymentGateway } from "@/lib/tenant/payment-gateway"
import { OwnPaymentGatewayPanel } from "@/components/settings/own-payment-gateway-panel"

export const metadata = { title: "Payments" }

export default async function PaymentsSettingsPage({ searchParams }: { searchParams: Promise<{ razorpay?: string }> }) {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")

  const what = getVertical(ctx.dealer.industry).paymentsPurpose
  if (!ctx.dealerInDb) {
    return (
      <SettingsPage title="Payments" description={`Connect your bank account so ${what}.`}>
        <p className="text-sm text-muted-foreground">Not available in the local demo account.</p>
      </SettingsPage>
    )
  }

  if (ctx.role !== "owner") {
    return (
      <SettingsPage title="Payments" description={`Connect your bank account so ${what}.`}>
        <p className="text-sm text-muted-foreground">Only the owner can manage payouts.</p>
      </SettingsPage>
    )
  }

  const answer = (await searchParams).razorpay ?? ""
  const [account, gateway] = await Promise.all([getDealerRouteAccount(ctx.dealer.id), getDealerPaymentGateway(ctx.dealer.id)])
  // The address can be reloaded or shared later, so "connected" is said only while it is true.
  const result = Object.hasOwn(RAZORPAY_RESULTS, answer) && (answer !== "connected" || gateway?.status === "connected") ? RAZORPAY_RESULTS[answer] : null

  return (
    <SettingsPage title="Payments" description={`Connect your bank account so ${what}, sent straight to you.`}>
      {result ? (
        <Alert variant={result.ok ? "default" : "destructive"} className="mb-6">
          <AlertTitle>{result.title}</AlertTitle>
          <AlertDescription>{result.text}</AlertDescription>
        </Alert>
      ) : null}
      {/* A business taking payments in its own account has no use for a payout account, unless it already has one. */}
      {gateway?.status === "connected" && gateway.provider === "razorpay" && !account?.razorpayAccountId ? null : customerPaymentsEnabled() ? (
        <PaymentsPanel
          status={account?.razorpayAccountStatus ?? null}
          legalName={ctx.dealer.displayName}
          email={ctx.user.email ?? ""}
          phone={ctx.dealer.phone ?? ""}
          city={ctx.dealer.city}
          purpose={what}
        />
      ) : <p className="text-sm text-muted-foreground">Tany-managed customer payments are currently unavailable. Your own gateway connection can still be managed below.</p>}
      <div className="grid gap-3 not-first:mt-8 not-first:border-t not-first:pt-8">
        <div>
          <h2 className="type-subsection">Customer payment gateway</h2>
          <p className="text-sm text-muted-foreground">Choose where payments from your customers are processed for this brand.</p>
        </div>
        <OwnPaymentGatewayPanel key={`${gateway?.status}:${gateway?.keyId}`} razorpayConnect={Boolean(razorpayOAuthConfig())} oauthAccountId={gateway?.oauthAccountId} needsReconnect={gateway?.status === "revoked"} connected={gateway?.status === "connected"} provider={gateway?.provider} keyId={gateway?.keyId} hasWebhookSecret={gateway?.hasWebhookSecret} webhookUrl={adminUrl(`/api/webhooks/razorpay/${ctx.dealer.id}`)} />
      </div>
    </SettingsPage>
  )
}
