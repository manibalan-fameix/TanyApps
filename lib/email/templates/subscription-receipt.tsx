import { TANY } from "../preview-data"
import { Block, Button, Divider, type EmailBrand, EmailShell, Eyebrow, Facts, Para, Title, Totals, type TotalLine, rupees } from "../ui"

export type SubscriptionReceiptProps = {
  brand: EmailBrand
  businessName: string
  invoiceNumber: string
  paidOn: string
  plan: string
  period: string
  paidWith: string
  gstin?: string | null
  lines: TotalLine[]
  total: number
  invoiceUrl: string
  billingUrl: string
  tanyAddress: string
}

export const subject = (p: SubscriptionReceiptProps) => `Receipt ${p.invoiceNumber}: ${rupees(p.total)} for Tany ${p.plan}`

/** Tany → a shop owner: their subscription payment went through. The PDF invoice can ride along as an attachment. */
export default function SubscriptionReceipt(p: SubscriptionReceiptProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`${p.plan} plan, ${p.period}. Your GST invoice is attached.`}
      footer={{ reason: `A receipt for the Tany subscription of ${p.businessName}.`, address: p.tanyAddress, links: [{ label: "Billing", href: p.billingUrl }] }}
    >
      <Block>
        <Eyebrow brand={p.brand}>Payment received</Eyebrow>
        <Title>Thanks, {rupees(p.total)} paid</Title>
        <Para>Your {p.plan} plan is active for {p.period}. Your GST invoice is attached to this email.</Para>
        <Facts
          items={[
            { label: "Invoice", value: p.invoiceNumber },
            { label: "Paid on", value: p.paidOn },
            { label: "Plan", value: p.plan },
            { label: "Paid with", value: p.paidWith },
            ...(p.gstin ? [{ label: "Your GSTIN", value: p.gstin }] : []),
          ]}
        />
      </Block>
      <Divider />
      <Block>
        <Totals lines={p.lines} total={p.total} totalLabel="Paid" />
      </Block>
      <Divider />
      <Block>
        <Button brand={p.brand} href={p.invoiceUrl}>
          Download invoice
        </Button>
      </Block>
    </EmailShell>
  )
}

SubscriptionReceipt.PreviewProps = {
  brand: TANY,
  businessName: "Hotspot Outfits",
  invoiceNumber: "TANY/26-27/00412",
  paidOn: "25 December 2026",
  plan: "Growth",
  period: "25 Dec 2026 – 24 Jan 2027",
  paidWith: "UPI",
  gstin: "33ABCDE1234F1Z5",
  lines: [
    { label: "Growth plan, 1 month", amount: 1999 },
    { label: "GST 18%", amount: 359.82 },
  ],
  total: 2358.82,
  invoiceUrl: "https://app.tany.in/billing/invoices/00412",
  billingUrl: "https://app.tany.in/billing",
  tanyAddress: "Tany, Chennai, Tamil Nadu",
} satisfies SubscriptionReceiptProps
