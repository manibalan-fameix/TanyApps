"use client"

import { useEffect, useRef } from "react"

/**
 * The "Demo prepared by Tany" line on a sample shop. It sits at the top of the page and scrolls away with it.
 * The shop's fixed headers start below it through --demo-top: the strip's height while the page is at the top,
 * shrinking to 0 as it scrolls off, so a header never covers it and never leaves a gap.
 */
export function DemoStrip({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const strip = ref.current
    const shop = strip?.parentElement
    if (!strip || !shop) return
    const on = () => shop.style.setProperty("--demo-top", `${Math.max(0, strip.offsetHeight - window.scrollY)}px`)
    on()
    window.addEventListener("scroll", on, { passive: true })
    window.addEventListener("resize", on)
    return () => {
      window.removeEventListener("scroll", on)
      window.removeEventListener("resize", on)
    }
  }, [])
  return (
    <p ref={ref} role="note" className="flex h-7 items-center justify-center bg-foreground px-3 text-center text-[11px] font-medium text-background sm:text-xs">
      <span className="truncate">{text}</span>
    </p>
  )
}
