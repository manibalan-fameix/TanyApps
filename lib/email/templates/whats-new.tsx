import { HERO_BACKEND, TANY } from "../preview-data"
import { Block, Button, Divider, type EmailBrand, EmailShell, Eyebrow, Hero, Para, Steps, Title } from "../ui"

export type WhatsNewProps = {
  brand: EmailBrand
  title: string
  intro: string
  heroUrl: string
  features: { title: string; text: string }[]
  cta: { label: string; href: string }
  unsubscribeUrl: string
}

export const subject = (p: WhatsNewProps) => `New in Tany: ${p.title}`

/** Tany → shop owners who agreed to product news. */
export default function WhatsNew(p: WhatsNewProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={p.intro}
      footer={{ reason: "You’re getting Tany product news because you run a shop on Tany.", unsubscribeUrl: p.unsubscribeUrl }}
    >
      <Hero src={p.heroUrl} alt={p.title} />
      <Block>
        <Eyebrow brand={p.brand}>New in Tany</Eyebrow>
        <Title>{p.title}</Title>
        <Para>{p.intro}</Para>
        <Button brand={p.brand} href={p.cta.href}>
          {p.cta.label}
        </Button>
      </Block>
      <Divider />
      <Block>
        <Steps brand={p.brand} steps={p.features.map((f) => ({ ...f, done: true }))} />
      </Block>
    </EmailShell>
  )
}

WhatsNew.PreviewProps = {
  brand: TANY,
  title: "Emails your customers will love",
  intro: "Every order now sends a clean, branded email with photos of what was bought: confirmed, on its way, delivered. No set-up needed.",
  heroUrl: HERO_BACKEND,
  features: [
    { title: "In your shop’s look", text: "Your logo and colour on every email, from your shop’s name." },
    { title: "Photos of every item", text: "Customers see exactly what they ordered, with sizes and prices." },
    { title: "Replies come to you", text: "When a customer replies, it lands in your inbox, not ours." },
  ],
  cta: { label: "See an example", href: "https://app.tany.in/settings/emails" },
  unsubscribeUrl: "https://app.tany.in/email/unsubscribe/example",
} satisfies WhatsNewProps
