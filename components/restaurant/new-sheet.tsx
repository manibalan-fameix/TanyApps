"use client"

import { type CSSProperties, useState } from "react"

import { type BannerDestination, BannerForm, CouponForm } from "@/components/restaurant/simple-forms"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { useNewParam } from "@/hooks/use-new-param"

const COPY = {
  coupon: { button: "New coupon", title: "New coupon", body: "" },
  banner: { button: "New banner", title: "New banner", body: "Shown under the search bar on your home page." },
}

/** The "add" action for small lists: opens a side panel, like the edit panel on the cars list. */
export function NewSheet({ kind, destinations = [], storeTheme = {}, look = 0, disabled = false, visits = false, people = "Guests" }: { people?: "Guests" | "Customers"; kind: keyof typeof COPY; destinations?: BannerDestination[]; storeTheme?: CSSProperties; look?: number; disabled?: boolean; /** A professional who visits customers: picks the wording. */ visits?: boolean }) {
  const [open, setOpen] = useState(false)
  useNewParam(() => setOpen(!disabled))
  const c = COPY[kind]
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger disabled={disabled} render={<Button />}>{c.button}</SheetTrigger>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{c.title}</SheetTitle>
          <SheetDescription>{visits && kind === "coupon" ? "Customers enter the code when they book." : kind === "coupon" ? `${people} enter the code at checkout.` : c.body}</SheetDescription>
        </SheetHeader>
        <div className="px-6 pb-6">{kind === "coupon" ? <CouponForm visits={visits} onDone={() => setOpen(false)} /> : <BannerForm destinations={destinations} storeTheme={storeTheme} look={look} onDone={() => setOpen(false)} />}</div>
      </SheetContent>
    </Sheet>
  )
}
