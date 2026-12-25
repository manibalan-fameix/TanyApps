// A column with no id crashes the whole list ("Columns require an id when using an accessorFn"). Computed columns have no
// `field`, so the shared grid must still give them one.
import { createElement } from "react"
import { renderToString } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

import { DataGrid } from "../components/data-table/data-grid"

vi.mock("next/navigation", () => ({ useRouter: () => ({ push() {}, refresh() {} }), usePathname: () => "/", useSearchParams: () => new URLSearchParams() }))

describe("data grid columns", () => {
  it("draws computed columns that have only a heading", () => {
    const html = renderToString(
      createElement(DataGrid<{ id: string; a: number; b: number }>, {
        rows: [{ id: "1", a: 640, b: 2 }],
        columns: [
          { headerName: "Sales", filter: "number", valueGetter: ({ data }) => (data ? data.a : 0) },
          { headerName: "Listings", valueGetter: ({ data }) => (data ? data.b : 0) },
        ],
        searchPlaceholder: "Search",
        noMatches: "None",
      }),
    )
    for (const text of ["Sales", "Listings", "640"]) expect(html).toContain(text)
  })
})
