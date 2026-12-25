"use client"

import Link from "next/link"
import { useRef, useState } from "react"

import { BANNER_TONE_CLASS, type StoreBanner, isExternalLink } from "@/lib/restaurant/banners"
import type { BannerSize } from "@/lib/restaurant/homepage"
import { cn } from "@/lib/utils"

/** The Tany product colours the home banners cycle through, one per banner: a light ground, the deep colour on it, and the button's text. */
const PRODUCT_LOOKS = ["tanyeats", "tanycabs", "tanyecom", "tanymotos", "tanyretail", "tanygaming"] as const

function productStyle(i: number) {
  const k = PRODUCT_LOOKS[i % PRODUCT_LOOKS.length]
  return { card: { backgroundColor: `var(--ground-${k})`, color: `var(--logo-${k})` }, button: { backgroundColor: `var(--logo-${k})`, color: `var(--logo-${k}-fg)` }, panel: { backgroundColor: `var(--logo-${k})`, color: `var(--logo-${k}-fg)` } }
}

/** Splits the offer text into at most three lines of near-equal width, breaking only between words ("ZERO DELIVERY FEE*" -> ZERO / DELIVERY / FEE*). */
function offerLines(text: string): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (words.length <= 3) return words
  let best: string[] = [words.join(" ")]
  let bestWidth = Infinity
  for (let i = 1; i < words.length - 1; i++) {
    for (let j = i + 1; j < words.length; j++) {
      const lines = [words.slice(0, i).join(" "), words.slice(i, j).join(" "), words.slice(j).join(" ")]
      const width = Math.max(...lines.map((l) => l.length))
      if (width < bestWidth) { best = lines; bestWidth = width }
    }
  }
  return best
}

/** The offer text: three bold lines, sized so the longest line fills the panel's width. */
function OfferText({ text, max = "calc(1.35rem + 10px)" }: { text: string; /** The largest the text may get; bigger banners allow more. */ max?: string }) {
  const lines = offerLines(text)
  const longest = Math.max(...lines.map((l) => l.length), 1)
  // Black-weight capitals are about 0.68em wide; 88cqw leaves a margin inside the panel.
  const size = `min(${max}, ${(96 / (longest * 0.68)).toFixed(1)}cqw)`
  return (
    <p style={{ fontSize: size }} className="w-full font-black leading-[1.15] tracking-tight uppercase [-webkit-text-stroke:1.2px_currentColor] [paint-order:stroke_fill]">
      {lines.map((l, i) => <span key={i} className="block whitespace-nowrap">{l}</span>)}
    </p>
  )
}

/** The text, button and offer panel for each banner size. The banner's height is set by whoever places it. */
const SIZE: Record<BannerSize, { text: string; title: string; subtitle: string; button: string; panel: string; offer: string }> = {
  small: { text: "gap-1 py-4 pr-2 pl-4", title: "text-[19px]", subtitle: "text-xs", button: "mt-2 h-8 px-4 text-xs", panel: "w-[40%] p-3", offer: "calc(1.35rem + 10px)" },
  medium: { text: "gap-1 py-4 pr-3 pl-4 md:gap-2 md:py-5 md:pr-4 md:pl-10", title: "text-xl md:text-4xl", subtitle: "text-xs md:text-base", button: "mt-2 h-8 px-4 text-xs md:mt-3 md:h-10 md:px-5 md:text-sm", panel: "w-[42%] p-4", offer: "3rem" },
  // Full screen width: on a wide screen the words start where the page's content starts.
  large: { text: "gap-1 py-4 pr-3 pl-5 md:gap-3 md:py-5 md:pr-4 md:pl-[max(2.5rem,calc((100vw-80rem)/2+1.5rem))]", title: "text-[22px] md:text-5xl", subtitle: "text-sm md:text-lg", button: "mt-2 h-9 px-5 text-sm md:mt-4 md:h-11 md:px-7 md:text-base", panel: "w-[45%] p-4 md:w-1/2", offer: "5.5rem" },
}

/**
 * One promo banner: a short title, a line of text and a button on the left, a picture on the right.
 * With a link the whole banner is tappable; the button is the visible cue for it.
 */
