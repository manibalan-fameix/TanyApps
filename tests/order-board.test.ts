import { describe, expect, it } from "vitest"

import { type BoardOrder, agoLabel, boardColumns, canMove, columnOrders, moveQuestion, nextStep, orderPhotos } from "../lib/restaurant/order-board"
import { readOrdersView } from "../lib/restaurant/orders-view"

const o = (over: Partial<BoardOrder> = {}): BoardOrder => ({ id: "1", status: "new", fulfilmentKey: "delivery", riderAssigned: false, cashDue: false, createdAt: "2026-12-18T10:00:00.000Z", updatedAt: "2026-12-18T10:00:00.000Z", ...over })

describe("board columns", () => {
  it("follows the business's steps", () => {
    expect(boardColumns([o()], false)).toEqual(["new", "confirmed", "preparing", "ready", "out_for_delivery", "completed", "cancelled"])
    expect(boardColumns([o({ fulfilmentKey: "pickup" })], false)).toEqual(["new", "confirmed", "preparing", "ready", "completed", "cancelled"])
    expect(boardColumns([o({ fulfilmentKey: "visit" })], "visit")).toEqual(["new", "confirmed", "out_for_delivery", "preparing", "completed", "cancelled"])
    expect(boardColumns([o({ fulfilmentKey: "online" })], "visit")).toEqual(["new", "confirmed", "preparing", "completed", "cancelled"])
  })
  it("never hides an order: unpaid ones and off-timeline statuses get a column", () => {
    expect(boardColumns([o({ status: "pending_payment" })], false)[0]).toBe("pending_payment")
    expect(boardColumns([o({ status: "ready", fulfilmentKey: "visit" })], "visit")).toContain("ready")
  })
})

describe("cards in a column", () => {
  it("puts the longest waiting first, visits by their time, and finished ones latest first", () => {
    const a = o({ id: "a", createdAt: "2026-12-18T09:00:00.000Z", updatedAt: "2026-12-18T09:30:00.000Z" })
    const b = o({ id: "b", createdAt: "2026-12-18T08:00:00.000Z", updatedAt: "2026-12-18T09:10:00.000Z" })
    const ids = (rows: BoardOrder[], s: "new" | "completed") => columnOrders(rows, s).map((r) => r.id)
    expect(ids([a, b], "new")).toEqual(["b", "a"])
    expect(ids([{ ...a, startsAt: "2026-12-19T05:00:00.000Z" }, { ...b, startsAt: "2026-12-20T05:00:00.000Z" }], "new")).toEqual(["a", "b"])
    expect(ids([b, a].map((r) => ({ ...r, status: "completed" })), "completed")).toEqual(["a", "b"])
  })
})

describe("moving a card", () => {
  it("allows the next step or cancelling, and nothing once finished", () => {
    expect(canMove(o(), "confirmed")).toBe(true)
    expect(canMove(o(), "cancelled")).toBe(true)
    expect(canMove(o(), "ready")).toBe(false)
    expect(canMove(o({ status: "preparing" }), "confirmed")).toBe(false)
    expect(canMove(o({ status: "completed" }), "cancelled")).toBe(false)
    expect(nextStep(o({ status: "ready", fulfilmentKey: "pickup" }))).toBe("completed")
    expect(nextStep(o({ status: "pending_payment" }))).toBeNull()
  })
  it("asks before cancelling, finishing with cash due, or sending out without a rider", () => {
    expect(moveQuestion(o(), "confirmed")).toBeNull()
    expect(moveQuestion(o(), "cancelled")).toBe("cancel")
    expect(moveQuestion(o({ cashDue: true }), "completed")).toBe("cash")
    expect(moveQuestion(o(), "completed")).toBeNull()
    expect(moveQuestion(o(), "out_for_delivery")).toBe("own_staff")
    expect(moveQuestion(o({ riderAssigned: true }), "out_for_delivery")).toBeNull()
    expect(moveQuestion(o({ fulfilmentKey: "visit" }), "out_for_delivery")).toBeNull()
  })
})

describe("card details", () => {
  it("shows up to three different photos and counts the items left out", () => {
    const line = (itemId: string) => ({ itemId, name: itemId })
    const photoOf = new Map(["a", "b", "c", "d"].map((i) => [i, `/${i}.jpg`]))
    expect(orderPhotos([line("a"), line("a"), line("x")], photoOf)).toEqual({ photos: [{ url: "/a.jpg", name: "a" }], morePhotos: 1 })
    expect(orderPhotos(["a", "b", "c", "d"].map(line), photoOf)).toMatchObject({ photos: { length: 3 }, morePhotos: 1 })
    expect(orderPhotos([line("x")], photoOf)).toEqual({ photos: [], morePhotos: 0 })
  })
  it("says how long ago", () => {
    const at = Date.parse("2026-12-18T10:00:00.000Z")
    const ago = (min: number) => agoLabel("2026-12-18T10:00:00.000Z", at + min * 60_000)
    expect([ago(-1), ago(5), ago(125), ago(1500), ago(3000)]).toEqual(["Just now", "5 min ago", "2 hr ago", "1 day ago", "2 days ago"])
  })
  it("opens as a table unless Kanban was picked", () => {
    expect([readOrdersView(undefined), readOrdersView("x"), readOrdersView("kanban")]).toEqual(["table", "table", "kanban"])
  })
})

describe("how a delivery goes out", () => {
  const order = (courier?: "none" | "can_book" | "booked"): BoardOrder => ({ id: "1", status: "ready", fulfilmentKey: "delivery", riderAssigned: false, cashDue: false, createdAt: "", updatedAt: "", courier })
  it("asks courier or own staff when the shop can book a courier", () => expect(moveQuestion(order("can_book"), "out_for_delivery")).toBe("ship"))
  it("asks nothing when a courier is booked", () => expect(moveQuestion(order("booked"), "out_for_delivery")).toBeNull())
  it("asks about own staff when there is no courier", () => {
    expect(moveQuestion(order("none"), "out_for_delivery")).toBe("own_staff")
    expect(moveQuestion(order(), "out_for_delivery")).toBe("own_staff")
  })
  it("asks nothing when a delivery partner is assigned", () => expect(moveQuestion({ ...order("can_book"), riderAssigned: true }, "out_for_delivery")).toBeNull())
})
