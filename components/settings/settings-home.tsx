"use client"

import { DataTableSearch } from "@/components/data-table/data-table-search"
import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import Link from "next/link"
import { useState } from "react"


export type SettingsSection = { title: string; links: { title: string; description: string; url: string }[] }

/** Every settings page in one place: a search box, then a card of links for each subject. */
export function SettingsHome({ sections }: { sections: SettingsSection[] }) {
  const [search, setSearch] = useState("")
  const term = search.trim().toLowerCase()
  const shown = sections
    .map((s) => ({ ...s, links: s.links.filter((l) => !term || `${s.title} ${l.title} ${l.description}`.toLowerCase().includes(term)) }))
    .filter((s) => s.links.length > 0)
  return (
    <>
      <DataTableSearch value={search} onChange={setSearch} placeholder="Search settings" className="h-9 sm:w-full" />
      {shown.map((s) => (
        <section key={s.title} className="grid gap-3">
          <h2 className="type-subsection">{s.title}</h2>
          <ul className="card-surface divide-y overflow-hidden">
            {s.links.map((l) => (
              <li key={l.url}>
                <Link href={l.url} className="flex items-center justify-between gap-4 px-6 py-4 active:bg-muted max-md:px-4 transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted">
                  <span className="grid min-w-0 gap-0.5">
                    <span className="text-sm font-medium">{l.title}</span>
                    <span className="text-xs text-muted-foreground">{l.description}</span>
                  </span>
                  <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {shown.length === 0 ? <p className="py-12 text-center text-sm text-muted-foreground">No settings match “{search.trim()}”.</p> : null}
    </>
  )
}
