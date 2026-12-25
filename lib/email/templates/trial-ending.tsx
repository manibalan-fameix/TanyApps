import { Column, Row, Section, Text } from "@react-email/components"

import { TANY } from "../preview-data"
import { Block, Button, C, type EmailBrand, EmailShell, Eyebrow, Para, Title, brandColor, rupees } from "../ui"

export type TrialEndingProps = {
  brand: EmailBrand
  businessName: string
  daysLeft: number
  endsOn: string
  plan: { name: string; price: number; features: string[] }
  plansUrl: string
}

export const subject = (p: TrialEndingProps) => `Your Tany trial ends in ${p.daysLeft} day${p.daysLeft === 1 ? "" : "s"}`

/** Tany → a shop owner, a few days before the free trial ends. */
export default function TrialEnding(p: TrialEndingProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`Choose a plan by ${p.endsOn} to keep ${p.businessName} open for orders.`}
      footer={{ reason: `You’re getting this because ${p.businessName} is on a free trial of Tany.` }}
    >
      <Block>
        <Eyebrow brand={p.brand}>
          {p.daysLeft} day{p.daysLeft === 1 ? "" : "s"} left in your trial
        </Eyebrow>
        <Title>Keep {p.businessName} open after {p.endsOn}</Title>
        <Para>Choose a plan before your trial ends and nothing changes for your customers: your page, products and orders carry on as they are.</Para>
        <Section style={{ border: `1px solid ${C.line}`, borderRadius: 8, padding: "20px 20px", margin: "8px 0 20px" }}>
          <Row>
            <Column>
              <Text style={{ fontSize: 13, fontWeight: 600, color: brandColor(p.brand), margin: "0 0 4px" }}>Most shops choose</Text>
              <Text style={{ fontSize: 18, fontWeight: 700, color: C.text, margin: 0 }}>{p.plan.name}</Text>
            </Column>
            <Column style={{ textAlign: "right", verticalAlign: "bottom" }}>
              <Text style={{ fontSize: 22, fontWeight: 700, color: C.text, margin: 0 }}>
                {rupees(p.plan.price)}
                <span style={{ fontSize: 13, fontWeight: 400, color: C.muted }}> /month</span>
              </Text>
            </Column>
          </Row>
          <Text style={{ fontSize: 14, lineHeight: "24px", color: C.body, margin: "14px 0 0" }}>
            {p.plan.features.map((f) => (
              <span key={f} style={{ display: "block" }}>
                <span style={{ color: brandColor(p.brand) }}>✓</span>&nbsp;&nbsp;{f}
              </span>
            ))}
          </Text>
        </Section>
        <Button brand={p.brand} href={p.plansUrl}>
          Choose a plan
        </Button>
        <Para muted small style={{ margin: "16px 0 0" }}>
          If you don’t choose one, your page stops taking orders on {p.endsOn}. Nothing is deleted: pick a plan any time to open again.
        </Para>
      </Block>
    </EmailShell>
  )
}

TrialEnding.PreviewProps = {
  brand: TANY,
  businessName: "Hotspot Outfits",
  daysLeft: 3,
  endsOn: "28 December",
  plan: { name: "Growth", price: 1999, features: ["Unlimited products and orders", "WhatsApp order updates", "Coupons and offers", "Your own domain"] },
  plansUrl: "https://app.tany.in/billing",
} satisfies TrialEndingProps
