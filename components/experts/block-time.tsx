"use client"

import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { useNewParam } from "@/hooks/use-new-param"
import { blockCalendarTime } from "@/lib/experts/actions"
import { toast } from "@/lib/toast"
import { Calendar03Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

/** "Block time": a few hours, or whole days off. Customers are not offered it. */
export function BlockTimeButton({ today }: { today: string }) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  useNewParam(() => setOpen(true))
  const [pending, start] = useTransition()
  const blank = { date: today, endDate: today, allDay: false, start: "10:00", end: "12:00", note: "" }
  const [v, setV] = useState(blank)
  const input = (key: "date" | "endDate" | "start" | "end", label: string, type: "date" | "time") => (
    <Field>
      <FieldLabel htmlFor={`bt-${key}`}>{label}</FieldLabel>
      <Input id={`bt-${key}`} type={type} value={v[key]} min={type === "date" ? (key === "endDate" ? v.date : today) : undefined} onChange={(e) => setV({ ...v, [key]: e.target.value, ...(key === "date" && e.target.value > v.endDate ? { endDate: e.target.value } : {}) })} />
    </Field>
  )
  const save = () =>
    start(async () => {
      const res = await blockCalendarTime(v)
      if (!res.ok) return void toast.error(res.error)
      if (res.bookings) toast.warning(`Blocked. You still have ${res.bookings} ${res.bookings === 1 ? "booking" : "bookings"} in that time.`)
      else toast.success("Time blocked.")
      setOpen(false)
      setV(blank)
      router.refresh()
    })
  return (
    <>
      <Button onClick={() => setOpen(true)}><HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} data-icon="inline-start" />Block time</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Block time</SheetTitle>
            <SheetDescription>Customers cannot book this time. Bookings you already have stay as they are.</SheetDescription>
          </SheetHeader>
          <FieldGroup className="px-6">
            <Field orientation="horizontal">
              <Checkbox id="bt-all" checked={v.allDay} onCheckedChange={(on) => setV({ ...v, allDay: Boolean(on) })} />
              <FieldLabel htmlFor="bt-all">Whole days</FieldLabel>
            </Field>
            {input("date", v.allDay ? "First day" : "Date", "date")}
            {v.allDay ? input("endDate", "Last day", "date") : <div className="grid grid-cols-2 gap-3">{input("start", "From", "time")}{input("end", "To", "time")}</div>}
            <Field>
              <FieldLabel htmlFor="bt-note">Note (optional)</FieldLabel>
              <Input id="bt-note" value={v.note} maxLength={100} placeholder="Family function" onChange={(e) => setV({ ...v, note: e.target.value })} />
              <FieldDescription>Only you see this.</FieldDescription>
            </Field>
          </FieldGroup>
          <SheetFooter>
            <Button disabled={pending} onClick={save}><HugeiconsIcon icon={Calendar03Icon} strokeWidth={2} data-icon="inline-start" />{pending ? "Saving..." : "Block time"}</Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  )
}
