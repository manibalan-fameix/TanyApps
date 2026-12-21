# Decisions

Choices made without asking, newest first within each phase. Reverse any of them if you disagree.

## Phase 1

**Conflicts with the prompt (preset or framework wins)**
- `middleware.ts` is `proxy.ts` in Next 16 (Node runtime, `proxy` export). Same behaviour.
- Tenant routes live at `app/(tenant)/sites/[dealer]/`, not `[dealer]/`. A bare `[dealer]` segment would be reachable directly at `/{slug}` on any host and could shadow admin routes. The proxy rewrites into `/sites/{slug}` and returns 404 for any direct request to `/sites/*`.
- Theme provider (and the `d` dark-mode hotkey) moved from the root layout to the admin layout. Buyer pages stay light and use only the dealer's tokens.
- Package manager is pnpm (repo standard); shadcn components added with `pnpm dlx shadcn@latest add`.
- shadcn here is Base UI based (`render` prop, not `asChild`).
- pnpm build scripts: `esbuild` install script denied in `pnpm-workspace.yaml`; its binary comes from optional deps and everything works.
- ESLint 10 crashes in `eslint-plugin-react` version auto-detection; React version is pinned in `eslint.config.mjs`.

**Dependencies**
- Added from Section 2: drizzle-orm, drizzle-kit, zod, next-auth (Auth.js v5 beta), vitest.
- Added implied by Section 2 but not named: `pg` (Postgres driver, also what pg-boss uses), `@auth/drizzle-adapter`, `@types/pg`.
- No `tsx`. Scripts run on Node 24 native TypeScript, so schema files use explicit `.ts` import specifiers and `allowImportingTsExtensions` is on.

**Schema additions beyond Section 6**
- `dealers.business_hours` (jsonb) for test-drive slots.
- `leads.consent_at` (not null) to record DPDP consent.
- `cars.variant_id` is nullable: a draft exists before the dealer picks a variant match.
- `dealers.theme` holds colours and radius only. Name and logo stay in their own columns rather than duplicating them in the jsonb.
- Auth.js `users` and `accounts` tables; sessions are JWT, so no sessions table.
- `price_events.car_id` has no cascade and a DB trigger blocks UPDATE, DELETE and TRUNCATE. Cars with history are archived, never hard-deleted.
- The 12 photo angles: front 3/4, rear 3/4, left side, right side, dashboard, odometer, front seats, rear seats, boot, engine bay, front tyres, rear tyres. Section 7.1 lists nine named angles plus "each tyre group"; this is my reading of the count. Adding an enum value later is a cheap migration.

**Tenancy**
- `scopedDb(dealerId)` is the only data access for app code. ESLint blocks importing the raw client from `app/`, `components/`, `hooks/` and `proxy.ts`. Update and delete require an explicit `where`; `dealer_id` and `car_id` are stripped from update payloads at runtime.
- Child tables (media, RC lookups, views, transfers, price events) have no `dealer_id`, so they scope through an ownership subquery on `cars`.
- `dealers` and the auth tables are read through the raw client only in `lib/tenant` and `lib/auth`.
- A test fails when any table gains `dealer_id` or `car_id` without being registered as tenant-scoped.
- Reserved subdomains: `app`, `www`, `api`, `admin` and others in `lib/tenant/host.ts`. Only one label deep.
- Custom domains resolve only when `verified_at` is set and the plan allows them. Cached in memory for 60 seconds. Setup: docs/custom-domains.md.
- Offered to every product (`lib/domains/rollout.ts`). Only Motos has been tried on a real domain; the others still need the checks in docs/custom-domains.md before their customers are moved.
- The owner adds one record: a CNAME to `<claim token>.<CUSTOM_DOMAIN_TARGET>`. The token proves ownership before Cloudflare is told of the name, so a leftover CNAME cannot be claimed by someone else (a TXT record is the fallback where a provider hides CNAMEs). The owner then confirms it as the main address; only then do `<slug>.<root>` pages redirect to it (307, so it stops when the domain breaks or the plan ends). One domain per business. A bare domain typed in becomes `www.` plus a forwarding step. An unverified claim can be taken over after 72 hours.
- The proxy strips any client-supplied `x-tenant-slug` and sets its own. Tenant hosts can reach `/api/t/*` only; everything else under `/api` is 404 there.

