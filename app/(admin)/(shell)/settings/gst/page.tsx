import { redirect } from "next/navigation"

import { EmptyState } from "@/components/admin/page-header"
import { PageHeader } from "@/components/restaurant/page-header"
import { GstAddForm, GstRecordActions } from "@/components/settings/gst-details"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { getDealerContext } from "@/lib/auth/context"
import { recordSecurityEvent } from "@/lib/core/security-audit"
import { readGst } from "@/lib/gst/store"

export const metadata = { title: "GST details" }
export const dynamic = "force-dynamic"

const ABOUT =
  "Your GST registration as the government GST register has it. Tany fills in your details from it and will use it on your invoices. It is never shown to customers."

const day = (iso: string) =>
  iso
    ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : ""

function Item({
  label,
  value,
  wide,
}: {
  label: string
  value: React.ReactNode
  wide?: boolean
}) {
  if (value === "" || value === null || value === undefined) return null
  return (
    <div className={wide ? "form-wide grid gap-1" : "grid gap-1"}>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words">{value}</dd>
    </div>
  )
}

function Section({
  title,
  children,
}: {
  title: string
  children: React.ReactNode
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="@container/form">{children}</CardContent>
    </Card>
  )
}

export default async function GstDetailsPage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const { dealer } = ctx

  if (ctx.role !== "owner" || !ctx.dealerInDb)
    return (
      <div className="flex w-full flex-col gap-6">
        <PageHeader title="GST details" description={ABOUT} />
        <EmptyState
          title="Only the owner can see these"
          body={
            ctx.dealerInDb
              ? "GST details can name the owner and their address, so only the owner of this business can open them."
              : "Not available in the local demo account."
          }
        />
      </div>
    )

  const gst = readGst(dealer)
  if (!gst)
    return (
      <div className="flex w-full flex-col gap-6">
        <PageHeader title="GST details" description={ABOUT} />
        <EmptyState
          title="No GST number yet"
          body="Add your GST number and Tany fetches your registration from the GST register. No GST? You can skip this."
        >
          <GstAddForm />
        </EmptyState>
      </div>
    )

  // Who opened the owner's GST record is kept, once a day per person, without the record itself.
  await recordSecurityEvent({
    actorType: "owner",
    actorId: ctx.user.id,
    businessId: dealer.id,
    action: "business.gst.viewed",
    targetType: "business",
    targetId: dealer.id,
    outcome: "success",
    dedupeKey: `gst-view:${dealer.id}:${ctx.user.id}:${new Date().toISOString().slice(0, 10)}`,
  })

  return (
    <div className="flex w-full min-w-0 flex-col gap-6">
      <PageHeader title="GST details" description={ABOUT} />

      <Section title="Registration">
        <dl className="form-grid grid gap-y-5">
          <Item
            label="GST number"
            value={<span className="font-mono">{gst.gstin}</span>}
          />
          <Item
            label="Status"
            value={
              <Badge variant={gst.active ? "live" : "destructive"}>
                {gst.status || "Unknown"}
              </Badge>
            }
          />
          <Item label="Legal name" value={gst.legalName} />
          <Item label="Trade name" value={gst.tradeName} />
          <Item label="Type of business" value={gst.constitution} />
          <Item label="Taxpayer type" value={gst.taxpayerType} />
          <Item label="Registered on" value={day(gst.registrationDate)} />
          <Item label="Cancelled on" value={day(gst.cancellationDate)} />
          <Item label="E-invoicing" value={gst.eInvoice} />
        </dl>
      </Section>

      <Section title="Addresses">
        <dl className="form-grid grid gap-y-5">
          <Item label="Principal place of business" value={gst.address} wide />
          {gst.otherAddresses.map((a, i) => (
            <Item
              key={i}
              label={
                gst.otherAddresses.length > 1
                  ? `Other place of business ${i + 1}`
                  : "Other place of business"
              }
              value={a.address}
              wide
            />
          ))}
        </dl>
      </Section>

      {gst.natureOfBusiness.length ||
      gst.state ||
      gst.district ||
      gst.stateJurisdiction ||
      gst.centreJurisdiction ? (
        <Section title="Business activity and tax office">
          <dl className="form-grid grid gap-y-5">
            <Item
              label="Nature of business"
              value={gst.natureOfBusiness.join(", ")}
              wide
            />
            <Item label="State" value={gst.state} />
            <Item label="District" value={gst.district} />
            <Item label="State tax office" value={gst.stateJurisdiction} />
            <Item label="Central tax office" value={gst.centreJurisdiction} />
          </dl>
        </Section>
      ) : null}

      <Section title="How Tany keeps this">
        <div className="grid gap-4">
          <ul className="grid list-disc gap-1.5 pl-5 text-sm text-muted-foreground">
            <li>
              Fetched from the GST register
              {gst.lookedUpAt ? ` on ${day(gst.lookedUpAt)}` : ""}.
              {gst.registerUpdated
                ? ` The register last changed it on ${day(gst.registerUpdated)}.`
                : ""}
            </li>
            <li>
              Stored encrypted with a key that belongs to this business. Only
              you, the owner, can open this page. The Tany team sees your GST
              number alone, to bill you.
            </li>
            <li>
              Used to fill in your details and for your invoices. Never shown to
              customers or shared.
            </li>
            <li>
              Delete it whenever you like. It also goes if you close your Tany
              account.
            </li>
          </ul>
          <GstRecordActions gstin={gst.gstin} />
        </div>
      </Section>
    </div>
  )
}
