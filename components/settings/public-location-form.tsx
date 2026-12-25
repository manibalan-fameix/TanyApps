"use client"
import { useActionState } from "react"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { savePublicLocation } from "@/app/(admin)/(shell)/settings/business/search-actions"
import type { PublicLocation } from "@/lib/seo/location"
import { Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

export function PublicLocationForm({location}: {location: PublicLocation | null}) {
  const [message, action, pending] = useActionState(savePublicLocation,"")
  return <form action={action} className="grid form-grid gap-4">
    <h2 className="form-wide type-subsection">Public business location</h2>
    {(["locality","city","district","state","pin","serviceAreas"] as const).map(key =>
      <Label key={key} className="grid gap-2">{key === "serviceAreas" ? "Service areas (comma-separated)" : key === "pin" ? "PIN code" : key[0].toUpperCase()+key.slice(1)}
        <Input name={key} maxLength={key==="serviceAreas"?500:100} defaultValue={key==="serviceAreas"?location?.serviceAreas.join(", "):location?.[key]} />
      </Label>)}
    <Label className="form-wide"><Checkbox name="confirm" value="on" /> I confirm these details are accurate and may appear publicly.</Label>
    <div className="form-wide flex gap-2"><Button disabled={pending} name="action" value="save" type="submit"><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />Save public location</Button>
    <Button disabled={pending} variant="outline" name="action" value="remove" type="submit"><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />Remove public location</Button></div>
    <p role="status" className="form-wide">{message}</p>
  </form>
}
