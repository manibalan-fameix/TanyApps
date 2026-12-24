import { and, asc, desc, eq, gte, lt } from "drizzle-orm"

import type { GeminiFunction } from "@/lib/ai/gemini"
import { coupons, enquiries, menuItems, orders, reviews } from "@/lib/db/schema"
import type { scopedDb } from "@/lib/db/scoped"
import { ORDER_STATUSES, type OrderStatus, nextStatuses, statusLabel, workKind } from "@/lib/restaurant/orders"
import type { Fulfilment } from "@/lib/restaurant/settings"
import { NOT_PLACED, dayIst, startOfDayIst } from "@/lib/restaurant/stats"

/**
 * What the business assistant can look up and what it can offer to change, for shops that take orders (TanyEats, TanyRetail, TanyExpert).
 *
 * Privacy: the model never sees a customer's name, phone, address or note. Each customer is a stable code such as [C:7k2qd], made from a
 * hash of the business and the phone, and only the vendor's own screen swaps the code for the name (`people`). Changes are never made
 * here: a `propose_*` function only checks the change and returns a card, and the vendor's tap runs the same server action as the screen.
 */

type Db = ReturnType<typeof scopedDb>
type Order = typeof orders.$inferSelect
type Item = typeof menuItems.$inferSelect

/** What a tap on a confirm card does. Each kind runs one existing server action, which checks the session and permissions again. */
export type AssistantAction =
  | { kind: "order_status"; orderId: string; status: OrderStatus; cashCollected: boolean }
  | { kind: "payment_paid"; orderId: string }
  | { kind: "availability"; itemId: string; available: boolean }
  | { kind: "stock_adjust"; itemId: string; delta: number; reason: string }
  | { kind: "stock_start"; itemId: string; quantity: number }
  | { kind: "price"; itemId: string; from: number; to: number }
  | { kind: "coupon_create"; code: string; type: "percent" | "flat"; value: number; minOrder: number; maxDiscount: number | null; expiresAt: string | null }
  | { kind: "coupon_active"; couponId: string; active: boolean }

export type Proposal = { id: string; title: string; detail: string; action: AssistantAction; destructive?: boolean }

export type ToolContext = {
  db: Db
  dealerId: string
  industry: string
  businessType: string | null
  now: Date
  /** Customer codes met in this answer, with the name to show on the vendor's screen. Never sent to the model. */
  people: Map<string, string>
  proposals: Proposal[]
}

const MAX_ROWS = 5000
const DAY_MS = 86_400_000

// ---------- helpers ----------

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`

/** A stable code for one customer of one business. Not reversible to the phone, and the same in every conversation. */
export async function customerTag(dealerId: string, phone: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${dealerId}:${phone.replace(/\D/g, "").slice(-10)}`)))
  // 30 bits, five base-36 characters: enough to tell one shop's customers apart, too few to identify anyone.
  const n = ((bytes[0] << 22) | (bytes[1] << 14) | (bytes[2] << 6) | (bytes[3] >> 2)) >>> 0
  return `C:${n.toString(36).padStart(5, "0").slice(-5)}`
}

async function tagOf(ctx: ToolContext, o: Pick<Order, "customerPhone" | "customerName">): Promise<string> {
  const tag = await customerTag(ctx.dealerId, o.customerPhone)
  if (!ctx.people.has(tag)) ctx.people.set(tag, o.customerName)
  return `[${tag}]`
}

/** "2026-12-01" as midnight in India. Bad input falls back. */
function dayStart(day: unknown, fallback: Date): Date {
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return fallback
  const d = new Date(`${day}T00:00:00+05:30`)
  return Number.isNaN(d.getTime()) ? fallback : d
}

/** An inclusive day range in India, as [from, to) instants. Defaults to the last `days` days including today. */
function range(args: Record<string, unknown>, now: Date, days = 30): { from: Date; to: Date; label: string } {
  const today = startOfDayIst(now)
  const from = dayStart(args.from, new Date(today.getTime() - (days - 1) * DAY_MS))
  const toDay = dayStart(args.to, today)
  const to = new Date(toDay.getTime() + DAY_MS)
  return { from, to: to > from ? to : new Date(from.getTime() + DAY_MS), label: `${dayIst(from)} to ${dayIst(new Date(to.getTime() - 1))}` }
}

const placed = (o: Pick<Order, "status">) => !NOT_PLACED.has(o.status)
const itemsLine = (o: Order) => o.lines.map((l) => `${l.qty}× ${l.name}${l.portion ? ` (${l.portion})` : ""}`).join(", ")
const timeIst = (d: Date) => d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })

async function ordersBetween(db: Db, from: Date, to: Date): Promise<Order[]> {
  return db.orders.select(and(gte(orders.createdAt, from), lt(orders.createdAt, to))!, { orderBy: [desc(orders.createdAt)], limit: MAX_ROWS })
}

async function orderByCode(db: Db, code: unknown): Promise<Order | null> {
  if (typeof code !== "string") return null
  const clean = code.trim().replace(/^#/, "").toUpperCase()
  if (!/^[A-Z0-9-]{3,20}$/.test(clean)) return null
  const [o] = await db.orders.select(eq(orders.code, clean), { limit: 1 })
  return o ?? null
}

async function itemById(db: Db, id: unknown): Promise<Item | null> {
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const [item] = await db.menuItems.select(eq(menuItems.id, id), { limit: 1 })
  return item ?? null
}

function totals(rows: Order[]) {
  const live = rows.filter(placed)
  const revenue = live.filter((o) => o.status !== "cancelled").reduce((s, o) => s + o.total, 0)
  return { orders: live.length, revenue, average: live.length ? Math.round(revenue / live.length) : 0, cancelled: rows.filter((o) => o.status === "cancelled").length }
}

function topItems(rows: Order[], limit: number) {
  const by = new Map<string, { qty: number; revenue: number }>()
  for (const o of rows) {
    if (!placed(o) || o.status === "cancelled") continue
    for (const l of o.lines) {
      const r = by.get(l.name) ?? { qty: 0, revenue: 0 }
      r.qty += l.qty
      r.revenue += l.qty * l.price
      by.set(l.name, r)
    }
  }
  return [...by.entries()].sort((a, b) => b[1].revenue - a[1].revenue).slice(0, limit).map(([name, r]) => ({ name, sold: r.qty, revenue: inr(r.revenue) }))
}

const clampInt = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback)

// ---------- the functions the model sees ----------

const DATE = { type: "string", description: "A day in India as YYYY-MM-DD." }
const STATUS = { type: "string", enum: [...ORDER_STATUSES] }

export const FUNCTIONS: GeminiFunction[] = [
  { name: "business_overview", description: "Today, yesterday, last 7 and 30 days of orders and sales; orders waiting by status; low and out-of-stock items; reviews and enquiries waiting. Call this first for a general 'how is business' question." },
  {
    name: "sales_report",
    description: "Orders, sales, average order, cancellations, payment methods, delivery vs pickup, best sellers and (for 62 days or less) sales per day, for a date range.",
    parameters: { type: "object", properties: { from: DATE, to: DATE }, required: ["from", "to"] },
  },
  {
    name: "list_orders",
    description: "Orders, newest first, optionally only one status and/or a date range. Each has its code, status, items, total and whether it is paid.",
    parameters: { type: "object", properties: { status: STATUS, from: DATE, to: DATE, limit: { type: "integer", description: "At most 25. Default 10." } } },
  },
  { name: "get_order", description: "One order by its code: items, money, payment, status and which statuses it can move to next.", parameters: { type: "object", properties: { code: { type: "string" } }, required: ["code"] } },
  {
    name: "find_products",
    description: "The business's items (dishes, products or services) with id, price, stock and whether they are available. Search by name and/or filter.",
    parameters: { type: "object", properties: { query: { type: "string" }, filter: { type: "string", enum: ["all", "low_stock", "out_of_stock", "unavailable", "featured"] }, limit: { type: "integer", description: "At most 30. Default 15." } } },
  },
  {
    name: "top_customers",
    description: "Customers ranked by money spent in a date range (default last 90 days), with order count and last order day. Customers are codes like [C:7k2qd].",
    parameters: { type: "object", properties: { from: DATE, to: DATE, limit: { type: "integer", description: "At most 15. Default 5." } } },
  },
  { name: "customer_orders", description: "Recent orders of one customer, by their code, for the last year.", parameters: { type: "object", properties: { customer: { type: "string", description: "The code, e.g. C:7k2qd" } }, required: ["customer"] } },
  { name: "list_coupons", description: "All coupons with code, discount, minimum order, whether on, expiry and times used." },
  {
    name: "propose_order_status",
    description: "Offer to move an order to a new status (or cancel it). Nothing changes until the owner taps Confirm.",
    parameters: { type: "object", properties: { code: { type: "string" }, status: STATUS, cash_collected: { type: "boolean", description: "Completing an unpaid cash order: the cash was received." } }, required: ["code", "status"] },
  },
  { name: "propose_payment_received", description: "Offer to mark a cash or UPI order as paid.", parameters: { type: "object", properties: { code: { type: "string" } }, required: ["code"] } },
  {
    name: "propose_availability",
    description: "Offer to turn an item on (available to order) or off (sold out / not today).",
    parameters: { type: "object", properties: { product_id: { type: "string" }, available: { type: "boolean" } }, required: ["product_id", "available"] },
  },
  {
    name: "propose_stock_change",
    description: "Offer to add (positive) or remove (negative) stock for an item. If it is not tracked yet, a positive change starts tracking at that count.",
    parameters: { type: "object", properties: { product_id: { type: "string" }, change: { type: "integer" }, reason: { type: "string" } }, required: ["product_id", "change"] },
  },
  { name: "propose_price", description: "Offer to change an item's selling price in rupees.", parameters: { type: "object", properties: { product_id: { type: "string" }, price: { type: "integer" } }, required: ["product_id", "price"] } },
  {
    name: "propose_coupon",
    description: "Offer to create a coupon.",
    parameters: {
      type: "object",
      properties: {
        code: { type: "string", description: "3 to 20 letters or digits." },
        kind: { type: "string", enum: ["percent", "flat"] },
        value: { type: "integer", description: "Percent off (1 to 100) or rupees off." },
        min_order: { type: "integer" },
        max_discount: { type: "integer", description: "Percent coupons only: most rupees off." },
        expires_on: DATE,
      },
      required: ["code", "kind", "value"],
    },
  },
  { name: "propose_coupon_active", description: "Offer to switch a coupon on or off.", parameters: { type: "object", properties: { code: { type: "string" }, active: { type: "boolean" } }, required: ["code", "active"] } },
]

