import { notFound } from "next/navigation"

import { TableBookingForm } from "@/components/restaurant/forms"
import { StoreEmpty, StorePage } from "@/components/restaurant/store/ui"
import { TableBooking } from "@/components/tables/table-booking"
import { currentCustomer } from "@/lib/core/login/customer"
import { tryDecrypt } from "@/lib/crypto"
import { summariseHours } from "@/lib/hours"
import { loadBoard, upcomingFor } from "@/lib/tables/store"
import { getPublicDealer } from "@/lib/tenant/dealer"

export const metadata = { title: "Book a table" }
export const dynamic = "force-dynamic"

export default async function BookTablePage({ params }: { params: Promise<{ dealer: string }> }) {
  const dealer = await getPublicDealer((await params).dealer)
  if (!dealer || dealer.suspended || dealer.industry !== "restaurants") notFound()
  const [board, customer] = await Promise.all([loadBoard(dealer), currentCustomer(dealer.id)])
  const title = `Book a table at ${dealer.displayName}`

  if (!board.rules.enabled)
    return (
      <StorePage>
        <StoreEmpty title="Table booking is closed right now" body={dealer.phone ? `Please call us on ${dealer.phone}.` : "Please call us to book."} action={{ href: "/menu", label: "See the menu" }} />
      </StorePage>
    )

  // Without a seating plan, or hours to offer times from, a guest can still ask, and the restaurant calls back.
  if (board.tables.length === 0 || !summariseHours(board.hours))
    return (
      <StorePage className="flex max-w-xl flex-col gap-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">Tell us when you are coming and we will call to confirm.{dealer.phone ? ` · ${dealer.phone}` : ""}</p>
        </div>
        <TableBookingForm />
      </StorePage>
    )

  const e164 = customer?.phoneEnc ? (tryDecrypt(customer.phoneEnc, dealer.id) ?? "") : ""
  const mine = e164 ? await upcomingFor(dealer.id, e164) : []
  return (
    <StorePage className="flex max-w-4xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight max-md:sr-only">{title}</h1>
      <TableBooking
        restaurant={dealer.displayName}
        initial={board}
        me={customer ? { name: customer.name ?? "", phone: e164.replace(/\D/g, "").slice(-10) } : null}
        mine={mine.flatMap((b) => (b.code && b.startsAt ? [{ code: b.code, start: b.startsAt.getTime() }] : []))}
      />
    </StorePage>
  )
}
