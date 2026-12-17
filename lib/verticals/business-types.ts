import { EXPERT_TYPE_KEYS, type ExpertTypeKey, expertTypeList, getExpertType, isExpertType } from "./expert-types"
import { RETAIL_TYPE_KEYS, type RetailTypeKey, getRetailType, isRetailType, retailTypeList } from "./retail-types"

/** The kinds of business an owner picks from in onboarding: a shop's type or a professional's type. The two lists share no key. */
export const BUSINESS_TYPE_KEYS = [...RETAIL_TYPE_KEYS, ...EXPERT_TYPE_KEYS] as const
export type BusinessTypeKey = RetailTypeKey | ExpertTypeKey

/** What onboarding, Business details and the preview need to know about a type. */
export type BusinessType = { key: BusinessTypeKey; label: string; examples: string; namePlaceholder: string; starterCategories: readonly string[]; previewItems: readonly { name: string; price: string }[]; searchHint: string }

/** The types an industry asks its owner to pick from. Null when it has none. */
export const businessTypesFor = (industry: string | null | undefined): BusinessType[] | null =>
  industry === "retail" ? retailTypeList : industry === "experts" ? expertTypeList : null

export const isBusinessTypeOf = (industry: string | null | undefined, key: unknown): key is BusinessTypeKey =>
  industry === "retail" ? isRetailType(key) : industry === "experts" ? isExpertType(key) : false

/** The type behind a stored value, or the industry's general one. Null for an industry without types. */
export const getBusinessType = (industry: string | null | undefined, key: string | null | undefined): BusinessType | null =>
  industry === "retail" ? getRetailType(key) : industry === "experts" ? getExpertType(key) : null
