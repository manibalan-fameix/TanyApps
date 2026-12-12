import { publicPlace, type PublicLocation } from "./location"
import type { StoreDish } from "../restaurant/storefront"

export function retailProduct(dish: StoreDish, seller: string, location: PublicLocation | null, url: string, canOrder: boolean) {
  const place = publicPlace(location)
  const city = [place?.locality, place?.city].filter(Boolean).join(", ")
  const name = [dish.name, dish.details.packSize].filter(Boolean).join(" · ")
  const title = [name, city, seller].filter(Boolean).join(" | ")
  const description = dish.description || [name, seller, city].filter(Boolean).join(" · ")
  const price = dish.portions[0]?.price ?? dish.price
  const image = dish.imageUrl ? new URL(dish.imageUrl, url) : null
  const data = {
    "@context": "https://schema.org", "@type": "Product", "@id": url + "#product",
    name: dish.name, url, description, image: image && ["https:", "http:"].includes(image.protocol) ? image.href : undefined,
    brand: dish.details.brand ? { "@type": "Brand", name: dish.details.brand } : undefined,
    offers: canOrder ? (dish.portions.length ? dish.portions : [{ label: dish.name, price }]).map(portion => ({
      "@type": "Offer", name: portion.label, url, price: portion.price, priceCurrency: "INR",
      availability: "https://schema.org/" + (dish.isAvailable ? "InStock" : "OutOfStock"),
      seller: { "@type": "Organization", name: seller },
    })) : undefined,
  }
  return { title, description, data }
}
