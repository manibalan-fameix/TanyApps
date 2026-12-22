import { and, asc, count, eq, inArray, sql } from "drizzle-orm"
import { cache } from "react"

import type { BranchInfo } from "../auth/active-business"
import { billingState, effectivePlanKey, type BillingState } from "../billing/state"
import { recordSecurityEvent } from "../core/security-audit"
import { unscopedDb } from "../db/client"
import { brandBranches, brands, dealerUsers, dealers, menuCategories, menuItems } from "../db/schema"
import type { Point } from "../core/geo/distance"
import { type AddBranchInput, type BrandPagePlace, branchDisplayName, brandPagePlace } from "../dealers/branches"
import type { BusinessHours } from "../hours"
import { BRANCH_TRIAL_DAYS, catalogueLimit, getPlan } from "../plans"
import { readHomepage } from "../restaurant/homepage"
import { mapsUrl } from "../restaurant/location"
import { readProfile } from "../restaurant/profile"
import { readServiceArea } from "../restaurant/service-area"
import { readOrderSettings } from "../restaurant/settings"
import { storeTerms } from "../verticals"
import { toPublicDealer } from "./dealer"

// Branches of one brand. Each is its own business, so nothing here lets one branch read another's orders or customers: this only
// links them, and copies the catalogue once when a branch is added. Callers pass ids from the signed-in session.

type Dealer = typeof dealers.$inferSelect

/** Postgres error details, wherever the driver put them. */
const pgError = (error: unknown) => {
  const e = error as { code?: string; constraint?: string; cause?: { code?: string; constraint?: string } }
  return { code: e?.cause?.code ?? e?.code, constraint: e?.cause?.constraint ?? e?.constraint ?? "" }
}
/** Migration 0061 is not applied to this database yet. */
const notReady = (error: unknown) => pgError(error).code === "42P01"

/** The brand and branch name of each business that has one. Empty before migration 0061, so signing in never depends on it. */
export async function branchInfo(dealerIds: string[]): Promise<Map<string, BranchInfo>> {
  if (dealerIds.length === 0) return new Map()
  try {
    const rows = await unscopedDb
      .select({ id: brandBranches.dealerId, brandId: brands.id, brandName: brands.name, name: brandBranches.name, isMain: brandBranches.isMain })
      .from(brandBranches)
      .innerJoin(brands, eq(brands.id, brandBranches.brandId))
      .where(inArray(brandBranches.dealerId, dealerIds))
    return new Map(rows.map(({ id, ...info }) => [id, info]))
  } catch (error) {
    if (notReady(error)) return new Map()
    throw error
  }
}

export type BranchView = {
  id: string
  name: string
  displayName: string
  slug: string
  city: string
  isMain: boolean
  /** Part of a brand already, so it has a branch name of its own to change. */
  linked: boolean
  plan: string
  billingCycle: string
  items: number
  state: BillingState
  everPaid: boolean
  brandPage: BrandPagePlace
  /** Main branch only: its home page asks customers to choose a branch first. */
  asksFirst: boolean
}

/**
 * The branches that belong with this business and that this user owns, main first. A business with no branches is listed alone, named by
 * its city. Null when the database has no branches table yet.
 */
export async function listBranches(userId: string, dealer: Dealer): Promise<BranchView[] | null> {
  try {
    const [mine] = await unscopedDb.select({ brandId: brandBranches.brandId }).from(brandBranches).where(eq(brandBranches.dealerId, dealer.id)).limit(1)
    const rows = await unscopedDb
      .select({ dealer: dealers, name: brandBranches.name, isMain: brandBranches.isMain })
      .from(dealers)
      .innerJoin(dealerUsers, and(eq(dealerUsers.dealerId, dealers.id), eq(dealerUsers.userId, userId), eq(dealerUsers.role, "owner")))
      .leftJoin(brandBranches, eq(brandBranches.dealerId, dealers.id))
      .where(mine ? eq(brandBranches.brandId, mine.brandId) : eq(dealers.id, dealer.id))
      .orderBy(asc(dealers.createdAt))
    if (rows.length === 0) return []
    const counts = await unscopedDb
      .select({ id: menuItems.dealerId, n: count() })
      .from(menuItems)
      .where(inArray(menuItems.dealerId, rows.map((r) => r.dealer.id)))
      .groupBy(menuItems.dealerId)
    const items = new Map(counts.map((c) => [c.id, c.n]))
    return rows
      .map(({ dealer: d, name, isMain }) => ({
        id: d.id, name: name ?? d.city, displayName: d.displayName, slug: d.slug, city: d.city, isMain: isMain ?? true, linked: name !== null,
        plan: effectivePlanKey(d), billingCycle: d.billingCycle, items: items.get(d.id) ?? 0, state: billingState(d), everPaid: d.paidThrough !== null,
        brandPage: brandPagePlace({ hasAccess: billingState(d).hasAccess, hasPin: readServiceArea(d.serviceArea) !== null, profile: d.profile }),
        asksFirst: d.profile?.brandPageFirst === true,
      }))
      .sort((a, b) => Number(b.isMain) - Number(a.isMain))
  } catch (error) {
    if (notReady(error)) return null
    throw error
  }
}

