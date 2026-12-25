"use client"

import { Add01Icon, Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { ToggleChip } from "@/components/app/toggle-chip"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { COLOUR_PRESETS, type FashionFacts, MAX_SPECS, SIZE_CHARTS, SPEC_LABELS, TRY_ON_KINDS } from "@/lib/restaurant/fashion"

const NONE = "none"

/**
 * A clothing shop's extra facts about one piece: colour and style code (so the other colours show on its page), size chart, fit,
 * material and care, specifications, which sizes have run out and whether customers can try it on. Every part is optional.
 */
export function FashionFields({ value, onChange, sizes, error }: { value: FashionFacts; onChange: (next: FashionFacts) => void; sizes: string[]; error?: string }) {
  const set = <K extends keyof FashionFacts>(key: K, v: FashionFacts[K]) => onChange({ ...value, [key]: v })
  // A colour saved earlier that is not one of the presets stays choosable.
  const colours = value.colour && !COLOUR_PRESETS.some((c) => c.hex.toLowerCase() === value.colour!.hex.toLowerCase()) ? [value.colour, ...COLOUR_PRESETS] : COLOUR_PRESETS
  const colourItems = [{ value: NONE, label: "No colour" }, ...colours.map((c) => ({ value: c.hex, label: c.name }))]
  const chartItems = [{ value: NONE, label: "No size chart" }, ...SIZE_CHARTS.map((c) => ({ value: c.key, label: c.label }))]
  const sizeLabels = [...new Set(sizes.map((s) => s.trim()).filter(Boolean))]

  return (
    <FieldSet className="form-wide">
      <FieldLegend>Clothing details</FieldLegend>
      <FieldDescription>Shown on the product page, like on the big fashion sites. Fill in what you know; empty parts are left out.</FieldDescription>

      <div className="grid form-grid">
        <Field>
          <FieldLabel>Colour</FieldLabel>
          <Select items={colourItems} value={value.colour?.hex ?? NONE} onValueChange={(v) => set("colour", v === NONE ? null : (colours.find((c) => c.hex === v) ?? null))}>
            <SelectTrigger className="w-full" aria-label="Colour">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {colourItems.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  <span className="flex items-center gap-2">
                    {c.value !== NONE ? <span aria-hidden className="size-3.5 rounded-full border border-border" style={{ backgroundColor: c.value }} /> : null}
                    {c.label}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel htmlFor="fashion-style">Style code</FieldLabel>
          <Input id="fashion-style" value={value.styleCode} placeholder="CHK-01" maxLength={40} onChange={(e) => set("styleCode", e.target.value)} />
          <FieldDescription>Give each colour of the same style the same code, and their pages show each other as More colours.</FieldDescription>
        </Field>

        <Field>
          <FieldLabel>Size chart</FieldLabel>
          <Select items={chartItems} value={value.sizeChart || NONE} onValueChange={(v) => set("sizeChart", v === NONE ? "" : String(v))}>
            <SelectTrigger className="w-full" aria-label="Size chart">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {chartItems.map((c) => (
                <SelectItem key={c.value} value={c.value}>
                  {c.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>Standard garment measurements in inches and cm, with how to measure.</FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor="fashion-fit">Fit</FieldLabel>
          <Input id="fashion-fit" value={value.fit} placeholder="Regular fit" maxLength={40} onChange={(e) => set("fit", e.target.value)} />
        </Field>

        <Field className="form-wide">
          <FieldLabel htmlFor="fashion-note">Size note</FieldLabel>
          <Input id="fashion-note" value={value.sizeNote} placeholder="The model (height 6') wears size M" maxLength={120} onChange={(e) => set("sizeNote", e.target.value)} />
        </Field>

        <Field>
          <FieldLabel htmlFor="fashion-material">Material</FieldLabel>
          <Input id="fashion-material" value={value.material} placeholder="100% cotton" maxLength={80} onChange={(e) => set("material", e.target.value)} />
        </Field>

        <Field>
          <FieldLabel htmlFor="fashion-care">Care</FieldLabel>
          <Input id="fashion-care" value={value.care} placeholder="Machine wash cold, do not bleach" maxLength={120} onChange={(e) => set("care", e.target.value)} />
        </Field>

        <Field className="form-wide">
          <FieldLabel>Specifications</FieldLabel>
          <FieldDescription>Short facts customers compare, like Fabric: Cotton or Sleeve length: Long sleeves.</FieldDescription>
          <div className="grid gap-2">
            {value.specs.map((s, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                <Input aria-label="Specification" list="fashion-spec-labels" value={s.label} placeholder="Fabric" maxLength={30} onChange={(e) => set("specs", value.specs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <Input aria-label="Value" value={s.value} placeholder="Cotton" maxLength={60} onChange={(e) => set("specs", value.specs.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
                <Button type="button" variant="ghost" size="icon" aria-label="Remove specification" onClick={() => set("specs", value.specs.filter((_, j) => j !== i))}>
                  <HugeiconsIcon icon={Delete02Icon} strokeWidth={2} className="size-4" />
                </Button>
              </div>
            ))}
          </div>
          {value.specs.length < MAX_SPECS ? (
            <Button type="button" variant="outline" size="sm" className="w-fit gap-1.5" onClick={() => set("specs", [...value.specs, { label: "", value: "" }])}>
              <HugeiconsIcon icon={Add01Icon} strokeWidth={2} className="size-4" />
              Add specification
            </Button>
          ) : null}
          <datalist id="fashion-spec-labels">
            {SPEC_LABELS.map((l) => (
              <option key={l} value={l} />
            ))}
          </datalist>
        </Field>

        <Field className="form-wide">
          <FieldLabel>Virtual try-on</FieldLabel>
          <FieldDescription>Customers upload a photo of themselves and see this piece on them. Pick the part of the body it covers. Works best when the first photo shows the piece clearly from the front.</FieldDescription>
          <div className="flex flex-wrap gap-2">
            {TRY_ON_KINDS.map((k) => (
              <ToggleChip key={k.value || "off"} on={value.tryOn === k.value} onClick={() => set("tryOn", k.value)}>
                {k.label}
              </ToggleChip>
            ))}
          </div>
        </Field>

        {sizeLabels.length ? (
          <Field className="form-wide">
            <FieldLabel>Sold-out sizes</FieldLabel>
            <FieldDescription>Tick the sizes you have run out of. They stay on the page, crossed out.</FieldDescription>
            <div className="flex flex-wrap gap-2">
              {sizeLabels.map((s) => {
                const on = value.soldOutSizes.includes(s)
                return (
                  <ToggleChip key={s} on={on} onClick={() => set("soldOutSizes", on ? value.soldOutSizes.filter((x) => x !== s) : [...value.soldOutSizes, s])}>
                    {s}
                  </ToggleChip>
                )
              })}
            </div>
          </Field>
        ) : null}
      </div>
      {error ? <FieldError>{error}</FieldError> : null}
    </FieldSet>
  )
}
