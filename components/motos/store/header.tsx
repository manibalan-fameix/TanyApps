"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useEffect, useState } from "react"
import {
  Call02Icon,
  Car01Icon,
  FavouriteIcon,
  GridViewIcon,
  Home01Icon,
  Location01Icon,
  Navigation03Icon,
  Search01Icon,
  StoreLocation01Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useShortlist } from "@/components/motos/store/shortlist"
import { RotatingSearchInput } from "@/components/restaurant/store/rotating-search-input"
import { isOpenAt, nextOpeningLabel, type BusinessHours } from "@/lib/hours"
import { cn } from "@/lib/utils"

export type ShowroomHeaderData = {
  name: string
  logoUrl: string | null
  city: string | null
  phone: string | null
  hours: BusinessHours | null
  directionsUrl: string
  /** Makes and models this showroom has in stock, suggested one after another in the search box. */
  searchHints: string[]
}

/** The car pages carry their own price + call bar at the foot of the phone screen, so the tab bar steps aside there. */
const OWN_PAGES = ["/", "/cars", "/favourites", "/info", "/account", "/about", "/contact"]
const isShellPage = (pathname: string) => OWN_PAGES.includes(pathname)

/** One tab beside the name, as on the retail header: a soft glow of the brand colour behind it when active and a short underline. */
const TAB =
  "group relative isolate flex w-24 flex-col items-center justify-center gap-0.5 px-2 text-sm font-medium text-muted-foreground transition-colors before:absolute before:inset-y-0 before:left-1/2 before:w-full before:-translate-x-1/2 before:-z-10 before:rounded-t-2xl before:bg-linear-to-t before:from-transparent before:to-primary before:opacity-0 hover:text-foreground focus-visible:outline-none aria-[current=page]:before:opacity-15 aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
const TAB_LINE = "absolute bottom-0 z-10 h-[3px] w-full rounded-full bg-foreground opacity-0 transition-opacity group-aria-[current=page]:opacity-100"
const ROUND = "inline-flex shrink-0 items-center justify-center rounded-full border border-border text-sm font-medium transition-colors hover:bg-muted"

/** Open now, and until when; or when it opens next. Read after mount (and every minute) so the server and first render match. */
function useOpening(hours: BusinessHours | null) {
  const [state, setState] = useState<{ open: boolean | null; next: string | null }>({ open: null, next: null })
  useEffect(() => {
    const tick = () => setState({ open: hours ? isOpenAt(hours) : null, next: hours ? nextOpeningLabel(hours) : null })
    tick()
    const id = window.setInterval(tick, 60_000)
    return () => window.clearInterval(id)
  }, [hours])
  return state
}

function OpenTag({ open }: { open: boolean | null }) {
  if (open === null) return <span aria-hidden className="h-3" />
  return <span className={cn("-mt-0.5 text-[10px] leading-3 font-semibold", open ? "text-success" : "text-destructive")}>{open ? "Open" : "Closed"}</span>
}

/**
 * The showroom's top: brand, the All cars and Showroom tabs, search, shortlist and account, with the brand strip tucked under it
 * (where, open or closed, call and directions). Fixed to the top on every screen size; a spacer holds its place in the flow.
 * Same build as the retail header, so both products read as one family.
 */
