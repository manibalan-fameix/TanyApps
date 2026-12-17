import { ProfileForm } from "@/components/restaurant/simple-forms"
import { SettingsPage } from "@/components/settings/settings-page"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { readProfile } from "@/lib/restaurant/profile"
import { storeTerms } from "@/lib/verticals"

export const metadata = { title: "Storefront" }
export const dynamic = "force-dynamic"

export default async function StorefrontSettingsPage() {
  const { dealer, owner } = await requireRestaurant()
  return (
    <SettingsPage
      title="Storefront"
      description={`The words and contact details ${dealer.industry === "experts" ? "customers see on your booking page" : "guests see on your menu page"}. Your logo and business name are under Business details, and colours are under Theme.`}
      note={owner ? undefined : "Only the owner can change these."}
    >
      <ProfileForm initial={readProfile(dealer.profile)} disabled={!owner} business={storeTerms(dealer.industry, dealer.businessType).business} />
    </SettingsPage>
  )
}
