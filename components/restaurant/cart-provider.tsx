"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

import { toast } from "@/lib/toast"

/** `rentFrom`: a rented piece's pickup day (YYYY-MM-DD). Missing or null for anything bought. */
export type CartLine = { itemId: string; name: string; portion: string | null; price: number; qty: number; rentFrom?: string | null }

type Cart = {
  lines: CartLine[]
  count: number
  subtotal: number
  add: (line: Omit<CartLine, "qty">, qty?: number) => void
  setQty: (itemId: string, portion: string | null, qty: number, rentFrom?: string | null) => void
  /** The bag holds rented pieces (the Rent tab's order) rather than things to buy. */
  renting: boolean
  clear: () => void
}

const CartContext = createContext<Cart | null>(null)
const MAX_QTY = 20

type Key = { itemId: string; portion: string | null; rentFrom?: string | null }
const same = (a: Key, b: Key) => a.itemId === b.itemId && a.portion === b.portion && (a.rentFrom ?? null) === (b.rentFrom ?? null)

/** The guest's cart, kept in this browser only (one per restaurant). The server re-prices everything at checkout. */
export function CartProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const key = `tany-cart:${slug}`
  const [lines, setLines] = useState<CartLine[]>([])
  const [loaded, setLoaded] = useState(false)

  // Read after mount (not in the initial state) so the server and first client render match.
  useEffect(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(key) ?? "[]")
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(raw)) setLines(raw.filter((l) => l && typeof l.itemId === "string" && l.qty > 0))
    } catch {
      // Storage blocked or corrupt: start with an empty cart.
    }
    setLoaded(true)
  }, [key])

  useEffect(() => {
    if (!loaded) return
    try {
      localStorage.setItem(key, JSON.stringify(lines))
    } catch {
      // Private mode: the cart still works for this visit.
    }
  }, [key, lines, loaded])

  const add = useCallback((line: Omit<CartLine, "qty">, qty = 1) => {
    setLines((all) => {
      // Renting and buying are separate orders, like the shop's Buy and Rent tabs.
      if (all.length > 0 && Boolean(all[0].rentFrom) !== Boolean(line.rentFrom)) {
        queueMicrotask(() => toast.warning(line.rentFrom ? "Your bag has things to buy. Place that order first, or empty the bag to rent." : "Your bag has pieces to rent. Place that order first, or empty the bag to buy."))
        return all
      }
      const i = all.findIndex((l) => same(l, line))
      if (i === -1) return [...all, { ...line, qty: Math.min(MAX_QTY, qty) }]
      return all.map((l, j) => (j === i ? { ...l, qty: Math.min(MAX_QTY, l.qty + qty) } : l))
    })
  }, [])
  const setQty = useCallback((itemId: string, portion: string | null, qty: number, rentFrom: string | null = null) => {
    setLines((all) =>
      qty <= 0
        ? all.filter((l) => !same(l, { itemId, portion, rentFrom }))
        : all.map((l) => (same(l, { itemId, portion, rentFrom }) ? { ...l, qty: Math.min(MAX_QTY, qty) } : l)),
    )
  }, [])
  const clear = useCallback(() => setLines([]), [])

  const value = useMemo<Cart>(
    () => ({
      lines,
      count: lines.reduce((n, l) => n + l.qty, 0),
      subtotal: lines.reduce((n, l) => n + l.qty * l.price, 0),
      add,
      setQty,
      clear,
      renting: lines.some((l) => Boolean(l.rentFrom)),
    }),
    [lines, add, setQty, clear],
  )
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): Cart {
  const ctx = useContext(CartContext)
  if (!ctx) throw new Error("useCart must be used inside CartProvider")
  return ctx
}
