import { Add01Icon, LinkSquare02Icon, Megaphone01Icon, PercentCircleIcon, Settings02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import Link from "next/link"

type Tile = { title: string; href: string; icon: IconSvgElement; external?: boolean }

/** The four things done most, as round buttons at the top of the phone's home tab. Wide screens have them in the header and the menu. */
export function HomeTiles({ add, publicUrl, coupons = true }: { add: { title: string; href: string }; publicUrl: string; /** This product has coupons. */ coupons?: boolean }) {
  const tiles: Tile[] = [
    { ...add, icon: Add01Icon },
    coupons ? { title: "New coupon", href: "/coupons?new=1", icon: PercentCircleIcon } : { title: "Settings", href: "/settings", icon: Settings02Icon },
    { title: "Promote", href: "/campaigns", icon: Megaphone01Icon },
    { title: "View page", href: publicUrl, icon: LinkSquare02Icon, external: true },
  ]
  return (
    <nav aria-label="Shortcuts" className="grid grid-cols-4 gap-2 md:hidden">
      {tiles.map((t) => {
        const body = (
          <>
            <span className="card-surface flex size-13 items-center justify-center text-primary [--card-radius:999px]">
              <HugeiconsIcon icon={t.icon} strokeWidth={2} className="size-6" />
            </span>
            <span className="text-xs font-medium">{t.title}</span>
          </>
        )
        const look = "flex flex-col items-center gap-1.5 text-center outline-none active:opacity-60"
        return t.external ? <a key={t.title} href={t.href} target="_blank" rel="noreferrer" className={look}>{body}</a> : <Link key={t.title} href={t.href} className={look}>{body}</Link>
      })}
    </nav>
  )
}
