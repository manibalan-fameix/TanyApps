import type { ProductKey } from "../products"

/** All products declare their public entity even before their storefront ships. */
export const searchEntities = {
  tanyretail: "product", tanyeats: "dish", tanymotos: "vehicle", tanycabs: "tour",
  tanyecom: null, tanyexpert: null, tanygaming: null, tanygarage: null,
  tanymeat: null, tanymeds: null, tanysalon: null, tanysport: null,
} as const satisfies Record<ProductKey, string | null>

type Store = { id: string; industry: string; suspended: boolean; seoEnrolled: boolean }
export function enrolled(store: Pick<Store, "id" | "industry" | "seoEnrolled">) {
  return store.seoEnrolled && store.industry === "retail" && store.id === process.env.SEO_RETAIL_PILOT_ID
}

export function pilotEnabled(store: Store) {
  return enrolled(store) && !store.suspended && process.env.SEO_RETAIL_PILOT_ENABLED === "1"
}

export const canIndex = () => process.env.ROOT_DOMAIN === "tany.in"
export const collectionMinimum = 3
export const pageSize = 32
export const shardSize = 5000

export function xml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;")
}

export function jsonLd(value: unknown) {
  return JSON.stringify(value).replaceAll("<", "\\u003c")
}
