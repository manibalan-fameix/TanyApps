import { ClassesManager } from "@/components/cabs/fleet"
import { loadClasses } from "@/lib/cabs/page-data"
import { requireIndustry } from "@/lib/core/guards"
import { scopedDb } from "@/lib/db/scoped"

export const metadata = { title: "Vehicle classes" }
export const dynamic = "force-dynamic"

export default async function VehicleClassesPage() {
  const { dealer } = await requireIndustry("cabs")
  const rows = await loadClasses(scopedDb(dealer.id))
  return (
    <div className="flex w-full flex-col gap-6">
      <ClassesManager header={{ title: "Vehicle classes", description: "What a customer chooses: Sedan, SUV, Tempo Traveller. Set seats, bags and a picture here; add the vehicles themselves under Vehicles." }} rows={rows} />
    </div>
  )
}