**Plans (no billing)**
- TanyEats and TanyRetail: Starter 1,499, Growth 1,999, Pro 2,999 a month (launch prices, 2026-12-18), in `lib/verticals`. Motos and Expert stay on the shared table in `lib/plans.ts`; Cabs has its own. Razorpay never changes the price of a running subscription, so a shop that bought at the old price keeps paying it until it chooses a plan again.
- starter 25 cars (raised from 20), growth 50, pro 100, scale 1000 (the "100+" tier). White label and custom domain on for pro and scale. Adjust in `lib/plans.ts`.

**Other**
- Brand is Tany, product suite is Tanyverse (renamed from TanyApps on 2026-12-11; repo, workers and database keep the tanyapps name) (TanyCars, TanyEats built; TanyMarts, TanyGifts, TanyMeds later). Copy lives in `lib/copy.ts`.
- Existing cloud resources keep their original names (former Firebase project `showmoto-5e1b2`; R2 now `tany` at cdn.tany.in) because they cannot be renamed in place.
- Theme validation: text colours are auto-adjusted to WCAG AA (4.5:1). A primary colour under 3:1 against white is rejected because buttons and links would vanish. The "near-black" fallback goes to pure black in the mid-tone band where near-black cannot reach 4.5:1.
- Radius options: none, sm, md (preset default), lg.
- A user belongs to one dealer in v1; if several links exist the earliest wins.

## Phase 2: variants, RC, matching

**Read before trusting**
- `data/variants/chennai-top40.csv` (45 models, 446 rows) was written from my own knowledge, not from manufacturer data. Engine sizes, fuel and transmission pairings and especially the model-year ranges are approximate. Have someone who knows the Chennai resale market skim it. It only carries fields I am fairly sure of (engine cc, fuel, transmission, body type, seats). No feature lists or detailed specs are included.
- Models still on sale are given a `year_to` of 2024 (the data cut-off) instead of blank. Year is a soft signal in matching, so a 2025 car still matches, but update the file if you want it exact.
- The Surepass adapter (`lib/rc/surepass.ts`) is written from public documentation and has never been called with a real key. The endpoint and field names are unverified. It maps several candidate field names defensively. Make one real call and compare against a known vehicle's RC before relying on it.
- Nothing that calls the vision model has been run against the live API, because there was no key. The client is unit-tested with fakes: valid JSON, schema violations, refusals, truncation and API errors all return null instead of throwing.

**Choices**
- Added dependencies: Google Gemini via REST `fetch` (no SDK; the vision model, which Section 2 leaves unnamed), `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` (R2, named in Section 2), `pg-boss` (Section 2), `@playwright/test` (Section 2).
- Vision model defaults to `gemini-3.6-flash` (override with `VISION_MODEL`), with thinking off because these are short extraction tasks on the dealer's waiting path. Refusal fallbacks are not enabled: a refusal is treated as "no answer" and the dealer types the value.
- Variant matching is rules first (make, model, variant, fuel, transmission, year, with typo tolerance). The model is only asked when the top two results are close, and it can only reorder catalogue ids we send. Ids it invents are discarded, so it cannot invent a variant or its specs.
- A variant must be chosen before publishing. If a car is not in the catalogue, add it to the CSV. There is no free-text car.
- RC data is cached per car for 30 days. Rate limits: 40 lookups per dealer per hour (counted in the database) and 25 per IP per hour (in memory, per server instance).
- The mock RC provider never sets `rc_verified_at`, so mock data can never earn the "Verified from RTO records" badge.
- RC records keep no owner name, address, chassis or engine number. Adapters only read the fields in `RcRecord`. The raw provider response is stored encrypted for the 30-day cache.
- Duplicate plate detection is not done: plates are encrypted with a random IV, so they cannot be compared without adding a blind index. Ask if you want one.

## Phase 3: add-a-car flow

