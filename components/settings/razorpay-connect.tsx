import { HugeiconsIcon } from "@hugeicons/react"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"

import { buttonVariants } from "@/components/ui/button"
import { cn } from "cn"

/** A plain link, not next/link: the address leaves for Razorpay, so it must never be prefetched. */
export function RazorpayConnectButton({ label = "Connect with Razorpay", className, size = "lg" }: { label?: string; className?: string; size?: "default" | "lg" }) {
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages -- an API route that redirects to another site, not a page
    <a href="/api/payments/razorpay/start" className={cn(buttonVariants({ size }), className)}>
      {label}
      <HugeiconsIcon icon={ArrowRight01Icon} />
    </a>
  )
}

/** What Settings > Payments says when Razorpay sends the owner back (`?razorpay=`). */
export const RAZORPAY_RESULTS: Record<string, { ok: boolean; title: string; text: string }> = {
  connected: { ok: true, title: "Razorpay is connected", text: "Online payments from your customers now go to your own Razorpay account." },
  denied: { ok: false, title: "Razorpay was not connected", text: "You did not allow access. Connect again when you are ready." },
  not_ready: { ok: false, title: "Your Razorpay account is not ready yet", text: "Razorpay cannot take payments on this account yet. Finish its verification, then connect again." },
  expired: { ok: false, title: "That took too long", text: "Start again with Connect with Razorpay." },
  failed: { ok: false, title: "Could not connect Razorpay", text: "Nothing was changed. Please try again." },
  limited: { ok: false, title: "Too many attempts", text: "Try again in a few minutes." },
  owner: { ok: false, title: "Only the owner can connect Razorpay", text: "Ask the owner of this business to sign in and connect it." },
  unavailable: { ok: false, title: "Connect with Razorpay is not available", text: "You can enter your Razorpay keys instead." },
}
