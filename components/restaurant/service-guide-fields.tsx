"use client"

import type { Dispatch, SetStateAction } from "react"
import { Add01Icon, Copy01Icon, Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ImageUpload } from "@/components/restaurant/image-upload"
import { ReelUploads } from "@/components/restaurant/reel-uploads"
import { ServicePhotos } from "@/components/restaurant/service-photos"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { GUIDE_LIMITS } from "@/lib/restaurant/menu"
import { MAX_REEL_BYTES } from "@/lib/restaurant/service-media"
import { type GuideDraft, type GuideSource, copyGuide, newRowId } from "@/lib/restaurant/service-guide"
import { toast } from "@/lib/toast"

const LISTS = [
  { key: "covered", label: "What is covered", placeholder: "Bath with mild shampoo\nFull haircut and styling\nNail trim and ear cleaning" },
  { key: "notCovered", label: "What isn't covered", placeholder: "Medical treatment\nHeavily matted coats" },
  { key: "needs", label: "What you need from the customer", placeholder: "Running water\nA power point\nSpace to work" },
] as const

const ONLINE_LISTS = [
  { key: "covered", label: "What is included", placeholder: "1 reel of 30 seconds\nBrand tag and link in caption\n1 round of changes" },
  { key: "notCovered", label: "What isn't included", placeholder: "Paid ads with my video\nRaw footage" },
  { key: "needs", label: "What you need from the brand", placeholder: "Product sample\nBrand logo\nKey points to say" },
] as const

/** The sections customers see when they open a service. Every one is optional, and one left empty is not shown. */
export function ServiceGuideFields({ online = false, value, onChange, error, sources }: { /** Work done online (an influencer): no equipment, and no before and after photos. */ online?: boolean; value: GuideDraft; onChange: Dispatch<SetStateAction<GuideDraft>>; error?: string; /** Other services to copy from. */ sources: GuideSource[] }) {
  function copyFrom(source: GuideSource) {
    const { draft, copied } = copyGuide(value, source.guide)
    if (!copied) return void toast.info("Nothing was copied. Those sections are already filled in; clear one first to replace it.")
    onChange(draft)
    toast.success(`Copied ${copied} ${copied === 1 ? "section" : "sections"} from ${source.name}. Check them, then save.`)
  }
  const set = (part: Partial<GuideDraft>) => onChange((g) => ({ ...g, ...part }))
  const setEquipment = (id: string, part: { name?: string; photo?: string }) => onChange((g) => ({ ...g, equipment: g.equipment.map((e) => (e.id === id ? { ...e, ...part } : e)) }))
  const setResult = (id: string, part: { before?: string; after?: string }) => onChange((g) => ({ ...g, results: g.results.map((r) => (r.id === id ? { ...r, ...part } : r)) }))

  return (
    <FieldSet className="form-wide">
      <FieldLegend>Details page (optional)</FieldLegend>
      <FieldDescription>Customers see these sections when they open the service. A section you leave empty is not shown.</FieldDescription>
      {sources.length ? (
        <div className="grid gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" className="w-fit" />}>
              <HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
              Copy from another service
            </DropdownMenuTrigger>
            <DropdownMenuContent className="max-h-72 w-auto max-w-80">
              {sources.map((s) => (
                <DropdownMenuItem key={s.id} onClick={() => copyFrom(s)}>
                  <span className="truncate">{s.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <FieldDescription>{online ? "Fills the lists that are still empty." : "Fills the lists and equipment that are still empty. Photos and reels are not copied."}</FieldDescription>
        </div>
      ) : null}
      <FieldGroup>
        {(online ? ONLINE_LISTS : LISTS).map((l) => (
          <Field key={l.key}>
            <FieldLabel htmlFor={`guide-${l.key}`}>{l.label}</FieldLabel>
            <Textarea id={`guide-${l.key}`} rows={4} value={value[l.key]} placeholder={l.placeholder} onChange={(e) => set({ [l.key]: e.target.value })} />
            <FieldDescription>One per line, up to {GUIDE_LIMITS[l.key]}.</FieldDescription>
          </Field>
        ))}

        {online ? null : <Field>
          <FieldLabel>Your equipment</FieldLabel>
          <FieldDescription>The tools and products you bring. A photo is optional.</FieldDescription>
          {value.equipment.map((e, i) => (
            <div key={e.id} className="grid gap-3 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <Input aria-label={`Equipment ${i + 1} name`} value={e.name} placeholder="Quiet clippers" onChange={(ev) => setEquipment(e.id, { name: ev.target.value })} />
                <Button type="button" variant="ghost" size="sm" aria-label={`Remove equipment ${i + 1}`} onClick={() => onChange((g) => ({ ...g, equipment: g.equipment.filter((x) => x.id !== e.id) }))}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
                  Remove
                </Button>
              </div>
              <ImageUpload kind="menu" label="photo" value={e.photo} onChange={(photo) => setEquipment(e.id, { photo })} />
            </div>
          ))}
          {value.equipment.length < GUIDE_LIMITS.equipment ? (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => onChange((g) => ({ ...g, equipment: [...g.equipment, { id: newRowId(), name: "", photo: "" }] }))}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
              Add equipment
            </Button>
          ) : null}
        </Field>}

        {online ? null : <Field>
          <FieldLabel>Before and after photos</FieldLabel>
          <FieldDescription>Use photos of your own work, taken from the same side. Customers drag across to compare.</FieldDescription>
          {value.results.map((r, i) => (
            <div key={r.id} className="grid gap-3 rounded-lg border p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">Pair {i + 1}</span>
                <Button type="button" variant="ghost" size="sm" aria-label={`Remove pair ${i + 1}`} onClick={() => onChange((g) => ({ ...g, results: g.results.filter((x) => x.id !== r.id) }))}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
                  Remove pair
                </Button>
              </div>
              <ImageUpload kind="menu" label="before photo" value={r.before} onChange={(before) => setResult(r.id, { before })} />
              <ImageUpload kind="menu" label="after photo" value={r.after} onChange={(after) => setResult(r.id, { after })} />
            </div>
          ))}
          {value.results.length < GUIDE_LIMITS.results ? (
            <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => onChange((g) => ({ ...g, results: [...g.results, { id: newRowId(), before: "", after: "" }] }))}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
              Add a before and after pair
            </Button>
          ) : null}
        </Field>}
        <Field>
          <FieldLabel>Past work</FieldLabel>
          <FieldDescription>Photos of jobs you have done for this service. Customers see them as a gallery.</FieldDescription>
          <ServicePhotos value={value.work} onChange={(next) => onChange((g) => ({ ...g, work: typeof next === "function" ? next(g.work) : next }))} max={GUIDE_LIMITS.work} cover={false} label="photos of past work" />
        </Field>

        <Field>
          <FieldLabel>Reels</FieldLabel>
          <FieldDescription>Short upright videos of your work, up to {MAX_REEL_BYTES / 1024 / 1024} MB each. Add the Instagram link of the same reel if you like.</FieldDescription>
          <ReelUploads value={value.reels} onChange={(next) => onChange((g) => ({ ...g, reels: typeof next === "function" ? next(g.reels) : next }))} />
        </Field>
        {error ? <FieldError>{error}</FieldError> : null}
      </FieldGroup>
    </FieldSet>
  )
}
