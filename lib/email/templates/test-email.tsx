import { SHOP } from "../preview-data"
import { Block, type EmailBrand, EmailShell, Eyebrow, Para, Title } from "../ui"

export type TestEmailProps = { brand: EmailBrand; sentAt: string }

export const subject = (p: TestEmailProps) => `${p.brand.name}: email is working`

/** Proves sending works, in Tany's look or a shop's. */
export default function TestEmail(p: TestEmailProps) {
  return (
    <EmailShell brand={p.brand} preview="Email is working." footer={{ reason: "You asked for a test email." }}>
      <Block>
        <Eyebrow brand={p.brand}>Test</Eyebrow>
        <Title>Email is working</Title>
        <Para>This is a test email from {p.brand.name}. If you can read it, sending is set up.</Para>
        <Para muted small style={{ margin: 0 }}>
          Sent {p.sentAt}.
        </Para>
      </Block>
    </EmailShell>
  )
}

TestEmail.PreviewProps = { brand: SHOP, sentAt: "25 December 2026, 10:00 am" } satisfies TestEmailProps
