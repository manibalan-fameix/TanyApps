"use client"

import { Add01Icon, Share08Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useRouter } from "next/navigation"
import { useMemo, useState, useTransition } from "react"

import { rowActionsColumn } from "@/components/data-table/data-table-row-actions"
import { type ColDef, type CustomCellRendererProps, DataGrid, type ValueFormatterParams } from "@/components/data-table/data-grid"
import { EmptyState, PageHeader } from "@/components/restaurant/page-header"
import { type BuilderBusiness, CampaignBuilder, type SavedCampaign } from "@/components/share/campaign-builder"
import { QuickShareButton } from "@/components/share/quick-share"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { deleteCampaign } from "@/lib/share/actions"
import type { ShareCatalog } from "@/lib/share/catalog"
import { toast } from "@/lib/toast"
import { useNewParam } from "@/hooks/use-new-param"

export type CampaignRow = SavedCampaign & {
  name: string
  visits: number
  /** "WhatsApp 12 · Instagram 3" */
  channels: string
  orders: number
  sales: number
  updatedAt: string
}

const dateFmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" })
const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`

export function CampaignsHome({ rows, business, catalog, countsOrders, owner, ready }: { rows: CampaignRow[]; business: BuilderBusiness; catalog: ShareCatalog; countsOrders: boolean; owner: boolean; /** False until this database has the campaign tables. */ ready: boolean }) {
  const router = useRouter()
  const [, start] = useTransition()
  // What the side panel shows: nothing, a new campaign, or a saved one. `session` gives each opening a fresh form.
  const [open, setOpen] = useState<{ session: number; campaign: SavedCampaign | null } | null>(null)
  const show = (campaign: SavedCampaign | null) => setOpen((o) => ({ session: (o?.session ?? 0) + 1, campaign }))
  useNewParam(() => ready && show(null))

  const columns = useMemo<ColDef<CampaignRow>[]>(
    () => [
      { field: "name", headerName: "Campaign", minWidth: 200, flex: 1, cellRenderer: ({ data }: CustomCellRendererProps<CampaignRow>) => <span className="font-medium">{data?.name}</span> },
      { field: "visits", headerName: "Visits", width: 100, filter: "number" },
      { field: "channels", headerName: "Where from", minWidth: 220, flex: 1, cellClass: "text-muted-foreground", valueFormatter: (p: ValueFormatterParams) => p.value || "—" },
      ...(countsOrders
        ? ([
            { field: "orders", headerName: "Orders", width: 100, filter: "number" },
            { field: "sales", headerName: "Order value", width: 140, filter: "number", valueFormatter: (p: ValueFormatterParams) => rupees(Number(p.value)) },
          ] satisfies ColDef<CampaignRow>[])
        : []),
      { field: "updatedAt", headerName: "Updated", width: 140, valueFormatter: (p: ValueFormatterParams) => dateFmt.format(new Date(p.value)) },
      rowActionsColumn<CampaignRow>((c) => ({
        label: `Actions for ${c.name}`,
        actions: [
          { label: "Edit", onClick: () => setOpen((o) => ({ session: (o?.session ?? 0) + 1, campaign: { id: c.id, url: c.url, content: c.content } })) },
          {
            label: "Copy link",
            onClick: () =>
              void navigator.clipboard.writeText(c.url).then(
                () => toast.success("Link copied."),
                () => toast.message(c.url),
              ),
          },
          owner && {
            label: "Delete",
            destructive: true,
            confirm: { title: `Delete ${c.name}?`, description: "Its visit counts are removed and its link opens your front page instead. Orders are kept." },
            onClick: () =>
              start(async () => {
                const res = await deleteCampaign(c.id)
                if (!res.ok) return void toast.error(res.error)
                toast.success("Campaign deleted.")
                router.refresh()
              }),
          },
        ],
      })),
    ],
    [countsOrders, owner, router],
  )

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title="Share & promote" description="Make a post, share it on WhatsApp, Instagram and Facebook, and see what it brings in.">
        <QuickShareButton target={{ type: "home" }}>
          <HugeiconsIcon icon={Share08Icon} strokeWidth={2} data-icon="inline-start" />
          Share your {catalog.home.label.toLowerCase()}
        </QuickShareButton>
        <Button disabled={!ready} onClick={() => show(null)}>
          <HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
          New campaign
        </Button>
      </PageHeader>
      {!ready ? (
        <EmptyState title="Campaigns need a database update" body="You can share your link, items and coupons now. Posters and results switch on after the campaigns database update (0051) is applied." />
      ) : rows.length === 0 ? (
        <EmptyState title="No campaigns yet" body={`Pick ${catalog.nouns.items}${catalog.offers.length ? " or a coupon" : ""}, choose a design, and share it. Each campaign has its own link, so you can see which app brings people in.`} />
      ) : (
        <DataGrid<CampaignRow> rows={rows} columns={columns} searchPlaceholder="Search campaigns…" noMatches="No campaigns match your search." />
      )}
      <Sheet dock={false} open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-4xl">
          <SheetHeader>
            <SheetTitle>{open?.campaign ? "Edit campaign" : "New campaign"}</SheetTitle>
            <SheetDescription>What you see in the preview is what gets shared.</SheetDescription>
          </SheetHeader>
          <div className="px-6 pb-6">
            {open ? <CampaignBuilder key={open.session} business={business} catalog={catalog} saved={open.campaign} /> : null}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  )
}