// ---------- running them ----------

type Out = Record<string, unknown>
const fail = (error: string): Out => ({ error })

function propose(ctx: ToolContext, p: Omit<Proposal, "id">): Out {
  // Asking twice for the same change shows one card.
  const same = ctx.proposals.find((x) => JSON.stringify(x.action) === JSON.stringify(p.action))
  if (!same) ctx.proposals.push({ ...p, id: crypto.randomUUID() })
  return { proposed: true, card: `${p.title}. ${p.detail}`, note: "Not done yet: the owner must tap Confirm on the card." }
}

export async function runFunction(ctx: ToolContext, name: string, args: Record<string, unknown>): Promise<Out> {
  const { db, now } = ctx
  const work = workKind(ctx.industry)
  const label = (s: string) => statusLabel(s as OrderStatus, work)

  switch (name) {
    case "business_overview": {
      const today = startOfDayIst(now)
      const rows = await ordersBetween(db, new Date(today.getTime() - 29 * DAY_MS), new Date(today.getTime() + DAY_MS))
      const since = (days: number) => rows.filter((o) => o.createdAt >= new Date(today.getTime() - (days - 1) * DAY_MS))
      const yesterday = rows.filter((o) => o.createdAt >= new Date(today.getTime() - DAY_MS) && o.createdAt < today)
      const waiting = ["new", "confirmed", "preparing", "ready", "out_for_delivery"].map((s) => ({ status: label(s), count: rows.filter((o) => o.status === s).length })).filter((x) => x.count)
      const [items, pendingReviews, openEnquiries] = await Promise.all([
        db.menuItems.select(undefined, { limit: MAX_ROWS }),
        db.reviews.count(eq(reviews.status, "pending")),
        db.enquiries.count(eq(enquiries.status, "new")),
      ])
      return {
        today: totals(since(1)),
        yesterday: totals(yesterday),
        last7Days: totals(since(7)),
        last30Days: totals(rows),
        waiting,
        unpaidCashOrders: rows.filter((o) => placed(o) && o.status !== "cancelled" && o.paymentMethod !== "online" && o.paymentStatus !== "paid").length,
        lowStock: items.filter((i) => i.stockQuantity !== null && i.stockQuantity > 0 && i.stockQuantity <= 5).map((i) => ({ id: i.id, name: i.name, stock: i.stockQuantity })).slice(0, 10),
        outOfStock: items.filter((i) => !i.isAvailable || i.stockQuantity === 0).map((i) => i.name).slice(0, 10),
        itemsListed: items.filter((i) => i.published).length,
        reviewsWaiting: pendingReviews,
        enquiriesWaiting: openEnquiries,
        bestSellers30Days: topItems(rows, 5),
        note: "Money is in rupees. Cancelled and unpaid online orders are not counted as sales.",
      }
    }

    case "sales_report": {
      const r = range(args, now)
      const rows = await ordersBetween(db, r.from, r.to)
      const live = rows.filter((o) => placed(o) && o.status !== "cancelled")
      const by = (key: (o: Order) => string) => Object.entries(Object.groupBy(live, key)).map(([k, list]) => ({ [k]: { orders: list!.length, sales: inr(list!.reduce((s, o) => s + o.total, 0)) } }))
      const days = (r.to.getTime() - r.from.getTime()) / DAY_MS
      const perDay = days <= 62
        ? Object.entries(Object.groupBy(live, (o) => dayIst(o.createdAt))).sort(([a], [b]) => a.localeCompare(b)).map(([day, list]) => ({ day, orders: list!.length, sales: list!.reduce((s, o) => s + o.total, 0) }))
        : undefined
      const t = totals(rows)
      return {
        range: r.label,
        ...t,
        revenue: inr(t.revenue),
        average: inr(t.average),
        discounts: inr(live.reduce((s, o) => s + o.discount, 0)),
        deliveryFees: inr(live.reduce((s, o) => s + o.deliveryFee, 0)),
        byPayment: by((o) => o.paymentMethod),
        byFulfilment: by((o) => o.fulfilment),
        bestSellers: topItems(rows, 10),
        perDay,
        truncated: rows.length >= MAX_ROWS,
      }
    }

    case "list_orders": {
      const status = typeof args.status === "string" && (ORDER_STATUSES as readonly string[]).includes(args.status) ? args.status : null
      const limit = clampInt(args.limit, 1, 25, 10)
      const r = args.from || args.to ? range(args, now) : null
      const where = and(status ? eq(orders.status, status) : undefined, r ? gte(orders.createdAt, r.from) : undefined, r ? lt(orders.createdAt, r.to) : undefined)
      const rows = await db.orders.select(where, { orderBy: [desc(orders.createdAt)], limit })
      return {
        orders: await Promise.all(
          rows.map(async (o) => ({ code: o.code, status: label(o.status), fulfilment: o.fulfilment, items: itemsLine(o), total: inr(o.total), paid: o.paymentStatus === "paid", payment: o.paymentMethod, placed: timeIst(o.createdAt), customer: await tagOf(ctx, o) })),
        ),
      }
    }

    case "get_order": {
      const o = await orderByCode(db, args.code)
      if (!o) return fail("No order with that code.")
      return {
        code: o.code,
        status: label(o.status),
        statusKey: o.status,
        canMoveTo: nextStatuses(o.status as OrderStatus, o.fulfilment as Fulfilment),
        fulfilment: o.fulfilment,
        items: o.lines.map((l) => ({ name: l.name, portion: l.portion, qty: l.qty, price: inr(l.price) })),
        subtotal: inr(o.subtotal),
        discount: inr(o.discount),
        coupon: o.couponCode,
        deliveryFee: inr(o.deliveryFee),
        gst: inr(o.gst),
        total: inr(o.total),
        payment: o.paymentMethod,
        paid: o.paymentStatus === "paid",
        placed: timeIst(o.createdAt),
        area: o.zoneName,
        customer: await tagOf(ctx, o),
      }
    }

    case "find_products": {
      const limit = clampInt(args.limit, 1, 30, 15)
      const q = typeof args.query === "string" ? args.query.trim().toLowerCase() : ""
      const filter = typeof args.filter === "string" ? args.filter : "all"
      const [items, cats] = await Promise.all([db.menuItems.select(undefined, { orderBy: [asc(menuItems.sortOrder)], limit: MAX_ROWS }), db.menuCategories.select()])
      const catName = new Map(cats.map((c) => [c.id, c.name]))
      const words = q.split(/\s+/).filter(Boolean)
      const hits = items
        .filter((i) => words.every((w) => i.name.toLowerCase().includes(w) || (catName.get(i.categoryId ?? "") ?? "").toLowerCase().includes(w)))
        .filter((i) =>
          filter === "low_stock" ? i.stockQuantity !== null && i.stockQuantity > 0 && i.stockQuantity <= 5
          : filter === "out_of_stock" ? i.stockQuantity === 0
          : filter === "unavailable" ? !i.isAvailable
          : filter === "featured" ? i.isFeatured
          : true,
        )
      return {
        found: hits.length,
        items: hits.slice(0, limit).map((i) => ({
          id: i.id, name: i.name, category: catName.get(i.categoryId ?? "") ?? null, price: i.price, mrp: i.compareAtPrice,
          hasSizes: i.portions.length > 0, stock: i.stockQuantity, available: i.isAvailable, showing: i.published, featured: i.isFeatured,
        })),
      }
    }

    case "top_customers": {
      const r = range(args, now, 90)
      const limit = clampInt(args.limit, 1, 15, 5)
      const rows = (await ordersBetween(db, r.from, r.to)).filter((o) => placed(o) && o.status !== "cancelled")
      const by = new Map<string, { o: Order; orders: number; spent: number; last: Date }>()
      for (const o of rows) {
        const key = o.customerPhone.replace(/\D/g, "").slice(-10)
        const c = by.get(key) ?? { o, orders: 0, spent: 0, last: o.createdAt }
        c.orders += 1
        c.spent += o.total
        if (o.createdAt >= c.last) { c.last = o.createdAt; c.o = o }
        by.set(key, c)
      }
      const ranked = [...by.values()].sort((a, b) => b.spent - a.spent).slice(0, limit)
      return {
        range: r.label,
        customersWhoOrdered: by.size,
        top: await Promise.all(ranked.map(async (c) => ({ customer: await tagOf(ctx, c.o), orders: c.orders, spent: inr(c.spent), lastOrder: dayIst(c.last) }))),
      }
    }

    case "customer_orders": {
      const want = typeof args.customer === "string" ? args.customer.replace(/[[\]\s]/g, "") : ""
      if (!/^C:[0-9a-z]{1,5}$/.test(want)) return fail("Give the customer's code, like C:7k2qd.")
      const rows = await ordersBetween(db, new Date(now.getTime() - 365 * DAY_MS), new Date(now.getTime() + DAY_MS))
      const mine: Order[] = []
      for (const o of rows) if ((await customerTag(ctx.dealerId, o.customerPhone)) === want) mine.push(o)
      if (mine[0]) await tagOf(ctx, mine[0])
      return { customer: `[${want}]`, orders: mine.slice(0, 15).map((o) => ({ code: o.code, status: label(o.status), items: itemsLine(o), total: inr(o.total), placed: timeIst(o.createdAt) })), totalOrders: mine.length }
    }

    case "list_coupons": {
      const rows = await db.coupons.select(undefined, { orderBy: [desc(coupons.createdAt)], limit: 50 })
      return { coupons: rows.map((c) => ({ code: c.code, off: c.kind === "percent" ? `${c.value}%` : inr(c.value), minOrder: inr(c.minOrder), maxDiscount: c.maxDiscount, on: c.isActive, expires: c.expiresAt ? dayIst(c.expiresAt) : null, used: c.usedCount })) }
    }

    case "propose_order_status": {
      const o = await orderByCode(db, args.code)
      if (!o) return fail("No order with that code.")
      const to = String(args.status) as OrderStatus
      if (!nextStatuses(o.status as OrderStatus, o.fulfilment as Fulfilment).includes(to))
        return fail(`Order ${o.code} is ${label(o.status)} and can only move to: ${nextStatuses(o.status as OrderStatus, o.fulfilment as Fulfilment).map(label).join(", ") || "nothing"}.`)
      const refund = to === "cancelled" && o.paymentMethod === "online" && o.paymentStatus === "paid"
      return propose(ctx, {
        title: to === "cancelled" ? `Cancel order #${o.code}` : `Order #${o.code} → ${label(to)}`,
        detail: `${itemsLine(o)} · ${inr(o.total)}${refund ? ` · ${inr(o.total)} goes back to the customer` : ""}${args.cash_collected === true ? " · cash received" : ""}`,
        action: { kind: "order_status", orderId: o.id, status: to, cashCollected: args.cash_collected === true },
        destructive: to === "cancelled",
      })
    }

    case "propose_payment_received": {
      const o = await orderByCode(db, args.code)
      if (!o) return fail("No order with that code.")
      if (o.paymentMethod === "online") return fail("Online payments are marked paid automatically.")
      if (o.paymentStatus === "paid") return fail(`Order ${o.code} is already paid.`)
      return propose(ctx, { title: `Mark #${o.code} paid`, detail: `${inr(o.total)} received by ${o.paymentMethod === "cod" ? "cash" : o.paymentMethod}`, action: { kind: "payment_paid", orderId: o.id } })
    }

    case "propose_availability": {
      const item = await itemById(db, args.product_id)
      if (!item) return fail("No item with that id. Use find_products first.")
      const available = args.available === true
      return propose(ctx, { title: `${available ? "Turn on" : "Turn off"} ${item.name}`, detail: available ? "Customers can order it again." : "It shows as not available until you turn it on.", action: { kind: "availability", itemId: item.id, available } })
    }

    case "propose_stock_change": {
      const item = await itemById(db, args.product_id)
      if (!item) return fail("No item with that id. Use find_products first.")
      const delta = clampInt(args.change, -100_000, 100_000, 0)
      if (delta === 0) return fail("Say how many to add or remove.")
      if (item.stockQuantity === null) {
        if (delta < 0) return fail(`${item.name} has no stock count yet. Give a positive number to start counting.`)
        return propose(ctx, { title: `Start counting stock of ${item.name}`, detail: `Opening stock: ${delta}`, action: { kind: "stock_start", itemId: item.id, quantity: delta } })
      }
      const after = item.stockQuantity + delta
      if (after < 0) return fail(`${item.name} has only ${item.stockQuantity} in stock.`)
      const reason = (typeof args.reason === "string" ? args.reason : "").trim().slice(0, 60) || (delta > 0 ? "Restock (assistant)" : "Deduction (assistant)")
      return propose(ctx, { title: `${delta > 0 ? "Add" : "Remove"} ${Math.abs(delta)} ${item.name}`, detail: `Stock ${item.stockQuantity} → ${after}`, action: { kind: "stock_adjust", itemId: item.id, delta, reason } })
    }

    case "propose_price": {
      const item = await itemById(db, args.product_id)
      if (!item) return fail("No item with that id. Use find_products first.")
      if (item.portions.length > 0) return fail(`${item.name} has sizes; change its prices from its Edit screen.`)
      const to = clampInt(args.price, 0, 10_000_000, -1)
      if (to < 1) return fail("Give a price in rupees.")
      if (to === item.price) return fail(`${item.name} is already ${inr(to)}.`)
      return propose(ctx, { title: `Change price of ${item.name}`, detail: `${inr(item.price)} → ${inr(to)}`, action: { kind: "price", itemId: item.id, from: item.price, to } })
    }

    case "propose_coupon": {
      const code = String(args.code ?? "").trim().toUpperCase()
      if (!/^[A-Z0-9]{3,20}$/.test(code)) return fail("A coupon code is 3 to 20 letters or digits.")
      const type = args.kind === "flat" ? "flat" : "percent"
      const value = clampInt(args.value, 1, type === "percent" ? 100 : 1_000_000, 0)
      if (!value) return fail("Give the discount.")
      if ((await db.coupons.count(eq(coupons.code, code))) > 0) return fail(`There is already a coupon ${code}.`)
      const minOrder = clampInt(args.min_order, 0, 10_000_000, 0)
      const maxDiscount = type === "percent" && typeof args.max_discount === "number" ? clampInt(args.max_discount, 1, 1_000_000, 0) || null : null
      const expiresAt = typeof args.expires_on === "string" && /^\d{4}-\d{2}-\d{2}$/.test(args.expires_on) ? args.expires_on : null
      return propose(ctx, {
        title: `New coupon ${code}`,
        detail: [type === "percent" ? `${value}% off` : `${inr(value)} off`, minOrder ? `on orders over ${inr(minOrder)}` : null, maxDiscount ? `up to ${inr(maxDiscount)}` : null, expiresAt ? `until ${expiresAt}` : null].filter(Boolean).join(" · "),
        action: { kind: "coupon_create", code, type, value, minOrder, maxDiscount, expiresAt },
      })
    }

    case "propose_coupon_active": {
      const code = String(args.code ?? "").trim().toUpperCase()
      const [c] = await db.coupons.select(eq(coupons.code, code), { limit: 1 })
      if (!c) return fail("No coupon with that code.")
      const active = args.active === true
      if (c.isActive === active) return fail(`${code} is already ${active ? "on" : "off"}.`)
      return propose(ctx, { title: `${active ? "Switch on" : "Switch off"} coupon ${code}`, detail: c.kind === "percent" ? `${c.value}% off` : `${inr(c.value)} off`, action: { kind: "coupon_active", couponId: c.id, active } })
    }
  }
  return fail("Unknown function.")
}

