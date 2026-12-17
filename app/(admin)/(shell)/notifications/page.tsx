import { NotificationsPanel } from "@/components/restaurant/notifications-panel"
import { PageHeader } from "@/components/restaurant/page-header"
import { requireRestaurant } from "@/lib/restaurant/guard"
import { takesVisits } from "@/lib/verticals"

export const metadata = { title: "Notifications" }

export default async function NotificationsPage() {
  const visits = takesVisits((await requireRestaurant()).dealer.industry)
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title="Notifications" description={`Live new-${visits ? "booking" : "order"} alerts, from any page while you are signed in.`} />
      <NotificationsPanel visits={visits} />
    </div>
  )
}
