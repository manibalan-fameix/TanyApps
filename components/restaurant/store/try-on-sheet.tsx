"use client"

import { useEffect, useRef, useState } from "react"
import { Camera01Icon, Download04Icon, Loading03Icon, SecurityCheckIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { useT } from "@/components/i18n/i18n-provider"
import { DishImage } from "@/components/restaurant/store/dish-card"
import { Button, buttonVariants } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useIsMobile } from "@/hooks/use-mobile"
import { resizeToJpeg } from "@/lib/image/resize"
import { cn } from "@/lib/utils"

type Step = { kind: "pick" } | { kind: "ready"; photo: Blob; preview: string } | { kind: "working"; preview: string } | { kind: "done"; preview: string; result: string } | { kind: "failed"; photo: Blob; preview: string; error: string }

/** Long side of the customer's photo before it is sent: plenty for the model, which works at 576x864. */
const PHOTO_EDGE = 1280

/**
 * Virtual try-on: the customer picks or takes a photo of themselves and sees this piece on them. The photo goes to Tany's try-on
 * service through /api/t/try-on and is never kept; the picture that comes back lives only in this browser tab.
 */
export function TryOnSheet({
  open, onOpenChange, itemId, name, photo, themeVars,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  itemId: string
  name: string
  photo: string | null
  themeVars: React.CSSProperties
}) {
  const t = useT()
  const isMobile = useIsMobile()
  const input = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<Step>({ kind: "pick" })
  const urls = useRef<string[]>([])

  const keep = (url: string) => {
    urls.current.push(url)
    return url
  }
  // Object URLs hold the photos in memory; let them go when the sheet goes.
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), [])

  async function choose(file: File | undefined) {
    if (!file) return
    try {
      const { blob } = await resizeToJpeg(file, PHOTO_EDGE, 0.88)
      setStep({ kind: "ready", photo: blob, preview: keep(URL.createObjectURL(blob)) })
    } catch {
      setStep({ kind: "pick" })
    }
  }

  async function run(photoBlob: Blob, preview: string) {
    setStep({ kind: "working", preview })
    try {
      const res = await fetch(`/api/t/try-on?item=${itemId}`, { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: photoBlob })
      if (!res.ok || !(res.headers.get("content-type") ?? "").startsWith("image/")) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        setStep({ kind: "failed", photo: photoBlob, preview, error: body?.error ? t(body.error) : t("Something went wrong. Please try again.") })
        return
      }
      setStep({ kind: "done", preview, result: keep(URL.createObjectURL(await res.blob())) })
    } catch {
      setStep({ kind: "failed", photo: photoBlob, preview, error: t("Something went wrong. Please try again.") })
    }
  }

  const again = () => {
    setStep({ kind: "pick" })
    if (input.current) input.current.value = ""
    input.current?.click()
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side={isMobile ? "bottom" : "right"} style={themeVars} className={cn("gap-0 overflow-y-auto p-0", isMobile ? "max-h-[92dvh] rounded-t-3xl" : "w-full sm:max-w-lg")}>
        <SheetHeader className="flex-row items-center gap-4 border-b border-border p-5">
          <div className="w-14 shrink-0 overflow-hidden rounded-lg">
            <DishImage src={photo} className="aspect-[3/4]" />
          </div>
          <div className="min-w-0 text-left">
            <SheetTitle className="text-base">{t("Try it on")}</SheetTitle>
            <SheetDescription className="mt-1 line-clamp-2">{name}</SheetDescription>
          </div>
        </SheetHeader>

        <div className="grid gap-5 p-5">
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => choose(e.target.files?.[0])} />

          {step.kind === "pick" ? (
            <>
              <button
                type="button"
                onClick={() => input.current?.click()}
                className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-border bg-muted/40 p-6 text-center transition-colors hover:border-foreground/40"
              >
                <HugeiconsIcon icon={Camera01Icon} strokeWidth={1.8} className="size-10 text-muted-foreground" />
                <span className="font-semibold">{t("Add a photo of yourself")}</span>
                <span className="text-sm text-muted-foreground">{t("Take one now or pick one from your gallery.")}</span>
              </button>
              <ul className="grid gap-1.5 text-sm text-muted-foreground">
                <li>{t("Stand facing the camera, with your whole upper body in the photo.")}</li>
                <li>{t("Good light and a plain background work best.")}</li>
                <li>{t("Wear fitted clothes, not a jacket or a loose shawl.")}</li>
              </ul>
            </>
          ) : null}

          {step.kind === "ready" || step.kind === "failed" ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={step.preview} alt={t("Your photo")} className="aspect-[3/4] w-full rounded-2xl bg-muted object-cover" />
              {step.kind === "failed" ? <p role="alert" className="text-sm font-medium text-destructive">{step.error}</p> : null}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="lg" className="flex-1" onClick={() => run(step.photo, step.preview)}>
                  {step.kind === "failed" ? t("Try again") : t("See it on me")}
                </Button>
                <Button type="button" size="lg" variant="outline" onClick={again}>
                  {t("Change photo")}
                </Button>
              </div>
            </>
          ) : null}

          {step.kind === "working" ? (
            <div className="relative overflow-hidden rounded-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={step.preview} alt="" className="aspect-[3/4] w-full bg-muted object-cover opacity-40 blur-sm" />
              <div role="status" className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                <HugeiconsIcon icon={Loading03Icon} strokeWidth={2} className="size-8 animate-spin text-primary" />
                <p className="font-semibold">{t("Dressing you up…")}</p>
                <p className="text-sm text-muted-foreground">{t("This can take up to a minute.")}</p>
              </div>
            </div>
          ) : null}

          {step.kind === "done" ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={step.result} alt={t("You wearing {name}", { name })} className="aspect-[2/3] w-full rounded-2xl bg-muted object-cover" />
              <p className="text-xs text-muted-foreground">{t("A computer-made preview. The real colour and fit may differ a little.")}</p>
              <div className="flex flex-wrap gap-2">
                <a href={step.result} download="try-on.jpg" className={cn(buttonVariants({ size: "lg", variant: "outline" }), "flex-1 gap-2")}>
                  <HugeiconsIcon icon={Download04Icon} strokeWidth={2} className="size-4" />
                  {t("Save picture")}
                </a>
                <Button type="button" size="lg" variant="outline" className="flex-1" onClick={again}>
                  {t("Try another photo")}
                </Button>
              </div>
            </>
          ) : null}

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <HugeiconsIcon icon={SecurityCheckIcon} strokeWidth={2} className="mt-px size-4 shrink-0" />
            {t("Your photo is only used to make this picture. We do not keep it.")}
          </p>
        </div>
      </SheetContent>
    </Sheet>
  )
}
