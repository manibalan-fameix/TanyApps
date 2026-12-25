import type { CSSProperties } from "react"

import { BackButton } from "@/components/restaurant/store/back-button"
import { StorePage } from "@/components/restaurant/store/ui"
import { whatsappActive } from "@/lib/whatsapp/queue"
import { CheckoutForm } from "@/components/restaurant/checkout-form"
import { currentCustomer } from "@/lib/core/login/customer"
import { decrypt } from "@/lib/crypto"
import { restaurantPage } from "@/lib/restaurant/page-data"
import { savedAddressesFor } from "@/lib/restaurant/saved-address-data"
import { getShippingAccount } from "@/lib/shipping/store"
import { themeToCssVars } from "@/lib/theme/tokens"
import { getExpertType, pricesIncludeGst, takesVisits, worksOnline } from "@/lib/verticals"

export const metadata = { title: "Checkout" }

export default async function CheckoutPage({ params }: { params: Promise<{ dealer: string }> }) {
  const { dealer, store } = await restaurantPage(params)
  const settings = store.settings
  const visits = takesVisits(dealer.industry)
  const online = worksOnline(dealer.industry, dealer.businessType)
  const customer = await currentCustomer(dealer.id)
  const whatsappUpdatesFrom = (await whatsappActive(dealer.id)) ? dealer.displayName : null
  // A shop that ships through Shiprocket: same-day riders take only paid orders, couriers also collect cash.
  const ships = !visits && !online && Boolean(await getShippingAccount(dealer.id).catch(() => null))
  const addresses = customer ? await savedAddressesFor(dealer.id, customer.id) : []
  // The customer's own details, for this customer only: their name, and their mobile number as the 10 digits the box takes.
  let e164 = ""
  try {
    e164 = customer?.phoneEnc ? decrypt(customer.phoneEnc, dealer.id) : ""
  } catch {} // an unreadable number just leaves the box empty
  const me = customer ? { name: customer.name ?? "", phone: e164.replace(/\D/g, "").slice(-10) } : null
  return (
    <StorePage className="flex max-w-4xl flex-col gap-0 pt-0 pb-[calc(15rem+var(--safe-area-inset-bottom,0px))] md:gap-6 md:pt-8 lg:px-6">
      <div className="hidden items-center gap-3 md:flex">
        <BackButton className="-ml-2" />
        <h1 className="text-2xl font-bold tracking-tight">{online ? "Your booking" : visits ? "Book a visit" : "Checkout"}</h1>
      </div>
      {settings.acceptingOrders ? (
        <CheckoutForm ships={ships} gstIncluded={pricesIncludeGst(dealer.industry)} shop={dealer.industry === "retail"} visits={visits} online={online} noteHint={visits ? getExpertType(dealer.businessType).noteHint : undefined} customer={me} whatsappUpdatesFrom={whatsappUpdatesFrom} signedIn={Boolean(customer)} savedAddresses={addresses} themeVars={themeToCssVars(dealer.theme) as CSSProperties} settings={settings} zonesEnabled={store.zonesEnabled || !!dealer.hasDeliveryRadius} paymentMethods={store.paymentMethods} testPayments={store.testPayments} brandColor={dealer.theme.primary} dishes={store.dishes} canOrder={store.canOrder} origin={store.serviceArea ? { lat: store.serviceArea.lat, lng: store.serviceArea.lng } : null} />
      ) : (
        <p className="rounded-xl border p-6 text-center text-sm text-muted-foreground">We are not taking {visits ? "bookings" : "online orders"} right now.</p>
      )}
    </StorePage>
  )
}
