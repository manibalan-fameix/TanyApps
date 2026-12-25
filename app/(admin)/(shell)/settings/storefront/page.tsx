import { peopleWord, pageName } from "@/lib/verticals/terms"
import { ProfileForm } from "@/components/restaurant/simple-forms"
import { SettingsPage } from "@/components/settings/settings-page"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { readProfile } from "@/lib/restaurant/profile"
import { storeTerms, worksOnline } from "@/lib/verticals"
import { MANAGER_ONLY } from "@/lib/core/permissions"

export const metadata = { title: "Storefront" }
export const dynamic = "force-dynamic"

export default async function StorefrontSettingsPage() {
  const { dealer, manages } = await requireRestaurant()
  return (
    <SettingsPage
      title={dealer.industry === "experts" ? "Booking page" : "Storefront"}
      description={`The words and contact details ${dealer.industry === "experts" ? "customers see on your booking page" : `${peopleWord(dealer.industry).toLowerCase()} see on your ${pageName(dealer.industry)} page`}. Your logo and business name are under Business details, and colours are under Theme.`}
      note={manages ? undefined : MANAGER_ONLY}
    >
      <ProfileForm initial={readProfile(dealer.profile)} disabled={!manages} business={storeTerms(dealer.industry, dealer.businessType).business} online={worksOnline(dealer.industry, dealer.businessType)} />
    </SettingsPage>
  )
}
