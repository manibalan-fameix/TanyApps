import { dayLabel, readOrderRental } from "@/lib/restaurant/rental"
import { paidOnline } from "@/lib/experts/advance"
import Link from "next/link"
import { eq } from "drizzle-orm"
import { notFound } from "next/navigation"
import { Calendar03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { StorePage } from "@/components/restaurant/store/ui"
import { ReviewForm } from "@/components/restaurant/forms"
import { TrackLive } from "@/components/restaurant/store/track-live"
import { OrderSheet, StepLine } from "@/components/restaurant/store/order-sheet"
import { PayNow } from "@/components/restaurant/store/pay-now"
import { buttonVariants } from "@/components/ui/button"
import { deliveryPartners, orders, reviews } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { tenantUrl } from "@/lib/env"
import { googleCalendarLink } from "@/lib/experts/calendar"
import { customerEvent } from "@/lib/experts/events"
import { dateLabel, timeLabel } from "@/lib/experts/slots"
import { appointmentOf } from "@/lib/experts/store"
import { DELIVERY_READY_MESSAGE, ONLINE_MESSAGE, STATUS_MESSAGE, type OrderStatus, VISIT_MESSAGE, gstIncluded, timelineFor, workKind } from "@/lib/restaurant/orders"
import { type Fulfilment, FULFILMENT_LABEL, isBooking } from "@/lib/restaurant/settings"
import { expireUnpaidOrders } from "@/lib/restaurant/payments"
import { shipmentsOf } from "@/lib/shipping/store"
import { getPublicDealer } from "@/lib/tenant/dealer"
import { cn } from "@/lib/utils"
import { isOrderIndustry, storeTerms } from "@/lib/verticals"

export const metadata = { title: "Your order" }
export const dynamic = "force-dynamic"

const STATUS_HEADLINE: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  new: "Order placed",
  confirmed: "Order confirmed",
  preparing: "Preparing your food",
  ready: "Ready for you",
  out_for_delivery: "Heading to you",
  completed: "Delivered. Enjoy!",
  cancelled: "Order cancelled",
}

const VISIT_HEADLINE: Record<OrderStatus, string> = {
  pending_payment: "Awaiting payment",
  new: "Booking received",
  confirmed: "Booking confirmed",
  preparing: "Service in progress",
  ready: "Booking confirmed",
  out_for_delivery: "On the way to you",
  completed: "All done. Thank you!",
  cancelled: "Booking cancelled",
}

/** A booking done online (an influencer): nobody travels, and the brief is read before it is accepted. */
const ONLINE_HEADLINE: Record<OrderStatus, string> = { ...VISIT_HEADLINE, confirmed: "Booking accepted", preparing: "Work in progress", out_for_delivery: "Work in progress" }

