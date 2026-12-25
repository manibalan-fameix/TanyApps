import { PageHeader } from "@/components/restaurant/page-header"
import { Card, CardContent } from "@/components/ui/card"

/** A settings screen in the Wix dashboard layout: the title row sits on the page, the form sits in one card below it. */
export function SettingsPage({
  title,
  description,
  detail,
  note,
  action,
  tabs,
  children,
}: {
  title: string
  description?: string
  /** A fact about the one record being edited, kept on the page. */
  detail?: string
  note?: string
  action?: React.ReactNode
  /** `Segments` that switch between related screens, between the title and the card. */
  tabs?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title={title} description={description} detail={detail}>
        {action}
      </PageHeader>
      {tabs}
      <Card>
        <CardContent className="@container/form flex flex-col gap-4">
          {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}
          {children}
        </CardContent>
      </Card>
    </div>
  )
}
