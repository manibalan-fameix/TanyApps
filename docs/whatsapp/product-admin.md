# WhatsApp in the Tany super admin

**Model (product owner, 2026-11-30):** Tany provides the technology, sources and templates to brands. Each brand connects its own
Meta account, recharges it, manages its own templates and runs its own messages. The super admin therefore has **no business
profiles**: no business pages, inbox, customers or per-business templates and automations. The menu, overview and lists stay, added
up by product.

- `/super/whatsapp`: overview totals, product cards, needs attention, 7 day trend, delivery health, recent activity.
- `/super/whatsapp/message-status`, `/webhooks`, `/accounts`, `/setup-requests`, `/test-staging`: one row for each product.
- `/super/whatsapp/products` and `/products/<product>`: all 12 products; for a live one, its starter templates, automation recipes,
  triggers, actions and product tools (code, copied from `Fameix/Tany-whatsapp` 03e82ec; no database).

**Numbers** come from the team's database (`WHATSAPP_DATABASE_URL`, using `read-only-login.sql`), added up inside the query
(`lib/super/whatsapp-totals.ts`). With no address set, a development server shows labelled sample totals and a deployed one says the
database isn't connected. A product with only one business has totals that are that business's totals.

**Webhook health** reads `whatsapp_webhook_events`, which the team's service fills only with the save-first change
(`docs/webhook-save-first.md` in that project; local and not released as of 2026-12-01). Without it, the counts stay at zero.
Updates that match no business are saved in `whatsapp_webhook_inbox` and are not counted here.

"Live" and the product tools are the team's definitions, not a check of the running service.

Not built here: a brand connecting its Meta account, recharging, editing templates or sending. The team's code has Meta sign-up for
connecting; no recharge or wallet feature was found in it.
