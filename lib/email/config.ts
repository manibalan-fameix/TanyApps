/**
 * Email settings. Nothing is sent, and the send-email job touches no data, unless EMAIL_SENDING_ENABLED is "true".
 *
 * Two sending domains keep Tany's own mail and shops' mail apart, so complaints about one never hurt the other:
 *  - mail.<root>   Tany to the people who run shops (invites, billing, account notices).
 *  - shops.<root>  a shop to its customers ("Copper Potz" <orders@shops.tany.in>, replies go to the shop).
 * <root> is the real product domain (tany.in, tanystaging.in); on a developer's machine it is tany.in, but there nothing leaves the
 * machine unless EMAIL_PROVIDER says so (lib/email/provider.ts).
 */
import { publicRootDomain } from "../env"

export type EmailProviderName = "cloudflare" | "cloudflare-api" | "folder"

export const emailSendingEnabled = () => process.env.EMAIL_SENDING_ENABLED === "true"

/**
 * cloudflare      the Worker's `EMAIL` send_email binding (staging, production).
 * cloudflare-api  Cloudflare's REST API with CLOUDFLARE_EMAIL_API_TOKEN: real mail from a developer's machine, to test addresses only.
 * folder          writes each email to .emails/ as HTML and text and sends nothing (the default on a developer's machine).
 */
export function emailProviderName(): EmailProviderName {
  const set = process.env.EMAIL_PROVIDER?.trim()
  if (set === "cloudflare" || set === "cloudflare-api" || set === "folder") return set
  return process.env.NODE_ENV === "production" ? "cloudflare" : "folder"
}

const root = () => process.env.EMAIL_ROOT_DOMAIN?.trim() || publicRootDomain()

export const tanyMailDomain = () => `mail.${root()}`
export const shopsMailDomain = () => `shops.${root()}`

/** Who Tany's own mail comes from. */
export const tanySender = () => ({ name: "Tany", email: `hello@${tanyMailDomain()}` })

/** Who a shop's mail to its customers comes from: the shop's name on Tany's shops domain. */
export const shopSender = (shopName: string) => ({ name: cleanName(shopName), email: `orders@${shopsMailDomain()}` })

/** A display name can't carry quotes, angle brackets or line breaks into the From header. */
export function cleanName(name: string): string {
  return name.replace(/[\r\n"<>\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 70) || "Tany"
}

/** Where Tany's logo is served for mail (a PNG on the app host: mail apps don't show SVG). */
export const tanyLogoUrl = () => `https://app.${root()}/brand/tany-logo.png`
