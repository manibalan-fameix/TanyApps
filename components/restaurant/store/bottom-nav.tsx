"use client"

import { useStoreTerms } from "@/components/restaurant/store/terms-context"

import { useT } from "@/components/i18n/i18n-provider"
import { msg } from "@/lib/i18n/translate"
import Link from "next/link"
import { Fragment } from "react"
import { useStorePathname } from "@/components/restaurant/store/store-path"
import {
  CalendarCheckIn01Icon,
  FavouriteIcon,
  GridViewIcon,
  Home01Icon,
  ShoppingCart01Icon,
  Store01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { LanguageSwitcher } from "@/components/i18n/language-switcher"
import { useCart } from "@/components/restaurant/cart-provider"
import type { Locale } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

const INFO = { href: "/info", label: msg("Info"), icon: Store01Icon }
/** Shops that run the monthly-groceries offer swap Info for it; their Info page stays reachable from the shop name at the top. */
const MONTHLY = { href: "/monthly", label: msg("Monthly"), icon: CalendarCheckIn01Icon }

const items = (monthly: boolean) => [
  { href: "/", label: msg("Home"), icon: Home01Icon },
  { href: "/menu", label: msg("Categories"), icon: GridViewIcon },
  monthly ? MONTHLY : INFO,
  { href: "/favourites", label: msg("Saved"), icon: FavouriteIcon },
  { href: "/cart", label: msg("Cart"), icon: ShoppingCart01Icon },
]

/** Phone-only bottom bar: five tabs, with the language menu beside Cart when the shop offers more than one language. */
export function StoreBottomNav({ monthly = false, languages = [] }: { monthly?: boolean; languages?: Locale[] }) {
  const t = useT()
  const pathname = useStorePathname()
  const cart = useCart()
  const { fashion } = useStoreTerms()
  // Checkout, table booking and a clothing piece have their own pinned bar at the bottom, so the tab bar steps aside there.
  if (pathname.startsWith("/checkout") || pathname === "/cart" || pathname === "/book-table" || (fashion && pathname.startsWith("/dish/"))) return null
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 pb-[var(--safe-area-inset-bottom)] backdrop-blur md:hidden"
      aria-label={t("Mobile navigation")}
    >
      <ul className={cn("grid h-16", languages.length > 1 ? "grid-cols-6" : "grid-cols-5")}>
        {items(monthly).map((item) => {
          const on =
            item.href === "/"
              ? pathname === "/" || pathname === "/rent"
              : item.href === "/menu"
                ? pathname.startsWith("/menu") ||
                  pathname.startsWith("/category")
                : pathname.startsWith(item.href)
          return (
            <Fragment key={item.href}>
            {item.href === "/cart" && languages.length > 1 ? (
              <li className="flex min-w-0">
                <LanguageSwitcher offered={languages} tab className="h-full min-w-0 flex-1 flex-col gap-1 rounded-none px-0 text-[11px] font-normal text-muted-foreground" />
              </li>
            ) : null}
            <li className="flex min-w-0">
              <Link
                href={item.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 transition-colors",
                  // Six tabs need slightly smaller words to fit.
                  languages.length > 1 ? "text-[11px]" : "text-xs",
                  on ? "bg-muted font-semibold text-info" : "text-muted-foreground"
                )}
              >
                <HugeiconsIcon
                  icon={item.icon}
                  strokeWidth={2}
                  className={cn(
                    "size-5",
                    on && "[&_path]:fill-current"
                  )}
                />
                <span className="max-w-full truncate">{t(item.label)}</span>
                {on ? (
                  <span
                    aria-hidden
                    className="absolute inset-x-0 bottom-0 h-[3px] bg-info"
                  />
                ) : null}
                {item.href === "/cart" && cart.count > 0 ? (
                  <span className="absolute top-1.5 left-1/2 ml-2 flex min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">
                    {cart.count}
                  </span>
                ) : null}
              </Link>
            </li>
            </Fragment>
          )
        })}
      </ul>
    </nav>
  )
}
