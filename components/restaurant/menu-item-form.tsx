"use client"

import { SwitchRow } from "@/components/admin/switch-row"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "@/lib/toast"

import {
  createMenuItem,
  deleteMenuItem,
  updateMenuItem,
} from "@/app/(admin)/(shell)/menu/actions"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { ImageUpload } from "@/components/restaurant/image-upload"
import { FashionFields } from "@/components/restaurant/fashion-fields"
import { ServiceGuideFields } from "@/components/restaurant/service-guide-fields"
import { ServicePhotos } from "@/components/restaurant/service-photos"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { MAX_PHOTOS, MAX_PORTIONS, type MenuItemDraft } from "@/lib/restaurant/menu"
import { hasFashion, readFashion } from "@/lib/restaurant/fashion"
import { type GuideSource, guideDraft, guideFrom } from "@/lib/restaurant/service-guide"
import { PopupFooter } from "@/components/restaurant/popup"
import { DEFAULT_SERVICE_MINUTES, durationLabel } from "@/lib/experts/settings"
import { storeTerms } from "@/lib/verticals/terms"
import { Add01Icon, Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const NONE = "none"
const ADVANCE_KINDS = [
  { value: "none", label: "No advance" },
  { value: "fixed", label: "Fixed amount (₹)" },
  { value: "percent", label: "Percent of price" },
]
const SERVICE_LENGTHS = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480, 600, 720]

export type CategoryOption = { id: string; name: string }

