import { and, asc, desc, eq, inArray } from "drizzle-orm"
import { cache } from "react"

import { HERO_ANGLE } from "@/lib/angles"
import { calculateEmi } from "@/lib/cars/emi"
import type { ListingItem } from "@/lib/cars/filters"
import { emptyMarketplaceDetails, marketplaceDetailsSchema } from "@/lib/cars/marketplace"
import { carMedia, cars } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { getStorage } from "@/lib/storage"
import { getAllVariants } from "@/lib/variants/repo"

/** Photos per card: enough for the card's own carousel without loading the whole gallery. */
const MAX_GRID_IMAGES = 6

/**
 * Every live car of one showroom, newest first, as the storefront shows it: title, price, EMI from the listing's own
 * finance details (or a 20% down, 60-month estimate), and up to six photos with the hero angle first.
 */
export const loadShowroomListing = cache(async (dealerId: string): Promise<ListingItem[]> => {
  const db = scopedDb(dealerId)
  const [live, variants] = await Promise.all([db.cars.select(eq(cars.status, "live"), { orderBy: [desc(cars.listedAt)] }), getAllVariants()])
  const variantById = new Map(variants.map((v) => [v.id, v]))

  const imagesByCarId = new Map<string, string[]>()
  if (live.length > 0) {
    const storage = getStorage()
    const media = await db.carMedia.select(
      and(inArray(carMedia.carId, live.map((car) => car.id)), eq(carMedia.kind, "photo"), inArray(carMedia.status, ["uploaded", "ready"])),
      { orderBy: [asc(carMedia.sortOrder)] }
    )
    const byCarId = new Map<string, typeof media>()
    for (const m of media) byCarId.set(m.carId, [...(byCarId.get(m.carId) ?? []), m])
    for (const [carId, items] of byCarId) {
      // Hero angle leads the carousel; the rest follow in capture order.
      const hero = items.find((m) => m.angle === HERO_ANGLE)
      const ordered = hero ? [hero, ...items.filter((m) => m.id !== hero.id)] : items
      imagesByCarId.set(carId, ordered.slice(0, MAX_GRID_IMAGES).map((m) => storage.publicUrl(m.r2Key)))
    }
  }

  return live.map((car) => {
    const variant = car.variantId ? (variantById.get(car.variantId) ?? null) : null
    const details = marketplaceDetailsSchema.catch(emptyMarketplaceDetails()).parse(car.marketplaceDetails ?? {})
    const price = car.askingPrice
    const downPayment =
      details.pricing.downPayment ??
      (details.pricing.loanAmount != null && price != null ? price - details.pricing.loanAmount : price != null ? Math.round(price * 0.2) : null)
    const loanAmount = price != null && downPayment != null ? Math.max(0, price - downPayment) : null
    const emiPerMonth =
      details.pricing.emiStart ??
      (loanAmount ? Math.round(calculateEmi(loanAmount, details.pricing.interestRate ?? 10.99, details.pricing.loanDurationMonths ?? 60)) : null)

    return {
      id: car.id,
      slug: car.slug,
      title: [car.year, variant && `${variant.make} ${variant.model}`].filter(Boolean).join(" ") || (car.regPrefix?.toUpperCase() ?? ""),
      variantLabel: variant?.variant ?? null,
      model: variant ? `${variant.make} ${variant.model}` : null,
      fuel: car.fuel,
      transmission: car.transmission,
      ownerCount: car.ownerCount,
      kmDriven: car.kmDriven,
      askingPrice: car.askingPrice,
      emiPerMonth,
      regPrefix: car.regPrefix?.toUpperCase() ?? null,
      reasonsToBuy: details.trust.reasonsToBuy,
      images: imagesByCarId.get(car.id) ?? [],
      year: car.year,
      bodyType: details.overview.bodyType ?? null,
      colour: car.colour ?? null,
      rto: details.overview.rto ?? null,
      seats: details.specs.seatingCapacity ?? details.specs.seats ?? null,
      warrantyAvailable: details.trust.warrantyAvailable,
      returnAssurance: details.protectionPlans.some((plan) => /return|buyback/i.test(plan)),
      features: Object.values(details.features).flat(),
      safetyFeatures: details.features.safety,
    }
  })
})
