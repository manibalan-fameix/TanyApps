// Tenant access modes, enforced. Every file that may use the raw database client is listed here with the access mode that justifies it,
// and every route handler and server action must show its authorization or be listed as intentionally public. Adding a file or an
// entry point fails these tests until it is reviewed and added with a reason: this is the guard against future accidental
// cross-tenant access, alongside the scoped repositories (tests/tenant-leak*.test.ts) and ESLint's ban on the raw client in app/.
import { readdirSync, readFileSync, statSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"

const ROOT = path.resolve(__dirname, "..")
function walk(dir: string, re: RegExp, out: string[] = []): string[] {
  let names: string[] = []
  try {
    names = readdirSync(dir)
  } catch {
    return out
  }
  for (const name of names) {
    if (name === "node_modules" || name.startsWith(".")) continue
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) walk(full, re, out)
    else if (re.test(name)) out.push(full)
  }
  return out
}
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/")
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8")

/**
 * The four access modes of the platform:
 *  tenant   : one business, through scopedDb(dealerId) only. Needs no entry here because it never uses the raw client.
 *  public   : an anonymous visitor, resolved to a business from the host, then scopedDb.
 *  platform : the Tany team (lib/super), behind requireSuperAdmin() in every function.
 *  system   : trusted background work and webhooks that must find a tenant first (by a provider id, or by sweeping), then act through scopedDb/scopedTransaction.
 * The raw client (unscopedDb) is allowed only for the reasons below.
 */
