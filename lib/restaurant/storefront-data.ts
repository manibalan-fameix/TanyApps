import { catalogueWindow } from "../seo/catalogue"
import { pilotEnabled } from "../seo/policy"
import { headers } from "next/headers"
import { asc, desc, eq } from "drizzle-orm"
import { cache } from "react"

import { banners, coupons, deliveryZones, menuCategories, menuItems, reviews } from "../db/schema"
import { scopedDb } from "../db/scoped"
import type { DealerProfile } from "../tenant/dealer"
import { takesVisits, worksOnline } from "../verticals"
import { storeTerms } from "../verticals/terms"
import { MAX_BANNERS, type StoreBanner, readTone } from "./banners"
import { readHomepage } from "./homepage"
import { readProfile } from "./profile"
import { publicServiceArea, readServiceArea } from "./service-area"
import { enabledFulfilments, paymentOptions, dealerOrderSettings } from "./settings"
import { expireUnpaidOrders, onlinePaymentsAvailable, usingTestKeys } from "./payments"
import { getBrandRazorpayKeyId } from "../tenant/payment-gateway"
import { type StoreCategory, type StoreDish, categorySlugs } from "./storefront"

/** Everything the public pages need, loaded once per request and always scoped to this restaurant. */
export const loadStorefront = cache(async (dealer: DealerProfile) => {
  // Unpaid online orders release their stock before the menu is read, so a dish is never held by an abandoned checkout.
  if (!dealer.seoEnrolled) await expireUnpaidOrders(dealer.id)
  const db = scopedDb(dealer.id)
  const path = pilotEnabled(dealer) ? ((await headers()).get("x-tany-catalogue-path") ?? "/").split("?")[0] : null
  const browse = path !== null
  const catalogue = browse ? catalogueWindow(db) : Promise.all([
    db.menuItems.select(eq(menuItems.published, true), { orderBy: [desc(menuItems.isFeatured), asc(menuItems.sortOrder), asc(menuItems.name)] }),
    db.menuCategories.select(undefined, { orderBy: [asc(menuCategories.sortOrder), asc(menuCategories.id)] }),
  ]).then(([items,cats]) => ({items,cats,next:null,selected:undefined}))
  const [{items,cats,next,selected}, bannerRows, reviewRows, couponRows, zoneCount, brandKeyId, ratings] = await Promise.all([
    catalogue,
    db.banners.select(eq(banners.isActive, true), { orderBy: [asc(banners.sortOrder), asc(banners.createdAt)], limit: MAX_BANNERS }),
    db.reviews.select(eq(reviews.status, "approved"), { orderBy: [desc(reviews.createdAt)], limit: 12 }),
    db.coupons.select(eq(coupons.isActive, true), { orderBy: [desc(coupons.createdAt)], limit: 12 }),
    db.deliveryZones.count(eq(deliveryZones.isActive, true)),
    getBrandRazorpayKeyId(dealer.id),
    takesVisits(dealer.industry) || storeTerms(dealer.industry, dealer.businessType).fashion ? db.itemRatings() : null,
  ])
  const now = Date.now()
  const online = worksOnline(dealer.industry, dealer.businessType)
  const slugs = categorySlugs(cats)
  const name = new Map(cats.map((c) => [c.id, c.name]))
  const dishes: StoreDish[] = items.map((i) => ({
    id: i.id,
    name: i.name,
    description: i.description,
    price: i.price,
    compareAt: i.compareAtPrice,
    portions: i.portions,
    imageUrl: i.imageUrl,
    isVeg: i.isVeg,
    // Work done online has no length to show, even if one was filled in before the type was changed.
    details: online ? { ...i.details, durationMinutes: undefined } : (i.details ?? {}),
    isAvailable: i.isAvailable,
    isFeatured: i.isFeatured,
    fewLeft: i.stockQuantity !== null && i.stockQuantity > 0 && i.stockQuantity <= 5 ? i.stockQuantity : null,
    ...(ratings ? { rating: ratings.get(i.id) ?? (dealer.profile?.demo === true ? sampleRating(i.id) : null) } : {}),
    categoryId: i.categoryId && name.has(i.categoryId) ? i.categoryId : null,
    categoryName: (i.categoryId && name.get(i.categoryId)) || "",
  }))
  const categories: StoreCategory[] = cats
    .map((c) => ({ id: c.id, name: c.name, slug: slugs.get(c.id) ?? c.id, count: dishes.filter((d) => d.categoryId === c.id).length }))
    .filter((c) => c.count > 0)
  const settings = dealerOrderSettings(dealer)
  const average = reviewRows.length ? reviewRows.reduce((n, r) => n + r.rating, 0) / reviewRows.length : null
  return {
    dishes,
    categories,
    nextCursor: next,
    selectedCategory: selected?.name,
    banners: bannerRows.map((b): StoreBanner => ({ id: b.id, title: b.title, subtitle: b.subtitle, buttonLabel: b.buttonLabel, linkUrl: b.linkUrl, tone: readTone(b.tone), imageUrl: b.imageUrl, promoText: b.promoText })),
    reviews: reviewRows,
    coupons: couponRows
      .filter((c) => !c.expiresAt || c.expiresAt.getTime() > now)
      .map((c) => ({
        code: c.code,
        offer: c.kind === "percent" ? `${c.value}% off${c.maxDiscount ? ` up to ₹${c.maxDiscount}` : ""}` : `₹${c.value} off`,
        minOrder: c.minOrder,
        expires: c.expiresAt,
      })),
    rating: average === null ? null : { value: Math.round(average * 10) / 10, count: reviewRows.length },
    settings,
    /** Where the restaurant is and how far it delivers, for directions and the checkout. */
    serviceArea: online ? null : publicServiceArea(readServiceArea(dealer.serviceArea), takesVisits(dealer.industry)),
    /** What a guest can choose at checkout right now. */
    paymentMethods: paymentOptions(settings, onlinePaymentsAvailable(dealer, brandKeyId)),
    /** Razorpay test keys are in use: no real money moves, and the checkout shows how to complete a test payment. */
    testPayments: usingTestKeys(brandKeyId),
    /** True once the owner has set up delivery zones: delivery then needs a pincode inside one. */
    zonesEnabled: zoneCount > 0,
    canOrder: settings.acceptingOrders && enabledFulfilments(settings).length > 0,
    profile: readProfile(dealer.profile),
    /** The owner's home page layout (Home page in the admin). */
    homepage: readHomepage(dealer.profile),
  }
})

export type Storefront = Awaited<ReturnType<typeof loadStorefront>>

/**
 * A sample shop (profile.demo, which shows the "Demo prepared by Tany" strip) has no customers to review it, so each item gets
 * a made-up rating to show what a card looks like. It comes from the item's id, so it stays the same on every visit.
 * Never used for a real shop: there only real, approved reviews count.
 */
function sampleRating(id: string): { value: number; count: number } {
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return { value: Math.round((3.9 + (h % 10) / 10) * 10) / 10, count: 18 + ((h >>> 8) % 480) }
}