**Choices**
- Schema additions: `cars.year` is nullable (a draft has no year until the RC or dealer supplies it), `cars.caption`, `car_media.analysis`, and unique keys on variants (natural key) and `car_media.r2_key` (makes upload retries idempotent).
- Uploads: the browser asks a server action for a slot and a presigned URL, sends the file straight to storage, then confirms. The server checks the object exists and is a sane size before marking it uploaded. Photos are resized to 1920px and re-encoded on the device, which also strips EXIF location data.
- Offline queue: IndexedDB, one upload at a time, cover photo first, video last, exponential backoff, resumes after a closed tab. It runs for the whole admin session, so uploads continue while the dealer navigates. There is no service worker yet, so uploads pause when the app is closed and resume next time it opens (Phase 6, PWA).
- Publishing needs only the cover photo (Front 3/4) to have landed. A confirmed upload counts even if the screen has not refreshed yet.
- Publishing runs in one transaction: live-car cap check, canonical slug (`2017-maruti-baleno-alpha-tn11`, numeric suffix on collision), status change and the append-only price event. Re-publishing does not add a second "listed" event.
- Development storage: with no R2 keys and `NODE_ENV=development`, files go to `.local-uploads/` through `/api/dev-storage` and are served from `/api/t/media`. Both return 404 whenever R2 is configured or in production.
- Carousel: 4:5 crops are made on the phone at share time, so nothing extra is stored or paid for. Web Share with files is used when the browser supports it, with download and copy as fallbacks.
- Caption: written by the model when a key is set, but only accepted if it contains the exact link and price and adds no other URLs, and does not claim RC verification the car has not earned. Otherwise a deterministic template is used.
- Short link: `/{code}` on a tenant host 301s to the canonical URL in `proxy.ts`. The lookup is filtered to that dealer's own cars, so a code on one dealer's subdomain can never resolve another dealer's car. Sold cars still resolve; drafts and archived cars do not.
- The canonical car page is a basic placeholder (hero, price, facts). The full buyer page is Phase 4.
- Video: `pnpm worker` runs a pg-boss consumer that makes 360p and 720p HLS plus a poster and asks the model which of the 12 angles the video shows. Analysis frames are held in memory only; they are never stored and never used as listing photos. The worker reads the whole original into memory (400 MB cap) before processing; move to streaming if that becomes a problem.
- The worker and its ffmpeg command construction are unit-tested, and the job logic is tested against a real database with a fake ffmpeg. **It has not been run with a real ffmpeg**, because none is installed here.
- Dev sign-in bypass now loads the real seeded dealer when a database exists, so the whole flow can write real rows.
- Server actions accept request bodies up to 2 MB (plate photos travel to the OCR action as base64).
- E2E runs use their own port and build directory and hide the Next.js dev badge, which otherwise covers the camera's Skip button.

## Super admin (Tany team)

- Lives at `/super` on the same app host and login as the dealer admin, in its own route group `app/(super)`. Same shell, sidebar, grids, stat cards and charts as the dealer admin.
- Access is an email allow-list in `SUPER_ADMIN_EMAILS`. Signed out goes to login; anyone else gets a 404 so dealers cannot tell the area exists. In development `SEED_OWNER_EMAIL` and the dev user are allowed too. Every data function in `lib/super/data.ts` re-checks, so a page cannot forget the guard.
- Read-only for now: no plan changes, suspensions or deletes from here. Those need an audit log table (who did what), so they wait for a migration.
- Depth: overview and analytics with period-over-period change, activation funnel, health (healthy, new, at risk, dormant), cohorts and mixes; a tabbed account view per business; platform-wide lists (customers, menu, reviews, enquiries, coupons, delivery); live activity feed; search; CSV export of every list. All days are bucketed in IST.
- GMV counts orders that are not cancelled and not awaiting online payment.
- Health: at risk = payment trouble or cancelling; dormant = no lead, order, listing or booking in 30 days; new = joined this week.
- CSV cells starting with = + - @ get a leading quote so a spreadsheet does not run them as formulas. Phone columns therefore start with a quote.
- The only place outside `lib/db` and `lib/auth` that uses the unscoped database client is `lib/super` (it reads across all dealers by design).
- Buyer and guest phone numbers show the last four digits only. Registration numbers and RC data are not shown.
- MRR counts businesses in the paying or payment-grace phase at their plan price (yearly plans at 11/12 of monthly). Trials and the free plan count as zero.

