"use client"

import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useEffectEvent } from "react"

/** Opens a page's "add" form when it is reached with ?new=1 (from Quick Actions), then tidies the address so it can be opened again. */
export function useNewParam(open: () => void) {
  const wanted = useSearchParams().get("new") === "1"
  const pathname = usePathname()
  const router = useRouter()
  const openForm = useEffectEvent(open)
  useEffect(() => {
    if (!wanted) return
    openForm()
    router.replace(pathname, { scroll: false })
  }, [wanted, pathname, router])
}
