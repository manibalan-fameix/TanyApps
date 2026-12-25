# WhatsApp, Phase 1: automatic order updates

Integration (8 December 2026): copied into the current Tany checkout. The combined migration is 0055_whatsapp_order_updates, after campaigns, payment gateway and retail SEO migrations. Original build notes follow.

Status (29 November 2026): **Phase 1 is built and tested with Meta simulated.** It is not committed or deployed, and has not been tried against Meta. Sending is off by default.
Branch: `feature/whatsapp-order-updates`, from `staging` (37ed18c). Pull requests target `staging`.
Where the build differs from the design below, section 12 applies.

Update (18 December 2026, localhost only, Meta still simulated): **any Retail, Eats or Expert business can connect its own number** when `WHATSAPP_PILOT_DEALER_IDS=all`.

- **Who pays (B2):** Meta bills the business directly, with the payment method the business adds in WhatsApp Manager. Error 131042 pauses sending and tells the owner to add one.
- **Before a real business can connect (B2):** Tany's Meta app must be published, with advanced access to `whatsapp_business_management` and `whatsapp_business_messaging`.
- **Sign-up:** Embedded Signup version 5, because versions 2 and 3 were retired on 15 October 2026. Keeping the number in the phone's WhatsApp Business app too (coexistence, B1) is turned off in Meta's window: it needs chat history copied within a day, which is not built.
- **Number registration:** a number new to the Cloud API is registered while connecting. Its PIN is worked out from the number with the server's key, so nothing is stored. A change of `BLIND_INDEX_KEY` changes it.
- **Webhook (B4):** each connected account gets Tany's own webhook address. Check on the first real connection that template review events arrive there too. "Check with Meta" on the WhatsApp page reads them in any case.
- **TanyExpert:** four `tany_booking_*` messages for visits; three messages for influencers, with `tany_request_accepted` as the first.

## 1. Outcome

A Retail or Eats business connects its own WhatsApp number. Customers who agree get order updates from that number. The business sees what happened to each message.

**In:** connect and disconnect, utility templates, consent and opt-out, sending, delivery status, settings screen, per-order status.

**Not in:** inbox, campaigns, automation builder, chat ordering, WhatsApp OTP, Motos and Cabs, languages other than English, link buttons in templates.

Chat ordering is deferred. This is the working assumption until we decide otherwise.

## 2. Before we build or release

| # | Item | Blocks |
|---|---|---|
| B1 | **Replies and the shop's phone.** A number moved to the Cloud API may stop working in the WhatsApp Business phone app. Without an inbox, the shop would then not see customer replies. Meta offers a "coexistence" onboarding that may keep both. The existing signup code does not request it. Check Meta's current rules and test it. | Real businesses connecting |
| B2 | **Onboarding other businesses.** Confirm which Meta app review, access level and partner status are needed to connect numbers Tany does not own, and who pays Meta's message charges. | Pilot with outside businesses |
| B3 | **Delivery error 131042** on the current test account (billing or tax details). | Live testing on that account |
| B4 | **Webhook address.** Moving a Meta app's webhook to Tany can stop events reaching the older WhatsApp service. Use a separate Meta test app for Tany, or confirm that a per-account webhook override works. | Staging setup |
| B5 | **Resolved.** The custom-domain work (0049, 0050) is in `staging`. This branch adds `0051_whatsapp_order_updates`, which only adds things. It has been applied to a temporary test database only. | Nothing |

If B1 has no coexistence option, the pilot uses a number that is not needed in the phone app, the connect screen says so plainly, and an incoming message gets one automatic reply with the shop's phone number.

Do not run migrations, seeds or database tests against the database in `.env.local`. Use a disposable database.

## 3. What Tany has today

- `lib/core/notifications/outbox.ts` stores messages with the recipient encrypted per business. Only the `wa_link` channel is connected. Cabs uses it. Retail and Eats do not queue anything.
- `notification_optins` exists. I found no application code that records or checks consent.
- `lib/core/scheduler.ts` and `workers/cron` already run a job every minute.
- `lib/db/sealed.ts` and `scopedDb` encrypt customer details per business.
- There is no Meta webhook and no Meta API call.

### Order status is changed in several places

