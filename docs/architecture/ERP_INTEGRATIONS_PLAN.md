# TanyRetail: connect your ERP (plan)

**Status:** Phase 1 built on localhost (uncommitted), 9 December 2026. Phases 2 and 3 not started. · **Date:** 9 December 2026

## 1. What the shop owner gets

In **Settings → ERP & billing software**, the owner picks their software (Tally, Zoho, Busy, Marg …), pastes a link or keys (or signs in), and Tany keeps the online shop in step with it:

| Data | Direction | How often |
| --- | --- | --- |
| Products, item code, barcode, HSN, GST %, unit | ERP → Tany | New and changed items, every 5 min or instantly by webhook |
| Selling price, MRP (becomes `compareAtPrice`) | ERP → Tany | Same |
| Stock quantity (per warehouse/branch, owner picks which) | ERP → Tany | Same |
| Online orders (as Sales Order or Sales Invoice) | Tany → ERP | As soon as the order is confirmed |
| Cancellations and returns (credit note) | Tany → ERP | On change |
| Payment received (online orders) | Tany → ERP | On payment |

**Who owns what:** the ERP owns price, stock and tax facts. Tany owns photos, descriptions, categories and what is published. A sync never wipes a photo or description written in Tany.

## 2. Three ways to connect (covers every ERP)

1. **Cloud API: paste keys or sign in.** The ERP is online and has an API. Tany calls it directly. Live by webhook where the ERP supports it, otherwise every 5 minutes.
2. **Tany Connect (small desktop app) for desktop ERPs.** Tally, Busy and Marg run on the shop's own PC, so nothing on the internet can reach them. A small Windows app on that PC reads the ERP locally and pushes to Tany over HTTPS. It only makes outgoing connections, so no port is opened to the internet (Tally's own guidance for its HTTP server on port 9000).
3. **Universal: paste a link, or use the Tany API.** For any ERP not listed, or one with no API:
   - paste a **Google Sheet / CSV / Excel / JSON link** that the ERP exports to; Tany reads it every 5 minutes;
   - or give the ERP vendor/partner a **Tany API key**: they push stock and prices to Tany and receive orders by webhook.

## 3. The ten ERPs (and the extras)

Ordered by how common they are with small and mid Indian shops.

| # | ERP | Route | What the owner enters | Live updates | Confidence |
| --- | --- | --- | --- | --- | --- |
| 1 | **TallyPrime** | Tany Connect → Tally XML/JSON HTTP server (localhost:9000) | Install app, pick company | Every 1–5 min from the PC | High: documented by Tally |
| 2 | **Zoho Books** | Cloud API, OAuth (zoho.in data centre) | "Sign in with Zoho", pick organisation | Webhooks (workflow rules) + 5 min | High |
| 3 | **Zoho Inventory** | Cloud API, OAuth | "Sign in with Zoho", pick organisation, warehouse | Webhooks + 5 min | High |
| 4 | **Busy** | Tany Connect reading Busy's scheduled export, or a Busy channel-partner API | Install app, choose export folder | Every 5 min | Low: Busy publishes no public API |
| 5 | **Marg ERP 9+** | Tany Connect reading Marg export, or Marg API on partner request | Install app, choose export folder | Every 5 min | Low: no public API docs found |
| 6 | **GoFrugal** | Cloud API (eCommerce open API) | API URL + key issued by GoFrugal | 5 min | Medium: confirm endpoints with GoFrugal |
| 7 | **ERPNext / Frappe** | Cloud API, API key + secret | Site link (`https://shop.erpnext.com`), key, secret | Webhooks + 5 min | High |
| 8 | **Odoo** | Cloud API (JSON-RPC), API key | Odoo link, database, login, API key | Automation-rule webhooks + 5 min | High |
| 9 | **SAP Business One** | Service Layer REST | Service Layer link, company DB, user, password | 5 min | High (needs a public HTTPS link from their partner) |
| 10 | **Microsoft Dynamics 365 Business Central** | REST (OData v4), Microsoft Entra app | Tenant ID, environment, company, client ID + secret | Webhook subscriptions + 5 min | High |
| + | Ginesys (fashion/retail chains) | API link + key from Ginesys | API link, key | 5 min | Medium: docs on request |
| + | Oracle NetSuite | REST, OAuth 2.0 | Account ID, client credentials | 5 min | High |
| + | Vyapar, myBillBook, others | Universal: Excel/Sheet link | Link | 5 min | High (no public API) |

