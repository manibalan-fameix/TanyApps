import { PushCard } from "@/components/app/push-alerts"
import { NotificationsPanel } from "@/components/restaurant/notifications-panel"
import { PageHeader } from "@/components/restaurant/page-header"
import { requireIndustry } from "@/lib/core/guards"
import { ORDER_INDUSTRIES, takesVisits } from "@/lib/verticals"

export const metadata = { title: "Notifications" }

export default async function NotificationsPage() {
  const { dealer } = await requireIndustry([...ORDER_INDUSTRIES, "motors"])
  if (dealer.industry === "motors") {
    return (
      <div className="flex w-full flex-col gap-6">
        <PageHeader title="Notifications" description="Alerts on this device when someone asks for a test drive, asks about a car or books one, even when Tany is closed." />
        <PushCard shopId={dealer.id} noun="lead" />
      </div>
    )
  }
  const visits = takesVisits(dealer.industry)
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Notifications" description={`Live new-${visits ? "booking" : "order"} alerts while Tany is open, and on this device when it is closed.`} />
      <PushCard shopId={dealer.id} noun={visits ? "booking" : "order"} />
      <NotificationsPanel visits={visits} />
    </div>
  )
}
