import { TANY } from "../preview-data"
import { Block, Button, type EmailBrand, EmailShell, Eyebrow, Para, Title } from "../ui"

export type TeamInviteProps = { brand: EmailBrand; businessName: string; manager: boolean; link: string; expiresOn: string }

export const subject = (p: TeamInviteProps) => `You're invited to join ${p.businessName} on Tany`

/** Tany → an invited teammate. */
export default function TeamInvite(p: TeamInviteProps) {
  return (
    <EmailShell
      brand={p.brand}
      preview={`${p.businessName} invited you to help run their shop on Tany.`}
      footer={{ reason: `The owner of ${p.businessName} invited this email address. If you weren’t expecting it, you can ignore this email.` }}
    >
      <Block>
        <Eyebrow brand={p.brand}>Team invitation</Eyebrow>
        <Title>Join {p.businessName} on Tany</Title>
        <Para>
          You’ve been invited to help run {p.businessName}
          {p.manager ? " as a manager" : ""}. Once you accept, you’ll see orders, products and customers in the Tany dashboard.
        </Para>
        <Button brand={p.brand} href={p.link}>
          Accept invitation
        </Button>
        <Para muted small style={{ margin: "16px 0 0" }}>
          The link works until {p.expiresOn}, once. Sign in with this email address to accept it.
        </Para>
      </Block>
    </EmailShell>
  )
}

TeamInvite.PreviewProps = {
  brand: TANY,
  businessName: "Hotspot Outfits",
  manager: true,
  link: "https://app.tany.in/invite/example",
  expiresOn: "1 January 2027",
} satisfies TeamInviteProps