export function MenuItemForm({
  categories,
  itemId,
  initial,
  onDone,
  industry,
  businessType,
  guideSources = [],
}: {
  categories: CategoryOption[]
  /** Set when editing an existing dish. */
  itemId?: string
  initial?: MenuItemDraft
  /** In the edit panel: called after a save or delete instead of leaving the page. */
  onDone?: () => void
  /** The business this form belongs to, so the words match (dish or product). Defaults to a restaurant. */
  industry?: string
  businessType?: string | null
  /** TanyExpert: other services whose details page can be copied. */
  guideSources?: GuideSource[]
}) {
  const t = storeTerms(industry, businessType)
  const router = useRouter()
  const [pending, start] = useTransition()
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [name, setName] = useState(initial?.name ?? "")
  const [description, setDescription] = useState(initial?.description ?? "")
  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? NONE)
  const [price, setPrice] = useState(String(initial?.price ?? ""))
  const [compareAt, setCompareAt] = useState(initial?.compareAtPrice ? String(initial.compareAtPrice) : "")
  const [portions, setPortions] = useState(
    (initial?.portions ?? []).map((p) => ({ label: p.label, price: String(p.price) }))
  )
  const [imageUrl, setImageUrl] = useState(initial?.imageUrl ?? "")
  // A service has several photos, the cover first; other shops have the one photo above.
  const [photos, setPhotos] = useState(() => [initial?.imageUrl ?? "", ...(initial?.photos ?? [])].filter(Boolean))
  const [guide, setGuide] = useState(() => guideDraft(initial?.guide))
  const [fashion, setFashion] = useState(() => readFashion(initial?.fashion))
  // A service and a clothing piece have several photos, the cover first; other shops have one photo.
  const manyPhotos = t.visits || t.fashion
  const [isVeg, setIsVeg] = useState(initial?.isVeg ?? true)
  const [isAvailable, setIsAvailable] = useState(initial?.isAvailable ?? true)
  const [isFeatured, setIsFeatured] = useState(initial?.isFeatured ?? false)
  // Clothing shops: a piece that is rented out rather than sold.
  const [forRent, setForRent] = useState(Boolean(initial?.rental))
  const [rentDays, setRentDays] = useState(String(initial?.rental?.days ?? 3))
  const [deposit, setDeposit] = useState(initial?.rental?.deposit ? String(initial.rental.deposit) : "")
  // TanyExpert: what is paid online to hold the booking.
  const [advanceKind, setAdvanceKind] = useState<"none" | "fixed" | "percent">(initial?.advance?.kind ?? "none")
  const [advanceValue, setAdvanceValue] = useState(initial?.advance?.value ? String(initial.advance.value) : "")
  const [minutes, setMinutes] = useState(String(initial?.durationMinutes ?? DEFAULT_SERVICE_MINUTES))
  const lengths = [...new Set([...SERVICE_LENGTHS, Number(minutes)])].sort((a, b) => a - b).map((m) => ({ value: String(m), label: durationLabel(m) }))

  const items = [
    { value: NONE, label: "No category" },
    ...categories.map((c) => ({ value: c.id, label: c.name })),
  ]

  const draft = (): MenuItemDraft => ({
    name,
    description,
    categoryId: categoryId === NONE ? null : categoryId,
    price: Number(price),
    compareAtPrice: compareAt ? Number(compareAt) : null,
    portions: portions.map((p) => ({ label: p.label, price: Number(p.price) })),
    imageUrl: manyPhotos ? (photos[0] ?? "") : imageUrl,
    isVeg,
    isAvailable,
    isFeatured,
    ...(t.visits ? { durationMinutes: t.online ? initial?.durationMinutes : Number(minutes), photos: photos.slice(1), guide: guideFrom(guide) } : {}),
    // Clothing facts are saved once something is filled in, or to clear what an earlier save kept.
    ...(t.fashion ? { rental: forRent ? { days: Number(rentDays), deposit: Number(deposit || 0) } : null } : {}),
    ...(t.visits && !t.online ? { advance: advanceKind === "none" ? null : { kind: advanceKind, value: Number(advanceValue) } } : {}),
    ...(t.fashion ? { photos: photos.slice(1), ...(hasFashion(fashion) || initial?.fashion ? { fashion: { ...fashion, specs: fashion.specs.filter((s) => s.label.trim() || s.value.trim()) } } : {}) } : {}),
  })

  function submit() {
    setErrors({})
    start(async () => {
      const res = itemId
        ? await updateMenuItem(itemId, draft())
        : await createMenuItem(draft())
      if (res.ok) {
        toast.success(itemId ? `${t.Item} saved.` : `${t.Item} added.`)
        if (onDone) onDone()
        else router.push("/menu")
        router.refresh()
        return
      }
      if (res.fieldErrors) setErrors(res.fieldErrors)
      toast.error(res.error)
    })
  }

  function remove() {
    if (!itemId || !window.confirm(`Delete this ${t.item}? This cannot be undone.`)) return
    start(async () => {
      const res = await deleteMenuItem(itemId)
      if (res.ok) {
        toast.success(`${t.Item} deleted.`)
        if (onDone) onDone()
        else router.push("/menu")
        router.refresh()
      } else toast.error(res.error)
    })
  }

  return (
    <FieldGroup className="grid form-grid">
      <Field className="form-wide" data-invalid={Boolean(errors.name)}>
        <FieldLabel htmlFor="dish-name">{t.Item} name</FieldLabel>
        <Input
          id="dish-name"
          value={name}
          placeholder={t.itemPlaceholder}
          onChange={(e) => setName(e.target.value)}
        />
        {errors.name ? <FieldError>{errors.name}</FieldError> : null}
      </Field>

      <Field className="form-wide" data-invalid={Boolean(errors.description)}>
        <FieldLabel htmlFor="dish-description">Description</FieldLabel>
        <Textarea
          id="dish-description"
          value={description}
          rows={3}
          placeholder={t.descriptionPlaceholder}
          onChange={(e) => setDescription(e.target.value)}
        />
        {t.visits ? <FieldDescription>Keep it short. Customers see it when they open the service; {t.online ? "the card shows your rating instead." : "the card shows your rating and the time instead."}</FieldDescription> : null}
        {errors.description ? <FieldError>{errors.description}</FieldError> : null}
      </Field>

      <Field>
        <FieldLabel>Category</FieldLabel>
        <Select items={items} value={categoryId} onValueChange={(v) => setCategoryId(String(v))}>
          <SelectTrigger className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldDescription>To add one, open Categories in the menu.</FieldDescription>
      </Field>

      {t.visits && !t.online ? (
        <Field data-invalid={Boolean(errors.durationMinutes)}>
          <FieldLabel>Time needed</FieldLabel>
          <Select items={lengths} value={minutes} onValueChange={(v) => setMinutes(String(v))}>
            <SelectTrigger className="w-full" aria-label="Time needed">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {lengths.map((l) => (
                <SelectItem key={l.value} value={l.value}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>How long one visit for this service takes, without travel. Your calendar keeps this much time free.</FieldDescription>
          {errors.durationMinutes ? <FieldError>{errors.durationMinutes}</FieldError> : null}
        </Field>
      ) : null}

      <Field data-invalid={Boolean(errors.price)}>
        <FieldLabel htmlFor="dish-price">Price (₹)</FieldLabel>
        <Input
          id="dish-price"
          inputMode="numeric"
          value={price}
          placeholder={t.online ? "5000" : "250"}
          onChange={(e) => setPrice(e.target.value.replace(/\D/g, ""))}
        />
        {errors.price ? <FieldError>{errors.price}</FieldError> : null}
      </Field>

      <Field>
        <FieldLabel htmlFor="dish-compare">Original price (₹, optional)</FieldLabel>
        <Input
          id="dish-compare"
          inputMode="numeric"
          value={compareAt}
          placeholder={t.online ? "6000" : "300"}
          onChange={(e) => setCompareAt(e.target.value.replace(/\D/g, ""))}
        />
        <FieldDescription>Higher than the price above? The {t.item} shows as on offer, with the old price crossed out.</FieldDescription>
      </Field>

      {t.fashion ? (
        <>
          <SwitchRow
            id="dish-rent"
            className="form-wide"
            label="For rent"
            hint="Customers pick a pickup date and bring it back. The price above is the rent. It shows under Rent in your shop, not under Buy."
            checked={forRent}
            onChange={setForRent}
          />
          {forRent ? (
            <>
              <Field data-invalid={Boolean(errors.rental)}>
                <FieldLabel htmlFor="dish-rent-days">Days per rental</FieldLabel>
                <Input id="dish-rent-days" inputMode="numeric" value={rentDays} placeholder="3" onChange={(e) => setRentDays(e.target.value.replace(/\D/g, ""))} />
                <FieldDescription>From pickup to return, both days counted. One day after each return is kept free for cleaning.</FieldDescription>
                {errors.rental ? <FieldError>{errors.rental}</FieldError> : null}
              </Field>
              <Field>
                <FieldLabel htmlFor="dish-rent-deposit">Refundable deposit (₹)</FieldLabel>
                <Input id="dish-rent-deposit" inputMode="numeric" value={deposit} placeholder="5000" onChange={(e) => setDeposit(e.target.value.replace(/\D/g, ""))} />
                <FieldDescription>Paid with the rent and given back when the piece comes back. Set Stock to the number of pieces you have.</FieldDescription>
              </Field>
            </>
          ) : null}
        </>
      ) : null}

      {t.visits && !t.online ? (
        <Field className="form-wide" data-invalid={Boolean(errors.advance)}>
          <FieldLabel>Advance to hold the date</FieldLabel>
          <div className="flex flex-wrap items-center gap-2">
            <Select items={ADVANCE_KINDS} value={advanceKind} onValueChange={(v) => setAdvanceKind(v as "none" | "fixed" | "percent")}>
              <SelectTrigger className="w-44" aria-label="Advance">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ADVANCE_KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>
                    {k.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {advanceKind !== "none" ? (
              <Input aria-label={advanceKind === "percent" ? "Advance in percent" : "Advance in rupees"} className="w-32" inputMode="numeric" value={advanceValue} placeholder={advanceKind === "percent" ? "30" : "5000"} onChange={(e) => setAdvanceValue(e.target.value.replace(/\D/g, ""))} />
            ) : null}
          </div>
          <FieldDescription>Customers who pay online pay only this now, and the rest on the day. Mark the rest received when you complete the booking.</FieldDescription>
          {errors.advance ? <FieldError>{errors.advance}</FieldError> : null}
        </Field>
      ) : null}

      <Field className="form-wide" data-invalid={Boolean(errors.portions)}>
        <FieldLabel>{t.visits ? "Options (optional)" : t.units.length ? "Sizes and packs (optional)" : "Portions (optional)"}</FieldLabel>
        <FieldDescription>
          {t.visits ? <>Charge a different price for each option, like {t.units.slice(0, 2).join(" and ")}. Customers pick one.</> : t.units.length
            ? <>Sell the same {t.item} in different sizes or packs, each with its own price. Customers see the lowest price as &quot;from&quot;.</>
            : <>Add sizes like Half and Full. Guests see the lowest price as &quot;from&quot;.</>}
        </FieldDescription>
        {portions.map((p, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label={`Portion ${i + 1} name`}
              value={p.label}
              list={t.units.length ? "unit-options" : undefined}
              placeholder={t.units[0] ?? "Half"}
              onChange={(e) =>
                setPortions((all) => all.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))
              }
            />
            <Input
              aria-label={`Portion ${i + 1} price`}
              className="w-28"
              inputMode="numeric"
              value={p.price}
              placeholder="₹"
              onChange={(e) =>
                setPortions((all) =>
                  all.map((x, j) => (j === i ? { ...x, price: e.target.value.replace(/\D/g, "") } : x))
                )
              }
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setPortions((all) => all.filter((_, j) => j !== i))}
            ><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
              Remove
            </Button>
          </div>
        ))}
        {portions.length < MAX_PORTIONS ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-fit!"
            onClick={() => setPortions((all) => [...all, { label: "", price: "" }])}
          ><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
            {t.visits ? "Add option" : t.units.length ? "Add size or pack" : "Add portion"}
          </Button>
        ) : null}
        {errors.portions ? <FieldError>{errors.portions}</FieldError> : null}
      </Field>

      {manyPhotos ? (
        <Field className="form-wide" data-invalid={Boolean(errors.imageUrl || errors.photos)}>
          <FieldLabel>Photos (optional)</FieldLabel>
          <FieldDescription>Add up to {MAX_PHOTOS}. The cover shows first, and customers swipe to see the rest.{t.fashion ? " Show the front, the back and a close-up of the fabric." : ""}</FieldDescription>
          <ServicePhotos value={photos} onChange={setPhotos} />
          {errors.imageUrl || errors.photos ? <FieldError>{errors.imageUrl || errors.photos}</FieldError> : null}
        </Field>
      ) : (
      <Field className="form-wide" data-invalid={Boolean(errors.imageUrl)}>
        <FieldLabel>Photo (optional)</FieldLabel>
        <ImageUpload kind="menu" label="photo" value={imageUrl} onChange={setImageUrl} />
        <FieldDescription>A bright, clear photo helps customers choose. JPG, PNG or a phone photo.</FieldDescription>
        {errors.imageUrl ? <FieldError>{errors.imageUrl}</FieldError> : null}
      </Field>
      )}

      {t.fashion ? <FashionFields value={fashion} onChange={setFashion} sizes={portions.map((p) => p.label)} error={errors.fashion} /> : null}

      {t.visits ? <ServiceGuideFields online={t.online} value={guide} onChange={setGuide} error={errors.guide} sources={guideSources} /> : null}

      <div className="form-wide grid gap-5">
        {t.diet ? <SwitchRow id="dish-veg" label="Vegetarian" checked={isVeg} onChange={setIsVeg} /> : null}
        <SwitchRow id="dish-available" label={t.visits ? "Customers can book this" : t.diet && t.item === "dish" ? "Available today" : "In stock"} checked={isAvailable} onChange={setIsAvailable} />
        <SwitchRow id="dish-featured" label={t.visits ? "Show as a popular service" : "Show as a bestseller"} checked={isFeatured} onChange={setIsFeatured} />
      </div>

      <PopupFooter>
      <div className="app-savebar flex items-center justify-between gap-2">
        {itemId ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={remove}><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
            Delete {t.item}
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={() => (onDone ? onDone() : router.push("/menu"))}>
            Cancel
          </Button>
          <Button type="button" disabled={pending} onClick={submit}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
            {pending ? "Saving..." : itemId ? "Save changes" : `Add ${t.item}`}
          </Button>
        </div>
      </div>
      </PopupFooter>
    {t.units.length ? (
        <datalist id="unit-options">
          {t.units.map((u) => (
            <option key={u} value={u} />
          ))}
        </datalist>
      ) : null}
    </FieldGroup>
  )
}
