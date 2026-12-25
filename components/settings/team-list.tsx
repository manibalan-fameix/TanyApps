"use client"

import { ArrowRight01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useState } from "react"

import { PanelSection, SidePanel } from "@/components/admin/side-panel"
import { RemoveTeammate, RoleSelect } from "@/components/settings/team-actions"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"

export type TeamMember = { id: string; name: string; contact: string; role: "owner" | "manager" | "staff"; legacyPassword: boolean }

const ROLE = { owner: "Owner", manager: "Manager", staff: "Staff" }
const CAN = {
  owner: "Everything, including payments, billing and the team.",
  manager: "Orders, products, hours, delivery, offers and the home page. Not refunds, payouts, billing or the team.",
  staff: "Orders and products. Not settings, billing or the team.",
}

/** The people who can sign in. A row opens that person beside the list, where the owner changes or removes them. */
export function TeamList({ members, canManage, managers }: { members: TeamMember[]; canManage: boolean; /** This business offers the manager role. */ managers: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null)
  const person = members.find((m) => m.id === openId)
  return (
    <>
      <ul className="-m-6 divide-y">
        {members.map((m) => (
          <li key={m.id}>
            <button type="button" aria-expanded={m.id === openId} onClick={() => setOpenId(m.id)} className="flex w-full items-center gap-4 px-6 py-4 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:bg-muted aria-expanded:bg-muted/50">
              <Avatar size="lg">
                <AvatarFallback>{m.name.slice(0, 1).toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="grid min-w-0 flex-1 gap-0.5">
                <span className="truncate text-sm font-medium">{m.name}</span>
                {m.contact ? <span className="truncate text-xs text-muted-foreground">{m.contact}</span> : null}
              </span>
              {m.legacyPassword ? <Badge variant="secondary" className="max-sm:hidden">Password sign-in</Badge> : null}
              <Badge variant="secondary">{ROLE[m.role]}</Badge>
              <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
      <SidePanel open={person !== undefined} onOpenChange={(open) => { if (!open) setOpenId(null) }} title={person?.name} description={person?.contact}>
        {person ? (
          <div key={person.id}>
            <PanelSection title="Role">
              {canManage && managers && person.role !== "owner" ? <RoleSelect userId={person.id} label={person.name} role={person.role} /> : <p className="text-sm">{ROLE[person.role]}</p>}
              <p className="text-sm text-muted-foreground">{CAN[person.role]}</p>
            </PanelSection>
            {canManage && person.role !== "owner" ? (
              <PanelSection title="Access">
                <p className="text-sm text-muted-foreground">Removing someone signs them out of this business straight away.</p>
                <div><RemoveTeammate userId={person.id} label={person.name} /></div>
              </PanelSection>
            ) : null}
          </div>
        ) : null}
      </SidePanel>
    </>
  )
}
