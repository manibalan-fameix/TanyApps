"use client"

import { useTheme } from "next-themes"
import { HugeiconsIcon } from "@hugeicons/react"
import { Moon02Icon, Sun03Icon } from "@hugeicons/core-free-icons"

import { Button } from "@/components/ui/button"

/** Light or dark. `bar` is the plain 32px icon button of the store backend's top bar. */
export function ThemeToggle({ bar = false }: { bar?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <Button
      variant={bar ? "ghost" : "outline"}
      size={bar ? "icon-sm" : "icon"}
      className={bar ? "rounded-4xl" : undefined}
      aria-label="Toggle theme"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
    >
      {/* Both are drawn and CSS picks one: the server cannot know the theme, and a mismatch redraws the whole screen. */}
      <HugeiconsIcon icon={Sun03Icon} strokeWidth={bar ? 2 : undefined} className={bar ? "hidden size-[17px] dark:block" : "hidden dark:block"} />
      <HugeiconsIcon icon={Moon02Icon} strokeWidth={bar ? 2 : undefined} className={bar ? "size-[17px] dark:hidden" : "dark:hidden"} />
    </Button>
  )
}
