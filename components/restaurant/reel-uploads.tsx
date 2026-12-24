"use client"

import { type Dispatch, type SetStateAction, useRef, useState } from "react"
import { Delete02Icon, VideoReplayIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { requestImageUpload, requestReelUpload } from "@/app/(admin)/(shell)/menu/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { GUIDE_LIMITS } from "@/lib/restaurant/menu"
import { MAX_REEL_BYTES, REEL_VIDEO_TYPES } from "@/lib/restaurant/service-media"
import { newRowId } from "@/lib/restaurant/service-guide"
import { toast } from "@/lib/toast"

export type ReelRow = { id: string; video: string; poster: string; link: string }

const POSTER_EDGE = 720

/** A still from about half a second into the video, as a JPEG, so the reel shows a picture before it plays. Null if the browser cannot read the video. */
async function posterOf(file: File): Promise<Blob | null> {
  const src = URL.createObjectURL(file)
  try {
    const video = document.createElement("video")
    video.muted = true
    video.playsInline = true
    video.preload = "auto"
    video.src = src
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve()
      video.onerror = () => reject(new Error("unreadable"))
    })
    video.currentTime = Math.min(0.5, (video.duration || 1) / 2)
    await new Promise<void>((resolve) => (video.onseeked = () => resolve()))
    const scale = Math.min(1, POSTER_EDGE / Math.max(video.videoWidth, video.videoHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height)
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", 0.82))
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(src)
  }
}

async function upload(file: File): Promise<{ video: string; poster: string }> {
  const target = await requestReelUpload({ contentType: file.type, size: file.size })
  if (!target.ok) throw new Error(target.error)
  const res = await fetch(target.url, { method: target.method, headers: target.headers, body: file })
  if (!res.ok) throw new Error("Upload failed.")
  let poster = ""
  const still = await posterOf(file)
  if (still) {
    const spot = await requestImageUpload("menu")
    if (spot.ok && (await fetch(spot.url, { method: spot.method, headers: spot.headers, body: still })).ok) poster = spot.publicUrl
  }
  return { video: target.publicUrl, poster }
}

/** Short videos of the work, each with an optional link to the same reel on Instagram. Nothing is kept until the form is saved. */
export function ReelUploads({ value, onChange }: { value: ReelRow[]; onChange: Dispatch<SetStateAction<ReelRow[]>> }) {
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const room = GUIDE_LIMITS.reels - value.length
  const set = (id: string, part: Partial<ReelRow>) => onChange((all) => all.map((r) => (r.id === id ? { ...r, ...part } : r)))

  async function pick(file: File | undefined) {
    if (!file) return
    if (!(REEL_VIDEO_TYPES as readonly string[]).includes(file.type)) return void toast.error("Choose an MP4, MOV or WebM video.")
    if (file.size > MAX_REEL_BYTES) return void toast.error(`That video is over ${MAX_REEL_BYTES / 1024 / 1024} MB. Trim it or save it smaller, then try again.`)
    setBusy(true)
    try {
      const done = await toast.promise(upload(file), {
        loading: { title: "Uploading reel…" },
        success: { title: "Reel uploaded." },
        error: (e) => ({ title: e instanceof Error && e.message ? e.message : "Could not upload that video. Try another." }),
      })
      onChange((all) => [...all, { id: newRowId(), link: "", ...done }])
    } catch {
      // the error toast above already told the owner
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      {value.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {value.map((r, i) => (
            <li key={r.id} className="grid content-start gap-2">
              <div className="relative aspect-9/16 overflow-hidden rounded-lg border bg-muted">
                <video src={r.video} poster={r.poster || undefined} muted playsInline controls preload="metadata" aria-label={`Reel ${i + 1}`} className="size-full object-cover" />
                <Button type="button" variant="secondary" size="icon-sm" className="absolute top-1.5 right-1.5" aria-label={`Remove reel ${i + 1}`} onClick={() => onChange((all) => all.filter((x) => x.id !== r.id))}>
                  <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} />
                </Button>
              </div>
              <Input aria-label={`Reel ${i + 1} Instagram link`} inputMode="url" placeholder="Instagram link (optional)" value={r.link} onChange={(e) => set(r.id, { link: e.target.value })} />
            </li>
          ))}
        </ul>
      ) : null}
      <Button type="button" variant="outline" size="sm" className="w-fit" disabled={busy || room <= 0} onClick={() => input.current?.click()}>
        <HugeiconsIcon icon={VideoReplayIcon} strokeWidth={2} />
        {busy ? "Uploading..." : value.length ? `Add a reel (${value.length} of ${GUIDE_LIMITS.reels})` : "Add a reel"}
      </Button>
      <input
        ref={input}
        type="file"
        accept={REEL_VIDEO_TYPES.join(",")}
        className="sr-only"
        aria-label="Choose a video"
        onChange={(e) => {
          void pick(e.target.files?.[0]).finally(() => {
            if (input.current) input.current.value = ""
          })
        }}
      />
    </div>
  )
}
