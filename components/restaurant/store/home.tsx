import { getStoreT } from "@/lib/i18n/server"
import { type Translator, createTranslator, msg } from "@/lib/i18n/translate"
import { HomeScreens } from "@/components/restaurant/store/home-screens"
import { summariseHours } from "@/lib/hours"
import { mapsUrl } from "@/lib/restaurant/location"
import { formatKm } from "@/lib/restaurant/service-area"
import { enabledFulfilments } from "@/lib/restaurant/settings"
import { takesVisits, worksOnline } from "@/lib/verticals"
import type { Storefront } from "@/lib/restaurant/storefront-data"
import { type ShopMode, isRental, rentsOut } from "@/lib/restaurant/rental"
import type { DealerProfile } from "@/lib/tenant/dealer"

const ENGLISH = createTranslator("en", {})

/** The About facts for a store, shared by the home page and the Store info page. */
export function storeInfo(dealer: DealerProfile, store: Storefront, t: Translator = ENGLISH) {
  const { profile } = store
  const visits = takesVisits(dealer.industry)
  // Nobody goes anywhere and there are no hours to keep when the work is done online.
  const online = worksOnline(dealer.industry, dealer.businessType)
  // A professional's page shows no map or directions of its own: the customer does not go there.
  const coords = store.serviceArea && !visits ? { lat: store.serviceArea.lat, lng: store.serviceArea.lng } : null
  return {
      name: dealer.displayName,
      category: profile.category,
      photos: profile.photos,
      website: profile.website,
      instagram: profile.instagram,
      creator: online ? { instagram: profile.instagram, instagramFollowers: profile.instagramFollowers, youtube: profile.youtube, youtubeSubscribers: profile.youtubeSubscribers } : null,
      facebook: profile.facebook,
      whatsapp: profile.whatsapp,
      coords,
      tagline: profile.tagline,
      about: profile.about,
      address: online ? "" : profile.address || store.serviceArea?.address || "",
      hours: online ? "" : summariseHours(dealer.businessHours),
      schedule: online ? null : (dealer.businessHours ?? null),
      phone: dealer.phone,
      email: profile.email,
      deliveryText: store.serviceArea
        ? store.serviceArea.radiusKm !== null
          ? t(visits ? msg("We come to you, up to {km} km away.") : dealer.industry === "retail" ? msg("Up to {km} km from the shop.") : msg("Up to {km} km from the restaurant."), { km: formatKm(store.serviceArea.radiusKm) })
          : t("Set by delivery zones.")
        : null,
      // The owner's own Google Maps link wins; otherwise the pin they set on the map.
      directionsUrl: online ? null : profile.mapsUrl || (store.serviceArea && !visits ? mapsUrl(store.serviceArea.lat, store.serviceArea.lng) : null),
    }
}

export function storeReviews(store: Storefront) {
  return store.reviews.map((r) => ({
      id: r.id,
      name: r.name,
      rating: r.rating,
      comment: r.comment,
      media: r.media,
      date: r.createdAt.toISOString(),
    }))
}

/** Everything the two home screens are drawn from. The admin's Home page preview builds the same thing. */
export function homeProps(dealer: DealerProfile, store: Storefront, t: Translator = ENGLISH, shop: ShopMode = "buy") {
  const { banners, canOrder } = store
  // A shop that rents clothes out has a Buy home (/) and a Rent home (/rent), each with its own products and categories.
  const rents = rentsOut(store.dishes)
  const dishes = rents ? store.dishes.filter((d) => isRental(d) === (shop === "rent")) : store.dishes
  const categories = rents ? store.categories.map((c) => ({ ...c, count: dishes.filter((d) => d.categoryId === c.id).length })).filter((c) => c.count > 0) : store.categories
  const c = store.coupons[0]
  return {
    restaurant: dealer.displayName,
    logoUrl: dealer.logoUrl,
    fulfilments: enabledFulfilments(store.settings),
    dishes,
    categories,
    banners,
    canOrder,
    couponHint: c
      ? c.minOrder
        ? t("Use code {code} for {offer} on orders above ₹{minimum}", { code: c.code, offer: c.offer, minimum: c.minOrder })
        : t("Use code {code} for {offer}", { code: c.code, offer: c.offer })
      : null,
    info: storeInfo(dealer, store, t),
    location: dealer.city?.trim() || null,
    origin: store.serviceArea ? { lat: store.serviceArea.lat, lng: store.serviceArea.lng } : null,
    layout: store.homepage,
    shopMode: rents ? shop : null,
  }
}

/** The landing page. Phones get the app-style home, wider screens the web home; both are built from the same data. */
export async function StoreHome({
  dealer,
  store,
  shop = "buy",
}: {
  dealer: DealerProfile
  store: Storefront
  /** The Buy home or the Rent home of a shop that rents clothes out. */
  shop?: ShopMode
}) {
  return <HomeScreens {...homeProps(dealer, store, await getStoreT(), shop)} />
}
