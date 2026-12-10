"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react"

type Shortlist = { ids: string[]; has: (id: string) => boolean; toggle: (id: string) => void; ready: boolean }

const ShortlistContext = createContext<Shortlist | null>(null)

const keyFor = (slug: string) => `tany-shortlist:${slug}`

/** The cars a buyer has hearted in this showroom, kept in this browser only (no sign-in needed), newest first. */
export function ShortlistProvider({ slug, children }: { slug: string; children: React.ReactNode }) {
  const [ids, setIds] = useState<string[]>([])
  const [ready, setReady] = useState(false)

  // Read after mount so the server and first client render match.
  useEffect(() => {
    try {
      const saved = JSON.parse(window.localStorage.getItem(keyFor(slug)) ?? "[]")
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setIds(saved.filter((v): v is string => typeof v === "string"))
    } catch {
      // A broken saved value starts the list again.
    }
    setReady(true)
  }, [slug])

  const toggle = useCallback(
    (id: string) => {
      setIds((current) => {
        const next = current.includes(id) ? current.filter((v) => v !== id) : [id, ...current]
        try {
          window.localStorage.setItem(keyFor(slug), JSON.stringify(next))
        } catch {
          // Private browsing can refuse storage; the heart still works for this visit.
        }
        return next
      })
    },
    [slug]
  )

  const value = useMemo(() => ({ ids, has: (id: string) => ids.includes(id), toggle, ready }), [ids, toggle, ready])
  return <ShortlistContext.Provider value={value}>{children}</ShortlistContext.Provider>
}

/** The showroom's shortlist, or a do-nothing one outside the motors storefront (for example the admin's previews). */
export function useShortlist(): Shortlist {
  return useContext(ShortlistContext) ?? { ids: [], has: () => false, toggle: () => {}, ready: true }
}
