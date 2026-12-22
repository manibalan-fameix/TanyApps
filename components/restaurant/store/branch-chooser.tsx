"use client"

import { useCallback, useEffect, useState } from "react"
import { Call02Icon, Gps01Icon, Location01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { accuratePosition } from "@/lib/core/geo/accurate-position"
import type { Point } from "@/lib/core/geo/distance"
import { byDistance } from "@/lib/dealers/branches"
import { isOpenAt, nextOpeningLabel } from "@/lib/hours"
import { opensText } from "@/lib/i18n/opens"
import { formatKm } from "@/lib/restaurant/service-area"
import type { PublicBranch } from "@/lib/tenant/branches"
import { cn } from "@/lib/utils"

type Branch = Omit<PublicBranch, "isMain"> & { href: string }

// A computer guessing from its internet line can be a city out, which would name the wrong branch.
const MAX_ERROR_M = 3000

/** The branches, nearest first once the customer shares where they are. That place is compared here in the browser and sent nowhere. */
export function BranchChooser({ branches }: { branches: Branch[] }) {
  const t = useT()
  const [here, setHere] = useState<Point | null>(null)
  const [status, setStatus] = useState<"idle" | "finding" | "failed">("idle")
  // Read after mount, so the server and the first client render match.
  const [now, setNow] = useState<Date | null>(null)

  const find = useCallback(async () => {
    if (!navigator.geolocation) return setStatus("failed")
    setStatus("finding")
    const fix = await accuratePosition(navigator.geolocation, { targetM: 500, maxWaitMs: 30_000, settleMs: 3000 }).catch(() => null)
    if (!fix || fix.accuracy > MAX_ERROR_M) return setStatus("failed")
    setHere({ lat: fix.lat, lng: fix.lng })
    setStatus("idle")
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(new Date())
    const timer = setInterval(() => setNow(new Date()), 60_000)
    // Allowed on an earlier visit: no question will pop up, so there is no need for the button.
    void navigator.permissions?.query({ name: "geolocation" }).then((p) => { if (p.state === "granted") void find() }).catch(() => {})
    return () => clearInterval(timer)
  }, [find])

  const sorted = byDistance(branches, here)
  return (
    <div className="mt-6 grid gap-4">
      {here ? null : (
        <Button size="lg" className="w-full" disabled={status === "finding"} onClick={() => void find()}>
          <HugeiconsIcon icon={Gps01Icon} strokeWidth={2} />
          {status === "finding" ? t("Finding your location") : t("Find the nearest branch")}
        </Button>
      )}
      <p role="status" className={cn("text-sm text-muted-foreground", status !== "failed" && "sr-only")}>
        {status === "failed" ? t("We could not find your location. Choose a branch below.") : here && sorted[0].km !== null ? `${t("Nearest to you")}: ${sorted[0].name}` : ""}
      </p>
      <ul className="grid gap-4">
        {sorted.map((b, i) => {
          const nearest = i === 0 && b.km !== null
          const open = now ? isOpenAt(b.hours, now) : null
          const opens = now && open === false ? nextOpeningLabel(b.hours, now) : null
          return (
            <li key={b.slug}>
              <Card className={cn(nearest && "ring-2 ring-primary")}>
                <CardHeader>
                  <CardTitle className="text-lg wrap-anywhere">{b.name}</CardTitle>
                  <CardDescription className="wrap-anywhere">{b.address}</CardDescription>
                  {nearest ? <CardAction><Badge>{t("Nearest to you")}</Badge></CardAction> : null}
                </CardHeader>
                <CardContent className="grid gap-2 text-sm">
                  <p className="flex flex-wrap gap-x-2 empty:hidden">
                    {b.km !== null ? <span className="font-medium">{t("{km} km away", { km: formatKm(b.km) })}</span> : null}
                    {open !== null ? <span className={open ? "text-success" : "text-destructive"}>{open ? t("Open") : t("Closed")}</span> : null}
                    {opens ? <span className="text-muted-foreground">{opensText(t, opens)}</span> : null}
                  </p>
                  {b.canOrder ? null : <p className="text-muted-foreground">{t("We are not taking online orders right now.")}</p>}
                  <p className="flex flex-wrap gap-x-5 gap-y-2 empty:hidden">
                    {b.directionsUrl ? (
                      <a href={b.directionsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
                        <HugeiconsIcon icon={Location01Icon} strokeWidth={2} className="size-4" />{t("Get directions")}
                      </a>
                    ) : null}
                    {b.phone ? (
                      <a href={`tel:${b.phone}`} className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground">
                        <HugeiconsIcon icon={Call02Icon} strokeWidth={2} className="size-4" />{b.phone.replace(/^\+91/, "+91 ")}
                      </a>
                    ) : null}
                  </p>
                </CardContent>
                <CardFooter>
                  {/* A full page load: each branch has an address of its own. */}
                  <a href={b.href} className={cn(buttonVariants({ variant: nearest || !here ? "default" : "outline" }), "w-full")}>{b.canOrder ? t("Order from {name}", { name: b.name }) : t("Open {name}", { name: b.name })}</a>
                </CardFooter>
              </Card>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
