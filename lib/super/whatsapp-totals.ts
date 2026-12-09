/**
 * WhatsApp totals for the Tany super admin, from the WhatsApp team's database.
 *
 * Rule (product owner, 2026-11-30): no business profiles. Every query here adds businesses together before anything leaves the
 * database. No query returns a business's name, ID or number, and none reads a customer's details or messages.
 * docs/whatsapp/read-only-login.sql limits the database login to match.
 */
import { requireSuperAdmin } from "@/lib/super/guard"
import { sampleTotals } from "@/lib/tany-whatsapp/sample-totals"
import { readTeam, teamDbSource, type TeamRow } from "@/lib/tany-whatsapp/team-db"
import { COUNTS, type ConnectionState, type TeamDay, type TeamEvent, type TenantKind, type TotalRow } from "@/lib/tany-whatsapp/totals"

export type TeamProblem = "not_configured" | "no_tables" | "no_access" | "unreachable"
export type TeamResult<T> = { ok: true; sample: boolean; data: T } | { ok: false; problem: TeamProblem }
export type Totals = { rows: TotalRow[]; days: TeamDay[]; activity: TeamEvent[] }

const text = (v: unknown) => (typeof v === "string" ? v : "")
const int = (v: unknown) => (typeof v === "number" ? v : Number.parseInt(text(v), 10) || 0)
const iso = (v: unknown) => {
  if (!(v instanceof Date) && !text(v)) return null
  const d = new Date(v as string)
  return Number.isFinite(d.getTime()) ? d.toISOString() : null
}

/** An explicit tenantKind setting wins; otherwise the id prefix used by test, demo and migration set-ups. */
const KIND = `
  case
    when b.settings->>'tenantKind' in ('live', 'test', 'demo', 'migration') then b.settings->>'tenantKind'
    when b.legacy_business_id ~ '^phase[0-9]+-' then 'migration'
    when b.legacy_business_id like 'test-%' then 'test'
    when b.legacy_business_id like 'demo-%' then 'demo'
    else 'live'
  end`

// One outgoing message's result: its own status, or the best delivery receipt recorded for it.
const OUTCOMES = `
  select m.messaging_business_id as tenant, m.direction, coalesce(m.provider_timestamp, m.created_at) as at,
    case
      when m.delivery_status = 'read' or r.read then 'read'
      when m.delivery_status = 'delivered' or r.delivered then 'delivered'
      when m.delivery_status = 'failed' or r.failed or m.processing_status = 'failed' then 'failed'
      when m.delivery_status = 'sent' or r.sent then 'sent'
      when m.delivery_status in ('pending', 'sending', 'queued') then 'pending'
      else 'unknown'
    end as outcome
  from whatsapp_messages m
  left join lateral (
    select bool_or(e.status = 'read') as read, bool_or(e.status = 'delivered') as delivered,
      bool_or(e.status = 'failed') as failed, bool_or(e.status = 'sent') as sent
    from whatsapp_message_events e
    where e.messaging_business_id = m.messaging_business_id and e.meta_message_id = m.meta_message_id
  ) r on true
  where coalesce(m.provider_timestamp, m.created_at) >= $1`