export type AddBranchResult = { ok: true; dealerId: string } | { ok: false; error?: string; fieldErrors?: Record<string, string> }

const CHUNK = 500

/**
 * Adds a branch beside `current`, owned by the same user, on its own paid plan with a short trial. Look, hours, ordering rules and
 * (if asked) the catalogue are copied once; after that the branches are independent. Nothing about a place, person or connection is
 * copied: address, map pin, payment gateway, WhatsApp, ERP, staff, customers and orders all start empty.
 */
export async function addBranch(userId: string, current: Dealer, input: AddBranchInput): Promise<AddBranchResult> {
  const siblings = await listBranches(userId, current)
  if (siblings === null) return { ok: false, error: "Branches need a database update (migration 0061) before they can be used." }
  if (!siblings.some((b) => b.id === current.id)) return { ok: false, error: "Only the owner can add a branch." }

  // Otherwise trials could be chained: one new branch a week, never paid for.
  const unpaid = siblings.find((b) => !b.isMain && b.state.phase === "suspended" && !b.everPaid)
  if (unpaid) return { ok: false, error: `The trial of your ${unpaid.name} branch has ended. Start its plan before you add another branch.` }

  const source = input.copyFrom ? siblings.find((b) => b.id === input.copyFrom) : null
  if (source === undefined) return { ok: false, fieldErrors: { copyFrom: "Choose one of your own branches." } }
  const limit = catalogueLimit(current.industry, input.plan)
  if (source && limit !== null && source.items > limit) {
    const { items } = storeTerms(current.industry, current.businessType)
    return { ok: false, fieldErrors: { plan: `${source.name} has ${source.items.toLocaleString("en-IN")} ${items} and ${getPlan(input.plan).label} allows ${limit.toLocaleString("en-IN")}. Choose a bigger plan, or start empty.` } }
  }

  try {
    const dealerId = await unscopedDb.transaction(async (tx) => {
      const [mine] = await tx
        .select({ brandId: brands.id, brandName: brands.name })
        .from(brandBranches)
        .innerJoin(brands, eq(brands.id, brandBranches.brandId))
        .where(eq(brandBranches.dealerId, current.id))
        .limit(1)
      let brand = mine
      if (!brand) {
        ;[brand] = await tx.insert(brands).values({ name: current.displayName, industry: current.industry }).returning({ brandId: brands.id, brandName: brands.name })
        await tx.insert(brandBranches).values({ dealerId: current.id, brandId: brand.brandId, name: input.mainName ?? current.city, isMain: true })
      }

      // Words, links and contact details of the brand. The address, map link and photos belong to one place.
      const profile: Record<string, unknown> = { ...current.profile }
      for (const key of ["address", "mapsUrl", "photos", "homepage", "brandPageHidden", "brandPageFirst"]) delete profile[key]
      const [branch] = await tx
        .insert(dealers)
        .values({
          slug: input.slug,
          displayName: branchDisplayName(brand.brandName, input.name),
          industry: current.industry,
          businessType: current.businessType,
          city: input.city,
          phone: current.phone,
          profile,
          orderSettings: current.orderSettings,
          businessHours: current.businessHours,
          theme: current.theme,
          logoUrl: current.logoUrl,
          plan: input.plan,
          billingCycle: input.cycle,
          trialEndsAt: new Date(Date.now() + BRANCH_TRIAL_DAYS * 86_400_000),
        })
        .returning({ id: dealers.id })
      await tx.insert(dealerUsers).values({ dealerId: branch.id, userId, role: "owner" })
      await tx.insert(brandBranches).values({ dealerId: branch.id, brandId: brand.brandId, name: input.name })

      if (source) {
        const oldCategories = await tx.select().from(menuCategories).where(eq(menuCategories.dealerId, source.id))
        const categoryIds = new Map(oldCategories.map((c) => [c.id, crypto.randomUUID() as string]))
        if (oldCategories.length)
          await tx.insert(menuCategories).values(oldCategories.map((c) => ({ id: categoryIds.get(c.id), dealerId: branch.id, name: c.name, sortOrder: c.sortOrder })))
        const oldItems = await tx.select().from(menuItems).where(eq(menuItems.dealerId, source.id))
        const itemIds = new Map(oldItems.map((m) => [m.id, crypto.randomUUID() as string]))
        // The home page names products and categories by id, so it is copied with the new ids.
        const [from] = await tx.select({ profile: dealers.profile }).from(dealers).where(eq(dealers.id, source.id)).limit(1)
        if (from?.profile?.homepage) {
          const home = readHomepage(from.profile)
          const mapped = (ids: string[], to: Map<string, string>) => ids.flatMap((id) => to.get(id) ?? [])
          const homepage = {
            ...home,
            picks: { ...home.picks, productIds: mapped(home.picks.productIds, itemIds) },
            offers: { ...home.offers, productIds: mapped(home.offers.productIds, itemIds) },
            hiddenCategoryIds: mapped(home.hiddenCategoryIds, categoryIds),
          }
          await tx.update(dealers).set({ profile: { ...profile, homepage } }).where(eq(dealers.id, branch.id))
        }
        for (let i = 0; i < oldItems.length; i += CHUNK)
          await tx.insert(menuItems).values(
            oldItems.slice(i, i + CHUNK).map((m) => ({
              id: itemIds.get(m.id),
              dealerId: branch.id,
              categoryId: m.categoryId ? (categoryIds.get(m.categoryId) ?? null) : null,
              name: m.name, description: m.description, price: m.price, compareAtPrice: m.compareAtPrice, portions: m.portions, imageUrl: m.imageUrl,
              details: m.details, published: m.published, isVeg: m.isVeg, isFeatured: m.isFeatured, sortOrder: m.sortOrder,
              // Counted stock is the other branch's stock: here it starts at none, so nothing is sold that is not on the shelf.
              stockQuantity: m.stockQuantity === null ? null : 0,
              isAvailable: m.stockQuantity === null,
            })),
          )
      }
      // Recorded with the ownership grant, so one cannot exist without the other.
      await recordSecurityEvent(
        { actorType: "user", actorId: userId, businessId: branch.id, action: "business.created", targetType: "business", targetId: branch.id, outcome: "success", metadata: { industry: current.industry, brand: brand.brandId, branchOf: current.id } },
        tx,
      )
      return branch.id
    })
    return { ok: true, dealerId }
  } catch (error) {
    const { code, constraint } = pgError(error)
    if (code !== "23505") throw error
    if (constraint.startsWith("dealers_slug")) return { ok: false, fieldErrors: { slug: "That web address is taken. Try another." } }
    if (constraint === "brand_branches_name_uq") return { ok: false, fieldErrors: { name: "You already have a branch with this name." } }
    return { ok: false, error: "Something changed while you were adding this branch. Please try again." }
  }
}

