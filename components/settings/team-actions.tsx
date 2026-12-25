"use client"

import { useState, useTransition } from "react"
import { toast } from "@/lib/toast"

import {
  changeRole,
  inviteTeammate,
  removeTeammate,
  revokeInvitation,
} from "@/app/(admin)/(shell)/settings/team/actions"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Add01Icon, Copy01Icon, Delete02Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

const ROLES = [{ value: "staff", label: "Staff" }, { value: "manager", label: "Manager" }]

/**
 * Invite someone as staff or a manager. The invited person signs in with their own account and accepts; nobody creates an account or sets a
 * password for them. The invitation link is shown once, to copy and send (for example on WhatsApp).
 */
export function InviteTeammate({ managers = false }: { /** Also offer the manager role. */ managers?: boolean }) {
  const [open, setOpen] = useState(false)
  const [contact, setContact] = useState("")
  const [role, setRole] = useState<"staff" | "manager">("staff")
  const [error, setError] = useState("")
  const [link, setLink] = useState("")
  const [emailed, setEmailed] = useState(false)
  const [pending, start] = useTransition()

  const reset = (next: boolean) => {
    setOpen(next)
    if (!next) {
      setContact("")
      setRole("staff")
      setError("")
      setLink("")
      setEmailed(false)
    }
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    start(async () => {
      const res = await inviteTeammate(contact, role)
      if (res.ok) {
        setError("")
        setLink(res.link)
        setEmailed(res.emailed)
      } else setError(res.error)
    })
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast.success("Link copied.")
    } catch {
      toast.error("Could not copy. Select the link and copy it by hand.")
    }
  }

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger render={<Button />}>Invite teammate</DialogTrigger>
      <DialogContent>
        {link ? (
          <div className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Invitation ready</DialogTitle>
              <DialogDescription>
                {emailed ? `We've emailed this link to ${contact}. You can also send it yourself.` : `Send this link to ${contact}.`} It works
                once, only for that email or number, and expires in 7 days. They sign in with their own account and accept. This link is
                shown only now.
              </DialogDescription>
            </DialogHeader>
            <Input readOnly value={link} aria-label="Invitation link" onFocus={(e) => e.currentTarget.select()} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => reset(false)}><HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
                Done
              </Button>
              <Button type="button" onClick={copy}><HugeiconsIcon icon={Copy01Icon} strokeWidth={2} data-icon="inline-start" />
                Copy link
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Invite a teammate</DialogTitle>
              <DialogDescription>
                Enter their email or mobile number. They join after they sign in with their own account and accept. You never set their
                password.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="invite-contact">Email or mobile number</Label>
              <Input
                id="invite-contact"
                autoComplete="off"
                placeholder="name@example.com or 98765 43210"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                required
              />
            </div>
            {managers ? (
              <div className="grid gap-2">
                <Label>Role</Label>
                <Select items={ROLES} value={role} onValueChange={(v) => setRole(v === "manager" ? "manager" : "staff")}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <p className="text-sm text-muted-foreground">
              {role === "manager"
                ? "A manager runs this shop: orders, products, hours, delivery, offers and the home page. Refunds, payouts, billing and the team stay with you."
                : "Staff handle orders and products. They cannot change settings, billing or the team."}
            </p>
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
            <DialogFooter>
              <Button type="submit" disabled={pending}><HugeiconsIcon icon={Add01Icon} strokeWidth={2} data-icon="inline-start" />
                {pending ? "Creating..." : "Create invitation"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}

export function RevokeInvite({ inviteId, label }: { inviteId: string; label: string }) {
  const [pending, start] = useTransition()
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Revoke invitation for ${label}`}
      onClick={() =>
        start(async () => {
          const res = await revokeInvitation(inviteId)
          if (res.ok) toast.success("Invitation revoked.")
          else toast.error(res.error)
        })
      }
    ><HugeiconsIcon icon={Delete02Icon} strokeWidth={2} data-icon="inline-start" />
      Revoke
    </Button>
  )
}

export function RemoveTeammate({
  userId,
  label,
}: {
  userId: string
  label: string
}) {
  const [pending, start] = useTransition()
  const remove = () =>
    start(async () => {
      const res = await removeTeammate(userId)
      if (res.ok) toast.success("Teammate removed.")
      else toast.error(res.error)
    })

  return (
    <AlertDialog>
      <AlertDialogTrigger
        render={<Button variant="ghost" size="sm" disabled={pending} />}
      >
        Remove
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Remove {label}?</AlertDialogTitle>
          <AlertDialogDescription>
            They will lose access to your dealership straight away.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="destructive" onClick={remove}>
            Remove
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/** Switches a teammate between staff and manager. */
export function RoleSelect({ userId, label, role }: { userId: string; label: string; role: "staff" | "manager" }) {
  const [pending, start] = useTransition()
  const change = (next: "staff" | "manager") =>
    start(async () => {
      const res = await changeRole(userId, next)
      if (res.ok) toast.success(next === "manager" ? `${label} is now a manager.` : `${label} is now staff.`)
      else toast.error(res.error)
    })
  return (
    <Select items={ROLES} value={role} disabled={pending} onValueChange={(v) => { if (v !== role) change(v === "manager" ? "manager" : "staff") }}>
      <SelectTrigger size="sm" aria-label={`Role of ${label}`}><SelectValue /></SelectTrigger>
      <SelectContent>
        {ROLES.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}
