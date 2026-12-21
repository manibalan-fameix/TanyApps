"use client"

import { useRouter } from "next/navigation"

import { SidePanel } from "@/components/admin/side-panel"

/** The panel an order opens in beside the orders list (/orders?order=<id>). Closing it returns to the plain list. */
export function OrderPopup({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  const router = useRouter()
  return (
    <SidePanel open wide onOpenChange={(open) => !open && router.replace("/orders", { scroll: false })} title={title} description={description}>
      <div className="p-6">{children}</div>
    </SidePanel>
  )
}