/** Renames a branch in the owner's own lists. What customers see is the business name, changed in Business details. */
export async function renameBranch(dealerId: string, name: string): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const rows = await unscopedDb.update(brandBranches).set({ name }).where(eq(brandBranches.dealerId, dealerId)).returning({ id: brandBranches.dealerId })
    return rows.length ? { ok: true } : { ok: false, error: "Branch not found." }
  } catch (error) {
    if (pgError(error).code === "23505") return { ok: false, error: "You already have a branch with this name." }
    throw error
  }
}

/** An added branch keeps its own contact number, so proving one never replaces the number its owner signs in and gets codes on. */
export async function isAddedBranch(dealerId: string): Promise<boolean> {
  const info = (await branchInfo([dealerId])).get(dealerId)
  return Boolean(info && !info.isMain)
}

export async function setBranchPhone(dealerId: string, phone: string): Promise<void> {
  await unscopedDb.update(brandBranches).set({ verifiedPhone: phone }).where(eq(brandBranches.dealerId, dealerId))
}

export async function getBranchPhone(dealerId: string): Promise<string | null> {
  const [row] = await unscopedDb.select({ phone: brandBranches.verifiedPhone }).from(brandBranches).where(eq(brandBranches.dealerId, dealerId)).limit(1)
  return row?.phone ?? null
}

