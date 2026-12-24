import { peopleWord } from "@/lib/verticals/terms"
import { ServiceAreaForm } from "@/components/restaurant/service-area-form"
import { SettingsPage } from "@/components/settings/settings-page"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { readServiceArea } from "@/lib/restaurant/service-area"
import { takesVisits } from "@/lib/verticals"
import { MANAGER_ONLY } from "@/lib/core/permissions"
import { canShip } from "@/lib/shipping/courier-quote"

export const metadata = { title: "Location and range" }
export const dynamic = "force-dynamic"

export default async function LocationSettingsPage() {
  const { dealer, manages } = await requireRestaurant()
  const visits = takesVisits(dealer.industry)
  const ships = !visits && (await canShip(dealer.id))
  return (
    <SettingsPage
      title="Location and range"
      description={visits ? "Where you start from, and how far you travel to customers." : `Where your ${dealer.industry === "retail" ? "shop" : "restaurant"} is, and how far from it you deliver. ${peopleWord(dealer.industry)} outside the range can still order pickup.`}
      note={manages ? undefined : MANAGER_ONLY}
    >
      <ServiceAreaForm visits={visits} people={peopleWord(dealer.industry)} initial={readServiceArea(dealer.serviceArea)} disabled={!manages} ships={ships} />
    </SettingsPage>
  )
}