// $1 is the start of the 7 day window, $2 midnight today in India, $3 24 hours ago.
const TOTALS = `
  with outcomes as (${OUTCOMES}),
  messages as (
    select tenant, max(at) as last_at,
      count(*) filter (where direction = 'outgoing' and outcome in ('sent', 'delivered', 'read') and at >= $2) as sent_today,
      count(*) filter (where direction = 'incoming') as incoming,
      count(*) filter (where direction = 'outgoing' and outcome = 'sent') as sent,
      count(*) filter (where direction = 'outgoing' and outcome = 'delivered') as delivered,
      count(*) filter (where direction = 'outgoing' and outcome = 'read') as read,
      count(*) filter (where direction = 'outgoing' and outcome = 'failed') as failed,
      count(*) filter (where direction = 'outgoing' and outcome = 'failed' and at >= $2) as failed_today,
      count(*) filter (where direction = 'outgoing' and outcome = 'pending') as pending,
      count(*) filter (where direction = 'outgoing' and outcome = 'unknown') as unknown
    from outcomes group by tenant
  ),
  each_business as (
    select b.vertical as product, ${KIND} as kind,
      case
        when b.status <> 'active' then 'Inactive'
        when a.status = 'disconnected' then 'Disconnected'
        when a.status = 'error' then 'Error'
        when a.status = 'connected' and nullif(a.phone_number_id, '') is not null
          and a.test_passed and a.validation_mode = 'live' and a.tested_at is not null
          and exists (
            select 1 from whatsapp_phone_mappings p
            where p.phone_number_id = a.phone_number_id and p.messaging_business_id = b.id and p.whatsapp_account_id = a.id
          ) then 'Connected'
        when a.status in ('pending', 'testing', 'connected') or nullif(a.phone_number_id, '') is not null then 'Configured · unverified'
        else 'Not connected'
      end as connection,
      (b.status = 'active')::int as active,
      coalesce((a.setup_type = 'new')::int, 0) as setup_new,
      case when a.setup_type = 'new' then a.updated_at end as setup_updated_at,
      (select count(*) from whatsapp_conversations c where c.messaging_business_id = b.id) as conversations,
      (select count(*) from whatsapp_conversations c where c.messaging_business_id = b.id and (c.last_incoming_at >= $2 or c.last_outgoing_at >= $2)) as conversations_today,
      (select count(*) from automation_definitions d where d.messaging_business_id = b.id and d.status = 'active') as active_automations,
      (select count(*) from messaging_runtime_records r where r.messaging_business_id = b.id and r.collection = 'campaigns') as campaigns,
      (select count(*) from whatsapp_webhook_events w where w.messaging_business_id = b.id and w.received_at >= $3) as webhooks_24h,
      (select count(*) from whatsapp_webhook_events w where w.messaging_business_id = b.id and w.received_at >= $1) as webhooks_7d,
      (select count(*) from whatsapp_webhook_events w where w.messaging_business_id = b.id and w.received_at >= $1 and w.processing_status = 'failed') as webhook_failed_7d,
      (select count(*) from whatsapp_webhook_events w where w.messaging_business_id = b.id and w.received_at >= $1 and w.processing_status = 'pending') as webhook_pending_7d,
      (select count(*) from whatsapp_webhook_events w where w.messaging_business_id = b.id and w.received_at >= $1 and w.processing_status = 'skipped') as webhook_skipped_7d,
      (select max(w.received_at) from whatsapp_webhook_events w where w.messaging_business_id = b.id) as last_webhook_at,
      m.last_at, m.sent_today, m.incoming, m.sent, m.delivered, m.read, m.failed, m.failed_today, m.pending, m.unknown
    from messaging_businesses b
    left join whatsapp_accounts a on a.messaging_business_id = b.id
    left join messages m on m.tenant = b.id
  )
  select product, kind, connection,
    count(*) as "businesses", sum(active) as "active", sum(setup_new) as "setupNew",
    sum(conversations) as "conversations", sum(conversations_today) as "conversationsToday",
    sum(active_automations) as "activeAutomations", sum(campaigns) as "campaigns",
    sum(sent_today) as "sentToday", sum(failed_today) as "failedToday",
    sum(incoming) as "incoming7d", sum(sent) as "sent7d", sum(delivered) as "delivered7d", sum(read) as "read7d",
    sum(failed) as "failed7d", sum(pending) as "pending7d", sum(unknown) as "unknown7d",
    sum(webhooks_24h) as "webhooks24h", sum(webhooks_7d) as "webhooks7d",
    sum(webhook_failed_7d) as "webhookFailed7d", sum(webhook_pending_7d) as "webhookPending7d", sum(webhook_skipped_7d) as "webhookSkipped7d",
    max(last_webhook_at) as "lastWebhookAt", max(last_at) as "lastActivity", max(setup_updated_at) as "lastSetupUpdate"
  from each_business group by product, kind, connection order by product, kind, connection`