type Mode = "identity" | "tenant-root" | "provider-lookup" | "system-sweep" | "platform-admin" | "global-data" | "audit-trail" | "usage-accounting" | "infrastructure"
const RAW_CLIENT_USERS: Record<string, Mode> = {
  // identity: users, accounts and memberships (global tables that define who a person is)
  "lib/auth/account.ts": "identity", // the signed-in person's own users row, by session id; read only
  "lib/auth/actions.ts": "identity",
  "lib/auth/context.ts": "identity",
  "lib/auth/firebase-user.ts": "identity",
  "lib/auth/index.ts": "identity",
  "lib/auth/local-login.ts": "identity",
  "lib/auth/my-name.ts": "identity", // changes only the signed-in person's own name, by session id
  "lib/auth/otp-access.ts": "identity", // whether the Tany team stopped WhatsApp codes for a number; read only
  "lib/auth/teammate-login.ts": "identity",
  // tenant root: the dealers row itself and per-business settings that live on it (no dealer_id column to scope by)
  "lib/tenant/billing.ts": "tenant-root",
  "lib/tenant/branches.ts": "tenant-root", // links businesses of one brand; another branch is listed or copied from only when the signed-in user is its owner; the public brand page reads only what each branch's own page already shows
  "lib/tenant/branch-sales.ts": "tenant-root", // adds up orders of several branches in SQL, only for ids listBranches returned to their owner; loads no order or customer
  "lib/tenant/managers.ts": "tenant-root", // opens the transaction that writes a role change and the security trail together; every read and write is scoped
  "lib/tenant/create-dealer.ts": "tenant-root",
  "lib/gst/store.ts": "tenant-root", // the owner's own GST record on their dealers row, by the id from the session; sealed under that business's key
  "lib/tenant/dealer.ts": "tenant-root",
  "lib/tenant/invites.ts": "tenant-root", // finds an invitation by its secret token before the business is known; every write after is scoped
  "lib/tenant/domains.ts": "tenant-root", // reads who holds a domain name and sweeps every domain for the scheduled job; every write after is scoped to that row's business
  "lib/tenant/lists.ts": "tenant-root",
  "lib/tenant/payment-gateway.ts": "tenant-root", // one business's own gateway row, always by its id; read by checkout and the brand webhook before any scoped work
  "lib/tenant/lookup.ts": "tenant-root",
  "lib/tenant/route.ts": "tenant-root",
  "lib/tenant/settings.ts": "tenant-root",
  "lib/tenant/team.ts": "tenant-root",
  "lib/tenant/user-phone.ts": "tenant-root",
  "lib/tenant/vendor-by-phone.ts": "identity", // Tany's own WhatsApp number: finds the businesses a verified sender number belongs to (signed service request only); counts are read through scopedDb
  "lib/core/jobs/reconcile-subscriptions.ts": "tenant-root", // reads only the dealers rows that carry a subscription, and which businesses were sent a WhatsApp payment link (audit_log ids only); every write goes through applySubscription
  "lib/restaurant/admin-actions.ts": "tenant-root", // writes only the signed-in business's own dealers row, id from the session
  "lib/cars/publish.ts": "tenant-root", // reads the business's plan row and opens the publish transaction
  // provider lookup: a Razorpay order/payment id identifies the row, then the tenant is known and all later work is scoped
  "lib/bookings/service.ts": "provider-lookup",
  "lib/restaurant/payments.ts": "provider-lookup",
  // system sweeps: scheduled jobs and the run-once lock
  "lib/restaurant/monthly-orders.ts": "system-sweep", // the daily job: finds shops with monthly groceries on, then does every read and write through that shop's scopedDb
  "lib/core/jobs/expire-trip-holds.ts": "system-sweep",
  "lib/core/jobs/retry-booking-refunds.ts": "system-sweep",
  "lib/core/scheduler.ts": "system-sweep",
  "lib/jobs/requeue.ts": "system-sweep",
  // WhatsApp: finds the business a Meta event belongs to, and which businesses have messages due or to tidy. Returns ids and the business's
  // own public name and number; every read and write of messages, orders and customers goes through that business's scopedDb.
  "lib/whatsapp/lookup.ts": "system-sweep",
  // Vendor messages: finds restaurants due a welcome or trial reminder, with their owner; each message record goes through scopedDb.
  "lib/vendor-messages/send.ts": "system-sweep",
  // Booking alerts: finds TanyExpert bookings whose owner was not told, and that owner. The booking is read through scopedDb.
  "lib/vendor-messages/booking-alert.ts": "system-sweep",
  // New-order alerts: finds recent orders whose shop asked for alerts and was not told, and the shop's name. Devices and records go through scopedDb.
  "lib/push/new-order.ts": "system-sweep",
  // Email: the sender finds due emails (ids and shop ids only) and tidies stuck ones; claiming, reading and recording each email goes
  // through that shop's scopedDb. The builder reads the shop's own name, logo and colour from its dealers row.
  "lib/email/sender.ts": "system-sweep",
  "lib/email/kinds.ts": "tenant-root",
  // The do-not-send list: keyed hashes of addresses that bounced or complained, shared by every shop. Holds no address.
  "lib/email/suppressions.ts": "global-data",
  // New-lead alerts: the same for car leads. The sweep reads no name, number or question.
  "lib/push/new-lead.ts": "system-sweep",
  // Builds the "not told yet" condition those two sweeps share; sending and its record go through scopedDb.
  "lib/push/announce.ts": "system-sweep",
  // Signing out, or someone else signing in on the same browser, removes that browser's alerts in every shop. Deletes only, matched by
  // the browser's keyed hash and the signed-in person. Everything else goes through scopedDb.
  "lib/push/devices.ts": "identity",
  // ERP connections: a webhook link's secret or a Tany API key's hash names the business; the scheduler sweeps connections that are due.
  // Every read and write of items, orders and links after that goes through the business's scopedDb.
  "lib/erp/store.ts": "provider-lookup",
  // Tany Connect: a shop computer's key hash, or its pairing secret, names the business. The pairing table holds no business
  // data; approval and every later read and write of the computer's row go through the business's scopedDb.
  "lib/erp/devices.ts": "provider-lookup",
  // "Verify with WhatsApp": the code in a customer's message names the phone_verifications row, then its shop is known. Holds no number in the clear.
  "lib/auth/whatsapp-verify.ts": "provider-lookup",
  // platform administration (Tany team): every exported function calls requireSuperAdmin() (enforced in super-admin-guard.test.ts)
  "lib/super/data.ts": "platform-admin",
  "lib/super/otp-access.ts": "platform-admin",
  "lib/super/queries.ts": "platform-admin",
  "lib/super/usage.ts": "platform-admin",
  // shared reference data and operational tables that belong to no business
  "lib/core/geo/route-cache.ts": "global-data",
  "lib/core/payment-exceptions.ts": "global-data",
  "lib/variants/repo.ts": "global-data",
  "lib/cars/state.ts": "global-data", // reads the shared variants catalogue
  // the append-only platform security trail: insert-only, writes events for any business
  "lib/core/security-audit.ts": "audit-trail",
  // cost accounting: insert-and-increment only, keyed by business; read in aggregate by the Tany team
  "lib/core/usage.ts": "usage-accounting",
  // infrastructure
  "lib/db/client.ts": "infrastructure",
  "lib/db/scoped.ts": "infrastructure",
}
// Copper Potz uses raw access only to resolve/create its tenant root and optional owner.
// Inventory writes use scopedDb(dealer.id); retain the explicit per-file exception.
const ALLOWED_SCRIPTS = new Set(["scripts/seed-copper-potz.ts","scripts/seed-restaurant.ts", "scripts/seed.ts", "scripts/seed-staging.ts", "scripts/test-db.ts", "scripts/import-variants.ts", "scripts/pexels-photos.ts", "scripts/seed-rahema-demo.ts"])

