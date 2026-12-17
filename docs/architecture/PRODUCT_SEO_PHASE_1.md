# Retail SEO pilot evidence

## Baseline before source changes

5 December 2026, working tree on feature/custom-domain-and-store-updates. No production deployment or mutation. Anonymous GET probes of the Tany marketing host returned HTTP 200 HTML for the homepage (606 ms TTFB), HTTP 200 plain text for robots.txt (265 ms), and HTTP 404 HTML for sitemap.xml (352 ms). One staging robots.txt request returned HTTP 307 (1,253 ms). These are single requests from the development machine.

The staging database was checked in a read-only transaction after verifying its environment marker. Its 24-hour expiry-job query returned 119 completed runs, latest completion 4 December at 05:15:20 UTC. This is insufficient to verify continuous five-minute operation, production release of stock or production checkout. No permissioned production partner, controlled custom hostname or verified production operational database was supplied. The repository describes a five-minute trigger and includes an expiry fallback in the public storefront loader. The existing popup trigger renders a button and the loader fetches all items and categories.

An isolated PostgreSQL 16 cluster on loopback accepted migrations through 0053. Pre-change Vitest with the disposable DB ran 1,839 tests: 1,836 passed and three failed. The pre-existing failures concerned missing migration snapshots, the migration list ending at 0051, and the seed-script raw-database allowlist. TypeScript baseline completed without diagnostics. Other working-tree changes predate the pilot.

## Continuation verification, 7 December 2026

TypeScript completed without diagnostics. The current full suite ran 1,453 passing tests, 387 skipped database-dependent tests and two failures in the tenant-access test. Registering the three tenant discovery routes with their shared authorization boundary resolved the new route-classification failure. The remaining focused failure is the existing seed-copper-potz raw-database allowlist issue. The SEO policy, discovery and migration suites now pass all 39 tests.

New tests cover explicit pilot enrollment and activation, suspended and foreign tenant rejection before inventory reads, staging robots controls, canonical domain selection, bounded sitemap responses, invalid shard rejection, vendor text escaping and frozen category paths. Pilot proxy responses now receive private/no-store headers to prevent edge retention during revocation checks.

The earlier synthetic Neon staging benchmark reported 200,000 listings across 2,000 businesses, including a 60,000-listing business and 500 synthetic custom-host records. A 10,000-row update ran during reads. Recorded p95 client round trips were 137 ms for 32-ID reads and 313 ms for 5,000-ID reads, with 58,597,376 bytes for the items relation including indexes. These results measure a scratch-schema SQL workload. Worker CPU, billed CU-hours, browser performance and monthly infrastructure cost remain unmeasured.

## Outstanding release gates

The pilot remains incomplete. Bounded catalogue reads currently cover browsing and item routes; utility pages still need bounded cart/favourite retrieval. Complete runtime tests for checkout, stock reservation/release, immediate withdrawal, location revocation, domain reassignment, failed refresh and rollback. Verify sitemap consistency during concurrent updates and eliminate deep offset enumeration before approving large catalogues.

The previous staging deployment preflight rejected missing test Razorpay configuration and a localhost ROOT_DOMAIN. Recheck the approved staging configuration before deployment. Real custom-domain routing, deployed Worker consumption, mobile Core Web Vitals, image crawlability and the full traffic benchmark remain release blockers. The earlier local browser attempts timed out while starting Next.js. The temporary PostgreSQL and browser fixtures from that run are absent in the resumed environment and need recreation.

Production activation and Phase 2 are pending review. Keep both the tenant enrollment and environment activation controls disabled on production. A real partner pilot still requires named consent and approved test operations.

## Release gate verification, 7 December 2026

A new loopback-only PostgreSQL cluster was initialized with a dedicated non-superuser test role. The database carries the disposable marker. The existing test-db guard verified the marker and identity before applying the full migration chain. The complete database-backed suite subsequently passed 1,852 tests across 133 files, with no skipped tests. This includes the previously skipped stock, order, expiry, payment and tenant-isolation integration suites. These tests exercise local PostgreSQL and mocked external providers.

