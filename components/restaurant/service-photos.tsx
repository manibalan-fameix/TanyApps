"use client"

import { type Dispatch, type SetStateAction, useRef, useState } from "react"
import { Delete02Icon, Image01Icon, ImageUpload01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { requestImageUpload } from "@/app/(admin)/(shell)/menu/actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { resizeToJpeg } from "@/lib/image/resize"
import { MAX_PHOTOS } from "@/lib/restaurant/menu"
import { toast } from "@/lib/toast"

const MAX_EDGE = 1280

async function upload(file: File): Promise<string> {
  const { blob } = await resizeToJpeg(file, MAX_EDGE)
  const target = await requestImageUpload("menu")
  if (!target.ok) throw new Error(target.error)
  const res = await fetch(target.url, { method: target.method, headers: target.headers, body: blob })
  if (!res.ok) throw new Error("Upload failed.")
  return target.publicUrl
}

/** Several photos for one service or clothing piece. The first is the cover; customers swipe through the rest. Nothing is kept until the form is saved. */
export function ServicePhotos({ value, onChange, max = MAX_PHOTOS, cover = true, label = "photos" }: { value: string[]; onChange: Dispatch<SetStateAction<string[]>>; max?: number; /** False for a plain gallery: no cover badge and no Make cover. */ cover?: boolean; /** What the button adds, like "photos of past work". */ label?: string }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const room = max - value.length
  const MAX = max

  async function pick(list: FileList | null) {
    const images = [...(list ?? [])].filter((f) => f.type.startsWith("image/"))
    if (images.length === 0) {
      if (list?.length) toast.error("Choose image files.")
      return
    }
    if (images.length > room) toast.warning(`You can add ${MAX} photos. The rest were left out.`)
    setBusy(true)
    let failed = 0
    let problem = ""
    for (const file of images.slice(0, room)) {
      try {
        const url = await upload(file)
        onChange((all) => [...all, url])
      } catch (e) {
        failed++
        problem = e instanceof Error ? e.message : ""
      }
    }
    setBusy(false)
    if (failed) toast.error(`${failed} ${failed === 1 ? "photo" : "photos"} could not be uploaded. ${problem}`.trim())
  }

  return (
    <div className="grid gap-3">
      {value.length ? (
        <ul className="grid grid-cols-3 gap-3">
          {value.map((url, i) => (
            <li key={url} className="grid gap-1.5">
              <div className="relative aspect-5/4 overflow-hidden rounded-lg border bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Photo ${i + 1}`} className="size-full object-cover" />
                {cover && i === 0 ? <Badge className="absolute bottom-1.5 left-1.5">Cover</Badge> : null}
                <Button type="button" variant="secondary" size="icon-sm" className="absolute top-1.5 right-1.5" aria-label={`Remove photo ${i + 1}`} onClick={() => onChange((all) => all.filter((u) => u !== url))}>
                  <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                </Button>
              </div>
              {cover && i > 0 ? (
                <Button type="button" variant="ghost" size="sm" onClick={() => onChange((all) => [url, ...all.filter((u) => u !== url)])}><HugeiconsIcon icon={Image01Icon} strokeWidth={2} data-icon="inline-start" />
                  Make cover
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Button type="button" variant="outline" size="sm" className="w-fit" disabled={busy || room <= 0} onClick={() => input.current?.click()}>
        <HugeiconsIcon icon={ImageUpload01Icon} strokeWidth={2} />
        {busy ? "Uploading..." : value.length ? `Add more ${label} (${value.length} of ${MAX})` : `Add ${label}`}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label="Choose photos"
        onChange={(e) => {
          void pick(e.target.files).finally(() => {
            if (input.current) input.current.value = ""
          })
        }}
      />
    </div>
  )
}