describe("raw database client access", () => {
  const importers = (dirs: string[]) =>
    dirs
      .flatMap((d) => walk(path.join(ROOT, d), /\.(ts|tsx|mjs)$/))
      .map(rel)
      .filter((f) => /db\/client|unscopedDb/.test(read(f)))
      .sort()

  it("is used by exactly the reviewed files in lib/, each with a stated access mode", () => {
    expect(importers(["lib"])).toEqual(Object.keys(RAW_CLIENT_USERS).sort())
  })
  it("is never imported by pages, components, hooks, the proxy or the Workers", () => {
    expect(importers(["app", "components", "hooks", "workers"])).toEqual([])
    expect(read("proxy.ts")).not.toMatch(/db\/client|unscopedDb/)
  })
  it("is used by scripts only for seeding and test setup", () => {
    const scripts = importers(["scripts"]).filter((f) => !ALLOWED_SCRIPTS.has(f))
    expect(scripts).toEqual([])
  })
  it("platform administration functions are the only broad reads of tenant tables, and are guarded (see super-admin-guard.test.ts)", () => {
    for (const f of ["lib/super/data.ts", "lib/super/queries.ts"]) expect(read(f)).toContain("requireSuperAdmin")
    expect(read("lib/super/usage.ts")).toMatch(/requireSuperAdmin|superAdminActor/)
    expect(read("lib/super/otp-access.ts").match(/await (requireSuperAdmin|superAdminActor)\(\)/g)).toHaveLength(2)
  })
})

describe("scheduled and webhook code resolves a tenant before acting", () => {
  it("system and provider-lookup files act on tenant data through scopedDb or scopedTransaction", () => {
    for (const [f, mode] of Object.entries(RAW_CLIENT_USERS)) {
      if (mode !== "system-sweep" && mode !== "provider-lookup") continue
      if (f === "lib/core/scheduler.ts" || f === "lib/jobs/requeue.ts") continue // lock table and media rows by id, no tenant payload
      expect(read(f), f).toMatch(/scopedDb|scopedTransaction/)
    }
  })
})

// ---------- entry points ----------

