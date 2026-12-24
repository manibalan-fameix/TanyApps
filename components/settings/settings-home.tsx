"use client"

import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"

import type { SettingsSection } from "@/components/settings/sections"
import { useEffect, useRef, useState } from "react"

const anchor = (title: string) =>
  `settings-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`


/** Every settings page in one place (the header search finds them too): a card for each subject with its pages as tiles, three to a row on a wide screen. */
export function SettingsHome({ sections }: { sections: SettingsSection[] }) {
  const shown = sections.filter((s) => s.links.length > 0)
  const ids = shown.map((s) => anchor(s.title)).join(",")
  const [active, setActive] = useState<string | null>(null)

  const pinned = useRef<string | null>(null)

  // Like shadcn's "On This Page": the last group whose top has passed under the top bar is lit; at the bottom of the
  // page, the last group. A clicked link stays lit until the user scrolls by hand.
  useEffect(() => {
    const list = ids ? ids.split(",") : []
    function update() {
      if (pinned.current) return
      const els = list
        .map((id) => document.getElementById(id))
        .filter((el): el is HTMLElement => Boolean(el))
      if (els.length === 0) return
      const last = els[els.length - 1].getBoundingClientRect()
      // Scrolled to the end: the last group can never reach the top, so light it here.
      if (
        last.bottom <= window.innerHeight + 2 &&
        els[0].getBoundingClientRect().top < 0
      )
        return setActive(els[els.length - 1].id)
      setActive(
        (els.findLast((el) => el.getBoundingClientRect().top <= 120) ?? els[0])
          .id
      )
    }
    const release = () => {
      pinned.current = null
    }
    update()
    window.addEventListener("scroll", update, { capture: true, passive: true })
    window.addEventListener("resize", update)
    for (const ev of ["wheel", "touchmove", "keydown"] as const)
      window.addEventListener(ev, release, { passive: true })
    return () => {
      window.removeEventListener("scroll", update, { capture: true })
      window.removeEventListener("resize", update)
      for (const ev of ["wheel", "touchmove", "keydown"] as const)
        window.removeEventListener(ev, release)
    }
  }, [ids])

  function go(id: string) {
    pinned.current = id
    setActive(id)
    document
      .getElementById(id)
      ?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_12rem] xl:gap-10">
      <div className="grid min-w-0 content-start gap-6">
        {shown.map((s) => (
          <section
            key={s.title}
            id={anchor(s.title)}
            className="grid scroll-mt-24 gap-5 card-surface p-6 max-md:p-4"
          >
            <h2 className="type-section">{s.title}</h2>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {s.links.map((l) => (
                <li key={l.url} className="flex">
                  <Link
                    href={l.url}
                    className="flex w-full items-center gap-3 rounded-xl border p-4 transition-colors outline-none hover:bg-muted/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:bg-muted"
                  >
                    <HugeiconsIcon
                      icon={l.icon}
                      strokeWidth={2}
                      className="size-5 shrink-0 self-start text-primary"
                    />
                    <span className="grid min-w-0 flex-1 gap-0.5">
                      <span className="text-sm font-medium">{l.title}</span>
                      {l.description ? (
                        <span className="text-xs text-muted-foreground">
                          {l.description}
                        </span>
                      ) : null}
                    </span>
                    <HugeiconsIcon
                      icon={ArrowRight01Icon}
                      strokeWidth={2}
                      className="size-4 shrink-0 text-muted-foreground"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {shown.length > 1 ? (
        <nav
          aria-label="On this page"
          className="sticky top-20 hidden self-start xl:grid xl:gap-3"
        >
          <p className="text-xs font-medium text-muted-foreground">
            On this page
          </p>
          <ul className="grid gap-2.5 text-sm">
            {shown.map((s) => {
              const id = anchor(s.title)
              const on = (active ?? anchor(shown[0].title)) === id
              return (
                <li key={id}>
                  <a
                    href={`#${id}`}
                    aria-current={on ? "location" : undefined}
                    onClick={(e) => (e.preventDefault(), go(id))}
                    className={
                      on
                        ? "font-medium text-foreground"
                        : "text-muted-foreground transition-colors hover:text-foreground"
                    }
                  >
                    {s.title}
                  </a>
                </li>
              )
            })}
          </ul>
        </nav>
      ) : null}
    </div>
  )
}
