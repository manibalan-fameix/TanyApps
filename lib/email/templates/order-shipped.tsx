import { ITEMS, ORDER, SHOP, SHOP_ADDRESS } from "../preview-data"
import { Block, Button, Divider, type EmailBrand, EmailShell, Eyebrow, Facts, Items, type LineItem, Para, Title, Tracker } from "../ui"
import { ORDER_STEPS } from "./order-confirmed"

export type OrderShippedProps = {
  brand: EmailBrand
  customerName?: string | null
  order: { code: string; url: string }
  carrier: string
  trackingNumber?: string | null
  trackingUrl: string
  eta: string
  items: LineItem[]
  shopAddress: string
  contactUrl: string
}

export const subject = (p: OrderShippedProps) => `Your order #${p.order.code} is on its way`

/** A shop → its customer, when the parcel leaves (courier booked, or the shop's rider picked it up). */
export default function OrderShipped(p: OrderShippedProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`With ${p.carrier}. Expected ${p.eta}.`}
      footer={{
        reason: `You’re getting this because you ordered from ${p.brand.name}. Reply to this email to reach the shop.`,
        address: p.shopAddress,
        links: [{ label: "Contact shop", href: p.contactUrl }],
      }}
    >
      <Block>
        <Eyebrow brand={p.brand}>On its way</Eyebrow>
        <Title>{p.customerName ? `${p.customerName}, your order is on its way` : "Your order is on its way"}</Title>
        <Para style={{ margin: "0 0 24px" }}>
          Expected <strong>{p.eta}</strong>. You can follow it live with the button below.
        </Para>
        <Tracker brand={p.brand} steps={ORDER_STEPS} current={2} />
      </Block>
      <Divider />
      <Block>
        <Facts
          items={[
            { label: "Order", value: `#${p.order.code}` },
            { label: "Expected", value: p.eta },
            { label: "With", value: p.carrier },
            ...(p.trackingNumber ? [{ label: "Tracking number", value: p.trackingNumber }] : []),
          ]}
        />
        <Button brand={p.brand} href={p.trackingUrl} spaced>
          Track your parcel
        </Button>
      </Block>
      <Divider />
      <Block>
        <Items items={p.items} />
      </Block>
    </EmailShell>
  )
}

OrderShipped.PreviewProps = {
  brand: SHOP,
  customerName: "Priya",
  order: ORDER,
  carrier: "Delhivery",
  trackingNumber: "1490 2283 1145",
  trackingUrl: `${ORDER.url}/track`,
  eta: "tomorrow, by 7 pm",
  items: ITEMS,
  shopAddress: SHOP_ADDRESS,
  contactUrl: "https://wa.me/919443411709",
} satisfies OrderShippedProps
