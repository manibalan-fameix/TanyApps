"use client"

import { Emphasis } from "@/components/i18n/emphasis"
import { useT } from "@/components/i18n/i18n-provider"
import { DeliveryScene } from "@/components/restaurant/store/delivery-scene"
import { Progress } from "@/components/ui/progress"
import { formatRupees } from "@/lib/restaurant/menu"

/** How far the order is from free delivery: a delivery scooter riding along, the amount still to add, and a thin bar that fills with each item. */
export function DeliveryProgress({ subtotal, freeAbove }: { subtotal: number; /** Null when the shop always delivers free. */ freeAbove: number | null }) {
  const t = useT()
  const left = freeAbove === null ? 0 : Math.max(freeAbove - subtotal, 0)
  const text = left > 0 ? t("Add {amount} to unlock free delivery") : freeAbove === null ? t("Free delivery on this order") : t("Free delivery unlocked")
  return (
    <div role="note" className="flex items-center justify-between gap-3 pl-1 text-sm md:text-base">
      <div className="grid min-w-0 flex-1 gap-2">
        <p className="leading-snug">{left > 0 ? <Emphasis text={text} name="amount" value={formatRupees(left)} rest="text-muted-foreground" strong="font-bold text-brand" /> : <span className="font-bold text-success">{text}</span>}</p>
        {freeAbove !== null ? (
          <Progress value={left === 0 ? 100 : (subtotal / freeAbove) * 100} aria-label={text.replace("{amount}", formatRupees(left))} className="[&_[data-slot=progress-indicator]]:bg-brand [&_[data-slot=progress-track]]:h-1.5" />
        ) : null}
      </div>
      <DeliveryScene className="w-24 shrink-0" />
    </div>
  )
}
