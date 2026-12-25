"use client"

import { useRef, useState } from "react"
import { InstagramIcon, PlayIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { PhotoCarousel } from "@/components/restaurant/store/photo-carousel"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { cn } from "@/lib/utils"

/** Photos of earlier jobs as a grid. A tap opens them large, to swipe through. */
export function PastWork({ photos, name }: { photos: string[]; name: string }) {
  const t = useT()
  const [open, setOpen] = useState<number | null>(null)
  return (
    <>
      <ul className="mt-4 grid grid-cols-3 gap-1.5 sm:gap-2">
        {photos.map((src, i) => (
          <li key={src}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-label={t("Open photo {n} of {count}", { n: i + 1, count: photos.length })}
              className="block aspect-square w-full overflow-hidden rounded-md bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" loading="lazy" className="size-full object-cover transition-transform duration-300 hover:scale-105 motion-reduce:transition-none" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={open !== null} onOpenChange={(next) => !next && setOpen(null)}>
        <DialogContent className="gap-0 overflow-hidden p-0 sm:max-w-xl">
          <DialogTitle className="sr-only">{t("Past work: {name}", { name })}</DialogTitle>
          {open !== null ? (
            photos.length > 1 ? (
              <PhotoCarousel photos={photos} name={name} start={open} imageClassName="aspect-4/5 object-contain" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={photos[0]} alt={name} className="block aspect-4/5 w-full bg-muted object-contain" />
            )
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  )
}

type Reel = { video: string; poster: string; link: string }

/** Upright videos of the work, side by side. One plays at a time, with sound, after a tap; each can also be opened on Instagram. */
export function Reels({ reels }: { reels: Reel[] }) {
  const t = useT()
  const list = useRef<HTMLUListElement>(null)
  const [playing, setPlaying] = useState<string | null>(null)

  function play(video: HTMLVideoElement) {
    // Pause the others first, so two never talk over each other.
    list.current?.querySelectorAll("video").forEach((v) => v !== video && v.pause())
    void video.play()
  }

  return (
    <ul ref={list} className="-mx-5 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-px-5 px-5 pb-1 [scrollbar-width:none] sm:-mx-7 sm:scroll-px-7 sm:px-7">
      {reels.map((r, i) => (
        <li key={r.video} className="grid w-[42%] max-w-52 shrink-0 snap-start content-start gap-2 sm:w-44">
          <div className="relative aspect-9/16 overflow-hidden rounded-lg bg-muted">
            <video
              src={r.video}
              poster={r.poster || undefined}
              playsInline
              preload={r.poster ? "none" : "metadata"}
              loop
              controls={playing === r.video}
              aria-label={t("Reel {n}", { n: i + 1 })}
              onPlay={() => setPlaying(r.video)}
              onPause={() => setPlaying((p) => (p === r.video ? null : p))}
              className="size-full object-cover"
            />
            {playing === r.video ? null : (
              <button
                type="button"
                aria-label={t("Play reel {n}", { n: i + 1 })}
                onClick={(e) => {
                  const video = e.currentTarget.parentElement?.querySelector("video")
                  if (video) play(video)
                }}
                className="absolute inset-0 flex items-center justify-center bg-gradient-to-t from-black/40 via-transparent to-transparent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <span className="flex size-12 items-center justify-center rounded-full bg-background/90 text-foreground shadow-md">
                  <HugeiconsIcon icon={PlayIcon} strokeWidth={2} className="size-5 translate-x-px fill-current" />
                </span>
              </button>
            )}
          </div>
          {r.link ? (
            <a href={r.link} target="_blank" rel="noreferrer" className={cn("flex items-center gap-1.5 text-[13px] font-medium text-muted-foreground hover:text-foreground")}>
              <HugeiconsIcon icon={InstagramIcon} strokeWidth={2} aria-hidden className="size-4" />
              {t("Watch on Instagram")}
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  )
}
