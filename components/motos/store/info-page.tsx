import Link from "next/link"
import { Call02Icon, Car01Icon, Clock01Icon, Location01Icon, Mail01Icon, Navigation03Icon, WhatsappIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { showroomDirections } from "@/components/motos/store/shell"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { summariseHours } from "@/lib/hours"
import { readProfile } from "@/lib/restaurant/profile"
import type { DealerProfile } from "@/lib/tenant/dealer"

/** The showroom's own page, the motors version of the retail Store info: where it is, when it is open, and how to reach it. */
export function ShowroomInfoPage({ dealer, carCount }: { dealer: DealerProfile; carCount: number }) {
  const profile = readProfile(dealer.profile)
  const hours = summariseHours(dealer.businessHours)
  const whatsapp = dealer.phone ? `https://wa.me/${dealer.phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Hi ${dealer.displayName}, I found your showroom on Tanyverse.`)}` : null
  const rows = [
    { icon: Location01Icon, label: "Address", value: profile.address || dealer.city || null },
    { icon: Clock01Icon, label: "Opening hours", value: hours },
    { icon: Call02Icon, label: "Phone", value: dealer.phone ? dealer.phone.replace(/^\+91/, "+91 ") : null, href: dealer.phone ? `tel:${dealer.phone}` : undefined },
    { icon: Mail01Icon, label: "Email", value: profile.email || null, href: profile.email ? `mailto:${profile.email}` : undefined },
  ].filter((row) => row.value)

  return (
    <main className="mx-auto w-full max-w-3xl px-4 pt-6 pb-4 sm:px-6 lg:pt-8">
      <div className="flex items-center gap-4">
        {dealer.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={dealer.logoUrl} alt="" className="size-16 shrink-0 rounded-2xl border border-border bg-muted object-contain" />
        ) : null}
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{dealer.displayName}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{profile.tagline || (dealer.city ? `Used car showroom in ${dealer.city}` : "Used car showroom")}</p>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {dealer.phone ? (
          <a href={`tel:${dealer.phone}`} className={buttonVariants({ className: "h-11 rounded-full" })}>
            <HugeiconsIcon icon={Call02Icon} strokeWidth={2} data-icon="inline-start" />
            Call showroom
          </a>
        ) : null}
        <a href={showroomDirections(dealer)} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: "h-11 rounded-full" })}>
          <HugeiconsIcon icon={Navigation03Icon} strokeWidth={2} data-icon="inline-start" />
          Directions
        </a>
        {whatsapp ? (
          <a href={whatsapp} target="_blank" rel="noreferrer" className={buttonVariants({ variant: "outline", className: "h-11 rounded-full" })}>
            <HugeiconsIcon icon={WhatsappIcon} strokeWidth={2} data-icon="inline-start" />
            WhatsApp
          </a>
        ) : null}
      </div>

      {rows.length > 0 ? (
        <Card className="mt-6">
          <CardContent className="divide-y divide-border">
            {rows.map((row) => (
              <div key={row.label} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <HugeiconsIcon icon={row.icon} strokeWidth={2} className="mt-0.5 size-5 shrink-0 text-primary" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">{row.label}</p>
                  {row.href ? <a href={row.href} className="font-medium hover:underline">{row.value}</a> : <p className="font-medium">{row.value}</p>}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {profile.about ? (
        <section className="mt-8">
          <h2 className="text-lg font-semibold tracking-tight">About us</h2>
          <p className="mt-2 text-sm leading-6 whitespace-pre-line text-muted-foreground">{profile.about}</p>
        </section>
      ) : null}

      <Link href="/cars" className="mt-8 flex items-center gap-3 rounded-2xl border border-border bg-card p-4 transition-colors hover:bg-muted">
        <span className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
          <HugeiconsIcon icon={Car01Icon} strokeWidth={1.75} className="size-6" />
        </span>
        <span className="min-w-0">
          <span className="block font-semibold">See all {carCount} {carCount === 1 ? "car" : "cars"}</span>
          <span className="block text-sm text-muted-foreground">Browse and filter everything in stock</span>
        </span>
      </Link>
    </main>
  )
}
