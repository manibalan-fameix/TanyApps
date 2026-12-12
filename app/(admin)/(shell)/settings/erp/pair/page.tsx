import { headers } from "next/headers"
import { redirect } from "next/navigation"

import { SettingsPage } from "@/components/settings/settings-page"
import { PairApproval } from "@/components/settings/erp/erp-pair"
import { getDealerContext } from "@/lib/auth/context"
import { clientIp } from "@/lib/core/client-ip"
import { getFirebaseWebConfig } from "@/lib/auth/firebase"
import { hasOtherDevice, markPairingOpened, viewPairing } from "@/lib/erp/devices"
import { ownerPairOtp } from "@/lib/erp/pair-otp-owner"
import { ERP_PROFILES, isAgentProvider, type AgentProvider } from "@/lib/erp/profiles"
import { getErpConnection, tableMissing } from "@/lib/erp/store"
import { ORDER_INDUSTRIES } from "@/lib/verticals"

export const metadata = { title: "Connect a shop computer" }
export const dynamic = "force-dynamic"

const TITLE = "Connect a shop computer"
const DESCRIPTION = "Tany Connect on your shop computer keeps your billing software and your online shop in step."

/**
 * Where Tany Connect sends the owner: /settings/erp/pair?code=ACDE-2347. Shows which computer is asking and whether it is on
 * the owner's own network, and approves it for this shop. Owners only.
 */
export default async function PairPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { code } = await searchParams
  const ctx = await getDealerContext()
  // Signed out: sign in, then come straight back to this code.
  if (ctx.status !== "ok") redirect(`/login?next=${encodeURIComponent(`/settings/erp/pair${code ? `?code=${encodeURIComponent(code)}` : ""}`)}`)

  const stop = (text: string) => <SettingsPage title={TITLE} description={DESCRIPTION}><p className="text-sm text-muted-foreground">{text}</p></SettingsPage>
  if (!ctx.dealerInDb) return stop("Not available in the local demo account.")
  if (!(ORDER_INDUSTRIES as readonly string[]).includes(ctx.dealer.industry)) return stop("Tany Connect is for shops that sell products. Switch to your shop first.")
  if (ctx.role !== "owner") return stop("Only the owner can connect a shop computer. Ask the owner to open this page.")

  let pairing = null
  let current: { provider: string; label: string; agent: AgentProvider | null } | null = null
  let replacesComputer = false
  const otp = await ownerPairOtp(ctx)
  // Development only: Firebase test numbers, which get their code without an SMS or reCAPTCHA.
  const testPhone = process.env.NODE_ENV === "development" && otp.required && (process.env.FIREBASE_TEST_PHONES ?? "").split(",").map((n) => n.trim()).includes(otp.phone.replace(/^\+91/, ""))
  try {
    const ip = clientIp(await headers())
    pairing = code ? await viewPairing(code, ip) : null
    // Tells Tany Connect that the owner is signed in and looking at this page. Away from the computer's network, it then
    // shows its code for the owner to type here.
    if (pairing && !pairing.expired) await markPairingOpened(pairing.userCode, ip)
    const { connection } = await getErpConnection(ctx.dealer.id)
    current = connection ? { provider: connection.provider, label: ERP_PROFILES[connection.provider].label, agent: isAgentProvider(connection.provider) ? connection.provider : null } : null
    replacesComputer = await hasOtherDevice(ctx.dealer.id)
  } catch (error) {
    if (tableMissing(error)) return stop("Shop computers need a database update (migration 0057) before they can connect here.")
    throw error
  }

  return (
    <SettingsPage title={TITLE} description={DESCRIPTION}>
      <PairApproval code={code ?? ""} pairing={pairing} shopName={ctx.dealer.displayName} current={current} replacesComputer={replacesComputer} otp={otp.required ? { phone: otp.phone, masked: otp.masked, firebase: getFirebaseWebConfig(), testPhone } : null} />
    </SettingsPage>
  )
}
