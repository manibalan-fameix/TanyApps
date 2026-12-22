import { redirect } from "next/navigation"

import { SettingsPage } from "@/components/settings/settings-page"
import { InviteTeammate, RevokeInvite } from "@/components/settings/team-actions"
import { TeamList } from "@/components/settings/team-list"
import { getDealerContext } from "@/lib/auth/context"
import { listOpenInvites } from "@/lib/tenant/invites"
import { canHaveBranches } from "@/lib/dealers/branches"
import { listManagers } from "@/lib/tenant/managers"
import { listTeamMembers } from "@/lib/tenant/team"

export const metadata = { title: "Team" }

export default async function TeamPage() {
  const ctx = await getDealerContext()
  if (ctx.status !== "ok") redirect("/login")
  const members = ctx.dealerInDb
    ? await listTeamMembers(ctx.dealer.id)
    : [{ id: ctx.user.id, name: ctx.user.name ?? null, email: ctx.user.email ?? null, phone: null, role: ctx.role, legacyPassword: false }]

  const canManage = ctx.role === "owner" && ctx.dealerInDb
  const managers = ctx.dealerInDb && canHaveBranches(ctx.dealer.industry) ? await listManagers(ctx.dealer.id) : null
  const invites = canManage ? await listOpenInvites(ctx.dealer.id) : []
  return (
    <SettingsPage title="Team" description="People who can sign in to this business." action={canManage ? <InviteTeammate managers={managers !== null} /> : undefined}>
      <TeamList
        canManage={canManage}
        managers={managers !== null}
        members={members.map((m) => {
          const name = m.name || m.email || m.phone || "Unnamed"
          return { id: m.id, name, contact: [m.email, m.phone].filter((c) => c && c !== name).join(" · "), role: m.role === "owner" ? "owner" : managers?.has(m.id) ? "manager" : "staff", legacyPassword: m.legacyPassword }
        })}
      />
      {invites.length > 0 ? (
        <section className="mt-8" aria-labelledby="open-invites">
          <h2 id="open-invites" className="type-subsection">Open invitations</h2>
          <p className="text-sm text-muted-foreground">Waiting for the person to sign in with their own account and accept.</p>
          <ul className="mt-2 divide-y">
            {invites.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{i.contact}</p>
                  <p className="text-sm text-muted-foreground">{i.manager ? "Manager · " : ""}{i.expired ? "Expired" : `Expires ${i.expiresAt.toLocaleDateString("en-IN")}`}</p>
                </div>
                <RevokeInvite inviteId={i.id} label={i.contact} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </SettingsPage>
  )
}
