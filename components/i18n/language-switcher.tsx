"use client"

import { useRouter } from "next/navigation"
import { LanguageSquareIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { LOCALE_NAMES, type Locale, STORE_LOCALE_COOKIE } from "@/lib/i18n/config"
import { cn } from "@/lib/utils"

/** The customer's language menu. The choice is a cookie, so shop links stay the same in every language. Hidden when the shop offers one language. */
export function LanguageSwitcher({ offered, className, compact = false, tab = false }: { offered: Locale[]; className?: string; /** Icon only, for tight headers. */ compact?: boolean; /** Icon over the language name, for the phone's bottom bar. */ tab?: boolean }) {
  const router = useRouter()
  const t = useT()
  if (offered.length < 2) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button type="button" variant="ghost" size={compact ? "icon" : "sm"} aria-label={t("Change language")} className={cn(className)} />}>
        <HugeiconsIcon icon={LanguageSquareIcon} strokeWidth={2} className={compact ? "size-6" : tab ? "size-5" : undefined} />
        {compact ? null : <span lang={t.locale} className={tab ? "max-w-full truncate" : undefined}>{LOCALE_NAMES[t.locale].label}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-40">
        <DropdownMenuRadioGroup
          value={t.locale}
          onValueChange={(next) => {
            document.cookie = `${STORE_LOCALE_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax`
            router.refresh()
          }}
        >
          {offered.map((l) => (
            <DropdownMenuRadioItem key={l} value={l} lang={l} closeOnClick>
              {LOCALE_NAMES[l].label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