export function PromoBanner({ banner, className, look, size = "small" }: { banner: Omit<StoreBanner, "id">; className?: string; look?: number; size?: BannerSize }) {
  const product = look === undefined ? null : productStyle(look)
  const tone = BANNER_TONE_CLASS[banner.tone]
  const k = SIZE[size]
  const body = (
    <>
      <div className={cn("flex min-w-0 flex-1 flex-col items-start justify-center", k.text)}>
        <p className={cn("line-clamp-2 leading-[1.1] font-extrabold tracking-tight", k.title)}>{banner.title}</p>
        {banner.subtitle ? <p className={cn("line-clamp-2 leading-snug opacity-90", k.subtitle)}>{banner.subtitle}</p> : null}
        {banner.buttonLabel && banner.linkUrl ? (
          <span style={product?.button} className={cn("inline-flex items-center rounded-full font-bold", k.button, !product && tone.button)}>{banner.buttonLabel}</span>
        ) : null}
      </div>
      {banner.promoText || banner.imageUrl ? (
        // The offer side: a solid dark panel carrying the big offer text, with the picture (if any) faded behind it.
        <div style={product?.panel} className={cn("relative isolate flex shrink-0 items-center justify-center overflow-hidden text-center [container-type:inline-size]", k.panel, !product && "bg-foreground text-background")}>
          {banner.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={banner.imageUrl} alt="" loading="lazy" className={cn("absolute inset-0 -z-10 size-full object-cover", banner.promoText ? "opacity-30" : "opacity-100")} />
          ) : null}
          {banner.promoText ? <OfferText text={banner.promoText} max={k.offer} /> : null}
        </div>
      ) : (
        <div className="w-4 shrink-0" />
      )}
    </>
  )
  const base = cn("flex h-40 w-full overflow-hidden rounded-2xl border border-foreground/10", !product && tone.card, className)
  if (!banner.linkUrl) return <div className={base} style={product?.card}>{body}</div>
  return isExternalLink(banner.linkUrl) ? (
    <a href={banner.linkUrl} target="_blank" rel="noopener noreferrer" className={base} style={product?.card} aria-label={banner.title}>
      {body}
    </a>
  ) : (
    <Link href={banner.linkUrl} className={base} style={product?.card} aria-label={banner.title}>
      {body}
    </Link>
  )
}

/** A dot for each banner, with the one on show widened into a "1/5" count. Nothing is drawn for a single banner. */
export function BannerDots({ count, active, onSelect }: { count: number; active: number; onSelect: (i: number) => void }) {
  if (count < 2) return null
  return (
    <div className="mt-3 flex items-center justify-center gap-1.5" role="group" aria-label="Banner">
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          onClick={() => onSelect(i)}
          aria-label={`Banner ${i + 1} of ${count}`}
          aria-current={active === i ? "true" : undefined}
          className={cn(
            "flex items-center justify-center rounded-full transition-all",
            active === i ? "h-5 min-w-10 bg-primary px-2.5 text-xs leading-none font-semibold text-primary-foreground tabular-nums" : "size-1.5 bg-muted-foreground/30"
          )}
        >
          {active === i ? `${i + 1}/${count}` : null}
        </button>
      ))}
    </div>
  )
}

/**
 * Swipeable row of the restaurant's banners, shown under the search bar on the phone home screen, with a dot for each banner below it.
 * small: cards with the next one peeking in. medium: one banner at a time inside the page margins. large: one at a time, edge to edge.
 */
export function PromoBanners({ banners, size = "small", flush = false }: { banners: StoreBanner[]; size?: BannerSize; /** Large banners first on the page sit right under the strip, with the page card's rounded top. */ flush?: boolean }) {
  const list = useRef<HTMLUListElement>(null)
  const [active, setActive] = useState(0)
  if (banners.length === 0) return null

  // The banner whose left edge is nearest the start of the row is the one on show.
  const onScroll = () => {
    const el = list.current
    if (!el) return
    const items = Array.from(el.children) as HTMLElement[]
    const at = items.reduce((best, li, i) => (Math.abs(li.offsetLeft - el.scrollLeft - items[0].offsetLeft) < Math.abs(items[best].offsetLeft - el.scrollLeft - items[0].offsetLeft) ? i : best), 0)
    // At the far end the last banner may not reach the start, so the end of the row counts as the last one.
    setActive(el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 ? items.length - 1 : at)
  }
  const go = (i: number) => {
    const el = list.current
    const li = el?.children[i] as HTMLElement | undefined
    if (el && li) el.scrollTo({ left: li.offsetLeft - (el.children[0] as HTMLElement).offsetLeft, behavior: "smooth" })
  }

  return (
    <section aria-label="Offers" className={flush ? "-mt-2" : "mt-4"}>
      <ul ref={list} onScroll={onScroll} className={cn("flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden", size === "large" ? "" : "scroll-px-4 gap-3 px-4")}>
        {banners.map((b, i) => (
          <li key={b.id} className={cn("snap-start", size !== "small" || banners.length === 1 ? "w-full shrink-0" : "w-[86%] max-w-sm shrink-0")}>
            <PromoBanner banner={b} look={i} size={size} className={size === "large" ? cn("h-64 rounded-none border-x-0", flush && "rounded-t-3xl border-t-0") : size === "medium" ? "h-44" : undefined} />
          </li>
        ))}
      </ul>
      <BannerDots count={banners.length} active={active} onSelect={go} />
    </section>
  )
}
