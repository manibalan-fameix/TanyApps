import { rentsOut } from "@/lib/restaurant/rental"
import { I18nProvider } from "@/components/i18n/i18n-provider"
import { readStoreLanguages } from "@/lib/i18n/config"
import { loadMessages } from "@/lib/i18n/messages"
import { storeLocale } from "@/lib/i18n/server"
import { CartProvider } from "@/components/restaurant/cart-provider"
import { DishPopupProvider } from "@/components/restaurant/store/dish-popup"
import { StoreBottomNav } from "@/components/restaurant/store/bottom-nav"
import { FooterGate, FooterProvider, HomeOnly } from "@/components/restaurant/store/footer-gate"
import { PoweredBy } from "@/components/tenant/powered-by"
import { StoreFooter } from "@/components/restaurant/store/footer"
import { FavouritesProvider } from "@/components/restaurant/store/favourites"
import { LocationPicker } from "@/components/restaurant/store/location-picker"
import { LocationDialog, LocationProvider } from "@/components/restaurant/store/location"
import { StoreHeader } from "@/components/restaurant/store/header"
import { StoreWebHeader, WebHeaderProvider } from "@/components/restaurant/store/web-header"
import { enabledFulfilments } from "@/lib/restaurant/settings"
import { mapsUrl } from "@/lib/restaurant/location"
import { OrderAssistant } from "@/components/restaurant/store/order-assistant"
import { ViewCartBar, ViewCartBarSpacer } from "@/components/restaurant/store/view-cart-bar"
import type { CSSProperties } from "react"
import { themeToCssVars } from "@/lib/theme/tokens"
import { loadStorefront } from "@/lib/restaurant/storefront-data"
import { canHaveBranches } from "@/lib/dealers/branches"
import { brandPage } from "@/lib/tenant/branches"
import type { DealerProfile } from "@/lib/tenant/dealer"
import { StoreTermsProvider } from "@/components/restaurant/store/terms-context"
import { pricesIncludeGst } from "@/lib/verticals"
import { storeTerms } from "@/lib/verticals/terms"
import { StorePathProvider } from "@/components/restaurant/store/store-path"

/** Up to ten things to suggest in the search box, from what this store sells: its categories first, then its featured and other dishes. */
function searchHints(store: Awaited<ReturnType<typeof loadStorefront>>): string[] {
  const names = [...store.categories.map((c) => c.name), ...[...store.dishes].sort((a, b) => Number(b.isFeatured) - Number(a.isFeatured)).filter((d) => d.isAvailable).map((d) => d.name)]
  const seen = new Set<string>()
  return names.map((n) => n.trim()).filter((n) => n && !seen.has(n.toLowerCase()) && seen.add(n.toLowerCase())).slice(0, 10)
}

/** Header, footer, phone bottom bar and floating cart around every public restaurant page. */
export async function StoreShell({ dealer, children, preview = false }: { dealer: DealerProfile; children: React.ReactNode; /** The admin's home page preview: the page as it looks, without the pop-up that greets a new visitor. */ preview?: boolean }) {
  const store = await loadStorefront(dealer)
  const locale = await storeLocale()
  const messages = await loadMessages(locale)
  const area = store.serviceArea
  const centre = area ? { lat: area.lat, lng: area.lng } : null
  // The preview sits on the dashboard's address, which has no branches page to link to.
  const branch = !preview && canHaveBranches(dealer.industry) ? ((await brandPage(dealer.id))?.here ?? null) : null
  const terms = storeTerms(dealer.industry, dealer.businessType)
  return (
    <I18nProvider locale={locale} messages={messages}>
    <StorePathProvider path={preview ? "/" : null}>
    <StoreTermsProvider value={terms}>
    <CartProvider slug={dealer.slug}>
      <FavouritesProvider slug={dealer.slug}>
       <DishPopupProvider dishes={store.dishes} categories={store.categories} canOrder={store.canOrder} themeVars={themeToCssVars(dealer.theme) as CSSProperties}>
       <LocationProvider>
        <WebHeaderProvider
          data={{
            name: dealer.displayName,
            logoUrl: dealer.logoUrl,
            fulfilments: enabledFulfilments(store.settings),
            canOrder: store.canOrder,
            schedule: terms.online ? null : (dealer.businessHours ?? null),
            languages: readStoreLanguages(dealer.profile).offered,
            origin: area ? { lat: area.lat, lng: area.lng } : null,
            searchHints: searchHints(store),
            location: dealer.city?.trim() || null,
            branch,
            directionsUrl: store.serviceArea && !terms.visits ? mapsUrl(store.serviceArea.lat, store.serviceArea.lng) : null,
            rents: rentsOut(store.dishes),
          }}
        >
        <StoreHeader />
        <StoreWebHeader />
        <FooterProvider footer={<StoreFooter dealer={dealer} store={store} hidePoweredBy />}>{children}</FooterProvider>
        {dealer.whiteLabel ? null : (
          <HomeOnly className="pt-20 pb-[calc(4rem+var(--safe-area-inset-bottom,0px))] md:pt-24 md:pb-0">
            <PoweredBy product={dealer.industry} />
          </HomeOnly>
        )}
        <FooterGate>
          <StoreFooter dealer={dealer} store={store} />
        </FooterGate>
        <ViewCartBarSpacer />
        <ViewCartBar
          dishes={store.dishes}
          canOrder={store.canOrder}
          minOrder={store.settings.minOrder}
          freeAbove={store.settings.freeDeliveryAbove}
          deliveryFee={store.settings.deliveryFee}
          gstPercent={store.settings.gstPercent}
          gstIncluded={pricesIncludeGst(dealer.industry)}
          themeVars={themeToCssVars(dealer.theme) as CSSProperties}
        />
        </WebHeaderProvider>
        {terms.visits ? null : <OrderAssistant dishes={store.dishes} categories={store.categories} canOrder={store.canOrder} name={dealer.displayName} logoUrl={dealer.logoUrl ?? null} themeVars={themeToCssVars(dealer.theme) as CSSProperties} />}
        <StoreBottomNav monthly={store.settings.monthly.enabled} languages={preview ? [] : readStoreLanguages(dealer.profile).offered} />
        {preview || terms.online ? null : <LocationDialog restaurant={dealer.displayName} themeVars={themeToCssVars(dealer.theme) as CSSProperties} centre={centre} />}
        {terms.online ? null : <LocationPicker restaurant={dealer.displayName} themeVars={themeToCssVars(dealer.theme) as CSSProperties} centre={centre} />}
       </LocationProvider>
       </DishPopupProvider>
      </FavouritesProvider>
    </CartProvider>
    </StoreTermsProvider>
    </StorePathProvider>
    </I18nProvider>
  )
}
