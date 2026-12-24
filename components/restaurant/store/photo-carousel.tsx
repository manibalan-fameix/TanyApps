"use client"

import { useEffect, useState } from "react"

import { useT } from "@/components/i18n/i18n-provider"
import { Carousel, type CarouselApi, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from "@/components/ui/carousel"
import { cn } from "@/lib/utils"

/**
 * Photos the customer swipes through, with dots, and arrows where there is a mouse. `wrap` puts a link around each photo (the
 * card opens the service); a swipe never counts as a tap. Only drawn for two photos or more.
 */
export function PhotoCarousel({ photos, name, className, imageClassName, wrap = (image) => image, start = 0 }: { photos: string[]; name: string; className?: string; imageClassName: string; wrap?: (image: React.ReactNode, index: number) => React.ReactNode; /** The photo shown first. */ start?: number }) {
  const t = useT()
  const [api, setApi] = useState<CarouselApi>()
  const [current, setCurrent] = useState(start)

  useEffect(() => {
    if (!api) return
    const onSelect = () => setCurrent(api.selectedScrollSnap())
    api.on("select", onSelect)
    return () => {
      api.off("select", onSelect)
    }
  }, [api])

  const arrow = "hidden bg-background/90 opacity-0 shadow-sm transition-opacity group-hover/photos:opacity-100 focus-visible:opacity-100 disabled:opacity-0! [@media(hover:hover)]:inline-flex"
  return (
    <Carousel setApi={setApi} opts={{ align: "start", startIndex: start }} aria-label={t("Photos of {name}", { name })} className={cn("group/photos overflow-hidden bg-muted", className)}>
      <CarouselContent className="ml-0">
        {photos.map((src, i) => (
          <CarouselItem key={src} className="pl-0">
            {wrap(
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt={i === 0 ? name : `${name} ${i + 1}`} loading="lazy" draggable={false} className={cn("block w-full object-cover", imageClassName)} />,
              i,
            )}
          </CarouselItem>
        ))}
      </CarouselContent>
      <CarouselPrevious aria-label={t("Previous photo")} className={cn(arrow, "left-2")} />
      <CarouselNext aria-label={t("Next photo")} className={cn(arrow, "right-2")} />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-2.5 flex justify-center">
        <span className="flex items-center gap-1.5 rounded-full bg-foreground/40 px-2 py-1.5">
          {photos.map((src, i) => (
            <span key={src} className={cn("h-1.5 rounded-full bg-background transition-all", i === current ? "w-4" : "w-1.5 opacity-60")} />
          ))}
        </span>
      </div>
    </Carousel>
  )
}
