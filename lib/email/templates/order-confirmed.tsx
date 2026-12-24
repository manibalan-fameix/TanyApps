import { ITEMS, ORDER, SHOP, SHOP_ADDRESS } from "../preview-data"
import { Block, Button, Divider, type EmailBrand, EmailShell, Eyebrow, Facts, Heading, Items, type LineItem, Para, Title, Totals, type TotalLine, Tracker } from "../ui"

export type OrderConfirmedProps = {
  brand: EmailBrand
  customerName?: string | null
  order: { code: string; placedOn: string; url: string }
  payment: string
  fulfilment: string
  /** When it should arrive or be ready: "Today, by 7 pm". */
  eta?: string | null
  items: LineItem[]
  lines: TotalLine[]
  total: number
  /** The delivery address, or the shop's address for pickup. */
  address?: string | null
  shopAddress: string
  contactUrl: string
}

export const subject = (p: OrderConfirmedProps) => `Order #${p.order.code} confirmed`

export const ORDER_STEPS = ["Confirmed", "Packed", "On its way", "Delivered"]

/** A shop → its customer, as soon as an order is placed or paid. */
export default function OrderConfirmed(p: OrderConfirmedProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`Thanks for your order. ${p.eta ? `Expected ${p.eta}.` : "We’ll let you know when it’s on its way."}`}
      footer={{
        reason: `You’re getting this because you ordered from ${p.brand.name}. Reply to this email to reach the shop.`,
        address: p.shopAddress,
        links: [
          { label: "Visit shop", href: p.brand.url ?? p.order.url },
          { label: "Contact shop", href: p.contactUrl },
        ],
      }}
    >
      <Block>
        <Eyebrow brand={p.brand}>Order confirmed</Eyebrow>
        <Title>{p.customerName ? `Thanks, ${p.customerName}. We’ve got your order.` : "Thanks. We’ve got your order."}</Title>
        <Para style={{ margin: "0 0 24px" }}>
          {p.eta ? (
            <>
              It should reach you <strong>{p.eta}</strong>. We’ll email you again when it’s on its way.
            </>
          ) : (
            "We’ll email you again when it’s on its way."
          )}
        </Para>
        <Tracker brand={p.brand} steps={ORDER_STEPS} current={0} />
      </Block>
      <Divider />
      <Block>
        <Facts
          items={[
            { label: "Order", value: `#${p.order.code}` },
            { label: "Placed", value: p.order.placedOn },
            { label: "Payment", value: p.payment },
            { label: "Delivery", value: p.fulfilment },
          ]}
        />
      </Block>
      <Divider />
      <Block>
        <Items items={p.items} />
      </Block>
      <Divider />
      <Block>
        <Totals lines={p.lines} total={p.total} note="Inclusive of all taxes" />
      </Block>
      {p.address ? (
        <>
          <Divider />
          <Block>
            <Heading>{p.fulfilment === "Pickup" ? "Pick up from" : "Delivering to"}</Heading>
            <Para style={{ margin: 0 }}>{p.address}</Para>
          </Block>
        </>
      ) : null}
      <Divider />
      <Block>
        <Button brand={p.brand} href={p.order.url} full>
          View your order
        </Button>
      </Block>
    </EmailShell>
  )
}

OrderConfirmed.PreviewProps = {
  brand: SHOP,
  customerName: "Priya",
  order: ORDER,
  payment: "Paid by UPI",
  fulfilment: "Home delivery",
  eta: "tomorrow, by 7 pm",
  items: ITEMS,
  lines: [
    { label: "Subtotal", amount: 2996 },
    { label: "Delivery", amount: 49 },
    { label: "Coupon WINTER10", amount: 300, negative: true },
  ],
  total: 2745,
  address: "Priya R, 4B Lake View Apartments, Velachery, Chennai 600042",
  shopAddress: SHOP_ADDRESS,
  contactUrl: "https://wa.me/919443411709",
} satisfies OrderConfirmedProps