Each ERP becomes one "adapter" file with the same four functions: `testConnection`, `pullItems(since)`, `pushOrder(order)`, `verifyWebhook`. Adding an ERP later means adding one file and one entry in the profile list, the same way `lib/core/payments/gateway-profiles.ts` lists payment gateways.

## 4. How it fits Tany's code

**Reuse:**
- Keys stored like own payment gateways: one encrypted JSON blob per connection, under the shop's own key (`lib/crypto` v2, `encrypt(…, dealerId)`). Keys are never sent back to the browser; the form shows "saved" only.
- Products are `menu_items` (price, `compareAtPrice`, `stockQuantity`, `details.barcode/hsn/gst/unit`). Stock changes write `stock_adjustments` with reason `erp_sync`, so the existing stock history shows them.
- Schedules: the existing cron route and `*/5` trigger (`lib/core/scheduler`), one new job `erp-sync`.
- Webhooks: new `app/api/webhooks/erp/[connectionId]` route, signature checked per ERP.

**New tables (one migration):**
- `erp_connections`: shop, ERP, encrypted credentials, settings (warehouse, order type, price list), status, last sync time, last error, webhook secret hash, sync cursor.
- `erp_item_links`: shop, connection, ERP item ID/code ↔ Tany product. Matching on first sync: item code, then barcode, then exact name; anything unsure goes to a review list instead of being guessed.
- `erp_order_exports`: order ↔ ERP document number, status, attempts, last error. An order is never posted twice.
- `erp_sync_runs`: a short log per run (items added/updated, stock changes, errors) for the owner's sync history.
- `erp_api_keys`: hashed Tany API keys for the universal route.

**Screens (shadcn only, brand red; ERP logos allowed as third-party logos):**
- Settings → **ERP & billing software**: a card per ERP, "Connect" opens a side `Sheet` with that ERP's fields, a **Test connection** button, then the first-sync preview ("412 items found, 380 matched, 32 new").
- A **Sync** tab: status, "Sync now", last runs (`SimpleTable`), items that need matching (`DataGrid`, tick boxes, row actions).
- Products screen: a small "From Tally" badge and price/stock read-only while an ERP owns them.

## 5. Hard parts and how they are handled

- **Stock moving both ways.** A customer buys online; Tany takes the stock at once, but the ERP still shows the old number until the order is posted. Rule: Tany stock = ERP stock − units in Tany orders not yet posted to the ERP. No overselling and no bouncing numbers.
- **Customer details are sealed per shop.** Orders sent to the shop's own ERP are decrypted only inside the sync job, sent, and never logged. Tany admins still cannot read them.
- **Cloudflare time limits.** Each 5-minute run handles a slice: a time budget per run, a saved cursor per connection, large first imports spread over several runs.
- **ERP down or keys changed.** Connection goes to "needs attention", the owner gets a notification, orders queue and are posted when it is back. Online shop keeps selling on the last known stock.
- **Desktop app trust.** Tany Connect signs in with a one-time pairing code, gets a token only for that shop, and only sends what the owner chose.

## 5a. Tany Connect: what the Windows program must do (Tany side built)

The shop owner's steps are: download, open, press **Approve** in the browser. The program never shows a key, and the owner never types one unless they approve from another device.

