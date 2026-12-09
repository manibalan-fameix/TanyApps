import { and, asc, eq, gt, ilike, inArray, or, sql } from "drizzle-orm"
import { headers } from "next/headers"
import { z } from "zod"
import { menuCategories, menuItems } from "../db/schema"
import type { ScopedDb } from "../db/scoped"
import { pageSize } from "./policy"

const uuid = z.string().uuid()

/** Trusted public request target supplied by the proxy. A shared layout and page read the same window. */
export async function catalogueWindow(db: ScopedDb) {
  const path = (await headers()).get("x-tany-catalogue-path") ?? "/"
  const url = new URL(path, "http://localhost")
  const id = url.pathname.match(/^\/dish\/([^/]+)$/)?.[1]
  const category = url.pathname.match(/^\/category\/([^/]+)$/)?.[1]
  const after = url.searchParams.get("after")
  const search = url.pathname === "/search" ? (url.searchParams.get("q") ?? "").trim().slice(0, 80) : ""
  const text = "%" + search.replace(/[\\%_]/g, "\\$&") + "%"
  const [selected] = category ? await db.menuCategories.select(eq(menuCategories.publicSlug, category), {limit: 1}) : []
  const invalid = (id && !uuid.safeParse(id).success) || (category && !selected) || (after && !uuid.safeParse(after).success)
  const conditions = [
    eq(menuItems.published, true), id && !invalid ? eq(menuItems.id,id) : undefined,
    selected ? eq(menuItems.categoryId,selected.id) : undefined,
    after && !invalid ? gt(menuItems.id,after) : undefined,
    search ? or(ilike(menuItems.name,text), ilike(menuItems.description,text), sql`exists (select 1 from menu_categories c where c.dealer_id = ${menuItems.dealerId} and c.id = ${menuItems.categoryId} and c.name ilike ${text})`) : undefined,
  ]
  const rows = invalid ? [] : await db.menuItems.select(and(...conditions), {orderBy:[asc(menuItems.id)],limit:pageSize+1})
  const items = rows.slice(0,pageSize)
  const ids = [...new Set(items.flatMap(row => row.categoryId ? [row.categoryId] : []))]
  const cats = ids.length ? await db.menuCategories.select(inArray(menuCategories.id,ids),{limit:pageSize}) : []
  const next = rows.length > pageSize ? items[items.length-1].id : null
  return {items,cats,next,selected}
}