/** Anything that proves who is calling, or which business a request is for, or that the caller is trusted infrastructure. */
const GUARD = /(getDealerContext|industrySession|requireIndustry|tenantContext|tenantFrom|requireSuperAdmin|superAdminActor|currentCustomer|customerFromToken|readRiderSession|currentRider|\bauth\(\)|secretsMatch|verifyWebhookSignature|verifyTicket|signTicket|resolveLoginHost|\bowner\(\)|ownerDealerId|\bopen\(|\bdealer\(\)|\bshop\(\)|\brestaurant\(\)|\bwho\(\)|\bcars?\(\)|\bsession\(\)|\bas(Owner|Manager)\(|\bctx\(\)|getBusiness|requireOwner|prepare\(|prepareManual\(|apiCaller\(|connectionForWebhook\(|verifyVendorDeskToken\()/

describe("route handlers", () => {
  /** Route handlers that are intentionally reachable without a session, with the control that bounds them. */
  const PUBLIC_ROUTES: Record<string, string> = {
    "app/api/auth/[...nextauth]/route.ts": "Auth.js endpoints; sign-in itself",
    "app/api/t/auth/start/route.ts": "customer login start; state and host bound",
    "app/api/t/auth/callback/route.ts": "customer login callback; single-use signed ticket",
    "app/api/t/auth/session/route.ts": "reports the caller's own business-bound session",
    "app/api/t/auth/logout/route.ts": "ends the caller's own session",
    "app/api/t/media/[...key]/route.ts": "local-disk media in development only (404 when R2 is configured)",
    "app/api/t/catalogue/route.ts": "bounded selected-product lookup, host-scoped and publication-filtered",
    "app/api/erp/v1/agent/pair/route.ts": "Tany Connect asks to join a shop; per-IP limited, stores a code and a secret's hash only, belongs to no business until the owner approves",
    "app/api/erp/v1/agent/pair/poll/route.ts": "Tany Connect collects its key; only the holder of the 256-bit pairing secret, once, after the owner approved; per-IP limited",
    "app/api/t/track/route.ts": "public view counter; tenant from host, rate limited",
    "app/api/t/campaign/route.ts": "public campaign visit counter; tenant from host, rate limited, only a known campaign of that business is counted",
    "app/api/t/csp-report/route.ts": "receives browser CSP reports; size-capped, rate limited, logs origins only",
    "app/api/t/chat/route.ts": "public storefront chat; tenant from host, per-IP and per-business limits",
    "app/api/t/dish-match/route.ts": "public storefront photo search; tenant from host, per-IP and per-business limits, size-capped, file type sniffed",
    "app/api/id/social/route.ts": "central login step; same-origin, rate limited",
    "app/api/id/ticket/route.ts": "central login step; same-origin, rate limited, verified OTP proof",
    "app/api/dev-storage/[...key]/route.ts": "development only (404 when R2 is configured)",
    "app/(tenant)/sites/[dealer]/pwa-manifest/route.ts": "public home-screen manifest of a cab operator's site: business name and brand colour only",
    "app/(tenant)/sites/[dealer]/branches/open/route.ts": "remembers in the customer's own browser that they chose this branch; reads nothing",
  }
  PUBLIC_ROUTES["app/(tenant)/sites/[dealer]/robots.txt/route.ts"] = "discovery resolves the tenant, checks enrollment and access, and returns published IDs only"
  PUBLIC_ROUTES["app/(tenant)/sites/[dealer]/sitemap.xml/route.ts"] = "discovery resolves the tenant, checks enrollment and access, and returns published IDs only"
  PUBLIC_ROUTES["app/(tenant)/sites/[dealer]/sitemaps/[shard]/route.ts"] = "discovery resolves the tenant, checks enrollment and access, and returns published IDs only"
  const routes = walk(path.join(ROOT, "app"), /^route\.ts$/).map(rel).sort()

  it("every route handler shows an authorization control or is listed as intentionally public", () => {
    const unexplained = routes.filter((f) => !GUARD.test(read(f)) && !(f in PUBLIC_ROUTES))
    expect(unexplained).toEqual([])
  })
  it("the public list contains only routes that exist (no stale exceptions)", () => {
    expect(Object.keys(PUBLIC_ROUTES).filter((f) => !routes.includes(f))).toEqual([])
  })
  it("public routes that are not tenant-resolving do not touch tenant data directly", () => {
    for (const f of Object.keys(PUBLIC_ROUTES)) expect(read(f), f).not.toMatch(/unscopedDb|db\/client/)
  })
})

describe("server actions", () => {
  /** Exported actions that are intentionally callable by anyone, with the reason. */
  const PUBLIC_ACTIONS = new Set([
    // sign-in and sign-out (they establish identity; each verifies its own proof)
    "firebaseAccountExists", "signInWithFirebaseToken", "signInTeammate", "openDevDemo", "signInWithEmailPassword", "signInSuperAdmin", "signInSuperAdminLocal",
    // vendor WhatsApp codes: rate limited per number and connection; the code, then its signed proof, is checked
    "sendLoginOtp", "confirmOtp", "signInWithWhatsAppProof",
    // anonymous storefront actions: the business comes from the host, input is validated, and each is rate limited
    "previewCoupon", "previewDelivery", "getFreeTimes", "getRentalDays", "loadServiceReviews", "placeOrder", "confirmOrderPayment", "getPaymentCheckout", "cancelPendingOrder", "sendEnquiry", "submitReview",
    "locateGuest", "searchGuestPlaces", "checkPincode", "createBooking", "confirmBooking", "requestTableBooking", "getTableBoard", "getTablesFree", "bookTables", "cancelTableBooking",
    "searchPlacesPublic", "placeDetailsPublic", "quickPickPublic", "getQuotes", "requestBooking", "cancelMyBooking",
    "updateProfile", "saveAddress", "deleteAddress", "saveContact", "deleteContact",
    // delivery rider sign-in by private PIN/link
    "riderSignIn", "riderSignOut", "riderUpdate", "riderOrders",
  ])
  const files = [...walk(path.join(ROOT, "app"), /\.(ts|tsx)$/), ...walk(path.join(ROOT, "lib"), /\.ts$/)].map(rel).filter((f) => /^"use server"/m.test(read(f)))

  it("every exported server action authorizes its caller or is on the reviewed public list", () => {
    const bad: string[] = []
    for (const f of files) {
      const src = read(f)
      for (const m of src.matchAll(/export async function (\w+)\s*\(/g)) {
        const body = src.slice(m.index!, m.index! + 900)
        if (!GUARD.test(body) && !PUBLIC_ACTIONS.has(m[1])) bad.push(`${f}:${m[1]}`)
      }
    }
    expect(bad).toEqual([])
  })
  it("the public action list names only actions that exist", () => {
    const names = new Set(files.flatMap((f) => [...read(f).matchAll(/export async function (\w+)\s*\(/g)].map((m) => m[1])))
    expect([...PUBLIC_ACTIONS].filter((a) => !names.has(a))).toEqual([])
  })
  it("anonymous storefront actions resolve the business from the host, never from their arguments", () => {
    for (const f of ["app/(tenant)/sites/[dealer]/actions.ts", "lib/cabs/public-actions.ts", "app/(tenant)/sites/[dealer]/[carSlug]/actions.ts"]) {
      expect(read(f), f).toMatch(/tenantContext|tenantFrom|getDealerBySlug|TENANT_HEADER/)
      expect(read(f), f).not.toMatch(/dealerId:\s*z\./) // no schema accepts a business id from the client
    }
  })
})
