import { TANY } from "../preview-data"
import { Block, Button, Callout, type EmailBrand, EmailShell, Eyebrow, Para, Title, rupees } from "../ui"

export type PaymentFailedProps = {
  brand: EmailBrand
  businessName: string
  plan: string
  amount: number
  reason: string
  retryOn: string
  pausesOn: string
  updateUrl: string
}

export const subject = (p: PaymentFailedProps) => `Action needed: your Tany ${p.plan} plan for ${p.businessName} wasn't renewed`

/** Tany → a shop owner: a renewal payment did not go through. */
export default function PaymentFailed(p: PaymentFailedProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`${p.reason} We’ll try again on ${p.retryOn}.`}
      footer={{ reason: `About the Tany subscription for ${p.businessName}.` }}
    >
      <Block>
        <Eyebrow brand={p.brand}>Payment didn’t go through</Eyebrow>
        <Title>We couldn’t renew your {p.plan} plan</Title>
        <Callout brand={p.brand} strong>
          {p.reason} Amount due: <strong>{rupees(p.amount)}</strong>.
        </Callout>
        <Para>
          Your shop is open as usual. We’ll try again on {p.retryOn}. If it still can’t be paid by {p.pausesOn}, your page stops taking
          orders until it is.
        </Para>
        <Button brand={p.brand} href={p.updateUrl}>
          Pay now
        </Button>
        <Para muted small style={{ margin: "16px 0 0" }}>
          Already sorted it? You can ignore this email.
        </Para>
      </Block>
    </EmailShell>
  )
}

PaymentFailed.PreviewProps = {
  brand: TANY,
  businessName: "Hotspot Outfits",
  plan: "Growth",
  amount: 2358.82,
  reason: "Your card ending 4242 was declined by the bank.",
  retryOn: "27 December",
  pausesOn: "1 January",
  updateUrl: "https://app.tany.in/billing",
} satisfies PaymentFailedProps
