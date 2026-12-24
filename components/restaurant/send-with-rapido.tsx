"use client"

import { usePhone } from "@/components/app/phone"
import { Button } from "@/components/ui/button"
import { rapidoParcelUrl } from "@/lib/core/geo/links"
import { toast } from "@/lib/toast"
import { SentIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

/**
 * Books the delivery on Rapido Parcel from staff's own phone. Copies the customer's phone (Rapido cannot take it from a link), then opens
 * Rapido with the drop at the customer's pin. On a computer it only says to use a phone, because Rapido runs on phones.
 */
export function SendWithRapido({ pin, phone, address }: { pin: { lat: number; lng: number } | null; phone: string; address: string }) {
  const onPhone = usePhone()
  if (!onPhone) return <p className="text-muted-foreground">To send this with Rapido Parcel, open this order on a phone that has Rapido.</p>
  const digits = phone.replace(/\D/g, "").slice(-10)
  // Copied in the tap itself, before the browser leaves for Rapido: Safari allows clipboard writes only during a tap.
  const copy = () => {
    const text = pin ? digits : address
    void navigator.clipboard?.writeText(text).catch(() => toast.error("Could not copy. Type the number in Rapido."))
  }
  return (
    <div className="grid gap-1">
      <Button variant="outline" size="sm" className="w-fit" nativeButton={false} render={<a href={rapidoParcelUrl(pin)} onClick={copy} />}><HugeiconsIcon icon={SentIcon} strokeWidth={2} data-icon="inline-start" />
        Send with Rapido
      </Button>
      <p className="text-xs text-muted-foreground">
        {pin
          ? "Copies the customer's phone and opens Rapido Parcel with the drop at their pin. In Rapido, tap the drop, paste in Phone Number, then Confirm drop details. Check the pickup is your shop."
          : "This order has no map pin, so this copies the address for you to paste as the drop in Rapido."}
      </p>
    </div>
  )
}
