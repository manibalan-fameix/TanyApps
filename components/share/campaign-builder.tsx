"use client"

import { useRouter } from "next/navigation"
import { useEffect, useMemo, useRef, useState, useTransition } from "react"

import { canvasFile, fileName, loadPhoto, qrCanvas } from "@/components/share/media"
import { ShareChannels } from "@/components/share/share-channels"
import { ImageUpload } from "@/components/restaurant/image-upload"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { requestPosterPhotoUpload, saveCampaign } from "@/lib/share/actions"
import {
  type CampaignContent,
  LANGUAGES,
  LANGUAGE_LABEL,
  type LanguageKey,
  MAX_CAPTION,
  MAX_ITEMS,
  SIZES,
  SIZE_KEYS,
  type SizeKey,
  TEMPLATES,
  TEMPLATE_LABEL,
  TONES,
  TONE_LABEL,
  campaignSchema,
  starterCaption,
} from "@/lib/share/campaign"
import type { ShareCatalog } from "@/lib/share/catalog"
import { type PosterData, drawPoster } from "@/lib/share/poster"
import { toast } from "@/lib/toast"
import { AiMagicIcon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export type BuilderBusiness = {
  name: string
  logoUrl: string | null
  /** The business's own theme: posters are what its customers see. */
  brand: PosterData["brand"]
  /** The public site, for the QR code in the preview and the address printed on the poster. */
  siteUrl: string
}

export type SavedCampaign = { id: string; url: string; content: CampaignContent }

const blank = (): CampaignContent => ({
  name: "",
  headline: "",
  subline: "",
  caption: "",
  itemIds: [],
  couponCode: "",
  photoUrl: "",
  template: "spotlight",
  size: "portrait",
  tone: "brand",
  showPrices: true,
  showQr: true,
})

const NO_COUPON = "none"

function Choice<T extends string>({ id, label, value, options, onChange }: { id: string; label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select items={options} value={value} onValueChange={(v) => onChange(String(v) as T)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  )
}

/** Draws the poster whenever anything on it changes, and keeps a ready-made file of it for the share buttons. */
function usePoster(canvas: React.RefObject<HTMLCanvasElement | null>, data: Omit<PosterData, "items" | "hero" | "logo" | "qr"> & { items: { name: string; price: string | null; was: string | null; imageUrl: string | null }[]; heroUrl: string | null; logoUrl: string | null; qrText: string; title: string }) {
  const photos = useRef(new Map<string, Promise<ImageBitmap | null>>())
  const [result, setResult] = useState<{ key: string; file: File | null; missingPhoto: boolean } | null>(null)
  const key = JSON.stringify(data)

  useEffect(() => {
    let cancelled = false
    const d = JSON.parse(key) as typeof data
    const photo = (url: string | null) => {
      if (!url) return Promise.resolve(null)
      let p = photos.current.get(url)
      if (!p) photos.current.set(url, (p = loadPhoto(url)))
      return p
    }
    // A short wait so typing does not redraw on every letter.
    const timer = setTimeout(async () => {
      try {
        const [items, hero, logo, qr] = await Promise.all([
          Promise.all(d.items.map(async (i) => ({ name: i.name, price: i.price, was: i.was, photo: await photo(i.imageUrl) }))),
          photo(d.heroUrl),
          photo(d.logoUrl),
          qrCanvas(d.qrText),
        ])
        if (cancelled || !canvas.current) return
        drawPoster(canvas.current, { ...d, items, hero, logo, qr })
        const file = await canvasFile(canvas.current, fileName(d.title, "jpg"))
        const missingPhoto = Boolean(d.heroUrl && !hero) || d.items.some((i, n) => i.imageUrl && !items[n].photo)
        if (!cancelled) setResult({ key, file, missingPhoto })
      } catch {
        if (!cancelled) setResult({ key, file: null, missingPhoto: false })
      }
    }, 250)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [key, canvas])

  const ready = result?.key === key
  return { file: ready ? result.file : null, preparing: !ready, missingPhoto: ready && result.missingPhoto }
}

export function CampaignBuilder({ business, catalog, saved }: { business: BuilderBusiness; catalog: ShareCatalog; saved: SavedCampaign | null }) {
  const router = useRouter()
  const [content, setContent] = useState<CampaignContent>(() => saved?.content ?? blank())
  const [stored, setStored] = useState(saved)
  const [language, setLanguage] = useState<LanguageKey>("en")
  // The caption follows the choices above until the owner types their own.
  const [ownCaption, setOwnCaption] = useState(Boolean(saved))
  const [search, setSearch] = useState("")
  const [saving, startSaving] = useTransition()
  const set = <K extends keyof CampaignContent>(k: K, v: CampaignContent[K]) => setContent((c) => ({ ...c, [k]: v }))

  const chosen = content.itemIds.map((id) => catalog.items.find((i) => i.id === id)).filter((i) => i !== undefined)
  const offer = catalog.offers.find((o) => o.code === content.couponCode) ?? null
  const headline = content.headline.trim() || business.name

  const caption = ownCaption
    ? content.caption
    : starterCaption({ businessName: business.name, headline, subline: content.subline, items: chosen.map((i) => ({ name: i.name, price: content.showPrices ? i.price : null })), offer, action: catalog.action }, language)
  // The campaign's name defaults to its headline, so a post can be made without naming it.
  const draft: CampaignContent = { ...content, name: content.name.trim() || headline.slice(0, 60), headline, caption, itemIds: chosen.map((i) => i.id) }
  const normalised = campaignSchema.safeParse(draft)
  const unsaved = !stored || !normalised.success || JSON.stringify(normalised.data) !== JSON.stringify(campaignSchema.parse(stored.content))

  const canvas = useRef<HTMLCanvasElement>(null)
  const poster = usePoster(canvas, {
    content: { headline: draft.headline, subline: draft.subline, template: draft.template, size: draft.size, tone: draft.tone, showPrices: draft.showPrices, showQr: draft.showQr },
    businessName: business.name,
    brand: business.brand,
    items: chosen.map((i) => ({ name: i.name, price: i.price, was: i.was, imageUrl: i.imageUrl })),
    heroUrl: draft.photoUrl || chosen.find((i) => i.imageUrl)?.imageUrl || null,
    logoUrl: business.logoUrl,
    offer,
    qrText: stored?.url ?? business.siteUrl,
    action: catalog.action[language],
    siteLabel: new URL(business.siteUrl).host,
    title: draft.name,
  })

  const matches = useMemo(() => {
    const q = search.trim().toLowerCase()
    return catalog.items.filter((i) => !q || i.name.toLowerCase().includes(q))
  }, [catalog.items, search])

  function toggle(id: string, on: boolean) {
    const next = on ? [...draft.itemIds, id] : draft.itemIds.filter((x) => x !== id)
    setContent((c) => ({ ...c, itemIds: next, template: next.length > 1 ? "grid" : c.template === "grid" ? "spotlight" : c.template }))
  }

  function save() {
    if (!normalised.success) return void toast.error(normalised.error.issues[0].message)
    startSaving(async () => {
      const res = await saveCampaign(stored?.id ?? null, normalised.data).catch(() => ({ ok: false as const, error: "Could not save. Please try again." }))
      if (!res.ok) return void toast.error(res.error)
      const next = { id: res.id, url: res.url, content: normalised.data }
      setStored(next)
      setContent(normalised.data)
      setOwnCaption(true)
      toast.success("Saved. Your post is ready to share.")
      router.refresh()
    })
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="cm-headline">Headline</FieldLabel>
          <Input id="cm-headline" maxLength={60} value={content.headline} placeholder="Weekend special" onChange={(e) => set("headline", e.target.value)} />
        </Field>
        <Field>
          <FieldLabel htmlFor="cm-subline">Second line (optional)</FieldLabel>
          <Input id="cm-subline" maxLength={120} value={content.subline} placeholder="Saturday and Sunday only" onChange={(e) => set("subline", e.target.value)} />
        </Field>

        {catalog.items.length > 0 ? (
          <Field>
            <FieldLabel htmlFor="cm-search">
              Choose up to {MAX_ITEMS} ({draft.itemIds.length} chosen)
            </FieldLabel>
            <Input id="cm-search" value={search} placeholder={`Search ${catalog.nouns.items}…`} onChange={(e) => setSearch(e.target.value)} />
            <ul className="max-h-52 overflow-y-auto rounded-2xl border p-1">
              {matches.map((item) => {
                const on = draft.itemIds.includes(item.id)
                return (
                  <li key={item.id}>
                    <Label className="flex items-center gap-3 rounded-xl p-2 font-normal hover:bg-muted">
                      <Checkbox checked={on} disabled={!on && draft.itemIds.length >= MAX_ITEMS} onCheckedChange={(v) => toggle(item.id, v === true)} />
                      <span className="min-w-0 flex-1 truncate">{item.name}</span>
                      {item.price ? <span className="text-muted-foreground">{item.price}</span> : null}
                    </Label>
                  </li>
                )
              })}
              {matches.length === 0 ? <li className="p-2 text-muted-foreground">Nothing matches.</li> : null}
            </ul>
          </Field>
        ) : null}

        {catalog.offers.length > 0 ? (
          <Choice
            id="cm-coupon"
            label="Coupon (optional)"
            value={content.couponCode || NO_COUPON}
            options={[{ value: NO_COUPON, label: "No coupon" }, ...catalog.offers.map((o) => ({ value: o.code, label: `${o.code}: ${o.text}` }))]}
            onChange={(v) => set("couponCode", v === NO_COUPON ? "" : v)}
          />
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <Choice id="cm-template" label="Design" value={content.template} options={TEMPLATES.map((v) => ({ value: v, label: TEMPLATE_LABEL[v] }))} onChange={(v) => set("template", v)} />
          <Choice<SizeKey> id="cm-size" label="Size" value={content.size} options={SIZE_KEYS.map((v) => ({ value: v, label: SIZES[v].label }))} onChange={(v) => set("size", v)} />
          <Choice id="cm-tone" label="Colours" value={content.tone} options={TONES.map((v) => ({ value: v, label: TONE_LABEL[v] }))} onChange={(v) => set("tone", v)} />
        </div>

        <Field>
          <FieldLabel>Your own photo (optional)</FieldLabel>
          <ImageUpload value={content.photoUrl} onChange={(url) => set("photoUrl", url)} kind="banner" label="photo" requestUpload={requestPosterPhotoUpload} />
          <FieldDescription>Used instead of the first chosen photo.</FieldDescription>
        </Field>

        <div className="flex flex-wrap gap-6">
          <Label className="flex items-center gap-2">
            <Switch checked={content.showPrices} onCheckedChange={(v) => set("showPrices", v)} />
            Show prices
          </Label>
          <Label className="flex items-center gap-2">
            <Switch checked={content.showQr} onCheckedChange={(v) => set("showQr", v)} />
            Show QR code
          </Label>
        </div>

        <Choice<LanguageKey> id="cm-language" label="Language of the ready-made words" value={language} options={LANGUAGES.map((v) => ({ value: v, label: LANGUAGE_LABEL[v] }))} onChange={setLanguage} />

        <Field>
          <div className="flex items-center justify-between gap-2">
            <FieldLabel htmlFor="cm-caption">Caption</FieldLabel>
            {ownCaption ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setOwnCaption(false)}><HugeiconsIcon icon={AiMagicIcon} strokeWidth={2} data-icon="inline-start" />
                Write it again for me
              </Button>
            ) : null}
          </div>
          <Textarea
            id="cm-caption"
            rows={9}
            maxLength={MAX_CAPTION}
            value={caption}
            onChange={(e) => {
              setOwnCaption(true)
              set("caption", e.target.value)
            }}
          />
          <FieldDescription>Your link is added at the end when you share.</FieldDescription>
        </Field>

        <Field>
          <FieldLabel htmlFor="cm-name">Name in your list (optional)</FieldLabel>
          <Input id="cm-name" maxLength={60} value={content.name} placeholder={headline} onChange={(e) => set("name", e.target.value)} />
        </Field>
      </FieldGroup>

      <div className="flex flex-col gap-4 lg:sticky lg:top-0">
        <canvas ref={canvas} className="mx-auto h-auto max-h-[55svh] w-auto max-w-full rounded-2xl border bg-muted" role="img" aria-label={`Poster preview: ${headline}`} />
        {poster.missingPhoto ? <p className="text-sm text-muted-foreground">A photo could not be loaded, so it is left blank. Upload your own photo to use instead.</p> : null}
        <Button onClick={save} disabled={saving || !unsaved}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
          {saving ? "Saving…" : unsaved ? (stored ? "Save changes" : "Save and get link") : "Saved"}
        </Button>
        {unsaved ? <p className="text-center text-sm text-muted-foreground">Save to switch on the share buttons.</p> : null}
        <ShareChannels title={draft.name} url={stored?.url ?? business.siteUrl} caption={caption} file={unsaved ? null : poster.file} preparing={!unsaved && poster.preparing} disabled={unsaved} />
      </div>
    </div>
  )
}
