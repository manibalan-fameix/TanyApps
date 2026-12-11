import { getVertical } from "@/lib/verticals"
import { redirect } from "next/navigation"

import { PaymentsPanel } from "@/components/settings/payments-panel"
import { SettingsPage } from "@/components/settings/settings-page"
import { adminUrl } from "@/lib/env"
import { getDealerContext } from "@/lib/auth/context"
import { customerPaymentsEnabled } from "@/lib/core/payments/customer-payments"
import { getDealerRouteAccount } from "@/lib/tenant/route"
import { getDealerPaymentGateway } from "@/lib/tenant/payment-gateway"
import { OwnPaymentGatewayPanel } from "@/components/settings/own-payment-gateway-panel"

export const metadata = { title: "Payments" }

export default async function PaymentsSettingsPage() {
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

  const [account, gateway] = await Promise.all([getDealerRouteAccount(ctx.dealer.id), getDealerPaymentGateway(ctx.dealer.id)])

  return (
    <SettingsPage title="Payments" description={`Connect your bank account so ${what}, sent straight to you.`}>
      {customerPaymentsEnabled() ? (
        <PaymentsPanel
          status={account?.razorpayAccountStatus ?? null}
          legalName={ctx.dealer.displayName}
          email={ctx.user.email ?? ""}
          phone={ctx.dealer.phone ?? ""}
          city={ctx.dealer.city}
          purpose={what}
        />
      ) : <p className="text-sm text-muted-foreground">Tanyverse-managed customer payments are currently unavailable. Your own gateway connection can still be managed below.</p>}
      <div className="mt-8 grid gap-3 border-t pt-8">
        <div>
          <h2 className="type-subsection">Customer payment gateway</h2>
          <p className="text-sm text-muted-foreground">Choose where payments from your customers are processed for this brand.</p>
        </div>
        <OwnPaymentGatewayPanel connected={Boolean(gateway)} provider={gateway?.provider} keyId={gateway?.keyId} hasWebhookSecret={gateway?.hasWebhookSecret} webhookUrl={adminUrl(`/api/webhooks/razorpay/${ctx.dealer.id}`)} />
      </div>
    </SettingsPage>
  )
}
