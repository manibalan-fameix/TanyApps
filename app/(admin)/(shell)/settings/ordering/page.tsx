import { OrderSettingsForm } from "@/components/restaurant/simple-forms"
import { SettingsPage } from "@/components/settings/settings-page"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { onlinePaymentsAvailable } from "@/lib/restaurant/payments"
import { getBrandRazorpayKeyId } from "@/lib/tenant/payment-gateway"
import { readOrderSettings } from "@/lib/restaurant/settings"
import { takesVisits } from "@/lib/verticals"

export const metadata = { title: "Ordering" }
export const dynamic = "force-dynamic"

export default async function OrderingSettingsPage() {
  const { dealer, owner } = await requireRestaurant()
  const visits = takesVisits(dealer.industry)
  return (
    <SettingsPage
      title={visits ? "Payments and charges" : "Ordering"}
      description={visits ? "Open or close bookings, choose how customers pay, and set your visit charge." : "Choose how guests can order, and set your delivery fee and minimum order."}
      note={owner ? undefined : "Only the owner can change these."}
    >
      <OrderSettingsForm visits={visits} initial={readOrderSettings(dealer.orderSettings)} disabled={!owner} onlineReady={onlinePaymentsAvailable(dealer, await getBrandRazorpayKeyId(dealer.id))} />
    </SettingsPage>
  )
}
