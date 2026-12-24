/**
 * Sample values for `pnpm email:dev` and the template tests. Photos and logos are the demo shops' public ones, so previews look real.
 * Never used to send anything.
 */
import type { EmailBrand, LineItem, ProductCard } from "./ui"

export const TANY: EmailBrand = { name: "Tany", logoUrl: "https://app.tany.in/brand/tany-logo.png", url: "https://tany.in" }

export const SHOP: EmailBrand = {
  name: "Hotspot Outfits",
  logoUrl: "https://cdn.tanystaging.in/dealers/8424631d-2a05-48ee-bc99-3c2e764e1e29/logo/hotspot-logo.png",
  color: "#141414",
  url: "https://hotspotoutfits.tany.in",
}

export const SHOP_ADDRESS = "12 GST Road, Guduvancherry, Chennai 603202"

const P = "https://cdn.tanystaging.in/dealers/hotspot-demo/products"

export const ITEMS: LineItem[] = [
  { name: "Co-ord Set, Sage", detail: "Size M", quantity: 1, price: 1199, imageUrl: `${P}/co-ord-set-sage-1-pexels.jpg` },
  { name: "Baggy Fit Jeans, Dark Wash", detail: "Size 32", quantity: 1, price: 999, imageUrl: `${P}/baggy-fit-jeans-dark-wash-1-pexels.jpg` },
  { name: "Drop Shoulder Tee, Black", detail: "Size L", quantity: 2, price: 399, imageUrl: `${P}/drop-shoulder-tee-black-1-pexels.jpg` },
]

export const PRODUCTS: ProductCard[] = [
  { name: "Blue Tartan Overshirt", price: 849, compareAt: 1199, imageUrl: `${P}/blue-tartan-overshirt-1-pexels.jpg`, href: `${SHOP.url}/p/1` },
  { name: "Acid Wash Wide Leg Jeans", price: 1099, compareAt: 1499, imageUrl: `${P}/acid-wash-wide-leg-jeans-1-pexels.jpg`, href: `${SHOP.url}/p/2` },
  { name: "Classic Polo, Maroon", price: 499, compareAt: 699, imageUrl: `${P}/classic-polo-maroon-1-pexels.jpg`, href: `${SHOP.url}/p/3` },
  { name: "Ribbed Crop Top, Black", price: 399, compareAt: 549, imageUrl: `${P}/ribbed-crop-top-black-1-pexels.jpg`, href: `${SHOP.url}/p/4` },
]

export const ORDER = { code: "HS7K2Q", placedOn: "25 December 2026, 11:42 am", url: `${SHOP.url}/o/HS7K2Q` }

export const HERO_BACKEND = "https://app.tany.in/brand/how-it-works/tanyretail/step-1.jpg"