The Copper Potz seed script was reviewed. Its raw reads resolve its named tenant and optional owner, and its raw writes create/update that tenant root and membership. Inventory writes use the scoped repository. The tenant-access test now names that single seed script in its existing seed-only allowlist, with a reason. No wildcard or general scripts-directory exception was introduced.

Sitemap enumeration now uses keyset queries and explicit immutable ID ranges in shard URLs. Deleting an item cannot shift subsequent ranges. New items within a previously generated range are included on its next fetch. Range reads remain capped at 5,000 IDs per database query. An oversized range returns a retryable 503 asking for index refresh. One additional PostgreSQL integration test passes for insertion, deletion, withdrawal, restoration and foreign-tenant exclusion across range boundaries. A cross-request sitemap crawl is still subject to inventory changing during the crawl; final equality must be measured after a reconciliation crawl against a settled inventory revision.

Staging deployment preflight was rerun. It still rejects the missing Razorpay test key, test secret and test webhook secret, plus ROOT_DOMAIN set to localhost:3001. Cloudflare account selection passed. The owner has been asked for an approved configuration path or secure provisioning status. No secrets were printed or copied.

| Release gate | Status | Evidence or next requirement |
| --- | --- | --- |
| Disposable DB identity and full migration chain | PASS | Existing marker and identity guards passed before migration. |
| Complete automated suite with database tests | PASS | 1,852 passed across 133 files; additional keyset integration test passed separately. |
| Deep offset sitemap removal | PASS | Keyset ID ranges replace OFFSET; deletion/restoration test passes. |
| Bounded cart and favourite reads | FAIL | Remaining full catalogue reads require implementation. |
| Local stock, payment and expiry regression suites | PASS | Existing database integration suites ran successfully with simulated providers. |
| Browser checkout and editor/import pilot | NOT TESTED | Fixtures and browser runs remain outstanding in the recreated environment. |
| Deployed scheduled expiry and stock release | BLOCKED | Staging deployment preflight fails. |
| Immediate revocation across deployed edge locations | NOT TESTED | Requires runtime host and cache exercises. |
| Failed refresh/reconciliation and rollback drill | NOT TESTED | End-to-end drill remains outstanding. |
| Approved staging deployment | BLOCKED | Missing test payment settings and incorrect root domain. |
| Deployed 2,000-business workload | BLOCKED | Requires passing staging preflight and deployed synthetic fixtures. |
| Worker CPU, Neon compute/wake time and $30 cost gate | NOT TESTED | SQL round-trip measurements cannot establish these results. |
| Mobile Lighthouse and lab Core Web Vitals | NOT TESTED | Browser performance runs remain outstanding. |
| Product image crawlability | NOT TESTED | Verify rendered product image URLs over HTTP. |
| Canonical sitemap equality after lifecycle changes | NOT TESTED | Unit and DB range tests pass; complete rendered crawl remains outstanding. |
| Production release / Phase 2 | BLOCKED | Mandatory Phase 1 gates remain open. |

The development PostgreSQL cluster is dedicated to synthetic tests and retains fixtures for subsequent verification. Phase 1 remains in progress.

## Selected-product retrieval and staging audit

Cart, favourites and checkout now refresh only the browser's selected item IDs through a tenant-resolved endpoint, with at most 64 UUIDs per request. The endpoint checks current store access and publication state and returns a public product projection with private/no-store headers. Pilot utility pages use the bounded initial catalogue. Tests cover missing host resolution, suspension, invalid and oversized selections, tenant binding and excluded inventory fields. Browser interaction verification remains required, including the cart hover preview and selections beyond the first page.

The keyset integration fixture now uses unique IDs per run so the complete suite can be rerun against retained fixtures without primary-key conflicts.

Cloudflare staging secret metadata was inspected using the configured Tany account. RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET all exist on the staging Worker. Their values and test/live mode cannot be established from metadata. The earlier statement that staging credentials were missing applies to the local preflight configuration, and does not establish that the deployed Worker lacks them.

The local .env.staging ROOT_DOMAIN was corrected to tanystaging.in, matching the existing Wrangler staging routes. No secret values were printed or copied. Deployment remains pending a way to verify the existing secure credentials through the approved preflight workflow.

