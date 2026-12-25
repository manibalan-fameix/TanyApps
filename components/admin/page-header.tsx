import { EmptyStateIcon } from "@/components/admin/page-parts"
import { ScreenTitle } from "@/components/app/screen-title"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/**
 * Title row used by every list and settings page, laid out like the Cloudflare dashboard: the title (20px) with what the page is for
 * in grey under it, and the page's main buttons on the right, centred against the two. The path to the page (Settings / ...) is in the
 * top bar. On phones the title and the description move to the app bar (the description behind an "i").
 * `description` says what the page is for. `detail` is for facts about one record, like a phone number, and shows on phones too.
 */
export function PageHeader({ title, description, detail, children }: { title: string; description?: string; detail?: string; children?: React.ReactNode }) {
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-4", !detail && !children && "max-md:sr-only")}>
      <ScreenTitle title={title} info={description} />
      <div className="grid min-w-0 flex-1 basis-72 gap-2">
        <h1 className="type-page min-w-0 max-md:sr-only">{title}</h1>
        {description ? <p className="max-w-2xl text-sm text-muted-foreground max-md:hidden">{description}</p> : null}
        {detail ? <p className="text-sm text-muted-foreground">{detail}</p> : null}
      </div>
      {children ? <div className="app-actions flex flex-wrap items-center gap-2">{children}</div> : null}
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
