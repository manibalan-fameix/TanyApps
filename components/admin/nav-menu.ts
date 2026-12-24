import type { IconSvgElement } from "@hugeicons/react"

type MenuPage = { title: string; url: string }

/** One row of the left menu: a page of its own, or (with `pages`) a row that opens to show its pages. */
export type MenuEntry = {
  title: string
  icon: IconSvgElement
  /** Where the row goes. Absent on a row that only opens. */
  url?: string
  pages?: MenuPage[]
  /** Other addresses that belong to this row, such as every settings page. */
  covers?: string[]
  /** Pages (this row's, or one inside it) that show the count of returns waiting for the shop. */
  badge?: { kind: "returns"; url: string }
  /** Drawn in the moving Jarvis gradient (Tozy). */
}

/** Rows between two divider lines. */
export type MenuBlock = MenuEntry[]

type Page = MenuPage & { icon: IconSvgElement; badge?: "returns"; items?: MenuPage[] }

/** A row in a layout: the address of a page, or a named row holding several. `first` renames its first page ("All orders"). */
export type MenuLayout = (string | { title: string; icon: IconSvgElement; urls: string[]; first?: string })[][]

/**
 * Arranges a backend's pages into the short left menu. Pages the business does not have are left out, and a row left with one
 * page becomes that page. A page with its own sub-pages (Settings) is one plain row: its home page lists them.
 */
export function buildMenu(pages: Page[], layout: MenuLayout): MenuBlock[] {
  const byUrl = new Map(pages.map((p) => [p.url, p]))
  const single = (p: Page): MenuEntry => ({
    title: p.title,
    icon: p.icon,
    url: p.url,
    covers: p.items?.map((i) => i.url),
    badge: p.badge && { kind: p.badge, url: p.url },
  })
  return layout
    .map((block) =>
      block.flatMap((row): MenuEntry[] => {
        if (typeof row === "string") {
          const page = byUrl.get(row)
          return page ? [single(page)] : []
        }
        const found = row.urls.flatMap((u) => byUrl.get(u) ?? [])
        if (found.length < 2) return found.map(single)
        const badged = found.find((p) => p.badge)
        return [
          {
            title: row.title,
            icon: row.icon,
            pages: found.map((p, i) => ({ title: i === 0 && row.first ? row.first : p.title, url: p.url })),
            badge: badged?.badge && { kind: badged.badge, url: badged.url },
          },
        ]
      })
    )
    .filter((block) => block.length)
}

/** The one address in the menu the open page belongs to: the longest match, so a page inside a section still lights its row. */
export function currentMenuUrl(menu: MenuBlock[], pathname: string): string | undefined {
  return menu
    .flat()
    .flatMap((e) => [...(e.url ? [e.url] : []), ...(e.covers ?? []), ...(e.pages ?? []).map((p) => p.url)])
    .filter((url) => pathname === url || (url !== "/super" && pathname.startsWith(`${url}/`)))
    .sort((a, b) => b.length - a.length)[0]
}

/** Whether an address from `currentMenuUrl` sits in this row. */
export const inEntry = (entry: MenuEntry, url: string | undefined) =>
  url !== undefined && (entry.url === url || Boolean(entry.covers?.includes(url)) || Boolean(entry.pages?.some((p) => p.url === url)))
