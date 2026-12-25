import { Suspense } from "react"

import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { OtpAccessGrid } from "@/components/super/otp-access-grid"
import { OtpSender } from "@/components/super/otp-sender"
import { SendTestCode } from "@/components/super/send-test-code"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Skeleton } from "@/components/ui/skeleton"
import { loadOtpAccess } from "@/lib/super/otp-access"
import { loadOtpSender } from "@/lib/super/otp-sender"

export const metadata = { title: "Vendor OTP access" }
export const dynamic = "force-dynamic"

async function Sender() {
  return <OtpSender sender={await loadOtpSender()} action={<SendTestCode />} />
}

export default async function OtpAccessPage() {
  const { rows, ready } = await loadOtpAccess()
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader
        title="Vendor OTP access"
        description="The WhatsApp number that sends vendors their codes, and which vendors can get them. Shops' customers are not part of this."
      />
      {/* The sender's details come from the WhatsApp service and Meta, so they must not hold up the list. */}
      <Suspense fallback={<Skeleton className="h-56 w-full" />}>
        <Sender />
      </Suspense>
      {ready ? null : (
        <Alert>
          <AlertTitle>Blocking needs a database update</AlertTitle>
          <AlertDescription>Every vendor can get codes until migration 0058 is applied.</AlertDescription>
        </Alert>
      )}
      {rows.length === 0 ? <EmptyState title="No vendor numbers yet" body="Vendors appear here once they confirm a mobile number." /> : <OtpAccessGrid rows={rows} ready={ready} />}
    </div>
  )
}