export function ShowroomHeader({ data }: { data: ShowroomHeaderData }) {
  const pathname = usePathname()
  const shortlist = useShortlist()
  const opening = useOpening(data.hours)
  const saved = shortlist.ready ? shortlist.ids.length : 0

  return (
    <>
      {/* The wrapper ignores the pointer so only the header and strip catch clicks. */}
      <div className="pointer-events-none fixed inset-x-0 top-[var(--demo-top,0px)] z-40">
        <header className="pointer-events-auto relative z-10 rounded-b-3xl border-x border-b border-foreground/10 bg-background shadow-sm">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 md:h-20 md:gap-3">
            <Link href="/" aria-label={`${data.name} home`} className="flex min-w-0 shrink items-center gap-2.5 md:mr-1 md:shrink-0 lg:mr-6">
              {data.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={data.logoUrl} alt="" className="size-9 shrink-0 rounded-full bg-muted object-contain" />
              ) : (
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-primary-foreground">{data.name.charAt(0).toUpperCase()}</span>
              )}
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-xl leading-tight font-bold tracking-tight text-primary [-webkit-text-stroke:0.6px_currentColor] md:max-w-[12rem] md:text-2xl xl:max-w-[16rem]">{data.name}</span>
                {data.city ? (
                  <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground md:max-w-[12rem] xl:max-w-[16rem]">
                    <HugeiconsIcon icon={Location01Icon} strokeWidth={2} className="size-3.5 shrink-0" />
                    <span className="truncate">{data.city}</span>
                  </span>
                ) : null}
              </span>
            </Link>

            <nav aria-label="Showroom" className="hidden shrink-0 self-stretch md:flex">
              <Link href="/cars" aria-current={pathname === "/cars" ? "page" : undefined} className={TAB}>
                <HugeiconsIcon icon={Car01Icon} strokeWidth={1.75} className="size-5 shrink-0 text-primary" />
                <span className="whitespace-nowrap">All cars</span>
                <span aria-hidden className="h-3" />
                <span aria-hidden className={TAB_LINE} />
              </Link>
              <Link href="/info" aria-current={pathname === "/info" ? "page" : undefined} className={TAB}>
                <HugeiconsIcon icon={StoreLocation01Icon} strokeWidth={1.75} className="size-5 shrink-0 text-primary" />
                <span className="whitespace-nowrap">Showroom</span>
                <OpenTag open={opening.open} />
                <span aria-hidden className={TAB_LINE} />
              </Link>
            </nav>

            <Link href="/cars" aria-label="Search cars" className={cn(ROUND, "ml-auto size-10 border-[1.5px] border-foreground/12 bg-muted md:size-12 lg:hidden")}>
              <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-5" />
            </Link>
            <form action="/cars" role="search" className="ml-auto hidden h-12 w-full max-w-80 min-w-0 items-center gap-2.5 rounded-full border-[1.5px] border-foreground/12 bg-muted px-4 shadow-[inset_0_1px_0_color-mix(in_oklab,var(--background)_90%,transparent)] lg:flex">
              <HugeiconsIcon icon={Search01Icon} strokeWidth={2} className="size-4.5 shrink-0" />
              <RotatingSearchInput
                hints={data.searchHints}
                fallback={`Search ${data.name}`}
                label="Search make or model"
                className="h-full w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </form>

            <Link href="/favourites" aria-label={saved ? `Shortlisted (${saved})` : "Shortlisted"} title="Shortlisted" className={cn(ROUND, "relative size-10 gap-2 md:h-12 md:w-auto md:px-3 lg:px-4")}>
              <HugeiconsIcon icon={FavouriteIcon} strokeWidth={2} className="size-5 shrink-0" />
              <span className="hidden lg:inline">Shortlisted</span>
              {saved ? (
                <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground md:static md:min-w-5 md:leading-5">{saved > 99 ? "99+" : saved}</span>
              ) : null}
            </Link>
            <Link href="/account" aria-label="My account" title="My account" className={cn(ROUND, "hidden h-12 gap-2 px-3 md:inline-flex lg:px-4")}>
              <HugeiconsIcon icon={UserCircleIcon} strokeWidth={2} className="size-5 shrink-0" />
              <span className="hidden lg:inline">My account</span>
            </Link>
          </div>
        </header>

        <div className="pointer-events-auto relative z-0 -mt-6 [clip-path:inset(0_0_1.5rem_0)]">
          <ShowroomStrip data={data} opening={opening} />
        </div>
        {/* The page slides under the strip; these two corner pieces paint the strip's colour around the page's rounded top corners. */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[calc(100%-1.5rem)] h-6">
          <span className="absolute top-0 left-0 size-6 [background:radial-gradient(circle_at_100%_100%,transparent_calc(1.5rem-0.5px),color-mix(in_oklab,var(--primary)_30%,var(--background))_1.5rem)]" />
          <span className="absolute top-0 right-0 size-6 [background:radial-gradient(circle_at_0%_100%,transparent_calc(1.5rem-0.5px),color-mix(in_oklab,var(--primary)_30%,var(--background))_1.5rem)]" />
        </div>
      </div>
      <div aria-hidden className="h-(--showroom-top)" />
    </>
  )
}

