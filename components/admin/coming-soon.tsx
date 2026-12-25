import { pageTitleFor } from "@/components/admin/nav-config"
import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { copy } from "@/lib/copy"

export function ComingSoon({ path }: { path: string }) {
  return (
    <div className="flex w-full flex-col gap-6">
      <PageHeader title={pageTitleFor(path)} />
      <EmptyState title={copy.admin.comingSoon.title} body={copy.admin.comingSoon.body} />
    </div>
  )
}
