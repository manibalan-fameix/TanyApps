import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react"
import Link from "next/link"

const ROW = "flex min-h-13 w-full items-center gap-3.5 px-4 py-2 text-left outline-none transition-colors active:bg-muted focus-visible:bg-muted"

/** A card of rows, with an optional heading above it. The way the phone app lists places to go. */
export function AppRows({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2">
      {title ? <h2 className="px-1 text-sm font-semibold text-muted-foreground">{title}</h2> : null}
      <div className="card-surface divide-y overflow-hidden">{children}</div>
    </section>
  )
}

/** One row: an icon, what it is, and where it goes or what it does. `end` replaces the arrow; `badge` goes before it. */
export function AppRow({ icon, title, hint, href, external, onClick, end, badge }: { icon?: IconSvgElement; title: string; hint?: string; href?: string; external?: boolean; onClick?: () => void; end?: React.ReactNode; badge?: React.ReactNode }) {
  const body = (
    <>
      {icon ? <HugeiconsIcon icon={icon} strokeWidth={2} className="size-5 shrink-0 text-primary" /> : null}
      <span className="grid min-w-0 flex-1">
        <span className="truncate text-base font-medium">{title}</span>
        {hint ? <span className="truncate text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      {badge}
      {end ?? <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4 shrink-0 text-muted-foreground" />}
    </>
  )
  if (href && external) return <a href={href} target="_blank" rel="noreferrer" className={ROW}>{body}</a>
  if (href) return <Link href={href} className={ROW}>{body}</Link>
  if (onClick) return <button type="button" onClick={onClick} className={ROW}>{body}</button>
  return <div className={ROW}>{body}</div>
}
