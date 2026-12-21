"use client"

import type { ComponentProps, CSSProperties } from "react"
import { useT } from "@/components/i18n/i18n-provider"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowRight01Icon, ShoppingCart01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useCart } from "@/components/restaurant/cart-provider"
import { CartPage } from "@/components/restaurant/store/cart-page"
import { useStoreAccount } from "@/components/restaurant/store/web-header"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card"
import { formatRupees } from "@/lib/restaurant/menu"

/** The bar shows once something is in the cart, except where the page has its own primary action. */
function useCartBarVisible() {
  const pathname = usePathname()
  const cart = useCart()
  return cart.count > 0 && !pathname.startsWith("/checkout") && !pathname.startsWith("/cart") && !pathname.startsWith("/monthly") && !pathname.startsWith("/book-table")
}

/** Empty room at the very end of the page while the bar floats, so the last line ("Powered by") can scroll clear of it. */
export function ViewCartBarSpacer() {
  return useCartBarVisible() ? <div aria-hidden className="h-20 md:h-[5.5rem]" /> : null
}

/**
 * Floating "View Cart" pill once something is in the cart. Hidden where the page has its own primary action. With a mouse, hovering it
 * floats the cart screen up above it; a tap or click opens the cart page.
 */
export function ViewCartBar({ themeVars, ...shop }: Omit<ComponentProps<typeof CartPage>, "signedIn" | "popup"> & { themeVars: CSSProperties }) {
  const account = useStoreAccount()
  const cart = useCart()
  const t = useT()
  if (!useCartBarVisible()) return null
  return (
    <div className="fixed bottom-[calc(4.75rem+var(--safe-area-inset-bottom,0px))] left-1/2 z-50 w-[min(17rem,calc(100%-2rem))] -translate-x-1/2 rounded-xl bg-info p-1 shadow-2xl md:bottom-5">
      <HoverCard>
      <HoverCardTrigger delay={150} closeDelay={250} render={<Link href="/cart" />} aria-label={t.n(cart.count, "View cart with {n} item", "View cart with {n} items")} className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg px-3 py-2 text-background">
        <span className="flex size-9 items-center justify-center rounded-full bg-background text-info">
          <HugeiconsIcon icon={ShoppingCart01Icon} strokeWidth={2} className="size-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-lg leading-none font-semibold">{t("View Cart")}</span>
          <span className="mt-1 block text-xs font-medium">
            {t.n(cart.count, "{n} item", "{n} items")} · {formatRupees(cart.subtotal)}
          </span>
        </span>
        <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-5" />
      </HoverCardTrigger>
        {/* Drawn outside the shop's page, so it carries the shop's colours itself. */}
        <HoverCardContent
          side="top"
          sideOffset={12}
          alignOffset={0}
          style={themeVars}
          className="flex max-h-[min(38rem,calc(var(--available-height)-1rem))] w-[min(28rem,calc(100vw-2rem))] flex-col overflow-hidden p-0 shadow-2xl duration-300 ease-out data-closed:duration-150 data-[side=top]:slide-in-from-bottom-8 data-closed:slide-out-to-bottom-4 motion-reduce:animate-none!"
        >
          <CartPage {...shop} signedIn={account.signedIn ?? false} popup />
        </HoverCardContent>
      </HoverCard>
    </div>
  )
}
