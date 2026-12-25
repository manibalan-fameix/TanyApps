import { ITEMS, TANY } from "../preview-data"
import { Block, Button, Divider, type EmailBrand, EmailShell, Eyebrow, Heading, Items, type LineItem, Para, Stats, TextLink, Title } from "../ui"

export type WeeklySummaryProps = {
  brand: EmailBrand
  businessName: string
  period: string
  headline: string
  stats: { label: string; value: string; change?: string }[]
  /** Best sellers: name, "32 sold" as detail, sales as price. */
  topProducts: LineItem[]
  tip?: { title: string; text: string; action: string; href: string } | null
  dashboardUrl: string
  settingsUrl: string
}

export const subject = (p: WeeklySummaryProps) => `${p.businessName} this week: ${p.headline}`

/** Tany → a shop owner, every Monday morning. */
export default function WeeklySummary(p: WeeklySummaryProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`${p.stats.map((s) => `${s.label} ${s.value}`).slice(0, 2).join(" · ")}`}
      footer={{ reason: `Your weekly summary for ${p.businessName}, every Monday.`, links: [{ label: "Stop weekly summaries", href: p.settingsUrl }] }}
    >
      <Block>
        <Eyebrow brand={p.brand}>Weekly summary · {p.period}</Eyebrow>
        <Title>{p.headline}</Title>
        <Stats brand={p.brand} stats={p.stats} />
      </Block>
      <Divider />
      <Block>
        <Heading>Best sellers</Heading>
        <Items items={p.topProducts} asList />
      </Block>
      {p.tip ? (
        <>
          <Divider />
          <Block tint>
            <Heading>{p.tip.title}</Heading>
            <Para style={{ margin: "0 0 10px" }}>{p.tip.text}</Para>
            <TextLink brand={p.brand} href={p.tip.href}>
              {p.tip.action} →
            </TextLink>
          </Block>
        </>
      ) : null}
      <Divider />
      <Block>
        <Button brand={p.brand} href={p.dashboardUrl} full>
          See full report
        </Button>
      </Block>
    </EmailShell>
  )
}

WeeklySummary.PreviewProps = {
  brand: TANY,
  businessName: "Hotspot Outfits",
  period: "16–22 Dec",
  headline: "Your best week yet",
  stats: [
    { label: "Orders", value: "48", change: "+12%" },
    { label: "Sales", value: "₹58,240", change: "+8%" },
    { label: "New customers", value: "19", change: "+5" },
    { label: "Average order", value: "₹1,213", change: "-3%" },
  ],
  topProducts: [
    { ...ITEMS[0], detail: "14 sold", price: 16786 },
    { ...ITEMS[1], detail: "11 sold", price: 10989 },
    { ...ITEMS[2], detail: "23 sold", price: 9177 },
  ],
  tip: { title: "Bring customers back", text: "19 people ordered for the first time this week. A coupon for their next order turns many of them into regulars.", action: "Create a coupon", href: "https://app.tany.in/marketing/coupons" },
  dashboardUrl: "https://app.tany.in/analytics",
  settingsUrl: "https://app.tany.in/settings/notifications",
} satisfies WeeklySummaryProps