## Share and campaigns

- Posters are drawn on a canvas in the owner's browser (lib/share/poster.ts), not rendered on the server: the device shapes Tamil and other scripts, the preview is the shared file, and nothing is stored. Only qrcode was added.
- Sharing is tap to share. No social account is connected. Posting automatically or on a schedule needs Meta's APIs and approval, and is not built.
- A campaign has its own link, /s/<code>. Visits are a per-channel counter in the database, so results do not depend on Analytics Engine. An order placed on the same device within 7 days of opening the link is credited to it. Car leads and cab bookings are not credited yet.
- Order credit is its own table, so `orders` is unchanged and checkout and order screens work in a database without migration 0051. There, quick share works and campaigns say they need the update.

## A brand's own payment gateway

- Razorpay only. When a brand has its own Razorpay account connected, new food, shop and car booking payments are taken there, whatever CUSTOMER_ONLINE_PAYMENTS says. The other gateways are saved but not used by checkout.
- No column records which account took a payment. Refunds, status checks and recovery ask Tany's account first, then the brand's, and stop on any error other than "no such id".
- A brand knows its own secrets, so its signature alone never confirms a payment: Razorpay is asked whether the brand's account holds that payment for that order.
- Each brand has its own webhook, /api/webhooks/razorpay/<business id>, limited to that business's orders.
- Disconnecting or replacing the account leaves payments already taken there out of reach: their refunds fail and go to a person.

## TanyExpert

- Shares the ordering engine with TanyEats and TanyRetail (industry `experts`). A service is a `menu_items` row with `details.durationMinutes`; a booking is an `orders` row with `fulfilment = "visit"` plus one row in `appointments`. A row there with no order is time the owner blocked.
- Two bookings can never hold the same time: the database refuses it (`appointments_no_overlap_ex`), so it also holds when many people book at once. Cancelling gives the time back.
- Calendar, both ways, without a Google login: the owner subscribes to a private link in their calendar app, and pastes their calendar's secret iCal address so that their own events block bookings. Only busy times are stored. Google decides how often it re-reads the private link, which can take hours. Writing to Google Calendar at once would need Google's approval of our app.
- The secret address may only point at Google, Apple or Outlook, over https, and redirects are checked again, because the server fetches it.
- Bookings are confirmed automatically by default. If the distance could not be checked (the map service did not answer), the booking waits for the owner.
- A professional often works from home, so their public page gets only a rough spot (about 1 km) and the range, never the saved address or directions.
- Prices include GST, and GST starts at 0.
- An influencer (business type `influencer`) works online, so a booking has `fulfilment = "online"`: no appointment, address, visit charge, opening hours or calendar. The brand must write a brief, and the booking always waits for the influencer to accept or decline it; declining refunds an online payment in full. This follows the business type at the time (`dealerOrderSettings`, `worksOnline`), so changing the type in Business details switches it. No migration was needed. Follower counts are typed by the influencer, not checked with Instagram or YouTube.
- The owner gets a WhatsApp alert for each new booking, from Tany's own number (`lib/vendor-messages/booking-alert.ts`), right after it is placed or paid for; what could not go out is tried again by the `vendor-messages` job for an hour. It holds the booking code, service, time, pincode and whether it still needs the owner, never the customer's name, number, address or note. The wording is the Meta templates `expert_new_booking` and `expert_new_request` in the messaging service. Off unless `VENDOR_MESSAGES_ENABLED` is "true".
- Migration 0059 adds the `experts` industry and needs the `btree_gist` extension, which a database owner can create. Apply it before anyone can sign up for TanyExpert; the shops' scheduled jobs work with or without it.

## Orders: table and Kanban

- The Orders page (and Bookings, for a professional) has a Table / Kanban switch. The choice is a cookie on `/orders`, so the server draws the right view first time and it survives opening an order.
- A card moves one step at a time, or to Cancelled, under the same rule as the table (`nextStatuses`), because each step can send the customer a WhatsApp message. Dropping it further ahead explains the next step instead.
- Cancelling, finishing with cash still to collect, and sending out without a delivery partner each ask first.
- The photos on a card are the menu items' current photos, looked up when the page is drawn. They are not copied onto the order, so an item that was deleted or has no photo is not pictured.
- An open board is read again when a new order arrives, when the tab is returned to, and every minute. Finished columns show the latest 20; both views read the latest 500 orders.