| Path | Change |
|---|---|
| `lib/restaurant/admin-actions.ts` `setOrderStatus` | Staff move or cancel an order |
| `lib/restaurant/auto-confirm.ts` `autoConfirmOrder` | `new` goes straight to `preparing`; `confirmed` is never stored |
| `app/(tenant)/sites/[dealer]/delivery/actions.ts` `riderUpdate` | Rider: out for delivery, completed |
| `app/(tenant)/sites/[dealer]/delivery/t/actions.ts` `tripAct` | Private rider link: same two changes |
| `lib/restaurant/stock-server.ts` `cancelAndRestock` | Cancel, including unpaid expiry |
| `lib/restaurant/payments.ts` `applyOrderPayment` | `pending_payment` to `new` |
| `placeOrderAtomically` | Creates checkout and monthly orders |

`riderUpdate` and `tripAct` update without checking the status they read. Two quick taps can both succeed.

## 4. Which messages are sent

| Update | When | Condition |
|---|---|---|
| Confirmed | The order first becomes `confirmed` or `preparing` | Includes the stock bot's direct move |
| Ready | `ready` | Pickup and dine-in only |
| Out for delivery | `out_for_delivery` | Delivery only |
| Completed | `completed` | Wording depends on delivery or collection |
| Cancelled | `cancelled` | Only if the order was past `pending_payment` |

There is at most one message per order per update. An unpaid order that expires sends nothing. Payment and refund messages are out of scope, so the cancel message promises no refund.

Each business can turn each update on or off.

## 5. Design

```
status change ──┐ one transaction
                ├─ conditional order update
                └─ queue row (if connected, enabled, consented)
                          │
              every-minute job: claim, re-check, send to Meta
                          │
Meta webhook ── signature check ── delivery status ── order page
```

### 5.1 One place to queue

Add `queueOrderUpdate(db, order, previousStatus)` in `lib/whatsapp/order-updates.ts`. Every path in section 3 that reaches a status in section 4 calls it inside the same transaction as the change. Paths without a transaction get one. `riderUpdate` and `tripAct` also become conditional on the status they read.

A unique key on `(dealer_id, dedupe_key)`, where the key is `order:<id>:<update>`, stops duplicates in the database itself. A duplicate insert is ignored and must not fail the order change.

A WhatsApp problem must never block an order. No call to Meta happens inside an order transaction.

### 5.2 Database

All new tables have `dealer_id`, are listed in `lib/db/tenant-tables.ts` and are covered by `tests/tenant-leak.test.ts`.

**`whatsapp_accounts`** (one per business): WABA id, phone number id (unique across Tany), display number and name, encrypted token, status (`pending`, `connected`, `disconnected`, `error`), updates switched on, last error code, timestamps.

**`whatsapp_templates`**: update key, name, language, Meta template id, status as reported by Meta, rejection reason. Unique per business, update key and language.

**Added to `notifications`:**

| Column | Purpose |
|---|---|
| `dedupe_key` | One message per order update |
| `claimed_at`, `expires_at` | Safe sending and expiry |
| `provider_ref_enc`, `provider_ref_hash` | Meta's message id, sealed, with a keyed hash for webhook lookup |
| `delivery_status`, `delivered_at`, `read_at` | Meta's delivery results |
| `error_code` | Meta's numeric code |

Add `unknown` to the status values. Meta's message id can encode the recipient's number, so these rows do not use the plain `provider_ref` column.

The queue payload holds the order id and update key only. Name, total and order code are read through `scopedDb` at send time.

### 5.3 Consent and opt-out

- Checkout gets an unticked box: "Send me updates about my orders on WhatsApp from {business}." It is shown only when the business is connected. Ordering works without it.
- A tick records an opt-in by phone hash, with its source and time. Ticking again after opting out clears the revocation.
- A message is queued only with an active opt-in, and consent is checked again before sending. This also covers monthly orders.
- A reply of `STOP` revokes the opt-in for that business only. No message text is stored.
- Guest checkout does not prove who owns a number. Existing checkout rate limits apply, and each message names the business and says how to stop.

### 5.4 Connecting a number

1. The owner opens Settings, then WhatsApp, and completes Meta Embedded Signup.
2. The server exchanges the code and checks with Meta that the token belongs to our app and grants the chosen account and number. Values from the browser are only hints.
3. A number already connected to another business is refused.
4. The token is saved, the app subscribes to the account's webhooks, and the templates are submitted.
5. Updates stay off until a template is approved and the owner switches them on.

Only the owner can connect, disconnect or change settings, enforced in server actions. The business id comes from the session, never from the request.