/** The brand is named after its main business, so it follows when that one is renamed. Branches keep their own names. */
export async function renameBrandOf(dealerId: string, name: string): Promise<void> {
  const info = (await branchInfo([dealerId])).get(dealerId)
  if (info?.isMain && info.brandName !== name) await unscopedDb.update(brands).set({ name }).where(eq(brands.id, info.brandId))
}

/** What anyone may see about a branch: nothing here that its own public pages do not already show. */
export type PublicBranch = {
  slug: string
  name: string
  isMain: boolean
  address: string
  phone: string | null
  point: Point | null
  directionsUrl: string | null
  hours: BusinessHours | null
  canOrder: boolean
}
export type BrandPage = {
  name: string
  /** This shop's own branch name, whether or not it is listed. */
  here: string
  /** This shop is the main branch and its owner wants customers to choose a branch first. */
  asksFirst: boolean
  branches: PublicBranch[]
}

/**
 * The public page of the brand this shop belongs to: its branches that are online, have a map pin and are not hidden, main first.
 * Null when there is no branch to offer besides this one. Read once per request: the shop's header and footer ask too.
 */
export const brandPage = cache(async (dealerId: string): Promise<BrandPage | null> => {
  try {
    const [mine] = await unscopedDb
      .select({ brandId: brands.id, name: brands.name, here: brandBranches.name })
      .from(brandBranches)
      .innerJoin(brands, eq(brands.id, brandBranches.brandId))
      .where(eq(brandBranches.dealerId, dealerId))
      .limit(1)
    if (!mine) return null
    const rows = await unscopedDb
      .select({ dealer: dealers, name: brandBranches.name, isMain: brandBranches.isMain })
      .from(brandBranches)
      .innerJoin(dealers, eq(dealers.id, brandBranches.dealerId))
      .where(eq(brandBranches.brandId, mine.brandId))
    const branches = rows
      .filter(({ dealer: d }) => brandPagePlace({ hasAccess: billingState(d).hasAccess, hasPin: readServiceArea(d.serviceArea) !== null, profile: d.profile }) === "shown")
      .map(({ dealer, name, isMain }): PublicBranch => {
        const d = toPublicDealer(dealer)
        const area = readServiceArea(d.serviceArea)
        const profile = readProfile(d.profile)
        return {
          slug: d.slug, name, isMain, address: profile.address || area?.address || d.city, phone: d.phone,
          point: area && { lat: area.lat, lng: area.lng },
          directionsUrl: profile.mapsUrl || (area ? mapsUrl(area.lat, area.lng) : null),
          hours: d.businessHours ?? null,
          canOrder: readOrderSettings(d.orderSettings).acceptingOrders,
        }
      })
      .sort((a, b) => Number(b.isMain) - Number(a.isMain) || a.name.localeCompare(b.name))
    const me = rows.find((r) => r.dealer.id === dealerId)
    if (!me || !branches.some((b) => b.slug !== me.dealer.slug)) return null
    return { name: mine.name, here: mine.here, asksFirst: Boolean(me.isMain && me.dealer.profile?.brandPageFirst === true), branches }
  } catch (error) {
    if (notReady(error)) return null
    throw error
  }
})

/** The owner's choices for the brand page, kept with the branch's other public details. Only the named key is changed. */
export async function setBrandPageChoice(dealerId: string, key: "brandPageHidden" | "brandPageFirst", on: boolean): Promise<void> {
  await unscopedDb
    .update(dealers)
    .set({ profile: sql`coalesce(${dealers.profile}, '{}'::jsonb) || jsonb_build_object(${key}::text, ${on}::boolean)` })
    .where(eq(dealers.id, dealerId))
}
