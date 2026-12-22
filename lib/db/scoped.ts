import { and, asc, avg, count, countDistinct, desc, gt, ne, lte, eq, exists, inArray, sql, type SQL } from "drizzle-orm"
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core"
import { z } from "zod"

import { unscopedDb, type Db } from "./client.ts"
import { CHILD_TENANT_TABLES, DIRECT_TENANT_TABLES } from "./tenant-tables.ts"
import { openRow, sealValues, SEALED_COLUMNS } from "./sealed.ts"
import { cars, diningTables, menuItems, orders, reviews } from "./schema/index.ts"

export class TenantViolationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "TenantViolationError"
  }
}

export type SelectOptions = { orderBy?: SQL[]; limit?: number; offset?: number }
/** A scoped read: awaitable, and inspectable via toSQL() for the leak tests. */
export type ScopedSelect<T extends PgTable> = PromiseLike<T["$inferSelect"][]> & {
  toSQL(): { sql: string; params: unknown[] }
}

type DirectTable = PgTable & { dealerId: AnyPgColumn }
type ChildTable = PgTable & { carId: AnyPgColumn }

export { CHILD_TENANT_TABLES, DIRECT_TENANT_TABLES }

const uuid = z.string().uuid()

function omitKey<T extends object>(obj: T, key: string): Partial<T> {
  const copy = { ...obj } as Record<string, unknown>
  delete copy[key]
  return copy as Partial<T>
}

/**
 * The ONLY way tenant and admin code touches tenant data.
 *
 * Every read, update and delete is ANDed with the dealer's scope, and every insert
 * has dealer_id forced (direct tables) or car ownership verified (child tables).
 * There is no method that takes a raw table or an unscoped where clause, and the raw
 * client is blocked from tenant code by ESLint.
 *
 * Updates and deletes require an explicit `where`, so a forgotten filter can never
 * mean "every row this dealer owns".
 */
