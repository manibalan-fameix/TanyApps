import { LanguageSwitcher } from "@/components/i18n/language-switcher"
import { getStoreT } from "@/lib/i18n/server"
import { msg } from "@/lib/i18n/translate"
import Link from "next/link"
import { Call02Icon, Location01Icon, Mail01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { STORE_CONTENT } from "@/components/restaurant/store/layout"
import { requestHref } from "@/components/restaurant/store/request-link"
import { formatKm } from "@/lib/restaurant/service-area"
import { mapsUrl } from "@/lib/restaurant/location"
import { PoweredBy } from "@/components/tenant/powered-by"
import { BRANCHES_PATH, canHaveBranches } from "@/lib/dealers/branches"
import { brandPage } from "@/lib/tenant/branches"
import type { DealerProfile } from "@/lib/tenant/dealer"
import type { Storefront } from "@/lib/restaurant/storefront-data"
import { cn } from "@/lib/utils"
import { storeTerms } from "@/lib/verticals/terms"
import { requestLabel } from "@/lib/i18n/request-label"
import { readStoreLanguages } from "@/lib/i18n/config"

export async function StoreFooter({ dealer, store, hidePoweredBy }: { dealer: DealerProfile; store: Storefront; hidePoweredBy?: boolean }) {
  const t = await getStoreT()
  const { profile, categories } = store
  const terms = storeTerms(dealer.industry, dealer.businessType)
  return (
    <footer className="mt-12 border-t border-border bg-card pb-16 md:pb-0">
      <div className={cn(STORE_CONTENT, "grid gap-8 py-8 md:grid-cols-[1.3fr_1fr_1fr]")}>
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{dealer.displayName}</h2>
          {profile.tagline ? <p className="mt-1 text-sm font-medium text-primary">{profile.tagline}</p> : null}
          <p className="mt-3 max-w-sm text-sm leading-6 text-muted-foreground">
            {t(terms.online ? msg("Book {name} for your brand.") : terms.visits ? msg("Book a visit from {name}.") : msg("Order online from {name}."), { name: dealer.city && !terms.online ? `${dealer.displayName}, ${dealer.city}` : dealer.displayName })}
          </p>
        </div>
        <div>
          <h3 className="text-sm font-medium">{t(terms.catalogue)}</h3>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground">
            <li><Link href="/menu" className="hover:text-foreground">{t("Full {catalogue}", { catalogue: t(terms.catalogue).toLowerCase() })}</Link></li>
            {categories.map((c) => (
              <li key={c.id}><Link href={`/category/${c.slug}`} className="hover:text-foreground">{c.name}</Link></li>
            ))}
            <li><Link href="/offers" className="hover:text-foreground">{t("Offers")}</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-sm font-medium">{t("Contact")}</h3>
          <ul className="mt-3 grid gap-2 text-sm text-muted-foreground">
            {dealer.phone ? (
              <li><a href={`tel:${dealer.phone}`} className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Call02Icon} strokeWidth={2} className="size-4" />{dealer.phone.replace(/^\+91/, "+91 ")}</a></li>
            ) : null}
            {profile.email ? (
              <li><a href={`mailto:${profile.email}`} className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Mail01Icon} strokeWidth={2} className="size-4" />{profile.email}</a></li>
            ) : null}
            <li><Link href="/contact" className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Location01Icon} strokeWidth={2} className="size-4" />{terms.online ? dealer.city : profile.address || dealer.city}</Link></li>
            {store.serviceArea && !terms.visits ? (
              <li><a href={mapsUrl(store.serviceArea.lat, store.serviceArea.lng)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-foreground"><HugeiconsIcon icon={Location01Icon} strokeWidth={2} className="size-4" />{t("Get directions")}{store.serviceArea.radiusKm !== null ? ` · ${t("delivers up to {km} km", { km: formatKm(store.serviceArea.radiusKm) })}` : ""}</a></li>
            ) : null}
            {(canHaveBranches(dealer.industry) && (await brandPage(dealer.id))) ? <li><a href={BRANCHES_PATH} className="hover:text-foreground">{t("Our branches")}</a></li> : null}
            <li><Link href="/track-order" className="hover:text-foreground">{t(terms.visits ? msg("Find my booking") : msg("Track an order"))}</Link></li>
            <li><Link href={requestHref()} className="hover:text-foreground">{requestLabel(t, terms.item)}</Link></li>
            <li><Link href="/contact?type=question" className="hover:text-foreground">{t("Ask a question")}</Link></li>
          </ul>
        </div>
      </div>
      <div className={cn(STORE_CONTENT, "flex justify-center pb-4")}>
        <LanguageSwitcher offered={readStoreLanguages(dealer.profile).offered} />
      </div>
      {dealer.whiteLabel || hidePoweredBy ? null : <PoweredBy product={dealer.industry} />}
    </footer>
  )
}
