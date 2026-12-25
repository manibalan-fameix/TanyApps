"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useState, useTransition } from "react"

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
} from "@/components/ui/avatar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { signOutHere } from "@/components/app/push-client"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { saveMyName } from "@/lib/auth/my-name"
import { toast } from "@/lib/toast"
import { copy } from "@/lib/copy"
import { HugeiconsIcon } from "@hugeicons/react"
import { UnfoldMoreIcon, SparklesIcon, CreditCardIcon, LogoutIcon, UserIcon, UserEdit01Icon, Tick02Icon } from "@hugeicons/core-free-icons"

function initials(text: string) {
  return text.split(/[\s@.]+/).filter((w) => /^[\p{L}]/u.test(w)).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("")
}

/** Two letters from the name, or a person icon when there are none (a phone number, say). */
function Initials({ text }: { text: string }) {
  const letters = initials(text)
  return letters ? <>{letters}</> : <HugeiconsIcon icon={UserIcon} strokeWidth={2} className="size-4" />
}

export function NavUser({
  user,
  minimal,
  variant = "sidebar",
}: {
  /** "avatar" is the round picture in the top bar (as on Wix); "sidebar" is the full row in the sidebar footer. */
  variant?: "sidebar" | "avatar"
  user: {
    name: string
    email: string
    avatar?: string
    /** False while the account has no name of its own (a phone sign-in): the menu then offers "Add your name". */
    named?: boolean
  }
  /** Only the sign-out row: for the Tany super admin, which has no plan, billing or account pages. */
  minimal?: boolean
}) {
  const { isMobile } = useSidebar()
  const [naming, setNaming] = useState(false)
  const menu = (
    <DropdownMenuContent
      className="min-w-56 rounded-lg"
      side={variant === "avatar" || isMobile ? "bottom" : "right"}
      align="end"
      sideOffset={4}
    >
      <DropdownMenuGroup>
        <DropdownMenuLabel className="p-0 font-normal">
          <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
            <Avatar>
              {user.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
              <AvatarFallback><Initials text={user.name || user.email} /></AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs">{user.email}</span>
            </div>
          </div>
        </DropdownMenuLabel>
      </DropdownMenuGroup>
      {!minimal && (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setNaming(true)}>
            <HugeiconsIcon icon={UserEdit01Icon} strokeWidth={2} />
            {user.named === false ? "Add your name" : "Change your name"}
          </DropdownMenuItem>
        </>
      )}
      {minimal ? <DropdownMenuSeparator /> : (
        <>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href="/settings/plan" />}>
          <HugeiconsIcon icon={SparklesIcon} strokeWidth={2} />
          {copy.admin.nav.upgrade}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
      <DropdownMenuGroup>
        <DropdownMenuItem render={<Link href="/settings/billing" />}>
          <HugeiconsIcon icon={CreditCardIcon} strokeWidth={2} />
          {copy.admin.nav.billing}
        </DropdownMenuItem>
      </DropdownMenuGroup>
      <DropdownMenuSeparator />
        </>
      )}
      <DropdownMenuItem onClick={() => void signOutHere()}>
        <HugeiconsIcon icon={LogoutIcon} strokeWidth={2} />
        {copy.auth.signOut}
      </DropdownMenuItem>
    </DropdownMenuContent>
  )

  if (variant === "avatar") {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          aria-label="Open account menu"
          className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "rounded-4xl")}
        >
          {user.avatar ? (
            <Avatar className="size-6">
              <AvatarImage src={user.avatar} alt={user.name} />
              <AvatarFallback><HugeiconsIcon icon={UserIcon} strokeWidth={2} className="size-[17px]" /></AvatarFallback>
            </Avatar>
          ) : (
            <HugeiconsIcon icon={UserIcon} strokeWidth={2} className="size-[17px]" />
          )}
        </DropdownMenuTrigger>
        {menu}
        <NameDialog open={naming} onOpenChange={setNaming} current={user.named === false ? "" : user.name} />
      </DropdownMenu>
    )
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton size="lg" className="aria-expanded:bg-muted" />
            }
          >
            <Avatar>
              {user.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
              <AvatarFallback><Initials text={user.name || user.email} /></AvatarFallback>
            </Avatar>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{user.name}</span>
              <span className="truncate text-xs">{user.email}</span>
            </div>
            <HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={2} className="ml-auto size-4" />
          </DropdownMenuTrigger>
          {menu}
        </DropdownMenu>
        <NameDialog open={naming} onOpenChange={setNaming} current={user.named === false ? "" : user.name} />
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

/** First and second name of the signed-in person; the account picture shows their first letters. */
function NameDialog({ open, onOpenChange, current }: { open: boolean; onOpenChange: (open: boolean) => void; current: string }) {
  const router = useRouter()
  const [saving, startSave] = useTransition()
  const [first, ...rest] = current.split(" ")
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Your name</DialogTitle>
          <DialogDescription>Shown in your account menu. Your picture shows the first letter of each name.</DialogDescription>
        </DialogHeader>
        <form
          key={String(open)}
          onSubmit={(e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            startSave(async () => {
              const res = await saveMyName(String(data.get("first") ?? ""), String(data.get("second") ?? ""))
              if (!res.ok) return void toast.error(res.error)
              toast.success("Name saved.")
              onOpenChange(false)
              router.refresh()
            })
          }}
        >
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="my-first-name">First name</FieldLabel>
              <Input id="my-first-name" name="first" defaultValue={first ?? ""} autoComplete="given-name" required autoFocus />
            </Field>
            <Field>
              <FieldLabel htmlFor="my-second-name">Second name</FieldLabel>
              <Input id="my-second-name" name="second" defaultValue={rest.join(" ")} autoComplete="family-name" />
            </Field>
            <Field orientation="horizontal">
              <Button type="submit" className="w-fit" disabled={saving}>
                <HugeiconsIcon icon={Tick02Icon} strokeWidth={2} data-icon="inline-start" />
                {saving ? "Saving…" : "Save"}
              </Button>
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            </Field>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  )
}