## Table booking (TanyEats)

- Guests book a table the way they book a cinema seat: guests, day and time, a table on the plan, details, then a ticket with a code. The steps are in `components/tables/table-booking.tsx`; the rules shared by the screen and the server are in `lib/tables/plan.ts`.
- A guest picks whole tables, not single chairs. Up to 4 tables in one area can be joined for a larger group.
- Two bookings can never hold the same table at the same time: the database refuses it (`table_holds_no_overlap_ex`). A table is held when the booking is made, not while the guest types; the plan is read again every 20 seconds, and a guest whose table went is told.
- Visitors get which tables are taken and when, never by whom. Names, numbers and notes are sealed like other customer data.
- Times come from the opening hours. The sitting length, notice, days ahead, largest group and automatic confirmation are in `orderSettings.tables`, changed on Tables and rules.
- Without tables or opening hours, the Book table page is the old request form and the restaurant calls back.
- No payment is taken to book. A deposit would need its own payment and refund flow.
- The plan is rows of tables by area, not a drawn floor plan. Guests get no WhatsApp message: that needs a template approved by Meta.
- Table bookings opens on Live tables: each table is free, booked or seated right now (`lib/tables/live.ts`), read again every 15 seconds. A booked table stops being free 15 minutes before its guests are due. Guests who stay past their time keep the table until staff tap "Guests left", for at most 3 hours.
- Guests see "5 tables free now" on the shop home and the Book table page (`tablesFreeNow`): the number only, while the restaurant is open and takes table bookings. Owners can hide it (`showFree`), and should if staff do not mark walk-ins.
- A walk-in is a staff booking with status seated. It is kept for a normal sitting, or until the table's next booking. The live view is only as right as the taps: dine-in orders carry no table, so they do not mark one as in use.
- Migration 0060 must be applied before this code runs: both table booking pages read its columns.

## WhatsApp from a business's own number

- Every Retail, Eats and Expert business can connect its own Meta WhatsApp account. Meta charges that business directly for messages. Tany provides the feature and never carries or resells those charges.
- Automatic updates need Growth or above (`whatsappUpdates` in `lib/plans.ts`), checked when a message is queued and again when it is sent. On a lower plan the number stays connected and nothing is sent.
- `WHATSAPP_PILOT_DEALER_IDS` is `all`, or a list of business ids for a limited start.
- Wording follows the kind of work: orders, visits or online requests. A message is sent only if the wording Meta approved is the one for that kind of booking.

## Branches (TanyEats and TanyRetail)

- One account, many branches. Each branch is a complete business (a `dealers` row) with its own page, orders, stock, staff, payment gateway and plan; `brand_branches` only says which belong together. Signing up again for the same product is still refused: branches are added in Settings, Branches.
- Every branch pays full price through its own subscription, and branches can be on different plans. An added branch cannot use the free plan and gets a 7-day trial (`BRANCH_TRIAL_DAYS`). While an added branch's trial has ended and it was never paid for, no further branch can be added.
- The look, hours, ordering rules and, if asked, the catalogue are copied once. Address, map pin, payment gateway, WhatsApp, ERP, coupons, banners, delivery zones, staff and customers are not. Where stock is counted, the copy starts at 0.
- Copied items keep photos stored under the first branch's folder, so editing an item accepts the photos already on it.
- A branch's contact number is proved and kept on `brand_branches.verified_phone`, so it never replaces the number its owner signs in and gets codes on.
- The links are in their own table, not a column on `dealers`, so the app works before migration 0061 is applied: the Branches page then says it needs the update.
- The brand page is `/branches` on every branch's address. It lists branches that are online, have a map pin and are not hidden (`profile.brandPageHidden`). Distance is worked out in the customer's browser; their location is not sent to us.
- The brand's one address is its main branch's, own domain included. With "Ask customers to choose a branch first" on (`profile.brandPageFirst` of the main branch), opening its home page leads to `/branches` until the customer picks the main branch (a 30-day cookie). Links to inner pages, taps on Home inside the shop, search engines, link previews and SEO pilot shops are never sent there.
- `/branches` is drawn outside the shop's frame (no cart, no location pop-up), so links to it are plain links that load the page in full. It stays up when the branch whose address it is on is offline.
- Carts, sign-in and the browser's location permission belong to one branch's address, so a customer can be asked for their location again after choosing a branch.
- **Managers** are staff who also run one shop's day-to-day settings (`canManageShop` in `lib/core/permissions.ts`): hours, ordering rules, location and range, delivery zones and partners, coupons, banners, home page, storefront words, return rules, monthly offer, tables. Refunds, payouts, billing, the team, business details, colours, the web address, connected software, other branches and their combined sales stay with the owner. A manager belongs to one branch; someone who runs two is made a manager in each.
- A manager is a row in `team_managers` (migration 0062) beside an ordinary `staff` membership, so an older version of the app, or a database without 0062, sees staff. Without 0062 the role is not offered.
- **Combined sales** (Analytics, All branches) are added up in SQL for branches the signed-in user owns. No order or customer is loaded. Cancelled and unpaid online orders are not sales, here and on the one-branch Analytics page.
- **Sending products** to other branches is the owner's only. Products match by barcode, else by name; where more than one fits, nothing is guessed. Prices, details and adding missing ones are chosen separately. Stock, sold out, bestseller and hidden are never sent. A rename is only sent where the barcode matches. A branch connected to billing software can have its prices changed back by the next sync, and the screen says so.
- Not built yet: branches for TanyExpert, TanyCabs and TanyMotos.

