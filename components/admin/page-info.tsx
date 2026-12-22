"use client"

import { InformationCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"

/** The "i" beside a page title. It opens what the page is for in a sheet from the bottom, so the page itself starts with its content. */
export function PageInfo({ title, text }: { title: string; text: string }) {
  return (
    <Sheet>
      <SheetTrigger render={<Button variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground" aria-label={`About ${title}`} />}>
        <HugeiconsIcon icon={InformationCircleIcon} strokeWidth={2} className="size-5" />
      </SheetTrigger>
      <SheetContent side="bottom" className="mx-auto max-w-xl rounded-t-4xl md:pb-4">
        <SheetHeader className="pr-16">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="text-base wrap-anywhere">{text}</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  )
}
