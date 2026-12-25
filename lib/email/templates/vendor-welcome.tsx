import { HERO_BACKEND, TANY } from "../preview-data"
import { Block, Button, Divider, type EmailBrand, EmailShell, Eyebrow, Hero, Para, Steps, Title } from "../ui"

export type VendorWelcomeProps = {
  brand: EmailBrand
  ownerName?: string | null
  businessName: string
  /** The shop's web address without https://, e.g. hotspotoutfits.tany.in */
  shopAddress: string
  dashboardUrl: string
  heroUrl: string
  steps: { title: string; text: string; href: string; done?: boolean }[]
  helpUrl: string
}

export const subject = (p: VendorWelcomeProps) => `Welcome to Tany, ${p.businessName} is live`

/** Tany → a new shop owner, right after sign-up. */
export default function VendorWelcome(p: VendorWelcomeProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`Your shop is live at ${p.shopAddress}. Here’s what to do next.`}
      footer={{ reason: `You’re getting this because you created ${p.businessName} on Tany.`, links: [{ label: "Help centre", href: p.helpUrl }, { label: "Dashboard", href: p.dashboardUrl }] }}
    >
      <Hero src={p.heroUrl} alt="The Tany dashboard" />
      <Block>
        <Eyebrow brand={p.brand}>Welcome to Tany</Eyebrow>
        <Title>{p.ownerName ? `${p.ownerName}, your shop is live` : "Your shop is live"}</Title>
        <Para>
          {p.businessName} now has its own page at <strong>{p.shopAddress}</strong>. Customers can browse, order and pay there. A few minutes
          on the steps below and you’re ready for your first order.
        </Para>
        <Button brand={p.brand} href={p.dashboardUrl}>
          Open your dashboard
        </Button>
      </Block>
      <Divider />
      <Block>
        <Steps brand={p.brand} steps={p.steps} />
      </Block>
      <Divider />
      <Block tight tint>
        <Para small muted style={{ margin: 0 }}>
          Questions? Just reply to this email. A real person from the Tany team will answer.
        </Para>
      </Block>
    </EmailShell>
  )
}

VendorWelcome.PreviewProps = {
  brand: TANY,
  ownerName: "Karthik",
  businessName: "Hotspot Outfits",
  shopAddress: "hotspotoutfits.tany.in",
  dashboardUrl: "https://app.tany.in/dashboard",
  heroUrl: HERO_BACKEND,
  helpUrl: "https://tany.in/help",
  steps: [
    { title: "Set up your shop", text: "Name, logo and phone number customers call.", href: "https://app.tany.in/settings/business", done: true },
    { title: "Add your products", text: "Photos, prices and sizes. Import a sheet if you have many.", href: "https://app.tany.in/menu" },
    { title: "Choose how you deliver", text: "Your own riders, a courier, or pickup from the shop.", href: "https://app.tany.in/settings/location" },
    { title: "Share your link", text: "Post it on WhatsApp and Instagram so customers can order.", href: "https://app.tany.in/marketing" },
  ],
} satisfies VendorWelcomeProps