## Phone app (store backend)

- Below 768px the store backend behaves like an installed app; from 768px it keeps the desktop layout. It is one set of pages, not a second app: `usePhone()`, CSS in the "Phone app" part of `app/globals.css`, and the shared table, sheet and dialog parts do the work.
- The server guesses phone or desktop from the browser's name, so the first paint is already right.
- The tab bar is Home, the inbox (orders, bookings or leads), add, the catalogue and More. It is hidden on screens for one task, such as adding an item.
- There is no `loading.tsx` in the shell (it caused a render loop), so a thin progress line shows that a tap was heard.
- The service worker only shows an offline page. It never stores shop or customer data.
- Android's back button closes an open sheet or dialog first, in browsers with `CloseWatcher`. iPhones have no equivalent, so every sheet has its own back button.

## New-order alerts on phones (Web Push)

- Each person turns alerts on for each phone or computer, in Notifications or from the offer on the Orders page (`components/app/push-alerts.tsx`). One browser speaks for one person: signing out, or someone else signing in, stops the old alerts.
- They go out from `runStockBot`, the one place every real order passes (cash, paid online, monthly), after the customer has their answer. TanyEats, TanyRetail and TanyExpert. The vendor-messages job retries for 15 minutes. An order is announced once (`push:new_order:<id>` in `notifications`).
- An alert shows the amount, number of items, kind of order and shop name. Never the customer's name, number, address or note: it can show on a locked phone.
- The protocol is written out in `lib/push/web-push.ts` with Web Crypto, tested against the RFC 8291 example, so no package is needed and it runs on Cloudflare. Our server only calls the browser makers' own push services.
- Needs `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (one pair per environment, never changed later) and migration 0063. Without either, the switch is not offered and orders work as before.
- On an iPhone alerts need the installed app (iOS 16.4 or later). Apple allows nothing else.
- TanyMotos leads (test drive, enquiry, paid booking) use the same engine: `lib/push/new-lead.ts`, key `push:new_lead:<id>`. The alert shows the car, the time asked for and the showroom, never the buyer or the question. It sounds even while Tany is open, because the app has no lead sound of its own.
- Not built yet: alerts for TanyCabs bookings, table bookings and returns while the app is closed.

## New-order sound

- While Tany is open, a new order plays a spoken alert ("voice 1" unless changed) from `public/sounds`. Each device picks voice 1, voice 2 or the plain chime in Notifications (`components/restaurant/order-sound.ts`, kept in that browser).
- TanyExpert bookings, table bookings and returns keep the chime, because the voices say "order". If a recording cannot be loaded, the chime plays.
- With Tany closed the phone's own alert sound plays: browsers do not let a website choose it.
