import { ORDER, SHOP, SHOP_ADDRESS } from "../preview-data"
import { Block, Button, Callout, Divider, type EmailBrand, EmailShell, Eyebrow, Facts, Para, Title, rupees } from "../ui"

export type RefundIssuedProps = {
  brand: EmailBrand
  customerName?: string | null
  order: { code: string; url: string }
  amount: number
  /** "Your UPI account", "Card ending 4242". */
  refundTo: string
  expected: string
  /** Why: "The shop cancelled the order: an item was out of stock." */
  reason?: string | null
  shopAddress: string
  contactUrl: string
}

export const subject = (p: RefundIssuedProps) => `Refund of ${rupees(p.amount)} for order #${p.order.code}`

/** A shop → its customer: an order was cancelled or returned and the money is on its way back. */
export default function RefundIssued(p: RefundIssuedProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`${rupees(p.amount)} back to ${p.refundTo}, ${p.expected}.`}
      footer={{
        reason: `You’re getting this because you ordered from ${p.brand.name}. Reply to this email to reach the shop.`,
        address: p.shopAddress,
        links: [{ label: "Contact shop", href: p.contactUrl }],
      }}
    >
      <Block>
        <Eyebrow brand={p.brand}>Refund issued</Eyebrow>
        <Title>Your refund of {rupees(p.amount)} is on its way</Title>
        {p.reason ? <Callout brand={p.brand}>{p.reason}</Callout> : null}
        <Para>The money goes back the way you paid. Banks usually show it {p.expected}.</Para>
      </Block>
      <Divider />
      <Block>
        <Facts
          items={[
            { label: "Amount", value: rupees(p.amount) },
            { label: "Refunded to", value: p.refundTo },
            { label: "Order", value: `#${p.order.code}` },
            { label: "Expected", value: p.expected },
          ]}
        />
      </Block>
      <Divider />
      <Block>
        <Button brand={p.brand} href={p.order.url}>
          View order
        </Button>
      </Block>
    </EmailShell>
  )
}

RefundIssued.PreviewProps = {
  brand: SHOP,
  customerName: "Priya",
  order: ORDER,
  amount: 999,
  refundTo: "Your UPI account",
  expected: "in 5–7 working days",
  reason: "The shop cancelled Baggy Fit Jeans, Dark Wash: size 32 sold out. The rest of your order is on its way.",
  shopAddress: SHOP_ADDRESS,
  contactUrl: "https://wa.me/919443411709",
} satisfies RefundIssuedProps
