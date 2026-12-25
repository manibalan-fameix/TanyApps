"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"
import { toast } from "@/lib/toast"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldContent, FieldDescription, FieldGroup, FieldLabel, FieldLegend, FieldSeparator, FieldSet, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { describeSpot, findPlaces, saveServiceArea } from "@/lib/restaurant/admin-actions"
import type { Place } from "@/lib/restaurant/geocode"
import { validCoords } from "@/lib/restaurant/location"
import { MAX_RADIUS_KM, MIN_RADIUS_KM, type Reach, type ServiceArea, formatKm, googleEmbed, osmEmbedUrl } from "@/lib/restaurant/service-area"
import { Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const DEFAULT_RADIUS = 5
// Its own key, allowed only the free Maps Embed API (see .env.example). Without it the map is OpenStreetMap.
const EMBED_KEY = process.env.NEXT_PUBLIC_GOOGLE_EMBED_KEY ?? ""

/** Where the restaurant is and how far it delivers. The owner can search an address or use this device's location. */
export function ServiceAreaForm({ initial, disabled, visits = false, people = "Guests", ships = false }: { people?: "Guests" | "Customers"; initial: ServiceArea | null; disabled: boolean; /** A professional who travels to the customer. */ visits?: boolean; /** The shop's Shiprocket account is connected with a pickup address, so it can send parcels by courier. */ ships?: boolean }) {
  const router = useRouter()
  const [pending, start] = useTransition()
  const [lat, setLat] = useState<number | null>(initial?.lat ?? null)
  const [lng, setLng] = useState<number | null>(initial?.lng ?? null)
  const [address, setAddress] = useState(initial?.address ?? "")
  const [limit, setLimit] = useState(initial ? initial.radiusKm !== null : true)
  const [radius, setRadius] = useState(initial?.radiusKm ?? DEFAULT_RADIUS)
  const [reach, setReach] = useState<Reach>(initial?.reach ?? "local")
  const [query, setQuery] = useState("")
  const [places, setPlaces] = useState<Place[] | null>(null)
  const [busy, setBusy] = useState<"gps" | "search" | null>(null)

  const has = lat !== null && lng !== null && validCoords(lat, lng)

  function choose(la: number, ln: number, label: string) {
    setLat(la)
    setLng(ln)
    setAddress(label)
    setPlaces(null)
  }

  async function pinThisDevice() {
    if (!navigator.geolocation) return void toast.error("This browser cannot share its location.")
    setBusy("gps")
    const pos = await new Promise<GeolocationPosition | GeolocationPositionError>((r) => navigator.geolocation.getCurrentPosition(r, r, { enableHighAccuracy: true, timeout: 12_000 }))
    if (!("coords" in pos)) {
      setBusy(null)
      return void toast.error(pos.code === 1 ? "Location is blocked for this site. Allow it in the address bar, or search for the address." : "Could not get this device's location.")
    }
    const { latitude, longitude } = pos.coords
    if (!validCoords(latitude, longitude)) {
      setBusy(null)
      return void toast.error("That location is outside India.")
    }
    const spot = await describeSpot(latitude, longitude).catch(() => null)
    choose(latitude, longitude, spot && spot.ok ? spot.address : "")
    setBusy(null)
  }

  async function search() {
    if (query.trim().length < 3) return void toast.error("Type at least 3 letters of the address.")
    setBusy("search")
    const res = await findPlaces(query).catch(() => null)
    setBusy(null)
    if (!res || !res.ok) return void toast.error(res ? res.error : "Search failed. Try again.")
    setPlaces(res.places)
    if (res.places.length === 0) toast.error("No places found. Try the area and city, or use your current location.")
  }

  // Google's map for the spot, with the range circle's size on screen.
  const map = EMBED_KEY && lat !== null && lng !== null ? googleEmbed(EMBED_KEY, lat, lng, limit ? radius : null, { fitPx: 320 }) : null

  function save() {
    if (!has) return void toast.error(visits ? "Choose where you start from first." : "Choose the restaurant's location first.")
    start(async () => {
      const res = await saveServiceArea({ lat, lng, address, radiusKm: limit ? radius : null, reach: visits ? "local" : reach })
      if (res.ok) {
        toast.success("Location and range saved.")
        router.refresh()
      } else toast.error(res.error)
    })
  }

  // Cancel puts back what was saved.
  function reset() {
    setLat(initial?.lat ?? null)
    setLng(initial?.lng ?? null)
    setAddress(initial?.address ?? "")
    setLimit(initial ? initial.radiusKm !== null : true)
    setRadius(initial?.radiusKm ?? DEFAULT_RADIUS)
    setReach(initial?.reach ?? "local")
    setQuery("")
    setPlaces(null)
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      {/* The form on the left, the map of the spot and its range on the right; on a phone the map follows the form. */}
      <div className="grid gap-8 lg:grid-cols-2">
        <FieldGroup>
          <FieldSet>
            <FieldLegend>{visits ? "Where you start from" : people === "Guests" ? "Restaurant location" : "Shop location"}</FieldLegend>
            <FieldDescription>{visits ? "Travel distance is measured from here" : "Delivery distance is measured from here"}</FieldDescription>
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="sa-search">Address</FieldLabel>
                <Input
                  id="sa-search"
                  placeholder="Search the address, then press Enter"
                  value={query}
                  disabled={disabled}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return
                    e.preventDefault()
                    void search()
                  }}
                />
                {places && places.length > 0 ? (
                  <ul className="divide-y overflow-hidden rounded-xl border text-sm" aria-label="Search results">
                    {places.map((p, i) => (
                      <li key={`${p.lat},${p.lng},${i}`}>
                        <button type="button" className="w-full p-3 text-left transition-colors hover:bg-muted" onClick={() => choose(p.lat, p.lng, p.label)}>
                          {p.label}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <FieldDescription>
                  {busy === "gps" ? (
                    "Finding this device…"
                  ) : (
                    <>
                      {address ? `${address}. ` : ""}
                      <button type="button" className="underline underline-offset-4" disabled={disabled || busy !== null} onClick={() => void pinThisDevice()}>
                        Use my current location
                      </button>
                    </>
                  )}
                </FieldDescription>
              </Field>
            </FieldGroup>
          </FieldSet>
          <FieldSeparator />
          <FieldSet>
            <FieldLegend>{visits ? "Travel range" : "Delivery range"}</FieldLegend>
            <FieldDescription>{visits ? "How far you travel to customers" : "Where you take delivery orders from"}</FieldDescription>
            <FieldGroup className="gap-3">
              <ChoiceCard id="sa-limit" title="Limit within a distance" description={visits ? "Only take bookings near where you start." : ships ? "Same-day delivery up to a set distance, by your own staff or a Shiprocket rider." : "Same-day delivery up to a set distance."} checked={limit} disabled={disabled} onChange={setLimit}>
                <Field>
                  <div className="flex items-center justify-between gap-3">
                    <FieldLabel id="sa-radius-label">Distance</FieldLabel>
                    <span className="text-sm font-medium tabular-nums">{formatKm(radius)} km</span>
                  </div>
                  <Slider aria-labelledby="sa-radius-label" min={1} max={MAX_RADIUS_KM} step={0.5} value={[Math.min(MAX_RADIUS_KM, Math.max(1, radius))]} disabled={disabled} onValueChange={(v) => setRadius(Math.max(MIN_RADIUS_KM, Array.isArray(v) ? v[0] : v))} />
                </Field>
              </ChoiceCard>
              {visits ? null : (
                <>
                  <ChoiceCard id="sa-india" title="All over India" description={ships ? "Farther orders go by courier through Shiprocket." : "Connect Shiprocket in Settings → Shipping first."} checked={reach === "india"} disabled={disabled || !ships} onChange={(on) => setReach(on ? "india" : "local")}>
                    <FieldDescription>Shiprocket picks the cheapest courier. {people} see the live delivery charge and date at checkout, and can pay cash on delivery.</FieldDescription>
                  </ChoiceCard>
                  <ChoiceCard id="sa-world" title="International" description="Coming soon." checked={false} disabled onChange={() => {}} />
                </>
              )}
            </FieldGroup>
          </FieldSet>
          <Field orientation="horizontal">
            <Button type="submit" disabled={pending || disabled}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
              {pending ? "Saving…" : "Save"}
            </Button>
            <Button variant="outline" type="button" disabled={pending || disabled} onClick={reset}>
              Cancel
            </Button>
          </Field>
        </FieldGroup>
        <div className="lg:sticky lg:top-4 lg:self-start">
          {has ? (
            map ? (
              // Google's free embed, its address card cropped off the top (see googleEmbed). View only, so the range circle
              // drawn over it stays on the right spot. The key needs the page as referrer.
              <div className="relative h-80 overflow-hidden rounded-xl border [contain:paint]">
                <iframe title={address || "Map of the location"} src={map.url} tabIndex={-1} className="pointer-events-none absolute inset-x-0 -top-24 h-[calc(100%+6rem)] w-full" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" />
                {map.radiusPx ? (
                  <span aria-hidden className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-primary bg-primary/10" style={{ width: map.radiusPx * 2, height: map.radiusPx * 2 }} />
                ) : null}
              </div>
            ) : (
              <iframe title={address || "Map of the location"} src={osmEmbedUrl(lat, lng, limit ? radius : null)} className="h-80 w-full rounded-xl border" loading="lazy" referrerPolicy="no-referrer" />
            )
          ) : null}
        </div>
      </div>
    </form>
  )
}

/** A tick-box card (shadcn's choice card, as a checkbox). Its settings open inside the card, under a line, once it is ticked. */
function ChoiceCard({ id, title, description, checked, disabled, onChange, children }: { id: string; title: string; description: string; checked: boolean; disabled?: boolean; onChange: (on: boolean) => void; children?: React.ReactNode }) {
  return (
    <div data-disabled={disabled || undefined} className="rounded-2xl border transition-colors has-data-checked:bg-input/30 has-[:focus-visible]:border-ring has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50 data-disabled:opacity-50">
      <label htmlFor={id} className={disabled ? "flex items-start gap-3 p-4" : "flex cursor-pointer items-start gap-3 p-4"}>
        <FieldContent>
          <FieldTitle>{title}</FieldTitle>
          <FieldDescription>{description}</FieldDescription>
        </FieldContent>
        <Checkbox id={id} checked={checked} disabled={disabled} onCheckedChange={(on) => onChange(Boolean(on))} className="mt-px" />
      </label>
      {checked && children ? <div className="border-t p-4">{children}</div> : null}
    </div>
  )
}
