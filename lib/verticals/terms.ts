import { msg } from "../i18n/translate.ts"
import { getExpertType } from "./expert-types"
import { getRetailType } from "./retail-types"
import type { IndustryKey } from "./keys"

/**
 * The words the ordering engine uses on screen, per business. TanyEats says "dish" and "menu"; TanyRetail says "product" or "item"
 * and "catalogue" or "collection" depending on the shop's business type. Plain data, safe in server and client components.
 */
export type StoreTerms = {
  /** Lower case singular and plural: "dish" / "dishes", "product" / "products". */
  item: string
  items: string
  /** Title case: "Dish" / "Dishes". */
  Item: string
  Items: string
  /** The range as a whole, title case: "Menu", "Catalogue", "Collection". */
  catalogue: string
  /** What the business is: "restaurant", "shop", "business" (a professional). */
  business: string
  /** Home page heading for the featured row: only a restaurant has a chef. */
  picksTitle: string
  /** Whether veg / non-veg marks and filters apply. */
  diet: boolean
  /** Units or portion labels a seller can pick from, first is the default. Empty means free text only. */
  units: readonly string[]
  /** Placeholder for the public search box. */
  searchHint: string
  /** Whether the business takes table bookings. */
  tableBookings: boolean
  /** Whether customers book a time for a visit, instead of ordering something to be sent or collected. */
  visits: boolean
  /** Bookings are done online (an influencer): `visits` is also true, but there is no address, time or calendar. */
  online: boolean
  /** A clothing shop: products have a fashion page with colours, size chart and specifications, and open as a full page. */
  fashion: boolean
  /** How the shop shows its items: "service" is the large card (name and rating, a big photo, price and a pill), used by
   *  professionals and clothing shops; "tile" is the small photo tile with ADD over it, used by restaurants and other shops. */
  cards: "service" | "tile"
  /** What the monthly subscription is called: a restaurant does not sell groceries. */
  monthlyTitle: string
  /** Sample name and description for the add form. */
  itemPlaceholder: string
  descriptionPlaceholder: string
}

/** Every word above that a shop page shows. Listed here so each one is translated (retail words come from retail-types.ts). */
export const STORE_TERM_WORDS = [msg("dish"), msg("dishes"), msg("product"), msg("products"), msg("item"), msg("items"), msg("Menu"), msg("Catalogue"), msg("Collection"), msg("Chef's Picks"), msg("Top Picks"), msg("service"), msg("services"), msg("Services"), msg("Popular Services")]

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** "a product", "an item". */
export const aOrAn = (word: string) => `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`

/** "It shows on your ___ page". */
/** What the people who order are called at the start of a sentence: a restaurant has guests, everyone else has customers. */
export const peopleWord = (industry: string | null | undefined): "Guests" | "Customers" => (industry === "restaurants" ? "Guests" : "Customers")

export const pageName = (industry: string | null | undefined): string => (industry === "retail" ? "store" : industry === "experts" ? "booking" : "menu")

/** What categories are for, with examples the owner recognises. */
export const categoriesHelp = (industry: string | null | undefined): string =>
  industry === "retail" ? "Departments that group your products, like Rice & Grains or Snacks." : industry === "experts" ? "Groups for your services, like Grooming or Packages." : "Sections that group your dishes, like Starters or Biryani."

const RESTAURANT_TERMS: StoreTerms = {
  item: "dish",
  items: "dishes",
  Item: "Dish",
  Items: "Dishes",
  catalogue: "Menu",
  business: "restaurant",
  picksTitle: "Chef's Picks",
  diet: true,
  units: [],
  searchHint: "Search dishes",
  tableBookings: true,
  visits: false,
  online: false,
  fashion: false,
  cards: "tile",
  monthlyTitle: "Monthly orders",
  itemPlaceholder: "Chicken Biryani",
  descriptionPlaceholder: "Slow-cooked with freshly ground spices.",
}

export function storeTerms(industry: IndustryKey | string | null | undefined, businessType?: string | null): StoreTerms {
  if (industry === "experts") {
    const e = getExpertType(businessType)
    return {
      item: "service",
      items: "services",
      Item: "Service",
      Items: "Services",
      catalogue: "Services",
      business: "business",
      picksTitle: "Popular Services",
      diet: false,
      units: e.units,
      searchHint: e.searchHint,
      tableBookings: false,
      visits: true,
      online: e.online === true,
      fashion: false,
      cards: "service",
      monthlyTitle: "Monthly visits",
      itemPlaceholder: e.previewItems[0]?.name ?? "Service name",
      descriptionPlaceholder: e.online ? "30-second reel with your product." : "What is included, what you bring, and what the customer should keep ready.",
    }
  }
  if (industry !== "retail") return RESTAURANT_TERMS
  const t = getRetailType(businessType)
  return {
    item: t.item,
    items: t.items,
    Item: cap(t.item),
    Items: cap(t.items),
    catalogue: t.catalogue,
    business: "shop",
    picksTitle: "Top Picks",
    diet: t.dietMarks,
    units: t.units,
    searchHint: t.searchHint,
    tableBookings: false,
    visits: false,
    online: false,
    fashion: t.key === "textile",
    cards: t.key === "textile" ? "service" : "tile",
    monthlyTitle: "Monthly groceries",
    itemPlaceholder: t.previewItems[0]?.name ?? "Product name",
    descriptionPlaceholder: "Brand, size, material or anything a customer should know.",
  }
}
