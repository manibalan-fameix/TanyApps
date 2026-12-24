"use server"

import { z } from "zod"

import { saveProductCells, setMenuItemAvailable } from "@/app/(admin)/(shell)/menu/actions"
import { getChatModel, sanitizeHistory } from "@/lib/ai/chat"
import { GeminiError } from "@/lib/ai/gemini"
import { getDealerContext } from "@/lib/auth/context"
import { audit } from "@/lib/core/audit"
import { rateLimit } from "@/lib/core/rate-limit"
import { meterUsage } from "@/lib/core/usage"
import { scopedDb } from "@/lib/db/scoped"
import { adjustStock, createCoupon, setCouponActive, setOrderStatus, setPaymentStatus, setStockTracking } from "@/lib/restaurant/admin-actions"
import { ORDER_STATUSES } from "@/lib/restaurant/orders"
import { isOrderIndustry } from "@/lib/verticals"

import { type AssistantAnswer, answer, systemPrompt } from "./agent"
import type { AssistantAction } from "./tools"

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: string; upgrade?: boolean }

const PER_SHOP_LIMIT = 60
const WINDOW_MS = 10 * 60_000

/** The signed-in shop, if it may use the assistant. The dealer id always comes from the session. */
async function shop() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok" || !ctx.dealerInDb) return { ok: false as const, error: "Please sign in again." }
  if (!isOrderIndustry(ctx.dealer.industry)) return { ok: false as const, error: "The assistant is not available for this business yet." }
  if (!ctx.plan.assistant) return { ok: false as const, error: "Tozy comes with the Pro plan.", upgrade: true }
  return { ok: true as const, ctx }
}

/** One question from the conversation. History is plain text turns; only the last ones are kept. */
export async function askAssistant(history: unknown): Promise<Result<AssistantAnswer>> {
  const s = await shop()
  if (!s.ok) return s
  const { dealer } = s.ctx
  const apiKey = process.env.VISION_API_KEY
  if (!apiKey) return { ok: false, error: "The assistant is not set up yet." }
  const messages = sanitizeHistory(history)
  if (messages.length === 0) return { ok: false, error: "Ask something first." }
  if (!(await rateLimit(`assistant:${dealer.id}`, PER_SHOP_LIMIT, WINDOW_MS))) return { ok: false, error: "That's a lot of questions at once. Try again in a few minutes." }
  if (!(await meterUsage({ dealerId: dealer.id, feature: "assistant_request", product: dealer.industry })).allowed) return { ok: false, error: "The assistant has reached today's limit." }

  const now = new Date()
  try {
    const result = await answer(
      { db: scopedDb(dealer.id), dealerId: dealer.id, industry: dealer.industry, businessType: dealer.businessType ?? null, now, people: new Map(), proposals: [] },
      { apiKey, model: process.env.ASSISTANT_MODEL || getChatModel(), system: systemPrompt({ shop: dealer.displayName, industry: dealer.industry, businessType: dealer.businessType ?? null, now }), history: messages },
    )
    if (!result || !result.reply) return { ok: false, error: "I could not work that out. Try asking another way." }
    return { ok: true, ...result }
  } catch (e) {
    console.error("assistant failed", e instanceof GeminiError ? e.status : "error")
    return { ok: false, error: "The assistant is busy. Try again in a moment." }
  }
}

const actionSchema: z.ZodType<AssistantAction> = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("order_status"), orderId: z.string().uuid(), status: z.enum(ORDER_STATUSES), cashCollected: z.boolean() }),
  z.object({ kind: z.literal("payment_paid"), orderId: z.string().uuid() }),
  z.object({ kind: z.literal("availability"), itemId: z.string().uuid(), available: z.boolean() }),
  z.object({ kind: z.literal("stock_adjust"), itemId: z.string().uuid(), delta: z.number().int(), reason: z.string().max(80) }),
  z.object({ kind: z.literal("stock_start"), itemId: z.string().uuid(), quantity: z.number().int().min(0) }),
  z.object({ kind: z.literal("price"), itemId: z.string().uuid(), from: z.number().int(), to: z.number().int().min(1) }),
  z.object({
    kind: z.literal("coupon_create"), code: z.string(), type: z.enum(["percent", "flat"]), value: z.number().int(), minOrder: z.number().int(),
    maxDiscount: z.number().int().nullable(), expiresAt: z.string().nullable(),
  }),
  z.object({ kind: z.literal("coupon_active"), couponId: z.string().uuid(), active: z.boolean() }),
])

/**
 * The owner tapped Confirm on a card. Runs the same server action the screen uses, so the session, role, plan and race checks
 * all apply again. Recorded in the audit log as made through the assistant.
 */
export async function runProposal(input: unknown): Promise<Result> {
  const s = await shop()
  if (!s.ok) return { ok: false, error: s.error }
  const parsed = actionSchema.safeParse(input)
  if (!parsed.success) return { ok: false, error: "That change could not be read." }
  const a = parsed.data
  const done = await (async () => {
    switch (a.kind) {
      case "order_status": return setOrderStatus(a.orderId, a.status, a.cashCollected)
      case "payment_paid": return setPaymentStatus(a.orderId, "paid")
      case "availability": return setMenuItemAvailable(a.itemId, a.available)
      case "stock_adjust": return adjustStock(a.itemId, a.delta, a.reason)
      case "stock_start": return setStockTracking(a.itemId, a.quantity)
      case "price": return saveProductCells([{ id: a.itemId, field: "price", previous: a.from, value: a.to }])
      case "coupon_create": return createCoupon({ code: a.code, kind: a.type, value: a.value, minOrder: a.minOrder, maxDiscount: a.maxDiscount, expiresAt: a.expiresAt })
      case "coupon_active": return setCouponActive(a.couponId, a.active)
    }
  })()
  if (done.ok) {
    const entity = "orderId" in a ? "order" : "itemId" in a ? "menu_item" : "coupon"
    const entityId = "orderId" in a ? a.orderId : "itemId" in a ? a.itemId : "couponId" in a ? a.couponId : a.code
    await audit(scopedDb(s.ctx.dealer.id), { actorType: "user", actorId: s.ctx.user.id, action: `assistant.${a.kind}`, entity, entityId, diff: { via: "assistant" } }).catch(() => {})
  }
  return done
}
