"use client"

import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import { useStorePathname } from "@/components/restaurant/store/store-path"
import { useRouter } from "next/navigation"
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { cn } from "@/lib/utils"
import { useStoreTerms } from "@/components/restaurant/store/terms-context"

const TITLES: Record<string, string> = {
  offers: msg("Offers"),
  about: msg("Our story"),
  contact: msg("Contact"),
  favourites: msg("Saved"),
  cart: msg("Cart"),
  search: msg("Search"),
  info: msg("Store info"),
  "track-order": msg("Track order"),
  checkout: msg("Checkout"),
  addresses: msg("Saved addresses"),
  account: msg("Account"),
  "book-table": msg("Book a table"),
  profile: msg("Profile"),
  o: msg("Track order"),
}
/** A professional takes bookings, not orders. */
const VISIT_TITLES: Record<string, string> = { "track-order": msg("Find my booking"), o: msg("Home visit") }

/** Phone top bar for the inner pages: just the page title (the cart lives in the bottom bar). The home, categories and category pages have their own headers. */
export function StoreHeader() {
  const t = useT()
  const terms = useStoreTerms()
  const pathname = useStorePathname()
  const router = useRouter()

  // The phone home, categories and category pages have their own header or search bar.
  if (pathname === "/" || pathname === "/rent" || pathname === "/menu" || pathname.startsWith("/category/")) return null

  const first = pathname.split("/")[1] ?? ""
  const title = first === "menu" ? t(terms.catalogue) : first === "dish" ? t(terms.item).replace(/^./, (c) => c.toUpperCase()) : (terms.online && first === "o") || pathname.startsWith("/book-table/") ? t("Your booking") : terms.visits && VISIT_TITLES[first] ? t(VISIT_TITLES[first]) : TITLES[first] ? t(TITLES[first]) : first.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())

  // Profile and the shop info page are reached from the home header, so they get a way back.
  const back = first === "profile" || first === "addresses" || first === "info" || first === "cart" || first === "checkout" || first === "book-table"

  return (
    <>
      <header className="fixed inset-x-0 top-[var(--demo-top,0px)] z-50 flex h-14 items-center gap-3 border-b border-border bg-background/95 px-4 backdrop-blur md:hidden">
        {back ? (
          <button
            type="button"
            aria-label={t("Back")}
            onClick={() => (window.history.length > 1 ? router.back() : router.push("/"))}
            className="-ml-2 inline-flex size-10 shrink-0 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={2} className="size-6" />
          </button>
        ) : null}
        <h1 className={cn("truncate font-extrabold tracking-tight", first === "cart" || first === "checkout" ? "text-[22px]" : "text-2xl")}>{title}</h1>
      </header>
      <div className="h-14 md:hidden" aria-hidden="true" />
    </>
  )
}