**Token storage (decision D1):** use `encrypt(token, dealerId)`, as Tany already does for other per-business secrets. It avoids a Google Cloud dependency. The trade-off is that `ENCRYPTION_KEY` plus a database copy would expose the tokens. The alternative is to keep Google Secret Manager.

Disconnect deletes the stored token, stops queued messages and unsubscribes at Meta where possible. Message history stays.

### 5.5 Sending

A new `send-whatsapp` job runs every minute from the existing cron setup.

- Claim a small batch with a conditional update, so two runs cannot take the same row. The batch must finish well within the cron call's 25-second limit.
- Before sending, re-check: account connected, updates on, template approved, consent active, order status still matches, message not expired. Otherwise mark it `skipped` with a reason.
- Messages expire after 2 hours.
- Meta clearly refused for a temporary reason, such as a rate limit: retry with increasing delay, at most 5 attempts.
- Meta clearly refused for a lasting reason: `failed`.
- The result is unclear (timeout, server error, or a crash while sending): `unknown`. **Never retried automatically**, because the customer could get it twice.
- An account-level failure, such as billing or a revoked token, pauses that business's sending and shows the reason in settings.
- One business's failures or backlog must not stop another's messages.

Delivery may take about a minute. Sending immediately after the status change can be added later.

`WHATSAPP_SENDING_ENABLED` is a global switch, off by default. During the pilot, only listed businesses can connect.

### 5.6 Webhook

`/api/webhooks/whatsapp`, on the app host.

- `GET` answers Meta's verification, and refuses if the verify token is not configured.
- `POST` verifies `x-hub-signature-256` on the raw body, in constant time, and rejects if the app secret is missing, in every environment.
- Process **every** entry, change, status and message in a request.
- Find the business by phone number id, then do all further work through `scopedDb`.
- Status only moves forward (`sent`, `delivered`, `read`). A late `failed` never replaces `delivered` or `read`. Repeats have no effect.
- A receipt can arrive before the send result is saved. Return an error for a recent unmatched receipt so Meta retries. Ignore old unmatched ones.
- Handle template status and account status changes.
- Incoming messages: act on `STOP` (and the automatic reply under B1, at most once per customer per day). Store nothing else.
- Log ids shortened, statuses and error codes. Never numbers, names, text or tokens.

The lookup by phone number id lives in `lib/`, because lint rules block the raw database client in `app/`.

### 5.7 Templates

One English utility template per update, created in each business's own account, with fixed wording from Tany. Variables: customer name, order code, business name, and total where useful. Only Meta decides approval and category. If Meta changes a template to marketing, Tany stops using it and tells the owner.

### 5.8 Screens

shadcn components, hugeicons, Tany brand colours, `@/lib/toast`.

- **Settings, WhatsApp:** connection state, Meta's reason for any problem, template status, a switch per update, disconnect with confirmation.
- **Messages list** on that page, using `SimpleTable`: order code, update, status, reason, time. No customer number.
- **Order page:** each update's status.
- **Manual `wa.me` link:** stays for unconnected businesses and failed messages. For `unknown`, show "This may already have been sent. Check before sending again."

"Sent" means Meta accepted the message. Only "Delivered" means it arrived.

Read the relevant guides in `node_modules/next/dist/docs/` before writing code. Add Meta's origins to `lib/security/csp.ts`.

### 5.9 Settings and secrets

`META_APP_ID`, `META_EMBEDDED_SIGNUP_CONFIG_ID`, `META_APP_SECRET`, `META_WEBHOOK_VERIFY_TOKEN`, `META_GRAPH_VERSION` (one value for every call), `WHATSAPP_SENDING_ENABLED`, `WHATSAPP_PILOT_DEALER_IDS`.

Add them to `.env.example`, the secret upload script and deploy checks. Confirm the cron worker is deployed and running on staging.

## 6. Reusing the team's code

Source: the `tany-messaging` service, reviewed at 03e82ec.

| Source file | Use | Changes needed |
|---|---|---|
| `lib/whatsapp/embedded-signup-service.ts` | Adapt | Tany session and tables; token storage per D1; coexistence per B1. Check its phone registration step for new numbers: I saw none |
| `lib/whatsapp/delivery-error.ts` | Adapt | Store the code; show Tany's own wording |
| `lib/whatsapp/embedded-signup-login.ts` | Adapt | Browser launch only; drop debug capture |
| `lib/messaging/webhook-signature.ts` | Reuse | Add tests |
| `lib/messaging/payload.ts`, send logic | Rewrite small | Template messages only, with timeouts and clear result classes |
| `lib/templates/meta-templates.ts` | Adapt | Utility order templates |
| `lib/templates/starters.ts` | Wording only | Match section 4 |
| Webhook route, delivery receipts | Rewrite | Handle every item in a batch |
| Login, admin, business directory, Firestore, bot flows, orders, cart, screens | Leave out | Tany already has its own, or they are outside this phase |

