import { peopleWord } from "@/lib/verticals/terms"
import { OrderSettingsForm } from "@/components/restaurant/simple-forms"
import { SettingsPage } from "@/components/settings/settings-page"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { onlinePaymentsAvailable } from "@/lib/restaurant/payments"
import { getBrandRazorpayKeyId } from "@/lib/tenant/payment-gateway"
import { dealerOrderSettings } from "@/lib/restaurant/settings"
import { takesVisits, worksOnline } from "@/lib/verticals"
import { MANAGER_ONLY } from "@/lib/core/permissions"

export const metadata = { title: "Ordering" }
export const dynamic = "force-dynamic"

export default async function OrderingSettingsPage() {
  const { dealer, manages } = await requireRestaurant()
  const visits = takesVisits(dealer.industry)
  const online = worksOnline(dealer.industry, dealer.businessType)
  return (
    <SettingsPage
      title={visits ? "Payments and charges" : "Ordering"}
      description={online ? "Open or close bookings, and choose how brands pay you." : visits ? "Open or close bookings, choose how customers pay, and set your visit charge." : `Choose how ${peopleWord(dealer.industry).toLowerCase()} can order, and set your delivery fee and minimum order.`}
      note={manages ? undefined : MANAGER_ONLY}
    >
      <OrderSettingsForm visits={visits} people={peopleWord(dealer.industry)} online={online} initial={dealerOrderSettings(dealer)} disabled={!manages} onlineReady={onlinePaymentsAvailable(dealer, await getBrandRazorpayKeyId(dealer.id))} />
    </SettingsPage>
  )
}
