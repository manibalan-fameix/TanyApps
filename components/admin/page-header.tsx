import { PageInfo } from "@/components/admin/page-info"
import { EmptyStateIcon, SettingsCrumbs } from "@/components/admin/page-parts"
import { ScreenTitle } from "@/components/app/screen-title"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/**
 * Title row used by every list and settings page. Settings pages also get a way back to the Settings home. On phones the title moves to the app bar.
 * `description` (what the page is for) opens from the "i" beside the title. `detail` stays on the page: only for facts about one record, like a phone number.
 */
export function PageHeader({ title, description, detail, children }: { title: string; description?: string; detail?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-2", !detail && !children && "max-md:sr-only")}>
      <ScreenTitle title={title} info={description} />
      <div className="max-md:hidden">
        <SettingsCrumbs title={title} />
      </div>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-3xl flex-1 basis-72">
          <div className="flex items-center gap-1 max-md:sr-only">
            <h1 className="type-page min-w-0">{title}</h1>
            {/* On phones the app bar shows the same button. */}
            {description ? <div className="max-md:hidden"><PageInfo title={title} text={description} /></div> : null}
          </div>
          {detail ? <p className="text-sm text-muted-foreground md:mt-1.5">{detail}</p> : null}
        </div>
        {children ? <div className="app-actions flex flex-wrap items-center gap-2">{children}</div> : null}
      </div>
    </div>
  )
}

/** A list with nothing in it yet: centred, with the screen's own icon, so the card never looks like a broken row. */
export function EmptyState({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="flex min-h-64 flex-col items-center justify-center gap-4 text-center">
        <EmptyStateIcon />
        <div className="grid max-w-md gap-1.5">
          <h2 className="type-section">{title}</h2>
          <p className="text-sm text-muted-foreground">{body}</p>
        </div>
        {children}
      </CardContent>
    </Card>
  )
}
