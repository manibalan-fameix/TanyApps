"use client"

import { type StoreInfo, type StoreReview, StoreAbout, StoreReviews } from "@/components/restaurant/store/store-tabs"
import { STORE_CONTENT } from "@/components/restaurant/store/layout"
import { useWebStrip } from "@/components/restaurant/store/web-header"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

const TRIGGER = "h-11! flex-none rounded-full border-0 bg-muted! px-7 text-base font-semibold text-muted-foreground transition-colors after:hidden hover:text-foreground data-active:bg-foreground! data-active:text-background! data-active:shadow-md"

/** The Store info page: About and Reviews as two tabs. */
export function InfoTabs({ info, reviews, rating, write }: { info: StoreInfo; reviews: StoreReview[]; rating: { value: number; count: number } | null; write: "signed-in" | "signed-out" | "done" | "hidden" }) {
  const strip = useWebStrip()
  return (
    // A tab opens from its top, also when the last one was scrolled down.
    <Tabs defaultValue="about" onValueChange={() => window.scrollTo({ top: 0, behavior: "instant" })} className="gap-0">
      {/* The tabs sit in the same page width as the home page, centred. The rule under them still runs edge to edge.
          They stay pinned under the header: the phone's title bar, or the web header with its delivery strip. */}
      <div className={cn("sticky top-14 z-20 border-b border-border bg-background", strip ? "md:top-[7.5rem]" : "md:top-20")}>
        <div className={STORE_CONTENT}>
          <TabsList variant="line" className="h-[4.5rem]! w-full justify-center gap-3 bg-background py-3">
            <TabsTrigger value="about" className={TRIGGER}>About</TabsTrigger>
            <TabsTrigger value="reviews" className={TRIGGER}>Reviews{reviews.length ? ` (${rating?.count ?? reviews.length})` : ""}</TabsTrigger>
          </TabsList>
        </div>
      </div>
      <TabsContent value="about" className="text-sm">
        <StoreAbout info={info} rating={rating} />
      </TabsContent>
      <TabsContent value="reviews" className="mx-auto w-full max-w-3xl px-4 pt-5 text-sm sm:px-6">
        <StoreReviews reviews={reviews} rating={rating} write={write} />
      </TabsContent>
    </Tabs>
  )
}
