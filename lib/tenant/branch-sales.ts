import { and, gte, inArray, lt, notInArray, sql } from "drizzle-orm"

import { unscopedDb } from "../db/client"
import { orders } from "../db/schema"
import type { BranchDay } from "../dealers/branch-sales"
import { NOT_PLACED } from "../restaurant/stats"

const placed = notInArray(orders.status, [...NOT_PLACED])

/**
 * Sales of several branches, added up by the database, so no order, customer or phone number is ever loaded. The caller passes only
 * branches the signed-in user owns (listBranches).
 */
export async function branchSales(dealerIds: string[], since: Date, before: Date): Promise<{ days: BranchDay[]; previous: Map<string, number>; products: { name: string; qty: number; revenue: number }[] }> {
  if (dealerIds.length === 0) return { days: [], previous: new Map(), products: [] }
  const mine = inArray(orders.dealerId, dealerIds)
  const day = sql<string>`to_char(${orders.createdAt} at time zone 'Asia/Kolkata', 'YYYY-MM-DD')`
  const revenue = sql<number>`coalesce(sum(${orders.total}), 0)::float8`
  const [days, previous, products] = await Promise.all([
    unscopedDb
      .select({ dealerId: orders.dealerId, day, orders: sql<number>`count(*)::int`, revenue })
      .from(orders)
      .where(and(mine, gte(orders.createdAt, since), placed))
      .groupBy(orders.dealerId, sql`2`),
    unscopedDb.select({ dealerId: orders.dealerId, revenue }).from(orders).where(and(mine, gte(orders.createdAt, before), lt(orders.createdAt, since), placed)).groupBy(orders.dealerId),
    unscopedDb
      .select({ name: sql<string>`line->>'name'`, qty: sql<number>`sum((line->>'qty')::int)::int`, revenue: sql<number>`sum((line->>'qty')::int * (line->>'price')::numeric)::float8` })
      .from(sql`${orders} cross join lateral jsonb_array_elements(${orders.lines}) as line`)
      .where(and(mine, gte(orders.createdAt, since), placed))
      .groupBy(sql`1`)
      .orderBy(sql`3 desc`)
      .limit(8),
  ])
  return { days, previous: new Map(previous.map((p) => [p.dealerId, p.revenue])), products }
}
