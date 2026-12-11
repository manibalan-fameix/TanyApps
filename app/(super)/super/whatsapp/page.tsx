// The team's overview, added up by product. No business is named.
import { Building03Icon, ChartLineData01Icon, Mail01Icon, Notification01Icon, Settings02Icon, WhatsappIcon } from "@hugeicons/core-free-icons"
import Link from "next/link"

import { EmptyState } from "@/components/restaurant/page-header"
import { ListCard, Metric } from "@/components/super/metrics"
import { TrendChart } from "@/components/super/super-charts"
import { productHref, productName, ProductFilter, TeamPage } from "@/components/super/whatsapp/team-page"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { fmtDateTime, num } from "@/lib/super/format"
import { loadWhatsAppTotals } from "@/lib/super/whatsapp-totals"
import { findProduct, LIVE_PRODUCTS, TEAM_PRODUCTS } from "@/lib/tany-whatsapp/products"
import { attentionReasons, sumRows } from "@/lib/tany-whatsapp/totals"

export const metadata = { title: "WhatsApp overview" }
export const dynamic = "force-dynamic"

export default async function WhatsAppOverviewPage({ searchParams }: { searchParams: Promise<{ product?: string }> }) {
  const asked = (await searchParams).product
  const product = LIVE_PRODUCTS.find((id) => id === asked) ?? null
  return (
    <TeamPage
      title={product ? `${productName(product)} on WhatsApp` : "WhatsApp overview"}
      description="Messaging and operations across Tanyverse, added up by product."
      result={await loadWhatsAppTotals(product)}
      actions={<ProductFilter base="/super/whatsapp" active={product} />}
    >
      {({ rows, days, activity }) => {
        const live = rows.filter((r) => r.kind === "live" && (!product || r.product === product))
        const t = sumRows(live)
        const attention = TEAM_PRODUCTS.map((p) => ({ p, reasons: attentionReasons(live.filter((r) => r.product === p.id)) })).filter((x) => x.reasons.length)
        const finished = t.sent7d + t.delivered7d + t.read7d + t.failed7d
        const failRate = finished ? t.failed7d / finished : 0
        return (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <Metric icon={Building03Icon} label="Active businesses" value={num(t.active)} />
              <Metric icon={WhatsappIcon} label="Connected WhatsApp" value={num(t.connected)} href="/super/whatsapp/accounts" />
              <Metric icon={Notification01Icon} label="Conversations today" value={num(t.conversationsToday)} note={`${num(t.conversations)} all time`} />
              <Metric icon={Mail01Icon} label="Messages sent today" value={num(t.sentToday)} note={t.failedToday ? `${num(t.failedToday)} failed` : "None failed"} href="/super/whatsapp/message-status" />
              <Metric icon={Settings02Icon} label="Active automations" value={num(t.activeAutomations)} />
              <Metric icon={ChartLineData01Icon} label="Campaigns" value={num(t.campaigns)} />
            </div>

            {product ? null : (
              <div className="grid gap-4 lg:grid-cols-3">
                {TEAM_PRODUCTS.filter((p) => p.live).map((p) => {
                  const of = sumRows(live.filter((r) => r.product === p.id))
                  return (
                    <Link key={p.id} href={`/super/whatsapp?product=${p.id}`}>
                      <Card className="h-full transition-colors hover:bg-muted/40">
                        <CardHeader>
                          <div className="flex items-center justify-between gap-2">
                            <CardTitle>{p.name}</CardTitle>
                            <Badge variant="secondary">Live</Badge>
                          </div>
                        </CardHeader>
                        <CardContent>
                          <dl className="grid grid-cols-2 gap-3 text-xs">
                            {(
                              [
                                ["Businesses", of.active],
                                ["On WhatsApp", of.connected],
                                ["Conversations today", of.conversationsToday],
                                ["Automations", of.activeAutomations],
                              ] as const
                            ).map(([name, value]) => (
                              <div key={name}>
                                <dt className="text-muted-foreground">{name}</dt>
                                <dd className="text-base font-semibold tabular-nums">{num(value)}</dd>
                              </div>
                            ))}
                          </dl>
                        </CardContent>
                      </Card>
                    </Link>
                  )
                })}
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-4 lg:col-span-2">
                <ListCard
                  title="Needs attention"
                  hint="Connection issues and failed messages, by product"
                  empty="Everything looks good."
                  rows={attention.map(({ p, reasons }) => ({ key: p.id, href: findProduct(p.id) ? productHref(p.id) : undefined, primary: p.name, secondary: reasons.join(" · ") }))}
                />
                {days.some((d) => d.incoming || d.outgoing) ? (
                  <Card>
                    <CardHeader>
                      <CardDescription>Last 7 days</CardDescription>
                      <CardTitle>Messaging activity</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <TrendChart
                        data={days}
                        series={[
                          { key: "incoming", name: "Incoming", type: "bar" },
                          { key: "outgoing", name: "Outgoing", type: "bar" },
                        ]}
                      />
                    </CardContent>
                  </Card>
                ) : (
                  <EmptyState title="No activity this week" body="Messages from the last 7 days show up here." />
                )}
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                <Card>
                  <CardHeader>
                    <CardDescription>Messages sent in the last 7 days</CardDescription>
                    <CardTitle>
                      {!finished ? "No delivery results yet" : failRate > 0.05 ? "Some messages are failing" : "Messaging is healthy"}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <dl className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ["Delivered", t.delivered7d + t.read7d],
                          ["Read", t.read7d],
                          ["Failed", t.failed7d],
                        ] as const
                      ).map(([name, value]) => (
                        <div key={name} className="rounded-lg bg-muted/50 px-3 py-2">
                          <dt className="text-xs text-muted-foreground">{name}</dt>
                          <dd className="text-base font-semibold tabular-nums">{num(value)}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-3 text-xs text-muted-foreground">
                      {num(t.sent7d)} sent · {num(t.pending7d)} pending · {num(t.unknown7d)} without a status yet
                    </p>
                  </CardContent>
                </Card>
                <ListCard
                  title="Recent activity"
                  hint="Last 7 days, by product"
                  empty="No recent activity."
                  rows={activity.map((e) => ({ key: `${e.product}${e.event}`, primary: e.event, secondary: `${productName(e.product)} · ${num(e.times)} ${e.times === 1 ? "time" : "times"}`, right: fmtDateTime(e.at) }))}
                />
              </div>
            </div>
          </>
        )
      }}
    </TeamPage>
  )
}
