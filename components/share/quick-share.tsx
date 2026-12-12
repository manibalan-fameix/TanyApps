"use client"

import { useEffect, useState } from "react"

import { fileName, loadPhoto, photoFile } from "@/components/share/media"
import { ShareChannels } from "@/components/share/share-channels"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { type ShareTarget, type Shareable, getShareable } from "@/lib/share/actions"

function ShareBody({ target: opened }: { target: ShareTarget }) {
  // Held for the life of this panel: callers pass a new object on every render, and the panel is keyed by what it holds.
  const [target] = useState(opened)
  const [share, setShare] = useState<Shareable | null>(null)
  const [error, setError] = useState("")
  const [caption, setCaption] = useState("")
  const [file, setFile] = useState<File | null>(null)
  const [preparing, setPreparing] = useState(false)

  useEffect(() => {
    let cancelled = false
    void (async () => {
      const res = await getShareable(target).catch(() => ({ ok: false as const, error: "Could not load. Please try again." }))
      if (cancelled) return
      if (!res.ok) return setError(res.error)
      setShare(res.share)
      setCaption(res.share.caption)
      if (!res.share.imageUrl) return
      setPreparing(true)
      try {
        const photo = await loadPhoto(res.share.imageUrl)
        const made = photo ? await photoFile(photo, fileName(res.share.title, "jpg")) : null
        if (!cancelled) setFile(made)
      } catch {
        // sharing then carries the caption and link only
      } finally {
        if (!cancelled) setPreparing(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [target])

  if (error) return <p className="text-sm text-muted-foreground">{error}</p>
  if (!share) return <Skeleton className="h-64 w-full" />
  return (
    <div className="flex flex-col gap-4">
      {share.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={share.imageUrl} alt="" className="aspect-[4/3] w-full rounded-2xl bg-muted object-cover" />
      ) : null}
      <Field>
        <FieldLabel htmlFor="quick-caption">Caption</FieldLabel>
        <Textarea id="quick-caption" rows={6} value={caption} onChange={(e) => setCaption(e.target.value)} />
        <FieldDescription>Your link is added at the end.</FieldDescription>
      </Field>
      <ShareChannels title={share.title} url={share.url} caption={caption} file={file} preparing={preparing} />
    </div>
  )
}

/** The side panel that shares one thing straight away. Closed while `target` is null. */
export function QuickShareSheet({ target, onClose }: { target: ShareTarget | null; onClose: () => void }) {
  return (
    <Sheet open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Share</SheetTitle>
          <SheetDescription>Send it on WhatsApp, Instagram or Facebook.</SheetDescription>
        </SheetHeader>
        <div className="px-4 pb-4">{target ? <ShareBody key={JSON.stringify(target)} target={target} /> : null}</div>
      </SheetContent>
    </Sheet>
  )
}

/** A button that opens the panel, for pages that have no row menu. */
export function QuickShareButton({ target, children, variant = "outline" }: { target: ShareTarget; children: React.ReactNode; variant?: "outline" | "default" }) {
  const [open, setOpen] = useState<ShareTarget | null>(null)
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(target)}>
        {children}
      </Button>
      <QuickShareSheet target={open} onClose={() => setOpen(null)} />
    </>
  )
}
