import { RazorpayReturn } from "@/components/onboarding/razorpay-return"
import { RAZORPAY_RESULTS } from "@/components/settings/razorpay-connect"

export const metadata = { title: "Razorpay" }

/** Where Razorpay's tab ends during onboarding. The wizard is still open in the first tab and hears the answer from here. */
export default async function OnboardingRazorpayPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const asked = (await searchParams).result ?? ""
  const result = Object.hasOwn(RAZORPAY_RESULTS, asked) ? asked : "failed"
  const { title, text } = RAZORPAY_RESULTS[result]
  return <RazorpayReturn result={result} title={title} text={result === "connected" ? "Go back to the Tany tab to finish setting up. You can close this one." : `${text} You can close this tab and try again in the Tany tab.`} />
}
