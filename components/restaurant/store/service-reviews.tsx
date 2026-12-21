"use client"

import { useEffect, useState } from "react"
import { StarIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { type ServiceReview, loadServiceReviews } from "@/app/(tenant)/sites/[dealer]/actions"
import { useT } from "@/components/i18n/i18n-provider"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { msg } from "@/lib/i18n/translate"

const SORTS = [
  { key: "newest", label: msg("Newest") },
  { key: "detailed", label: msg("Most detailed") },
  { key: "lowest", label: msg("Lowest rated") },
] as const
type Sort = (typeof SORTS)[number]["key"]

type Loaded = { stars: number[]; reviews: ServiceReview[]; more: boolean }

/** How customers rated one service, and what they wrote. Read when the service is opened, not with the whole shop. */
export function ServiceReviews({ itemId, rating }: { itemId: string; rating: { value: number; count: number } }) {
  const t = useT()
  const [sort, setSort] = useState<Sort>("newest")
  const [data, setData] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let current = true
    loadServiceReviews({ itemId, sort: "newest", offset: 0 })
      .then((res) => {
        if (!current) return
        if (res.ok) setData(res)
        else setFailed(true)
      })
      .catch(() => current && setFailed(true))
    return () => {
      current = false
    }
  }, [itemId])

  async function load(next: Sort, offset: number) {
    setBusy(true)
    setFailed(false)
    try {
      const res = await loadServiceReviews({ itemId, sort: next, offset })
      if (!res.ok) return setFailed(true)
      setSort(next)
      setData((d) => ({ ...res, reviews: offset && d ? [...d.reviews, ...res.reviews.filter((r) => !d.reviews.some((x) => x.id === r.id))] : res.reviews }))
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  const total = data?.stars.reduce((a, b) => a + b, 0) ?? 0
  return (
    <>
      <div className="mt-4 flex items-center gap-6 sm:gap-10">
        <div className="shrink-0">
          <p className="flex items-center gap-1.5 text-4xl font-bold tracking-tight">
            <HugeiconsIcon icon={StarIcon} strokeWidth={2} aria-hidden className="size-7 fill-current" />
            {rating.value.toFixed(1)}
          </p>
          <p className="mt-1 text-[13px] text-muted-foreground">{t.n(rating.count, "{n} rating", "{n} ratings")}</p>
        </div>
        <ul className="grid min-w-0 flex-1 gap-1.5">
          {[5, 4, 3, 2, 1].map((star, i) => {
            const n = data?.stars[i] ?? 0
            return (
              <li key={star} className="flex items-center gap-2.5 text-[13px] tabular-nums">
                <span className="flex w-7 shrink-0 items-center gap-1 font-medium">
                  <HugeiconsIcon icon={StarIcon} strokeWidth={2} aria-hidden className="size-3 fill-current" />
                  {star}
                </span>
                <Progress value={total ? (n / total) * 100 : 0} aria-label={t("{n} stars", { n: star })} className="min-w-0 flex-1 [&_[data-slot=progress-indicator]]:bg-foreground [&_[data-slot=progress-track]]:h-1.5" />
                <span className="w-8 shrink-0 text-right text-muted-foreground">{data ? n.toLocaleString("en-IN") : ""}</span>
              </li>
            )
          })}
        </ul>
      </div>

      {data && data.reviews.length > 1 ? (
        <div role="group" aria-label={t("Sort reviews")} className="mt-6 flex flex-wrap gap-2">
          {SORTS.map((s) => (
            <Button key={s.key} type="button" size="sm" variant={s.key === sort ? "default" : "outline"} aria-pressed={s.key === sort} disabled={busy} className="rounded-full" onClick={() => s.key !== sort && void load(s.key, 0)}>
              {t(s.label)}
            </Button>
          ))}
        </div>
      ) : null}

      {data ? (
        <ul className="mt-2 divide-y" aria-busy={busy}>
          {data.reviews.map((r) => (
            <li key={r.id} className="py-5 last:pb-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-[15px] font-semibold">{r.name}</p>
                  <time dateTime={r.date} className="text-[13px] text-muted-foreground">{new Date(r.date).toLocaleDateString(`${t.locale}-IN`, { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}</time>
                </div>
                <Badge variant="secondary" className="shrink-0">
                  <HugeiconsIcon icon={StarIcon} strokeWidth={2} aria-hidden className="fill-current" />
                  <span className="sr-only">{t("Rated {value} out of 5", { value: r.rating })}</span>
                  <span aria-hidden>{r.rating}</span>
                </Badge>
              </div>
              <p className="mt-2 text-sm leading-6 break-words whitespace-pre-line">{r.comment}</p>
              {r.photos.length ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {r.photos.map((src) => (
                    <a key={src} href={src} target="_blank" rel="noreferrer" className="block size-20 overflow-hidden rounded-md bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={t("Photo from {name}", { name: r.name })} loading="lazy" className="size-full object-cover" />
                    </a>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      ) : failed ? null : (
        <div className="mt-6 grid gap-3" aria-hidden>
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-2/3" />
        </div>
      )}

      {failed ? (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
          <p role="alert">{t("The reviews could not be loaded.")}</p>
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void load(sort, 0)}>{t("Try again")}</Button>
        </div>
      ) : data?.more ? (
        <Button type="button" variant="outline" className="mt-5 w-full" disabled={busy} onClick={() => void load(sort, data.reviews.length)}>{t("Show more reviews")}</Button>
      ) : null}
    </>
  )
}