/** The brand band under the header, built like the retail delivery strip: where the showroom is, open or closed, and one-tap call and directions. */
function ShowroomStrip({ data, opening }: { data: ShowroomHeaderData; opening: { open: boolean | null; next: string | null } }) {
  const divider = <span aria-hidden className="h-5 w-px shrink-0 bg-primary-foreground/40" />
  return (
    <div className="relative isolate flex items-center justify-center gap-3 overflow-hidden bg-[linear-gradient(90deg,color-mix(in_oklab,var(--primary)_30%,var(--background)),color-mix(in_oklab,var(--primary)_88%,var(--foreground))_30%,color-mix(in_oklab,var(--primary)_88%,var(--foreground))_70%,color-mix(in_oklab,var(--primary)_30%,var(--background)))] px-4 pt-[calc(1.5rem+0.625rem)] pb-[calc(1.5rem+0.625rem)] text-sm text-primary-foreground shadow-[inset_0_-1px_0_color-mix(in_oklab,var(--background)_55%,transparent)] before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:-z-10 before:h-1/2 before:bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--background)_40%,transparent),transparent)] before:content-['']">
      <a href={data.directionsUrl} target="_blank" rel="noreferrer" aria-label={`Directions to ${data.name}`} className="flex min-w-0 items-center gap-1">
        <HugeiconsIcon icon={Navigation03Icon} strokeWidth={2} className="size-4 shrink-0" />
        <span className="min-w-0 truncate">
          <span className="hidden opacity-80 sm:inline">Visit us in </span>
          <span className="font-medium">{data.city || data.name}</span>
        </span>
      </a>
      {opening.open !== null ? (
        <>
          {divider}
          <span className="shrink-0 font-bold">{opening.open ? "Open now" : opening.next ? `Opens ${opening.next}` : "Closed today"}</span>
        </>
      ) : null}
      {data.phone ? (
        <>
          {divider}
          <a href={`tel:${data.phone}`} className="flex shrink-0 items-center gap-1 font-medium">
            <HugeiconsIcon icon={Call02Icon} strokeWidth={2} className="size-4" />
            <span className="hidden sm:inline">Call showroom</span>
            <span className="sm:hidden">Call</span>
          </a>
        </>
      ) : null}
    </div>
  )
}

/** Phone-only bottom bar, the retail one with showroom tabs: Home, All cars, Shortlist, Call and Account. */
export function ShowroomBottomNav({ phone }: { phone: string | null }) {
  const pathname = usePathname()
  const shortlist = useShortlist()
  if (!isShellPage(pathname)) return null
  const items = [
    { href: "/", label: "Home", icon: Home01Icon, on: pathname === "/" },
    { href: "/cars", label: "All cars", icon: GridViewIcon, on: pathname === "/cars" },
    { href: "/favourites", label: "Shortlist", icon: FavouriteIcon, on: pathname === "/favourites", count: shortlist.ready ? shortlist.ids.length : 0 },
    ...(phone ? [{ href: `tel:${phone}`, label: "Call", icon: Call02Icon, on: false }] : []),
    { href: "/account", label: "Account", icon: UserCircleIcon, on: pathname === "/account" },
  ]
  return (
    <nav className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 pb-[var(--safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Mobile navigation">
      <ul className={cn("grid h-16", items.length === 5 ? "grid-cols-5" : "grid-cols-4")}>
        {items.map((item) => (
          <li key={item.label} className="flex min-w-0">
            <Link
              href={item.href}
              aria-current={item.on ? "page" : undefined}
              className={cn("relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs transition-colors", item.on ? "bg-muted font-semibold text-primary" : "text-muted-foreground")}
            >
              <HugeiconsIcon icon={item.icon} strokeWidth={2} className={cn("size-5", item.on && "[&_path]:fill-current")} />
              <span className="max-w-full truncate">{item.label}</span>
              {item.on ? <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-primary" /> : null}
              {"count" in item && item.count ? (
                <span className="absolute top-1.5 left-1/2 ml-2 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">{item.count}</span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** Room for the phone tab bar at the foot of the pages that show it. */
export function ShowroomBottomSpacer() {
  const pathname = usePathname()
  return isShellPage(pathname) ? <div aria-hidden className="h-[calc(4rem+var(--safe-area-inset-bottom,0px))] md:hidden" /> : null
}