/** A shop packs an order where a restaurant cooks it. */
const SHOP_PREPARING = { headline: "Packing your order", message: "We are packing your order." }

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`

export default async function OrderPage({ params }: { params: Promise<{ dealer: string; code: string }> }) {
  const { dealer: slug, code } = await params
  const dealer = await getPublicDealer(slug)
  if (!dealer || !isOrderIndustry(dealer.industry) || !/^[A-Za-z0-9]{6}$/.test(code)) notFound()
  if (!dealer.seoEnrolled) await expireUnpaidOrders(dealer.id)
  const db = scopedDb(dealer.id)
  const [order] = await db.orders.select(eq(orders.code, code.toUpperCase()), { limit: 1 })
  if (!order) notFound()
  const status = order.status as OrderStatus
  const fulfilment = order.fulfilment as Fulfilment
  const steps = timelineFor(fulfilment)
  const at = steps.indexOf(status)
  const rider = order.partnerId && status === "out_for_delivery" ? (await db.deliveryPartners.select(eq(deliveryPartners.id, order.partnerId), { limit: 1 }))[0] : null
  const terms = storeTerms(dealer.industry, dealer.businessType)
  const shop = dealer.industry === "retail"
  const online = fulfilment === "online"
  const visits = isBooking(fulfilment)
  const work = workKind(dealer.industry)
  const visit = visits && !online ? await appointmentOf(dealer.id, order.id) : null
  const rental = readOrderRental(order.rental)
  const bookedEvent = visit && !["pending_payment", "completed", "cancelled"].includes(status) ? customerEvent(visit, order, { name: dealer.displayName, phone: dealer.phone }, tenantUrl(dealer.slug, `/o/${order.code}`)) : null
  const headline = online ? ONLINE_HEADLINE[status] : visits ? VISIT_HEADLINE[status] :
    status === "completed" && fulfilment !== "delivery"
      ? "Order completed"
      : shop && status === "preparing"
        ? SHOP_PREPARING.headline
        : status === "ready" && fulfilment === "delivery"
          ? "Ready to go out"
          : STATUS_HEADLINE[status]
  const message = online ? ONLINE_MESSAGE[status] : visits ? VISIT_MESSAGE[status] :
    shop && status === "preparing" ? SHOP_PREPARING.message : status === "ready" && fulfilment === "delivery" ? DELIVERY_READY_MESSAGE : STATUS_MESSAGE[status]
  // A parcel the shop booked with a courier: where it is replaces the shop's own words while it travels.
  const parcel = fulfilment === "delivery" ? ((await shipmentsOf(dealer.id, order.id)).find((p) => p.stage !== "cancelled") ?? null) : null
  const carrier = parcel?.courierName || "the courier"
  const parcelWords =
    !parcel || status === "cancelled" || status === "completed"
      ? null
      : parcel.stage === "returned"
        ? { headline: "Going back to the shop", message: `${carrier} could not deliver it and is taking it back. ${dealer.displayName} will contact you.` }
        : parcel.stage === "in_transit"
          ? { headline: parcel.events[0]?.status && /out for delivery/i.test(parcel.events[0].status) ? "Out for delivery today" : "On its way", message: `Your parcel is with ${carrier}.` }
          : parcel.stage === "booked"
            ? { headline: "Packed and booked", message: `${carrier} will collect your parcel soon.` }
            : null
  const reviewed = status === "completed" ? (await db.reviews.count(eq(reviews.orderId, order.id))) > 0 : true

  const progress = (
    <>
      <div>
        <h1 role="status" className="text-2xl font-semibold tracking-tight">{parcelWords?.headline ?? headline}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{parcelWords?.message ?? message}</p>
      </div>
      {status !== "cancelled" ? <StepLine steps={steps} at={at} work={work} /> : null}
    </>
  )

  return (
    <StorePage className="flex max-w-xl flex-col gap-0 sm:gap-6">
      <p className="pb-4 text-sm text-muted-foreground sm:pb-0">{dealer.displayName} · {visits ? "Booking" : "Order"} {order.code}</p>

      {status === "pending_payment" ? <PayNow code={order.code} total={paidOnline(order)} name={order.customerName} phone={order.customerPhone} color={dealer.theme.primary} /> : null}
      {order.paymentStatus === "refunded" ? (
        <p className="rounded-xl border p-4 text-sm">
          {order.refundStatus === "failed"
            ? `We could not complete the refund of your payment of ₹${paidOnline(order).toLocaleString("en-IN")} automatically. The ${terms.business} and Tany have been told and will sort it out; you do not need to pay again.`
            : order.refundStatus === "processed"
              ? `Your payment of ₹${paidOnline(order).toLocaleString("en-IN")} has been refunded. It can take 5 to 7 working days to show in your account.`
              : `Your payment of ₹${paidOnline(order).toLocaleString("en-IN")} is being refunded. It reaches your account in 5 to 7 working days.`}
        </p>
      ) : null}

      {order.fulfilment === "delivery" && status === "out_for_delivery" && !parcel ? (
        <TrackLive code={order.code} status={status} initialRider={rider ? { name: rider.name, phone: rider.phone } : null}>
          {progress}
        </TrackLive>
      ) : (
        <OrderSheet className="-mx-4 rounded-none border-x-0 border-b px-4 shadow-none sm:mx-0 sm:rounded-3xl sm:border sm:p-5 sm:shadow-sm">{progress}</OrderSheet>
      )}

      {parcel ? <ParcelTracking parcel={parcel} /> : null}

      {visit ? (
        <section className="-mx-4 grid gap-3 border-b bg-card p-4 sm:mx-0 sm:rounded-3xl sm:border" aria-label="Date and time">
          <div className="flex items-center gap-3">
            <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} className="size-6 shrink-0 text-primary" />
            <div>
              <p className="font-semibold">{dateLabel(visit.startsAt)}</p>
              <p className="text-sm text-muted-foreground">{timeLabel(visit.startsAt)} to {timeLabel(visit.endsAt)}</p>
            </div>
          </div>
          {bookedEvent ? (
            <div className="flex flex-wrap gap-2">
              <a href={googleCalendarLink(bookedEvent)} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Add to Google Calendar</a>
              <a href={`/api/t/booking-calendar?code=${order.code}`} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Apple or Outlook</a>
            </div>
          ) : null}
        </section>
      ) : null}

      {rental ? (
        <section className="-mx-4 grid gap-1 border-b bg-card p-4 sm:mx-0 sm:rounded-3xl sm:border" aria-label="Rental dates">
          <div className="flex items-center gap-3">
            <HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} className="size-6 shrink-0 text-primary" />
            <div>
              <p className="font-semibold">Pickup {dayLabel(rental.from)} · return {dayLabel(rental.to)}</p>
              <p className="text-sm text-muted-foreground">
                {rental.depositRefundedAt ? "Returned. Your deposit has been given back." : rental.returnedAt ? `Returned. Your deposit of ${rupees(rental.deposit)} is on its way back.` : rental.deposit > 0 ? `Your deposit of ${rupees(rental.deposit)} comes back once the pieces are returned.` : "Please bring the pieces back by the return day."}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      <section className="-mx-4 border-b bg-card sm:mx-0 sm:rounded-3xl sm:border">
        <ul className="divide-y">
          {order.lines.map((l, i) => (
            <li key={i} className="flex justify-between gap-3 p-3 text-sm">
              <span>{l.qty} × {l.name}{l.portion ? ` (${l.portion})` : ""}</span>
              <span>{rupees(l.price * l.qty)}</span>
            </li>
          ))}
        </ul>
        <dl className="grid gap-1 border-t p-3 text-sm">
          {order.discount > 0 ? <div className="flex justify-between"><dt>Discount</dt><dd>−{rupees(order.discount)}</dd></div> : null}
          {order.gst > 0 ? <div className="flex justify-between"><dt>{gstIncluded(order) ? "Includes GST" : "GST"}</dt><dd>{rupees(order.gst)}</dd></div> : null}
          {order.deliveryFee > 0 ? <div className="flex justify-between"><dt>{visits ? "Visit charge" : "Delivery"}</dt><dd>{rupees(order.deliveryFee)}</dd></div> : null}
          {order.tip > 0 ? <div className="flex justify-between"><dt>Delivery partner tip</dt><dd>{rupees(order.tip)}</dd></div> : null}
          {rental && rental.deposit > 0 ? <div className="flex justify-between"><dt>Refundable deposit</dt><dd>{rupees(rental.deposit)}</dd></div> : null}
          <div className="flex justify-between font-semibold"><dt>Total{order.advance > 0 ? "" : order.paymentMethod === "online" ? (order.paymentStatus === "paid" ? " (paid online)" : order.paymentStatus === "refunded" ? " (refunded)" : " (to pay online)") : visits ? (order.paymentStatus === "paid" ? " (paid)" : online ? ", pay directly" : ", pay after the service") : `, pay on ${fulfilment === "delivery" ? "delivery" : "pickup"}`}</dt><dd>{rupees(order.total)}</dd></div>
          {order.advance > 0 ? (
            <>
              <div className="flex justify-between"><dt>Advance{order.paymentStatus === "paid" ? " (paid online)" : order.paymentStatus === "refunded" ? " (refunded)" : " (to pay online)"}</dt><dd>{rupees(order.advance)}</dd></div>
              <div className="flex justify-between"><dt>Balance{order.balancePaidAt ? " (paid)" : ", paid on the day"}</dt><dd>{rupees(order.total - order.advance)}</dd></div>
            </>
          ) : null}
        </dl>
        <p className="border-t p-3 text-xs text-muted-foreground">
          {FULFILMENT_LABEL[fulfilment]}{order.address ? ` · ${order.address}` : ""}{order.pincode ? ` · ${order.pincode}` : ""}
        </p>
      </section>

      {online && order.note ? (
        <section className="-mx-4 grid gap-1 border-b bg-card p-4 sm:mx-0 sm:rounded-3xl sm:border" aria-labelledby="brief-title">
          <h2 id="brief-title" className="font-semibold">Your brief</h2>
          <p className="text-sm break-words whitespace-pre-line text-muted-foreground">{order.note}</p>
        </section>
      ) : null}

      {status === "completed" && !reviewed ? <ReviewForm code={order.code} /> : null}

      <div className="flex gap-2 pt-5 sm:pt-0">
        <Link href="/" className={cn(buttonVariants({ variant: "outline" }))}>{visits ? "See our services" : shop ? "Back to the shop" : "Back to menu"}</Link>
        {dealer.phone ? <a href={`tel:${dealer.phone}`} className={cn(buttonVariants({ variant: "outline" }))}>Call us</a> : null}
      </div>
    </StorePage>
  )
}

const PARCEL_STAGE: Record<string, string> = { booked: "Waiting for pickup", in_transit: "On its way", delivered: "Delivered", returned: "Returning to the shop" }

/** The courier, the tracking number and every scan the courier has reported, newest first. */
function ParcelTracking({ parcel }: { parcel: { courierName: string | null; awb: string | null; stage: string; events: { at: string; status: string; location?: string }[] } }) {
  return (
    <section className="-mx-4 grid gap-3 border-b bg-card p-4 sm:mx-0 sm:rounded-3xl sm:border" aria-labelledby="parcel-title">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 id="parcel-title" className="font-semibold">{parcel.courierName || "Courier"}</h2>
          <p className="text-sm text-muted-foreground">{PARCEL_STAGE[parcel.stage] ?? "Booked"}{parcel.awb ? ` · Tracking number ${parcel.awb}` : ""}</p>
        </div>
        {parcel.awb ? (
          <a href={`https://shiprocket.co/tracking/${encodeURIComponent(parcel.awb)}`} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Track parcel</a>
        ) : null}
      </div>
      {parcel.events.length > 0 ? (
        <ol className="grid gap-2 border-l pl-4 text-sm">
          {parcel.events.slice(0, 12).map((e, i) => (
            <li key={i} className={i === 0 ? "font-medium" : "text-muted-foreground"}>
              {e.status || "Update"}
              <span className="block text-xs font-normal text-muted-foreground">{[e.location, e.at].filter(Boolean).join(" · ")}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-muted-foreground">Updates from the courier show here once it collects the parcel.</p>
      )}
    </section>
  )
}
