"use client"

import { useT } from "@/components/i18n/i18n-provider"
import { addDays, dayLabel, readRental } from "@/lib/restaurant/rental"

/** Under a rented piece in the bag and at checkout: the day it is picked up and the day it comes back. */
export function RentalNote({ from, rental, className = "text-sm text-muted-foreground md:text-base" }: { from: string | null | undefined; rental: unknown; className?: string }) {
  const t = useT()
  const terms = readRental(rental)
  if (!from || !terms) return null
  return <p className={className}>{t("Pickup {from} · return {to}", { from: dayLabel(from), to: dayLabel(addDays(from, terms.days - 1)) })}</p>
}