Reused code is unproven until it passes Tany's tests.

## 7. Security and privacy rules

- Tany admin and super-admin screens show only connection state and counts. They never decrypt a recipient, message id or token.
- Tokens never reach the browser or logs.
- Customer details go to Meta only to send a message the customer agreed to. Update the privacy page and data-deletion steps to say so.
- Decide how long message records are kept (D3).
- Use separate Meta credentials for staging and production.

## 8. Tests

- **Events:** every path in section 3, including the stock bot, unpaid expiry and monthly orders.
- **Duplicates:** double taps, simultaneous staff and rider changes, repeated jobs, repeated webhooks.
- **Safety:** no consent, revoked consent, disconnected, template not approved, expired, outdated status, global switch off.
- **Sending:** accepted, temporary refusal, lasting refusal, timeout, crash while sending, account-level failure, one business not blocking another.
- **Webhook:** bad or missing signature, missing secret, batches across businesses, out-of-order and early receipts, `STOP`.
- **Isolation:** one business cannot read or change another's account, templates, messages or consent. Extend the tenant-leak test.
- **Privacy:** no plain number, name or message id in the new rows or logs.
- **Permissions:** staff cannot connect, disconnect or change settings.
- **Orders:** still succeed when WhatsApp is broken or unconfigured.
- Existing tests, type check and lint pass.

Meta is simulated in automated tests.

**Live check on staging:** connect a test number, approve templates, place Retail and Eats orders with consenting test phones, confirm delivery and read status, send `STOP`, force one failure, then disconnect.

## 9. Pull requests, in order

1. Database tables, scoping and tests.
2. Event queueing, conditional rider updates and consent at checkout. Nothing is sent.
3. Webhook.
4. Connect, disconnect, templates and settings screen.
5. Sender job, result handling and message statuses.
6. Privacy text, environment setup and live staging check.

Sending stays off until the live check begins.

## 10. Done when

- All tests above pass.
- The live check passes with real delivery.
- B1 and B2 have written answers.
- Turning off the global switch stops new sends within one job run.
- Failed and unknown messages are visible, and someone is named to watch them.

To roll back, turn off sending. Orders keep working. The database changes only add things, so they can stay.

## 11. Decisions

| # | Decision | Recommendation |
|---|---|---|
| D1 | Token storage | Tany's per-business encryption |
| D2 | Which plans get automatic updates | Pilot list now; decide pricing after the pilot |
| D3 | Message record retention | 90 days, pending privacy review |
| D4 | Pilot | One Retail and one Eats business we control |

## 12. Build notes

### Differences from the design

- Queueing is in `lib/whatsapp/queue.ts`. Staff and rider changes go through `lib/restaurant/order-moves.ts`, which changes the order only if it still has the status that was read.
- The message is queued inside a savepoint, so a queueing failure cannot undo the order change. When WhatsApp is not active for a business, the change is a plain update with no transaction.
- The "completed" message has one wording for delivery and collection.
- Account status is `connected`, `paused` or `disconnected`.
- Decisions D1 to D3 use the recommendations. Message records are deleted after 90 days.
- Settings were added to `.env.example` and the secret upload script. No new deploy check was added.
- WhatsApp is its own menu entry for Retail and Eats, at `/whatsapp`, not a page under Settings.
- No super-admin screen was added.
- It is one branch, not the six pull requests in section 9. It can be split before review.
- Registering a new number with Meta is not built.

### Checked

- Type check, production build and the full test suite (1,814 tests) pass. Lint has no errors and the same 37 warnings as before the change.
- One older menu test hit its 5-second time limit once in a full run. It passed alone and in later full runs.
- In a local browser with made-up data: the settings screen (not connected, connected, paused, staff, outside the pilot, phone width), an order's message statuses, and the checkout box.
- Through the local screens: an order without the tick saved no consent and queued nothing. A ticked order saved consent and queued "confirmed". "Mark ready" then queued "ready". The send job was not run.

### Not checked

- Anything against Meta: sign-up, template approval, sending, webhooks.
- The Cloudflare Worker build and the staging cron.
- The privacy and data-deletion wording, which needs legal review.