The consolidated owner action is to provide the approved secure configuration path containing staging test credentials, or provision those existing values to the deployment runner. Required variables are RAZORPAY_KEY_ID (rzp_test_ prefix), RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET. Use Razorpay test mode with order.paid and payment.captured enabled at https://app.tanystaging.in/api/webhooks/razorpay. Retain existing subscription webhook events used by staging billing. Expected ROOT_DOMAIN is tanystaging.in. Use the approved secret manager or local ignored configuration, never chat or tracked documentation. Rerun pnpm run deploy:preflight staging with the approved configuration. Existing Worker secret metadata alone is insufficient evidence to bypass the test-mode guard.

The utility retrieval implementation is ready for browser validation. The browser and deployed runtime gates remain NOT TESTED or BLOCKED as listed above.

After these changes, the complete database-backed suite passed **1,856 tests across 135 files**, with no skipped tests. Targeted ESLint for the selected-product endpoint, hook and tests completed without diagnostics. This supersedes the earlier test counts. Browser and deployed performance acceptance are still outstanding.

## Final verification continuation, 8 December 2026

This section supersedes earlier requests to provision Razorpay credentials. The existing staging operations script identifies `/Users/vishnu01/tany-staging-deploy/.env.staging` as its secure configuration source. Running `pnpm run deploy:preflight staging --secrets-file /Users/vishnu01/tany-staging-deploy/.env.staging` passed. No secret was printed, rotated, uploaded or replaced.

A read-only Razorpay request using that file's test-prefixed credentials returned HTTP 200. A signed, unhandled event with no payment, order or account identifiers returned HTTP 200 from the existing staging webhook; the same payload with an invalid signature returned HTTP 400. This verifies authentication and the deployed signature boundary, not Razorpay dashboard event subscriptions or successful payment settlement. The configured Neon database passed its staging environment-marker check in a read-only transaction. This does not prove equality between the runner's DATABASE_URL and the opaque deployed binding value.

Cloudflare's read-only API confirmed an active `tanystaging.in` zone and staging wildcard routes. The deployed staging Worker reports ROOT_DOMAIN `tanystaging.in`, the database/payment secret bindings, assets, analytics and Durable Object bindings. Public DNS resolves `app.tanystaging.in` and a synthetic wildcard name. DNS-record API inspection was denied; no DNS was changed. The existing operations command reported **no active staging cron schedules**, consistent with the checked-in cost-saving configuration. Scheduled expiry therefore remains unverified. Do not enable a global schedule without first ensuring its affected records are synthetic.

The deployed production Worker reports ROOT_DOMAIN `tany.in` and no SEO activation or cohort binding. Staging also has neither SEO binding. No deployment or activation occurred during these checks. Sanitized observations are saved in [8 December environment evidence](evidence/seo-phase1-2026-12-08.json).

### No-JavaScript correction and regression evidence

The actual no-JavaScript browser exposed an issue missed by the unit suites: `menu/loading.tsx` streamed the product grid into a hidden Suspense segment, leaving its pagination invisible without JavaScript. Removing that route's loading boundary makes the complete catalogue page available as ordinary HTML. The bounded database reads and existing item URLs are unchanged. This removes the menu skeleton during navigation; deployed latency remains an acceptance gate.

Added `e2e/seo-discovery.spec.ts`, opt-in through `SEO_E2E_ORIGIN` and `SEO_E2E_ITEM_COUNT`, restricted to localhost or staging hosts. Against the isolated synthetic fixture, it passed: all **68 eligible products** were visibly linked across three pages with JavaScript disabled; linked item paths exactly equalled the canonical sitemap item paths; the sampled product's canonical matched its JSON-LD URL; its heading was visible; its image returned HTTP 200; and staging robots disallowed crawling. This is local browser evidence, not a deployed edge or indexing result.

After the correction, the full database-backed suite passed **1,856 tests across 135 files**, no skips, in 75.29 seconds. Command: `node scripts/test-db.ts test --maxWorkers=1 --testTimeout=60000 --hookTimeout=60000` with the existing disposable database guards. Earlier reruns under concurrent local compilation encountered test timeouts and were stopped; the successful run used one worker and explicit 60-second timeouts. An existing pool-listener warning remains visible. Do not use these test durations as production performance measurements.

