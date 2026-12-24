"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { rescheduleBooking } from "@/lib/experts/actions"
import { toast } from "@/lib/toast"
import { PencilEdit02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

/** Moves a booking to another time. Shown in place, because the booking is already open in a pop-up. */
export function Reschedule({ orderId, date, time }: { orderId: string; /** The time now, as YYYY-MM-DD and HH:mm in India. */ date: string; time: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, start] = useTransition()
  const [v, setV] = useState({ date, time })
  if (!open) return <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}><HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} data-icon="inline-start" />Change time</Button>
  return (
    <div className="grid w-full gap-3 rounded-lg bg-muted/50 p-3">
      <div className="grid grid-cols-2 gap-3">
        <Field>
          <FieldLabel htmlFor="rs-date">New date</FieldLabel>
          <Input id="rs-date" type="date" value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} />
        </Field>
        <Field>
          <FieldLabel htmlFor="rs-time">New time</FieldLabel>
          <Input id="rs-time" type="time" value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} />
        </Field>
      </div>
      <p className="text-muted-foreground">Agree the new time with your customer first. Their booking page shows it straight away.</p>
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const res = await rescheduleBooking(orderId, v.date, v.time)
              if (!res.ok) return void toast.error(res.error)
              toast.success("Booking moved.")
              setOpen(false)
              router.refresh()
            })
          }
        ><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
          {pending ? "Saving..." : "Save new time"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </div>
  )
}
