import { redirect } from "next/navigation"

import { SettingsPage } from "@/components/settings/settings-page"
import { ShiprocketPanel, type PickupOption } from "@/components/settings/shiprocket-panel"
import { getDealerContext } from "@/lib/auth/context"
import { adminUrl } from "@/lib/env"
import { pickupLocations, ShiprocketError } from "@/lib/shipping/shiprocket-api"
import { getShippingAccount, withShiprocket } from "@/lib/shipping/store"

export const metadata = { title: "Shipping" }
export const dynamic = "force-dynamic"

const ABOUT = "Connect your own Shiprocket account to book couriers for delivery orders, print labels and get tracking back on each order."

export default async function ShippingSettingsPage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  if (!ctx.dealerInDb) {
    return (
      <SettingsPage title="Shipping" description={ABOUT}>
        <p className="text-sm text-muted-foreground">Not available in the local demo account.</p>
      </SettingsPage>
    )
  }
  if (ctx.role !== "owner") {
    return (
      <SettingsPage title="Shipping" description={ABOUT}>
        <p className="text-sm text-muted-foreground">Only the owner can connect a courier account.</p>
      </SettingsPage>
    )
  }

  const account = await getShippingAccount(ctx.dealer.id)
  let pickups: PickupOption[] = []
  let pickupError = ""
  if (account && account.status === "connected") {
    try {
      pickups = (await withShiprocket(ctx.dealer.id, pickupLocations)).map((p) => ({ name: p.name, label: [p.name, p.city, p.pincode].filter(Boolean).join(" · ") }))
    } catch (error) {
      pickupError = error instanceof ShiprocketError && error.status === 401 ? error.message : "Could not reach Shiprocket just now, so your pickup addresses are not listed. Reload to try again."
    }
  }

  return (
    <SettingsPage title="Shipping" description={ABOUT}>
      <ShiprocketPanel
        account={account ? { login: account.login, pickupLocation: account.pickupLocation, status: account.status, webhookToken: account.webhookToken } : null}
        pickups={pickups}
        pickupError={pickupError}
        webhookUrl={adminUrl(`/api/webhooks/courier/${ctx.dealer.id}`)}
        referralUrl={process.env.SHIPROCKET_REFERRAL_URL ?? ""}
      />
    </SettingsPage>
  )
}