// $1 is the start of the window, $2 now, $3 one product or null for all. Live businesses only.
const DAILY = `
  with scope as (
    select m.direction, ((coalesce(m.provider_timestamp, m.created_at)) at time zone 'Asia/Kolkata')::date as day
    from whatsapp_messages m join messaging_businesses b on b.id = m.messaging_business_id
    where coalesce(m.provider_timestamp, m.created_at) >= $1 and ($3::text is null or b.vertical = $3) and ${KIND} = 'live'
  ), days as (
    select (($1::timestamptz) at time zone 'Asia/Kolkata')::date + n as day from generate_series(0, 6) n
  )
  select to_char(d.day, 'YYYY-MM-DD') as date,
    count(s.day) filter (where s.direction = 'incoming') as incoming,
    count(s.day) filter (where s.direction = 'outgoing') as outgoing
  from days d left join scope s on s.day = d.day
  where d.day <= (($2::timestamptz) at time zone 'Asia/Kolkata')::date
  group by d.day order by d.day`

// $1 is the start of the window, $2 one product or null for all.
const ACTIVITY = `
  with scope as (
    select b.id, b.vertical as product from messaging_businesses b where ($2::text is null or b.vertical = $2) and ${KIND} = 'live'
  ),
  timeline as (
    select s.product, a.activated_at as at, 'WhatsApp connected' as event
      from whatsapp_accounts a join scope s on s.id = a.messaging_business_id where a.activated_at >= $1
    union all
    select s.product, a.updated_at, 'WhatsApp setup updated'
      from whatsapp_accounts a join scope s on s.id = a.messaging_business_id where a.status in ('pending', 'testing') and a.updated_at >= $1
    union all
    select s.product, t.updated_at, case when t.status = 'approved' then 'Approved template updated' else 'Rejected template updated' end
      from whatsapp_templates t join scope s on s.id = t.messaging_business_id where t.status in ('approved', 'rejected') and t.updated_at >= $1
    union all
    select s.product, r.started_at, 'Automation run started'
      from automation_runs r join scope s on s.id = r.messaging_business_id where r.started_at >= $1
    union all
    select s.product, r.updated_at, 'Campaign updated'
      from messaging_runtime_records r join scope s on s.id = r.messaging_business_id where r.collection = 'campaigns' and r.updated_at >= $1
  )
  select product, event, count(*) as times, max(at) as at from timeline group by product, event order by at desc, product, event limit 8`

const dayMs = 86_400_000

/** Midnight in India, as a UTC instant. */
function startOfTodayIst(now: number) {
  const offset = 330 * 60_000
  const local = new Date(now + offset)
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset)
}

function toRow(r: TeamRow): TotalRow {
  return {
    ...(Object.fromEntries(COUNTS.map((k) => [k, int(r[k])])) as Record<(typeof COUNTS)[number], number>),
    product: text(r.product),
    kind: text(r.kind) as TenantKind,
    connection: text(r.connection) as ConnectionState,
    lastWebhookAt: iso(r.lastWebhookAt),
    lastActivity: iso(r.lastActivity),
    lastSetupUpdate: iso(r.lastSetupUpdate),
  }
}

/** `product` limits the trend and recent activity to one product; test and demo set-ups never count in either. */
export async function loadWhatsAppTotals(product: string | null = null): Promise<TeamResult<Totals>> {
  await requireSuperAdmin()
  const source = teamDbSource()
  if (source === "none") {
    // A development server without the database shows labelled sample totals. A deployed one says what is missing.
    return process.env.NODE_ENV === "development" ? { ok: true, sample: true, data: sampleTotals() } : { ok: false, problem: "not_configured" }
  }
  try {
    const now = Date.now()
    const today = startOfTodayIst(now)
    const week = new Date(today.getTime() - 6 * dayMs)
    const rows = (await readTeam(TOTALS, [week, today, new Date(now - dayMs)])).map(toRow)
    const days = (await readTeam(DAILY, [week, new Date(now), product])).map((r) => ({ date: text(r.date), incoming: int(r.incoming), outgoing: int(r.outgoing) }))
    const activity = (await readTeam(ACTIVITY, [week, product])).flatMap((r) => {
      const at = iso(r.at)
      return at ? [{ product: text(r.product), event: text(r.event), times: int(r.times), at }] : []
    })
    return { ok: true, sample: source === "sample", data: { rows, days, activity } }
  } catch (error) {
    // The error itself is not logged: it can carry the connection address.
    const code = (error as { code?: string }).code ?? ""
    console.error("[whatsapp-totals] read failed", /^[0-9A-Z]{5}$/.test(code) ? code : "no database code")
    return { ok: false, problem: code === "42P01" || code === "42703" ? "no_tables" : code === "42501" ? "no_access" : "unreachable" }
  }
}