| Step | Call | Notes |
| --- | --- | --- |
| Pair | `POST /api/erp/v1/agent/pair` `{deviceName, os, agentVersion}` → `{deviceCode, userCode, verificationUrl, interval, expiresIn}` | Show `userCode` and open `verificationUrl` in the default browser. Codes live 15 minutes. |
| Wait | `POST /api/erp/v1/agent/pair/poll` `{deviceCode}` every `interval` s → `pending` / `denied` / `expired` / `approved` + `token` | The key (`tany_dev_…`) arrives once. Keep it with Windows DPAPI, never in a plain file. |
| Check in | `POST /api/erp/v1/agent/checkin` every `pollSeconds` (30): `{agentVersion, os, detected:{software, version, reachable, companies, company, itemCount, ledgers, godowns, voucherTypes, problem}}` | The answer gives `paused`, `syncNow` and the owner's `settings`: `software` (tally, busy, marg, desktop_file) and `reader` (tally or folder), the export folder, company, party and sales ledgers, bill godown, the godowns whose stock is added together (`stockGodowns`), voucher type, bill prefix, safety stock, `gstType` (`intra` = CGST + SGST, `inter` = IGST), and the CGST, SGST, IGST, delivery, discount and tip ledgers. |
| Stock | `POST /api/erp/v1/items` (same as the Tany API), changed items only, at most 1000 per call | A full send when `syncNow` is true. Whole units: round Tally's decimal quantities. Online stock is the godowns in `settings.stockGodowns` added together (Godown Summary report, one read each); an empty list means Tally's totals. Tany fills the list from the owner's ticks, or the bill godown when none are ticked. If any godown cannot be read, send the totals and report it as `detected.problem` without stopping the sync. |
| Orders | `GET /api/erp/v1/orders?pending=1` → each has `action: "book" \| "cancel"`, lines with `itemCode`, `hsn`, `gstRate`, and `subtotal`, `discount`, `deliveryFee`, `gst`, `tip`, `total` | Book only when both main ledgers are set. Bill number = prefix + order code; before posting, look the number up in Tally so a retry never books twice. The bill: items (pre-tax) to the sales ledger; GST, delivery and tip credited and the discount debited to their ledgers; the customer debited `total`. |
| Result | `POST /api/erp/v1/orders/<code>/ack` `{erpNumber}` · `{result:"cancelled"}` · `{result:"failed", error}` | A failure shows under Orders with the reason. The units stay held, and the order is offered again. |
| Report (Busy, Marg, other software) | `POST /api/erp/v1/agent/rows` `{file:{name, modifiedAt}, rows: string[][]}` (at most 20,000 rows and 80 columns) | Check-in says `reader: "folder"` and `exportFolder`. The program sends the newest `.xlsx` or CSV in the folder each time it changes. Tany finds the heading row, skips groups and totals, and applies the items. `422` with a reason when the file can't be read. Stock only: no orders are booked, and none are held. |

**Security as built:**
- The program only makes outgoing HTTPS calls.
- Each computer has its own key; only a SHA-256 of it is stored, and a shop has one active computer at a time.
- Removing the computer in Settings, or switching software, stops its key at once.
- Approving from a different network from the computer's asks the owner to type the code shown on the computer.
- Approvals and removals are written to the audit log.

**For trying it locally without Windows:** `node scripts/tany-connect-sim.ts` acts as the program, with a pretend Tally held in memory.

## 6. Build order

| Phase | What | Rough size |
| --- | --- | --- |
| **1. Foundation + quick wins** | Tables, settings screen, sync engine, sync history, stock rule; **Universal link (Sheet/CSV/Excel/JSON)**, **Tany API keys + webhooks**, **Zoho Books, Zoho Inventory, ERPNext, Odoo** | ~2 weeks |
| **2. Desktop ERPs** | Tany Connect Windows app; **TallyPrime** first, then Busy and Marg via export files; **GoFrugal** | ~2–3 weeks |
| **3. Enterprise** | SAP Business One, Business Central, NetSuite, Ginesys | ~2 weeks, needs a test account for each |

**Needed from the business:** developer/test accounts (Zoho, Odoo, ERPNext are free to try; Tally Education mode works for testing), and partner contact with Busy, Marg, GoFrugal and Ginesys for their API documents.