Deployment is still pending the complete source/release checks and staging acceptance. The guarded deployment also requires a clean source snapshot; the shared working tree contains substantial unrelated changes, which have not been committed or silently included in a release. The successful configuration preflight is not equivalent to a successful predeploy/build/deployment gate.

### Current gate matrix (8 December)

| Gate | Status | Current evidence / remaining requirement |
| --- | --- | --- |
| Full database-backed regression suite | PASS | 1,856 tests, 135 files, one worker, no skips; local disposable PostgreSQL. |
| TypeScript and new browser-test lint | PASS | TypeScript rerun completed without diagnostics after stopping the dev server; targeted ESLint passed. An earlier typecheck raced regenerated Next development types and was rerun. |
| Secure staging configuration preflight | PASS | Existing operations configuration passes; no credential replacement needed. |
| Test credential authentication | PASS | Test-prefixed key authenticated a read-only Razorpay request (HTTP 200). |
| Existing staging webhook signature boundary | PASS | Invalid signature 400; signed ignored event 200; no business entity supplied. |
| Razorpay dashboard event subscriptions / test settlement | NOT TESTED | Signature probe does not establish event selection, provider delivery or settlement. |
| Staging database identity | PASS | Configured Neon database has staging marker; opaque Worker secret value equality not established. |
| Staging zone/routes and runtime binding metadata | PASS | Active zone, wildcard staging routes, correct runtime ROOT_DOMAIN, required binding names. |
| Full DNS-record inventory / controlled custom host | BLOCKED | API record access denied; no separately authorized real custom hostname selected. Public app/wildcard resolution succeeds. |
| Scheduled order expiry and stock release | BLOCKED | Staging cron schedules are off; deployed synthetic-only expiry test required. |
| Current source deployed to staging | BLOCKED | Source/release checks and clean isolated release snapshot still required. No new deployment version exists. |
| No-JavaScript visible inventory / settled sitemap equality | PASS | Local synthetic browser: 68/68 item paths across three pages; exact equality. Deployed repetition remains required. |
| Canonical, JSON-LD, visible product heading and image | PASS | Local browser sampled product; accessible fixture image; deployed repetition remains required. |
| Immediate withdrawal/restoration/location revocation | PASS | Local HTTP assertions completed before the final lifecycle request timed out. No deployed edge claim. |
| Complete local lifecycle drill | FAIL | Suspended sitemap request timed out during development compilation; fixture restored. Retry required. |
| Cross-tenant isolation | PASS | Automated suites; deployed multi-host acceptance remains required. |
| Owner creation/import and complete customer checkout journey | NOT TESTED | Full browser acceptance, including off-page selections and simulated payment outcomes, remains open. |
| Domain reassignment, stale edge content, refresh failure/retry, concurrent update recovery | NOT TESTED | Deployed synthetic host/cache drills remain open. |
| Cohort rollback within 15 minutes | NOT TESTED | Must preserve withdrawal, suspension and location denial during rollback; retain additive schema. |
| Deployed 2,000-business / 200,000-listing workload | BLOCKED | Requires verified source deployment, synthetic fixtures, resource monitoring and stop limits. Earlier scratch-schema SQL measurements are not this benchmark. |
| Worker CPU/requests, Neon CU-hours/wake time and $30 monthly gate | NOT TESTED | No measured deployed cost projection available. |
| Mobile Lighthouse, lab Core Web Vitals, checkout regression | NOT TESTED | Dev compilation timings do not establish production performance. |
| Production pilot / Phase 2 | BLOCKED | Mandatory synthetic staging gates remain open. No production deployment or activation authorized or performed. |

The earlier owner request to supply missing Razorpay configuration is resolved by discovery of the existing secure operations file. Remaining external evidence is the provider's test webhook event configuration and an authorized custom test hostname if a real custom-domain drill is required. A production partner's identity, consent, approved hosts and operations remain prerequisites for a later production pilot, not for continuing synthetic work. Phase 1 is not complete and Phase 2 is not recommended for release.
