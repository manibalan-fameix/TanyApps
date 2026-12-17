/**
 * Moves an order from the status the caller saw to the next one, and queues the customer's WhatsApp update with it.
 * Every path that moves an order forward uses this (cancelling goes through cancelAndRestock, and the stock bot queues its own).
 */
import { and, eq } from "drizzle-orm"

import { orders } from "../db/schema"
import { scopedDb, scopedTransaction, type ScopedDb } from "../db/scoped"
import { syncBookingsSoon } from "../experts/google-sync"
import { queueSafely, whatsappActive } from "../whatsapp/queue"
import { updateForChange } from "../whatsapp/updates"

type OrderSet = Partial<typeof orders.$inferInsert> & { status: string }

/**
 * True when this call made the change. False when the order was no longer in `from`, so of two people (or two taps) acting at
 * once only one applies. A business without WhatsApp gets a single plain update, with no transaction.
 */
export async function moveOrder(dealerId: string, order: { id: string; status: string; fulfilment: string }, set: OrderSet): Promise<boolean> {
  const moved = await move(dealerId, order, set)
  if (moved && order.fulfilment === "visit") syncBookingsSoon(dealerId)
  return moved
}

async function move(dealerId: string, order: { id: string; status: string; fulfilment: string }, set: OrderSet): Promise<boolean> {
  const apply = async (db: ScopedDb) =>
    (await db.orders.update(set, and(eq(orders.id, order.id), eq(orders.status, order.status))!).returning({ id: orders.id })).length === 1
  const update = updateForChange(order.status, set.status, order.fulfilment)
  if (!update || !(await whatsappActive(dealerId))) return apply(scopedDb(dealerId))
  return scopedTransaction(dealerId, async (db, savepoint) => {
    const moved = await apply(db)
    if (moved) await queueSafely(savepoint, order.id, update)
    return moved
  })
}
