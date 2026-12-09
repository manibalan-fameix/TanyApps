"use client"
import { useEffect, useState } from "react"
import type { StoreDish } from "@/lib/restaurant/storefront"

/** Request only this browser's selected products, in bounded batches. */
export function useSelectedProducts(initial: StoreDish[], ids: string[]) {
  const selection = JSON.stringify([...new Set(ids)].sort())
  const [result,setResult] = useState<{selection:string;items:StoreDish[]}|null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const selected = JSON.parse(selection) as string[]
    async function load() {
      const items: StoreDish[] = []
      for (let offset=0; offset<selected.length; offset+=64) {
        const query = new URLSearchParams(selected.slice(offset,offset+64).map(id=>["id",id]))
        const response = await fetch("/api/t/catalogue?"+query,{signal:controller.signal,cache:"no-store"})
        if (!response.ok) throw new Error("Products could not be refreshed")
        items.push(...await response.json() as StoreDish[])
      }
      if (!controller.signal.aborted) setResult({selection,items})
    }
    void load().catch(() => {
      // A failed refresh retains the existing presentation. Checkout revalidates price and stock.
    })
    return () => controller.abort()
  },[selection])
  if (result?.selection !== selection) return initial
  const selected = new Set(ids)
  return [...initial.filter(item=>!selected.has(item.id)),...result.items]
}
