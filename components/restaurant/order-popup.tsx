"use client"

import { useRouter } from "next/navigation"

import { Popup } from "@/components/restaurant/popup"

/** The popup an order opens in over the orders table (/orders?order=<id>). Closing it returns to the plain table. */
export function OrderPopup({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  const router = useRouter()
  return (
    <Popup open onOpenChange={(open) => !open && router.replace("/orders", { scroll: false })} title={title} description={description}>
      {children}
    </Popup>
  )
}
