import { ITEMS, ORDER, TANY } from "../preview-data"
import { Block, Button, Divider, type EmailBrand, EmailShell, Eyebrow, Facts, Items, type LineItem, Para, Tag, Title, Totals, type TotalLine, rupees } from "../ui"

export type NewOrderAlertProps = {
  brand: EmailBrand
  businessName: string
  customerName: string
  order: { code: string; placedOn: string }
  payment: string
  paid: boolean
  fulfilment: string
  items: LineItem[]
  lines: TotalLine[]
  total: number
  note?: string | null
  orderUrl: string
  settingsUrl: string
}

export const subject = (p: NewOrderAlertProps) => `New order ${p.order.code}: ${rupees(p.total)} from ${p.customerName}`

/** Tany → a shop owner: an order came in. */
export default function NewOrderAlert(p: NewOrderAlertProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`${p.items.length} item${p.items.length === 1 ? "" : "s"} · ${p.payment} · ${p.fulfilment}`}
      footer={{ reason: `You get an email for every new order at ${p.businessName}.`, links: [{ label: "Change order emails", href: p.settingsUrl }] }}
    >
      <Block>
        <Eyebrow brand={p.brand}>New order</Eyebrow>
        <Title>
          {rupees(p.total)} from {p.customerName}
        </Title>
        <Para style={{ margin: "0 0 20px" }}>
          <Tag>{p.paid ? "Paid" : "To collect"}</Tag> <Tag>{p.fulfilment}</Tag>
        </Para>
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
        <Totals lines={p.lines} total={p.total} />
        {p.note ? (
          <Para small muted style={{ margin: "20px 0 0" }}>
            Note from {p.customerName}: “{p.note}”
          </Para>
        ) : null}
      </Block>
      <Divider />
      <Block>
        <Button brand={p.brand} href={p.orderUrl} full>
          Open order
        </Button>
      </Block>
    </EmailShell>
  )
}

NewOrderAlert.PreviewProps = {
  brand: TANY,
  businessName: "Hotspot Outfits",
  customerName: "Priya",
  order: { code: ORDER.code, placedOn: ORDER.placedOn },
  payment: "UPI",
  paid: true,
  fulfilment: "Home delivery",
  items: ITEMS,
  lines: [
    { label: "Subtotal", amount: 2996 },
    { label: "Delivery", amount: 49 },
    { label: "Coupon WINTER10", amount: 300, negative: true },
  ],
  total: 2745,
  note: "Please pack the jeans as a gift.",
  orderUrl: "https://app.tany.in/orders/HS7K2Q",
  settingsUrl: "https://app.tany.in/settings/notifications",
} satisfies NewOrderAlertProps