export function scopedDb(dealerId: string, db: Db = unscopedDb) {
  if (!uuid.safeParse(dealerId).success) {
    throw new TenantViolationError("scopedDb requires a valid dealer id")
  }

  function read<T extends PgTable>(table: T, where: SQL, opts: SelectOptions = {}): ScopedSelect<T> {
    let q = db.select().from(table as PgTable).where(where).$dynamic()
    if (opts.orderBy?.length) q = q.orderBy(...opts.orderBy)
    if (opts.limit !== undefined) q = q.limit(opts.limit)
    if (opts.offset !== undefined) q = q.offset(opts.offset)
    return q as unknown as ScopedSelect<T>
  }

  const carScope = (carIdColumn: AnyPgColumn): SQL =>
    exists(
      db
        .select({ one: cars.id })
        .from(cars)
        .where(and(eq(cars.id, carIdColumn), eq(cars.dealerId, dealerId))),
    )

  /** Wraps a read so the table's sealed columns (lib/db/sealed.ts) come back opened. Still awaitable and still inspectable via toSQL(). */
  function opened<T extends PgTable>(name: string, q: ScopedSelect<T>): ScopedSelect<T> {
    if (!SEALED_COLUMNS[name]) return q
    return {
      then: (res, rej) => q.then((rows) => rows.map((r) => openRow(name, r as Record<string, unknown>, dealerId) as T["$inferSelect"])).then(res, rej),
      toSQL: () => q.toSQL(),
    }
  }

  function direct<T extends DirectTable>(table: T, name: string) {
    const scope = eq(table.dealerId, dealerId)
    return {
      select: (where?: SQL, opts?: SelectOptions) => opened(name, read(table, and(scope, where) as SQL, opts)),
      count: async (where?: SQL) => {
        const [row] = await db.select({ n: count() }).from(table as PgTable).where(and(scope, where))
        return Number(row?.n ?? 0)
      },
      insert: (values: Omit<T["$inferInsert"], "dealerId">) =>
        db.insert(table).values(sealValues(name, { ...values, dealerId }, dealerId) as T["$inferInsert"]),
      // dealer_id is stripped at runtime too: a row can never be moved to another dealer.
      update: (set: Partial<Omit<T["$inferInsert"], "dealerId">>, where: SQL) =>
        db.update(table).set(sealValues(name, omitKey(set, "dealerId"), dealerId) as Partial<T["$inferInsert"]>).where(and(scope, where)),
      delete: (where: SQL) => db.delete(table).where(and(scope, where)),
    }
  }

  function child<T extends ChildTable>(table: T) {
    const scope = carScope(table.carId)
    const ownedRows = async (values: T["$inferInsert"] | T["$inferInsert"][]) => {
      const rows = (Array.isArray(values) ? values : [values]) as T["$inferInsert"][]
      const carIds = [...new Set(rows.map((r) => (r as { carId: string }).carId))]
      const owned = await db
        .select({ id: cars.id })
        .from(cars)
        .where(and(eq(cars.dealerId, dealerId), inArray(cars.id, carIds)))
      if (owned.length !== carIds.length) {
        throw new TenantViolationError("Attempted to write to a car outside this dealer")
      }
      return rows
    }
    return {
      select: (where?: SQL, opts?: SelectOptions) => read(table, and(scope, where) as SQL, opts),
      count: async (where?: SQL) => {
        const [row] = await db.select({ n: count() }).from(table as PgTable).where(and(scope, where))
        return Number(row?.n ?? 0)
      },
      /** Verifies every car_id belongs to this dealer before inserting. */
      insert: async (values: T["$inferInsert"] | T["$inferInsert"][]) => {
        const rows = await ownedRows(values)
        return db.insert(table).values(rows)
      },
      /** Same ownership check, then returns the created rows. */
      insertReturning: async (values: T["$inferInsert"] | T["$inferInsert"][]): Promise<T["$inferSelect"][]> => {
        const rows = await ownedRows(values)
        return (await db.insert(table).values(rows).returning()) as T["$inferSelect"][]
      },
      // car_id is stripped at runtime too: media/views can never be re-pointed at another car.
      update: (set: Partial<Omit<T["$inferInsert"], "carId">>, where: SQL) =>
        db.update(table).set(omitKey(set, "carId") as Partial<T["$inferInsert"]>).where(and(scope, where)),
      delete: (where: SQL) => db.delete(table).where(and(scope, where)),
    }
  }

  type Direct = typeof DIRECT_TENANT_TABLES
  type Child = typeof CHILD_TENANT_TABLES
  // One scoped repository per registered table, keyed by the name it has in lib/db/tenant-tables.ts.
  const directRepos = Object.fromEntries(Object.entries(DIRECT_TENANT_TABLES).map(([name, table]) => [name, direct(table, name)])) as {
    [K in keyof Direct]: ReturnType<typeof direct<Direct[K]>>
  }
  const childRepos = Object.fromEntries(Object.entries(CHILD_TENANT_TABLES).map(([name, table]) => [name, child(table)])) as {
    [K in keyof Child]: ReturnType<typeof child<Child[K]>>
  }

  const published = and(eq(menuItems.dealerId, dealerId), eq(menuItems.published, true))
  return {
    dealerId, ...directRepos, ...childRepos,
    /**
     * Makes this transaction the only one changing who holds these tables, until it ends. Always locked in the same order. Without it,
     * bookings for one table wait on each other until Postgres gives up on one of them, a second at a time.
     */
    lockDiningTables: async (ids: string[]): Promise<void> => {
      await db.select({ id: diningTables.id }).from(diningTables).where(and(eq(diningTables.dealerId, dealerId), inArray(diningTables.id, ids))).orderBy(asc(diningTables.id)).for("no key update")
    },
    publicItemCount: () => directRepos.menuItems.count(eq(menuItems.published, true)),
    /**
     * The average rating of each item, from the approved reviews of the orders it was in. Reads only the item ids of an order,
     * never who placed it.
     */
    itemRatings: async (): Promise<Map<string, { value: number; count: number }>> => {
      // An order with two sizes of one item still counts once for that item.
      const rated = db
        .selectDistinct({ itemId: sql<string>`line ->> 'itemId'`.as("item_id"), reviewId: reviews.id, rating: reviews.rating })
        .from(reviews)
        .innerJoin(orders, and(eq(orders.id, reviews.orderId), eq(orders.dealerId, dealerId)))
        .innerJoin(sql`jsonb_array_elements(${orders.lines}) as line`, sql`true`)
        .where(and(eq(reviews.dealerId, dealerId), eq(reviews.status, "approved")))
        .as("rated")
      const rows = await db.select({ itemId: rated.itemId, value: avg(rated.rating), count: countDistinct(rated.reviewId) }).from(rated).groupBy(rated.itemId)
      return new Map(rows.map((r) => [r.itemId, { value: Math.round(Number(r.value) * 10) / 10, count: Number(r.count) }]))
    },
    /**
     * The approved reviews of the orders one item was in: how many gave each number of stars, and a page of the written ones.
     * Nothing of the order itself is returned.
     */
    itemReviews: async (itemId: string, page: { sort: "newest" | "detailed" | "lowest"; offset: number; limit: number }) => {
      const ofItem = and(
        eq(reviews.dealerId, dealerId),
        eq(reviews.status, "approved"),
        exists(
          db
            .select({ one: orders.id })
            .from(orders)
            .where(and(eq(orders.id, reviews.orderId), eq(orders.dealerId, dealerId), sql`${orders.lines} @> ${JSON.stringify([{ itemId }])}::jsonb`)),
        ),
      )
      const first = page.sort === "detailed" ? [desc(sql`length(${reviews.comment})`)] : page.sort === "lowest" ? [asc(reviews.rating)] : []
      const [stars, rows] = await Promise.all([
        db.select({ rating: reviews.rating, n: count() }).from(reviews).where(ofItem).groupBy(reviews.rating),
        db
          .select({ id: reviews.id, name: reviews.name, rating: reviews.rating, comment: reviews.comment, media: reviews.media, createdAt: reviews.createdAt })
          .from(reviews)
          .where(and(ofItem, ne(reviews.comment, "")))
          .orderBy(...first, desc(reviews.createdAt), asc(reviews.id))
          .limit(page.limit)
          .offset(page.offset),
      ])
      return { stars: stars.map((s) => ({ rating: s.rating, count: Number(s.n) })), rows }
    },
    publicItemIds: (limit: number, after?: string, through?: string) => db.select({ id: menuItems.id }).from(menuItems)
      .where(and(published, after ? gt(menuItems.id, after) : undefined, through ? lte(menuItems.id, through) : undefined))
      .orderBy(asc(menuItems.id)).limit(Math.min(limit, 5000)),
  }
}

export type ScopedDb = ReturnType<typeof scopedDb>

/**
 * Runs part of a transaction under a savepoint: if it throws, only its own writes are undone and the transaction carries on.
 * For work that must commit with a change but must never stop that change (lib/whatsapp/queue.ts).
 */
export type Savepoint = <R>(work: (db: ScopedDb) => Promise<R>) => Promise<R>

/**
 * Runs `fn` in one database transaction with a scoped handle that uses it, so a booking, its event and its notification commit
 * together or not at all. On Neon this opens a short-lived WebSocket connection (see lib/db/client.ts).
 */
export async function scopedTransaction<T>(dealerId: string, fn: (db: ScopedDb, savepoint: Savepoint) => Promise<T>): Promise<T> {
  return unscopedDb.transaction(async (tx) =>
    fn(scopedDb(dealerId, tx as unknown as Db), (work) => (tx as unknown as Db).transaction(async (inner) => work(scopedDb(dealerId, inner as unknown as Db)))),
  )
}
