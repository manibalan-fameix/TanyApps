import Link from "next/link"
import { Cancel01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { eq } from "drizzle-orm"
import { notFound } from "next/navigation"
import { z } from "zod"

import { ActionButton } from "@/components/restaurant/action-button"
import { AssignPartner } from "@/components/restaurant/assign-partner"
import { SendWithRapido } from "@/components/restaurant/send-with-rapido"
import { BookCourierButton } from "@/components/restaurant/book-courier"
import { ShipmentBox } from "@/components/restaurant/ship-with-shiprocket"
import { getShippingAccount, shipmentsOf } from "@/lib/shipping/store"
import { BillDetails, BillRow, BillTotal } from "@/components/restaurant/bill-details"
import { PopupFooter } from "@/components/restaurant/popup"
import { StepLine, stepIcon } from "@/components/restaurant/store/order-sheet"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { OrderWhatsAppUpdates } from "@/components/whatsapp/order-updates"
import { Reschedule } from "@/components/experts/reschedule"
import { dateLabel, istClock, istDate, timeLabel, visitLabel } from "@/lib/experts/slots"
import { appointmentOf } from "@/lib/experts/store"
import { deliveryPartners, orders } from "@/lib/db/schema"
import { scopedDb } from "@/lib/db/scoped"
import { markBalanceReceived, markRentalStep, setOrderStatus, setPaymentStatus } from "@/lib/restaurant/admin-actions"
import { balanceDue } from "@/lib/experts/advance"
import { dayLabel, readOrderRental } from "@/lib/restaurant/rental"
import { heldReasons } from "@/lib/restaurant/auto-confirm"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { mapsUrl } from "@/lib/restaurant/location"
import { type OrderStatus, gstIncluded, nextStatuses, statusLabel, timelineFor, workKind } from "@/lib/restaurant/orders"
import { FULFILMENT_LABEL, type Fulfilment, atCustomerPlace, isBooking } from "@/lib/restaurant/settings"

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`
import { OrderReturnsBox } from "@/components/returns/order-returns-box"
import { returnsConfigured } from "@/lib/returns/rules"
import { kindOfOrder } from "@/lib/whatsapp/updates"

/** One of the signed-in business's orders, or a 404. */
export async function loadOrder(params: Promise<{ id: string }>) {
  const { dealer } = await requireRestaurant()
  const { id } = await params
  if (!z.string().uuid().safeParse(id).success) notFound()
  const [order] = await scopedDb(dealer.id).orders.select(eq(orders.id, id), { limit: 1 })
  if (!order) notFound()
  return { dealer, order }
}

/** When it was placed and how it is fulfilled, shown under the order's title. */
export const orderSubtitle = (o: { createdAt: Date; fulfilment: string }) =>
  `${o.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })} · ${FULFILMENT_LABEL[o.fulfilment as Fulfilment]}`

/**
 * Everything staff see and do on one order. The popup over the orders table and the full order page both render this.
 * Progress uses the same icons as the guest's tracking page.
 */
export async function OrderDetail({ dealer, order: o }: Awaited<ReturnType<typeof loadOrder>>) {
  const db = scopedDb(dealer.id)
  const partners = o.fulfilment === "delivery" ? await db.deliveryPartners.select(eq(deliveryPartners.isActive, true)) : []
  const rider = o.partnerId ? (await db.deliveryPartners.select(eq(deliveryPartners.id, o.partnerId), { limit: 1 }))[0] : null
  const status = o.status as OrderStatus
  const fulfilment = o.fulfilment as Fulfilment
  const closed = status === "completed" || status === "cancelled"
  const work = workKind(dealer.industry)
  const online = fulfilment === "online"
  const visits = isBooking(fulfilment)
  // An influencer reads the brief and says yes or no, so the first step is worded that way.
  const deciding = online && status === "new"
  const visit = visits && !online ? await appointmentOf(dealer.id, o.id) : null
  const noun = visits ? "booking" : "order"
  const Noun = visits ? "Booking" : "Order"
  const next = nextStatuses(status, fulfilment)
  const cashDue = o.paymentMethod === "cod" && o.paymentStatus !== "paid"
  // An advance booking: the rest is collected on the day.
  const balance = balanceDue(o)
  const rental = readOrderRental(o.rental)
  const held = await heldReasons(dealer.id, o)
  // A courier box shows once the shop has connected Shiprocket (Settings → Shipping), or when an order was already shipped.
  const [courier, parcels] = fulfilment === "delivery" ? await Promise.all([getShippingAccount(dealer.id), shipmentsOf(dealer.id, o.id)]) : [null, []]
  const parcel = parcels.find((p) => p.stage !== "cancelled") ?? null
  const waText = encodeURIComponent(`Hi ${o.customerName}, this is ${dealer.displayName} about your ${noun} ${o.code}${visit ? ` on ${visitLabel(visit.startsAt, visit.endsAt)}` : ""}.`)
  return (
    <div className="grid gap-4">
      {status !== "cancelled" ? <StepLine steps={timelineFor(fulfilment)} at={timelineFor(fulfilment).indexOf(status)} work={work} /> : null}
      {status === "completed" && returnsConfigured(dealer.profile) ? <OrderReturnsBox dealerId={dealer.id} orderId={o.id} total={o.total} /> : null}
      {held.length > 0 ? (
        <Alert variant="destructive">
          <AlertTitle>{visits ? "Not confirmed automatically: check the address" : "Not confirmed automatically: check inventory"}</AlertTitle>
          <AlertDescription>
            {held.map((reason) => (
              <p key={reason}>{reason}</p>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}
      {visit ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
          <div>
            <p className="font-semibold">{dateLabel(visit.startsAt)}</p>
            <p className="text-muted-foreground">{timeLabel(visit.startsAt)} to {timeLabel(visit.endsAt)}</p>
          </div>
          {status === "new" || status === "confirmed" ? <Reschedule key={visit.sequence} orderId={o.id} date={istDate(visit.startsAt.getTime())} time={istClock(visit.startsAt.getTime())} /> : null}
        </div>
      ) : null}
      {rental ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
          <div>
            <p className="font-semibold">Rental: pickup {dayLabel(rental.from)} · return {dayLabel(rental.to)}</p>
            <p className="text-muted-foreground">
              {rental.depositRefundedAt ? "Returned, deposit given back" : rental.returnedAt ? `Returned. Give back the deposit of ${rupees(rental.deposit)}.` : status === "completed" ? "With the customer" : "Not collected yet"}
            </p>
          </div>
          {status === "completed" && !rental.returnedAt ? (
            <ActionButton action={markRentalStep.bind(null, o.id, "returned")} size="sm" success="Marked returned"><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Mark returned</ActionButton>
          ) : status === "completed" && !rental.depositRefundedAt && rental.deposit > 0 ? (
            <ActionButton action={markRentalStep.bind(null, o.id, "deposit")} size="sm" confirm={`Mark the deposit of ${rupees(rental.deposit)} as given back?`} confirmLabel="Deposit given back" success="Deposit marked as given back"><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Deposit given back</ActionButton>
          ) : null}
        </div>
      ) : null}
      {o.fulfilment === "delivery" ? (
        <div className="grid gap-2 rounded-lg border p-3 text-sm">
          <p className="font-medium">Delivery partner</p>
          {partners.length === 0 && !rider ? (
            <p className="text-muted-foreground">No active delivery partners. You can send this order out with your own staff, or add a partner under Delivery Partners for a rider link and live tracking.</p>
          ) : (
            <AssignPartner orderId={o.id} current={o.partnerId} disabled={closed} partners={[...partners, ...(rider && !partners.some((p) => p.id === rider.id) ? [rider] : [])].map((p) => ({ id: p.id, label: `${p.name} (${p.code})` }))} />
          )}
          {rider ? <p className="text-muted-foreground">{rider.name} · <a className="underline" href={`tel:${rider.phone}`}>{rider.phone}</a>{rider.vehicleNumber ? ` · ${rider.vehicleNumber}` : ""}</p> : null}
          {parcel ? (
            <div className="grid gap-2 border-t pt-2">
              <p className="font-medium">Courier</p>
              <ShipmentBox orderId={o.id} shipment={{ awb: parcel.awb, courierName: parcel.courierName, status: parcel.status, stage: parcel.stage, events: parcel.events }} />
            </div>
          ) : courier && !closed && status !== "out_for_delivery" ? (
            <div className="grid gap-2 border-t pt-2">
              {courier.status === "failed" ? (
                <p className="text-destructive">Shiprocket stopped accepting your API user. Enter it again in <Link className="underline" href="/settings/shipping">Settings → Shipping</Link>.</p>
              ) : (
                <BookCourierButton orderId={o.id} />
              )}
            </div>
          ) : null}
          {!closed && !parcel ? <SendWithRapido pin={o.latitude !== null && o.longitude !== null ? { lat: o.latitude, lng: o.longitude } : null} phone={o.customerPhone} address={[o.address, o.pincode].filter(Boolean).join(", ")} /> : null}
        </div>
      ) : null}
      <div className="text-sm">
        <p className="font-medium">{o.customerName}</p>
        <p><a className="underline" href={`tel:${o.customerPhone}`}>{o.customerPhone}</a> · <a className="underline" target="_blank" rel="noreferrer" href={`https://wa.me/${o.customerPhone.replace(/\D/g, "")}?text=${waText}`}>WhatsApp</a></p>
        {o.address ? <p className="text-muted-foreground">{o.address}{o.pincode ? ` · ${o.pincode}` : ""}{o.zoneName ? ` (${o.zoneName})` : ""}</p> : null}
        {o.latitude !== null && o.longitude !== null ? (
          <p>
            <a className="underline" target="_blank" rel="noreferrer" href={mapsUrl(o.latitude, o.longitude)}>{visits ? "Directions to the customer" : "Open the guest's delivery pin in Maps"}</a>
          </p>
        ) : null}
        {o.note ? <p className="mt-1 rounded-md bg-muted p-2 break-words whitespace-pre-line">{online ? <span className="block font-medium">Brief</span> : "Note: "}{o.note}</p> : null}
      </div>
      <OrderWhatsAppUpdates dealerId={dealer.id} orderId={o.id} kind={kindOfOrder(o.fulfilment)} />
      <ul className="divide-y rounded-lg border text-sm">
        {o.lines.map((l, i) => (
          <li key={i} className="flex justify-between gap-3 p-3"><span>{l.qty} × {l.name}{l.portion ? ` (${l.portion})` : ""}</span><span>{rupees(l.price * l.qty)}</span></li>
        ))}
      </ul>
      <BillDetails id={`bill-${o.id}`} className="rounded-lg border p-3">
        <BillRow label={visits ? "Services total" : "Item total"} value={rupees(o.subtotal)} />
        {o.discount > 0 ? <BillRow label={`Coupon ${o.couponCode ?? ""}`} value={`−${rupees(o.discount)}`} tone="success" /> : null}
        {o.gst > 0 ? <BillRow label={gstIncluded(o) ? "Includes GST" : "GST"} value={rupees(o.gst)} /> : null}
        {fulfilment === "delivery" ? <BillRow label="Delivery partner tip" value={rupees(o.tip)} /> : null}
        {atCustomerPlace(fulfilment) ? <BillRow label={visits ? "Visit charge" : "Delivery fee"} value={o.deliveryFee === 0 ? <span className="font-semibold text-success">FREE</span> : rupees(o.deliveryFee)} /> : null}
        {rental && rental.deposit > 0 ? <BillRow label="Refundable deposit" value={rupees(rental.deposit)} /> : null}
        <BillTotal label={o.advance > 0 ? "Total" : o.paymentStatus === "paid" ? "Paid" : o.paymentStatus === "refunded" ? "Refunded" : "To pay"}>{rupees(o.total)}</BillTotal>
        {o.advance > 0 ? (
          <>
            <BillRow label={o.paymentStatus === "paid" ? "Advance paid online" : o.paymentStatus === "refunded" ? "Advance refunded" : "Advance, not paid yet"} value={rupees(o.advance)} />
            <BillRow label={o.balancePaidAt ? "Balance received" : "Balance due on the day"} value={rupees(o.total - o.advance)} />
          </>
        ) : null}
      </BillDetails>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm">
        <span>
          Payment: <Badge variant={o.paymentStatus === "paid" ? "live" : "secondary"} className="ml-1 capitalize">{o.paymentStatus}</Badge>{" "}
          <span className="text-muted-foreground">{o.paymentMethod === "online" ? `Online (Razorpay)${o.razorpayPaymentId ? ` · ${o.razorpayPaymentId}` : ""}` : online ? "Pays you directly" : visits ? "After the service" : "Cash"}</span>
          {o.paymentStatus === "refunded" && o.refundedAt ? <span className="text-muted-foreground"> · refunded {o.refundedAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span> : null}
        </span>
        {balance > 0 && status === "completed" ? (
          <ActionButton action={markBalanceReceived.bind(null, o.id)} success="Balance marked received"><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Balance received</ActionButton>
        ) : null}
        {o.paymentMethod === "cod" && o.status !== "cancelled" ? (
          <ActionButton action={setPaymentStatus.bind(null, o.id, o.paymentStatus === "paid" ? "pending" : "paid")} success={o.paymentStatus === "paid" ? "Marked unpaid" : "Marked paid"}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
            {o.paymentStatus === "paid" ? "Mark unpaid" : "Mark paid"}
          </ActionButton>
        ) : null}
      </div>
      {o.paymentMethod === "online" && o.paymentStatus === "paid" && o.status !== "completed" && o.status !== "cancelled" ? (
        <p className="text-xs text-muted-foreground">{deciding ? "Declining" : "Cancelling"} this {noun} refunds the {visits ? "customer" : "guest"} {o.advance > 0 ? `the advance of ${rupees(o.advance)}` : "in full"} and takes the amount back from your payouts.</p>
      ) : null}
      {next.length > 0 ? (
        <PopupFooter>
          <div className="flex flex-wrap items-center justify-center gap-3 max-md:grid max-md:w-full max-md:grid-cols-1 max-md:gap-2">
            {next.flatMap((s) => {
              if (s === "completed" && balance > 0) {
                return [
                  <ActionButton key="completed-balance" action={setOrderStatus.bind(null, o.id, s, true)} variant="default" size="lg" className="min-w-44" success={`${Noun} completed, balance received`}>
                    <HugeiconsIcon icon={stepIcon(s, work)} data-icon="inline-start" />
                    Complete, {rupees(balance)} received
                  </ActionButton>,
                  <ActionButton key="completed-owing" action={setOrderStatus.bind(null, o.id, s, false)} size="lg" className="min-w-44" success={`${Noun} completed, balance still due`}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
                    Complete, balance not paid yet
                  </ActionButton>,
                ]
              }
              if (s === "completed" && cashDue) {
                // A cash order: completing it usually means the money was collected, so that is the main button.
                return [
                  <ActionButton key="completed-paid" action={setOrderStatus.bind(null, o.id, s, true)} variant="default" size="lg" className="min-w-44" success={`${Noun} completed and marked paid`}>
                    <HugeiconsIcon icon={stepIcon(s, work)} data-icon="inline-start" />
                    {online ? "Complete, payment received" : "Complete, cash received"}
                  </ActionButton>,
                  <ActionButton key="completed-unpaid" action={setOrderStatus.bind(null, o.id, s, false)} size="lg" className="min-w-44" success={`${Noun} completed, still unpaid`}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
                    Complete, not paid yet
                  </ActionButton>,
                ]
              }
              // A booked parcel goes out with its courier; without one, the shop says its own staff take it.
              const selfDelivery = fulfilment === "delivery" && s === "out_for_delivery" && !o.partnerId && !parcel
              const canBookCourier = selfDelivery && courier !== null && courier.status !== "failed"
              // A shop with Shiprocket gets the courier page, with Own staff as its second tab, instead of a yes/no question.
              if (canBookCourier) {
                return [
                  <BookCourierButton key={s} orderId={o.id} onOwnStaff={setOrderStatus.bind(null, o.id, s, false)} variant="default" size="lg" className="min-w-44">
                    <HugeiconsIcon icon={stepIcon(s, work)} data-icon="inline-start" />
                    Mark {statusLabel(s, work).toLowerCase()}
                  </BookCourierButton>,
                ]
              }
              return [
                <ActionButton
                  key={s}
                  action={setOrderStatus.bind(null, o.id, s, false)}
                  variant={s === "cancelled" ? "destructive" : "default"}
                  size="lg"
                  className="min-w-44"
                  confirm={s === "cancelled" ? `${deciding ? "Decline" : "Cancel"} this ${noun}?` : selfDelivery ? "No delivery partner is assigned. Send this order out with your own staff?" : undefined}
                  confirmLabel={s === "cancelled" ? (deciding ? "Decline booking" : `Cancel ${noun}`) : "Send out"}
                  success={deciding ? (s === "cancelled" ? "Booking declined" : "Booking accepted") : `${Noun} marked ${statusLabel(s, work).toLowerCase()}`}
                >
                  <HugeiconsIcon icon={s === "cancelled" ? Cancel01Icon : stepIcon(s, work)} data-icon="inline-start" />
                  {deciding ? (s === "cancelled" ? "Decline booking" : "Accept booking") : s === "cancelled" ? `Cancel ${noun}` : `Mark ${statusLabel(s, work).toLowerCase()}`}
                </ActionButton>,
              ]
            })}
          </div>
        </PopupFooter>
      ) : null}
    </div>
  )
}
