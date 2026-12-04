# SAMKRUSHI — progress and handover

> **Agents:** read this file first, then `AGENTS.md`. Update it after every task (tick the box, add a changelog line, refresh "Next actions"). If you stop mid-task, record the exact state under "In progress".

**Branch:** `release-m1-2027.1` · **Last updated:** 2026-12-04 · **Current phase:** 9 — Production hardening and Android store release **done locally** (2026-12-04, prototype decisions 50–59). Production launch is gated on accounts, legal approvals and founder confirmations: `docs/release/launch-checklist.md`

## Phase status (master spec §10)

| Phase | Deliverable                                                                             | State                      | Commit                               |
| ----- | --------------------------------------------------------------------------------------- | -------------------------- | ------------------------------------ |
| 0     | Repository inspection and plan                                                          | Done                       | —                                    |
| 1     | Monorepo foundation (pnpm/Turborepo, Node 24, Next.js, Expo, shared package, CI)        | Done                       | `7e3dbfc`                            |
| 2     | Database and security (8 migrations, RLS, 592 pgTAP tests, generated types)             | Done                       | `c16b52b`                            |
| 3     | Admin MVP: staff auth, farmers, catalog seed, dated supply, audit, customer catalog API | Done                       | `a47cf66`                            |
| 4     | Procurement and inventory                                                               | Done                       | `c30074b` + final Phase 4 commit     |
| 5     | Customer browse and cart (mobile)                                                       | Done                       | `e394c2f`…final Phase 5 commit       |
| 6     | Checkout and payments (Razorpay Hosted Checkout first)                                  | Done                       | `249c366` … final Phase 6 commit     |
| 7     | Fulfilment, dispatch, rider OTP                                                         | Done                       | Phase 7 commit                       |
| 8     | Customer orders and support                                                             | Done                       | `e729647` … Phase 8 commit           |
| 9     | Production hardening and Android store release                                          | Done (local; launch gated) | `2f7f674`, `62fd8b3`, Phase 9 commit |

## Phase 3 checklist

Scope: master §10 Phase 3, WEB_ADMIN §1.1 MVP deliverables and §19 MVP acceptance criteria. No orders, payments or warehouse work in this phase.

- [x] 3.1 Handover files (`AGENTS.md`, `PROGRESS.md`)
- [x] 3.2 DB migration: admin RPCs, so every mutation sets audit context inside the function:
  - farmer create/update/status/photo, with code generator `SAM-FRM-######` (dev default) and duplicate-phone check;
  - supply create/update/status;
  - staff register/roles/status, login stamp;
  - list/overview read RPCs;
  - DB-backed rate limiter.
- [x] 3.3 pgTAP tests for the RPCs (role checks, optimistic concurrency, audit context, duplicate phone, rate limit)
- [x] 3.4 Dev-only seed (`supabase/seed/`): synthetic `DEV` categories, products, SKUs, placeholder prices and confirmation sources. Local storage buckets in `config.toml`.
- [x] 3.5 Bootstrap script for the first `super_admin` (env-supplied credentials; refuses if one exists)
- [x] 3.6 Shared Zod contracts in `packages/shared` (farmer, supply, staff, catalog API), with unit tests
- [x] 3.7 admin-web auth:
  - `@supabase/ssr` HTTP-only cookies, `proxy.ts` session refresh plus nonce CSP;
  - login/logout, generic errors, rate limit;
  - inactive and customer sessions rejected.
- [x] 3.8 admin-web shell: role-aware navigation, server IST business date in the header, shared UI components (table, pagination, forms, dialogs, states)
- [x] 3.9 Overview dashboard widgets (WEB_ADMIN §5 MVP list)
- [x] 3.10 Farmers:
  - list (search name/code/phone, filters, pagination, sorting), register, detail, edit, deactivate/reactivate;
  - duplicate-phone warning;
  - private photo upload (sniffed, re-encoded, metadata stripped) with signed URLs; viewer hides photos and masks phones.
- [x] 3.11 Products & Availability: seeded catalog view, supply entry/edit/deactivate (reason + version), views by date/farmer/product/status, history, aggregation via `product_availability()`
- [x] 3.12 Staff/Users (super_admin): create staff, roles, deactivate (Auth ban + session revoke), reactivate, admin-assisted password reset
- [x] 3.13 Audit history (super_admin): filters, pagination
- [x] 3.14 Edge Functions `get-catalog`, `get-product-detail`, `health`: shared envelope, status + `maxOrderable` only, listable filter
- [x] 3.15 Integration tests (supabase-js against the local stack: RPC authz, Edge Functions)
- [x] 3.16 Playwright E2E for the WEB_ADMIN §19 MVP acceptance criteria 1–11
- [x] 3.17 Docs (API contracts, runbooks, README), CI updates, commit

## Phase 3 completion (requested 2026-11-25)

- [x] 3.18 Founder answers recorded: shortfall → product hidden; no procurement/quality rules; no sell-by policy; no packing facility (business-decisions 17–20, ADR-0012).
- [x] 3.19 Migration `20261125090000_phase3_completion.sql`: `admin_supply_evidence_key`, `scheduled_job_runs`, `storage_orphan_candidates`. pgTAP `008`.
- [x] 3.20 Supply evidence upload (supply form) and view (`/availability/evidence/[id]`, 60 s signed URL).
- [x] 3.21 Edge Function `sweep-orphan-objects` (x-cron-secret, dry run, run log). Integration test `jobs.test.ts`.
- [x] 3.22 Local Android debug build **works** (2026-11-26): `app-debug.apk`. The user upgraded `Sdk\cmake\3.31.1\bin\ninja.exe` to 1.13.2 (long-path aware). Recipe in Environment notes.
- [x] 3.23 Full verification: pgTAP 711, integration 15, Playwright E2E 24 (incl. evidence), workspace checks 11/11. Committed.

## Phase 4 checklist: procurement & inventory (design: ADR-0012)

- [x] 4.1 Migration: POs + lines (supply link), receipts + lines (received = accepted + rejected + damaged), batches, append-only movements, reservations schema, recalls + junction, operations exceptions, number generators.
- [x] 4.2 Migration: RPCs (PO create/from-supply/update/send/cancel/close; receipt create/post/cancel; stock adjust; batch hold/release; recall; resolve exception) + reads; availability core replaced (on-hand + open supply − reservations).
- [x] 4.3 pgTAP (`009_procurement_inventory.test.sql`, 110 tests; role matrix rows in 002): lifecycle, no stock from PO, partial receipts reconcile, accepted-only batches, no double count (ADR-0007 worked example), reservation re-pointing, hold returns to pool, no negative ATP, concurrency (locks), role matrix rows.
- [x] 4.4 Shared Zod contracts: `packages/shared/src/inventory.ts` (+ tests); capabilities `viewInventory` / `manageInventory`.
- [x] 4.5 admin-web (`app/(dashboard)/procurement|receiving|inventory|exceptions`, shared `_inventory/` actions + forms; receipt evidence route `/receiving/evidence/[id]`): Procurement, Goods Receiving & Quality, Inventory & Batches, Exceptions pages and nav; overview widgets (POs awaiting receipt, draft receipts, held/recalled batches, open exceptions).
- [x] 4.6 Integration (`tests/integration/src/inventory.test.ts`) + E2E (`apps/admin-web/e2e/inventory.spec.ts`) (PO → receipt → batch → availability; rejection; hold; recall).
- [x] 4.7 Docs: `docs/api-contracts/inventory-rpcs.md`, `docs/runbooks/inventory.md`, ADR index; tracker; commit.

## Phase 5 checklist

Scope: master §10 Phase 5, ANDROID §4.1–§4.10, IOS §5.1–§5.9, ADR-0013. Decisions 21–25 approved 2026-11-27.

> **UI checkpoint (user instruction, 2026-11-27):** the user drafts the UI designs. **Before building any screen, stop and send the user a screen inventory** (purpose, data, actions, empty/loading/error states) and wait for their designs or go-ahead. Backend and non-visual app plumbing may proceed.

- [x] 5.1 Migration `20261127090000_customer_browse.sql` + seed `002_dev_customer.sql` + local phone auth (config.toml test OTPs, placeholder SMS provider): `service_zones`, `zone_pin_codes`, `delivery_slots`, `customer_addresses`, phone sign-up → profile + `customer` role trigger, `customer_update_profile`, profile column grants, customer-visible settings; RLS, audit, grants. Dev seed: DEV Zone, test PINs, synthetic slots, DEV contacts.
- [x] 5.2 pgTAP `010_customer_browse.test.sql` + role matrix + security baseline allowlist (categories public): serviceability results, one default address, ownership, archive, role trigger (phone only), role matrix rows.
- [x] 5.3 Shared contracts `customer.ts`, `cart.ts` (+ tests); `get-catalog` gains `q`, `productIds`, pagination: app config, serviceability, slots, address, profile, cart line + `revalidateCart` (pure, tested).
- [x] 5.4 Edge Functions (+ `tests/integration/src/customer.test.ts`, real phone OTP sign-in): `get-app-config`, `get-serviceability`, `get-delivery-slots`, `save-address`, `archive-address` (+ integration tests). Local phone auth with `[auth.sms.test_otp]`.
- [x] 5.5 Mobile plumbing (no screens) — `apps/mobile/src/lib` (env, chunked secure session storage, Supabase client, API client), `src/store` (cart, location), `src/features/data` (query client, hooks, phone auth); 13 unit tests: Supabase client with chunked/encrypted secure session storage, API client + Zod parsing, TanStack Query hooks, persisted local cart store, unit tests.
- [x] 5.6 **UI checkpoint — v2 designs delivered (2026-12-01).** The user rejected v1 (2026-11-30) as prototype-level and supplied bigbasket/Blinkit/Zomato references. v2 is production style, with real produce photography: 29 screens in 6 flows as HTML mockups in `docs/ui/mockups/` (rendered PNGs in `out/`), imported into Figma file `F5vJaQPSz3Z0830sW2zpvN`. Build reference: `docs/ui/design-system.md`. Brand palette and logo: business decision 26.
- [x] 5.7 Screens (2026-12-01), built from `docs/ui/mockups/`: splash, PIN check + results, Home, Categories, category listing, Search, product detail (+ out of stock), Cart (+ revalidation flags, price accept), slot sheet, phone sign-in + OTP, Account, address book + form, profile, help, policy, image credits, Orders placeholder. Deviations are listed in `docs/ui/design-system.md` › Implementation notes. Storefront data: migration `20261201090000_category_groups_images.sql`, seed `003_dev_storefront.sql`, `pnpm dev:storefront`.
- [x] 5.8 Tests: Maestro tap-through suite `apps/mobile/e2e/maestro` (5 flows, 5/5 passed in one run), mobile unit/component tests 22, Android debug build; docs `docs/api-contracts/customer-browse.md`, `apps/mobile/e2e/README.md`; tracker; commit.

## Phase 6 checklist: checkout and payments

Scope: master §4.3, §7, §10 Phase 6, §13.1–§13.3; ARCH §7.7–§8.7, §15.1–§15.2; ANDROID §4.11–§4.15, §4.17–§4.18 (status only), §6.4; ADR-0008. Approved 2026-12-02 with **prototype** decisions (business decisions 27–37). Each is a configurable setting and **needs founder confirmation before production**.

Screens come from the user's existing designs (`docs/ui/mockups/out/` 12 cart review, 15 payment, 16 order placed, 19 order status, 26 cart changed, 27 payment pending, 28 payment failed), so no new UI checkpoint is needed.

- [x] 6.1 Decisions 27–37 + ADR-0014 (orders, quotes, reservations, payments, refunds, jobs).
- [x] 6.2 Migration `20261202090000_checkout_schema.sql`: orders, items, status history, quotes, payments, events, checkout sessions, refunds, payment exceptions, slot booking count, product availability lock, prototype settings.
- [x] 6.3 Migrations `20261202090100_checkout_rpcs.sql`, `20261202090200_payment_rpcs.sql`: RPCs (quote, create order + reserve, provider attach, sessions, payment events, expiry, staff cancel, refunds, exceptions, order status) + pg_cron jobs.
- [x] 6.4 pgTAP `011_checkout.test.sql` (136 tests; suite 1307) + dev seed `004_dev_checkout.sql` (technical placeholders, Vault cron entries, DEV policy text). Policy fixtures in 002/003 moved to type `delivery`.
- [x] 6.5 Shared contracts `checkout.ts` + `razorpay.ts` (signature, event normalization, redaction) + tests; envelope gains `QUOTE_CHANGED` (409) and an optional `error.payload`.
- [x] 6.6 Edge Functions (+ `_shared/razorpay.ts`, `checkout.ts`, `jobs.ts`; config.toml; env example): `get-checkout-quote`, `create-order`, `resume-payment`, `get-order-status`, `razorpay-webhook`, `create-refund`, `expire-reservations`, `reconcile-payments`.
- [x] 6.7 Local Razorpay mock `tools/razorpay-mock/server.ts` (`pnpm dev:payments`, port 54399): orders, payments, refunds, signed webhooks, failure injection. pg_cron → pg_net → Vault URL → functions verified locally.
- [x] 6.8 Hosted payment page `apps/admin-web` `/pay/[token]`: public, single-use token exchanged on the server, Razorpay Standard Checkout, Razorpay-only CSP + Permissions-Policy, DEV simulator (`RAZORPAY_CHECKOUT_SIMULATOR=true`, refused in production) driving the mock.
- [x] 6.9 Admin: `/orders` (+ detail: snapshots, totals, history, payment, provider events, sessions, refunds), cancel (ops/super, auto full refund), refund (finance/super), `/payment-exceptions` (resolve / refund / re-reserve), `/settings/checkout` (super_admin, reason + audit). Capabilities `viewOrders`, `manageOrders`, `managePayments`, `manageCheckoutSettings`. Ops may submit only its cancellation refunds; reconcile submits refunds left `requested`.
- [x] 6.10 Mobile (designs 12, 15, 16, 18, 19, 26–28): cart shows the server quote (fee, tax note, total, line/global issues, policy card); payment screen (COD unavailable); create-order with persisted idempotency key (`store/checkout-store.ts`); hosted page in Custom Tabs (`expo-web-browser`, new dev APK); status screen (confirming / failed / not completed + retry via resume-payment / placed / cancelled / under review); order status timeline (`/order/[id]`); Orders tab (`customer_order_list`); pending checkout recovery banner (Home, Orders); return link `<scheme>://checkout/return`.
- [x] 6.11 Tests: pgTAP 1309 (011: 138), integration 50 (checkout 18), admin E2E 37 (payments 10), mobile unit 27, Maestro 6/6 incl. `06-checkout` (Custom Tabs + simulator, fail → retry → placed).
- [x] 6.12 Docs: `docs/api-contracts/checkout.md`, `docs/runbooks/payments.md` (production checklist, jobs, exception triage, refunds), env examples (functions, admin-web), e2e README, design-system Phase 6 notes; tracker; commit.

## Phase 7 checklist: fulfilment, dispatch, rider OTP

Scope: master §4.5, §10 Phase 7, §13.6; WEB_ADMIN §13–§14; ARCH §5.3, §7.9, §9.3–§9.4; ANDROID §4.22; ADR-0010, ADR-0015. Prototype decisions 38–41 approved 2026-12-03 (each **needs founder confirmation before production**). Screens follow the admin designs (13 dispatch board, 14–15 rider) and app design 19.

- [x] 7.1 Decisions 38–41 (4-digit in-app code, rider email sign-in, consume stock at pack, failed delivery → reattempt or return) + ADR-0015.
- [x] 7.2 Migration `20261203090000_fulfilment.sql`: `order_packing_lines`, `delivery_assignments` (one active per order), `delivery_otps` (code encrypted + HMAC, code columns omitted from audit), order fulfilment columns, `delivery.otp_policy`, RLS, grants, audit. Migration `20261203090100_fulfilment_rpcs.sql`: picking queue, start picking, pack (stock consumption, short-pack refund), dispatch board, assign/reassign, return, rider deliveries / out for delivery / confirm with code + COD / failed, customer delivery code, order status `fulfilment` block.
- [x] 7.3 pgTAP `012_fulfilment.test.sql` (62 tests; suite 1371) + role matrix rows; dev seed `005_dev_fulfilment.sql` (Vault OTP key, `rate_limit.delivery`).
- [x] 7.4 Shared `fulfilment.ts` (+ tests; shared 155); capabilities `viewPicking`, `managePicking`, `viewDispatch`, `manageDispatch`, `rider`; order status gains `fulfilment`.
- [x] 7.5 Edge Function `get-delivery-otp` (owner, rate-limited, `no-store`); rate-limit helper reads any limits setting.
- [x] 7.6 admin-web: `/picking` (pick list, start, pack with short packs), `/dispatch` (assign, reassign, return; no viewer, PII), `/rider` + `/rider/[assignmentId]` (mobile-first; rider-only accounts are sent here), order detail fulfilment section; refund submission moved to `src/lib/server/refunds.ts`.
- [x] 7.7 Mobile: `DeliveryCodeCard` on the order screen (code on request, TalkBack digits), "Delivery code · Track order" on Orders-tab cards, "Items not available" bill line.
- [x] 7.8 Tests: integration `fulfilment.test.ts` (4; total 54), admin E2E `fulfilment.spec.ts` (total 45), mobile unit 29, Maestro `07-delivery-code`; `pnpm dev:fulfil` (`scripts/dev-fulfil.mjs`) drives an order to "out for delivery" through the real RPCs.
- [x] 7.9 Docs: `docs/api-contracts/fulfilment.md`, `docs/runbooks/fulfilment.md` (daily flow, code problems, production checklist, key rotation), e2e README; tracker; commit.

## Phase 8 checklist: customer orders and support

Scope: master §4.6, §10 Phase 8, §13.8; ANDROID §4.16–§4.21; WEB_ADMIN §12, §15–§16; ADR-0016. Prototype decisions 42–49 approved 2026-12-04 (each **needs founder confirmation before production**). Screens follow app designs 23 and 29 and admin design 17.

- [x] 8.1 Razorpay **test mode** locally (git-ignored profiles `supabase/functions/.env.razorpay-test`, `apps/admin-web/.env.razorpay-test`; `pnpm functions:serve:razorpay-test`, `pnpm --filter @samkrushi/admin-web start:razorpay-test`, `pnpm dev:checkout`): capture → confirmed, failed attempt, full refund verified. Webhooks skipped until a hosted environment exists (decision 49); the normal `.env` files stay on the mock. Migration `20261204090000_checkout_prefill.sql` (Razorpay `prefill.contact`).
- [x] 8.2 Decisions 42–49 + ADR-0016.
- [x] 8.3 Migrations `20261204090100` (assignment `cancelled`), `20261204090200` (cancellation requests, support tickets/messages/attachments, deletion requests, COD deposits/closures, storage policy, prototype settings), `20261204090300` (cancellation core + customer/staff/approval, support, deletion with OTP step-up + anonymisation, COD). Seed `006_dev_support.sql`; bucket `support-attachments` and test number `+919999900004` in config.toml.
- [x] 8.4 pgTAP `013` (115; suite 1487). Shared `support.ts`, `image-metadata.ts`, checkout cancellation schemas (+ tests; shared 171).
- [x] 8.5 Edge Functions `cancel-order`, `create-support-ticket`, `add-support-message`, `create-upload-url`, `request-account-deletion`; integration `support.test.ts` (7; suite 61).
- [x] 8.6 admin-web: `/orders/cancellations` + decision panel on order detail, `/support` inbox (design 17), `/account-deletions` (anonymise → photos → Auth soft delete → complete, "Finish" retries), `/cod`, public `/delete-account`; E2E `support.spec.ts` (admin E2E 53).
- [x] 8.7 Mobile: cancel sheet (design 29) + request/rejection cards and "Get help with this order" on the order screen; Help & support (design 23); support chats (list, new chat with topic/order/photos, thread with reply + photos); Delete account (explanation, blockers, OTP step-up, status, withdraw); Account rows "Support chats" and "Delete account". Photos: `expo-image-picker` (system photo picker, no new permissions, `CAMERA` removed) + `expo-image-manipulator` (JPEG re-encode ≤ 1600 px drops EXIF) → **new dev APK** (2026-12-04).
- [x] 8.8 Tests: mobile unit 32 (cancel sheet 3), Maestro `08-support` (cancel a held order, support chat, chat list, deletion blocked); 06, 07 and 08 pass on the new APK; photo upload checked by hand on the emulator (stored `attached`, verified, JPEG).
- [x] 8.9 Docs: `docs/api-contracts/support.md`, `docs/runbooks/support.md`, API index, design-system Phase 8 notes, e2e README; tracker; commit.

## Phase 9 checklist: production hardening and Android store release

Scope: master §10 Phase 9, §13.1, §13.8, §13.11; ARCH §12–§14, §19; ANDROID §6.3, §6.6; WEB_ADMIN §15; ADR-0017. Prototype decisions 50–59 approved 2026-12-04 (each **needs founder confirmation before production**). No hosting, store or messaging accounts exist yet, so deploys and store steps are prepared as gated pipelines and guides.

- [x] 9.1 Decisions 50–59 + ADR-0017 (user answers: push + SMS with a provider-neutral adapter, permission at first launch, all 7 reports + CSV, sales on delivery date, daily expenses, legal pages pending until published, System health + optional Sentry, local restore drill, dev rate limits as prototype values, GitHub pipeline with the admin host parked, iOS timeline).
- [x] 9.2 Migrations `20261204100000_notifications.sql` (tokens, outbox, enqueue triggers, dispatcher RPCs, cron), `20261204100100_reports_expenses.sql` (7 report RPCs, `operating_expenses`), `20261204100200_ops_readiness.sql` (rate limits, settings editor keys, `admin_publish_policy`, `service_published_policies`, `admin_system_health`); seed `007_dev_notifications.sql`; pgTAP `014` (87; suite 1574). Commit `2f7f674`.
- [x] 9.3 Shared `notifications.ts`, `reports.ts`, `csv.ts`, `error-reporting.ts` (+ tests; shared 186); capabilities `viewReports`, `manageExpenses`, `viewSystemHealth`, `managePolicies`.
- [x] 9.4 Edge Functions `register-push-token`, `revoke-push-token`, `dispatch-outbox` (+ `_shared/notify.ts`, Sentry in `log('error')`); `tools/notify-mock` (`pnpm dev:notify`, :54398); integration `notifications.test.ts` (6; suite 67).
- [x] 9.5 admin-web: `/reports` (7 reports, CSV with formula-injection guard), `/reports/expenses`, `/system-health` + Overview badge, Settings › Policies, public `/privacy-policy`, `/terms`, `/refunds-and-cancellations`, `/delivery-policy`, `/contact` (dynamic), optional Sentry (`instrumentation.ts`); E2E `reports.spec.ts` (8; suite 61). Commit `62fd8b3`.
- [x] 9.6 Mobile: `expo-notifications` (channel `orders`, `POST_NOTIFICATIONS`, APNs mode per variant), permission prompt at first launch, token registered on sign-in and token change, revoked on permission loss and before logout, tap opens `/order/[id]`; policy screen opens the web page (`EXPO_PUBLIC_WEB_BASE_URL`); `GOOGLE_SERVICES_JSON` for FCM; unit `routing.test.ts` (5) and `push-token.test.ts` (4; mobile 41); the logout revoke is capped at 5 s. **New dev APK** (2026-12-04 evening). Checked on the emulator: prompt once at first launch, channel created, notification tap opens the order, policy page opens in a Custom Tab.
- [x] 9.7 Backups: `pnpm drill:restore` (`scripts/backup-drill.mjs`): passed locally (dump 5.7 s / 1.4 MB, restore 85 s, 82 tables, 2,285 rows, content fingerprints, RLS/functions/triggers/grants match). Hosted drill = launch gate.
- [x] 9.8 Pipelines: `.github/workflows/deploy.yml` (staging after CI on `release-*`, production by manual dispatch + `production` environment approval, gated by `DEPLOY_ENABLED`; migrations, function secrets with a mock-URL guard, functions deploy; admin-web build artifact) and `mobile-release.yml` (manual EAS build/submit, gated by `MOBILE_RELEASE_ENABLED`).
- [x] 9.9 Docs: runbooks `notifications.md`, `reports.md`, `backup-restore.md`, `incidents.md` (ARCH §19.5 scenarios + scheduled-job failure), `deployment.md` (environments, secrets list, first-time setup, releasing); `docs/release/play-store.md` (data safety draft, listing, signing, staged rollout, test checklist), `ios-release-plan.md` (timeline), `launch-checklist.md`; `docs/api-contracts/notifications.md`; README, local-development, e2e README.
- [x] 9.10 Verification: see "Last full verification" below; Maestro 01–08 on the new APK.

## In progress / partially done

Nothing half-done. Phase 9 is complete on the local stack; what remains needs accounts or founder/legal input (Next actions).

Known follow-ups, deliberately deferred and tracked:

- Maestro `07-delivery-code` needs `pnpm dev:fulfil --out` after `06`; `pnpm --filter @samkrushi/mobile e2e:android` chains it. Don't run `pnpm check` while Maestro runs: Metro starves and the dev client hangs on "Connecting to the development server".
- Playwright inside the Cursor sandbox looks in an empty browser cache. Set `PLAYWRIGHT_BROWSERS_PATH=%LOCALAPPDATA%\ms-playwright` (browsers are installed there).

- The local gateway adds `Access-Control-Allow-Origin: *` to functions. Verify CORS on the hosted project.
- Supabase-js `.select('*')` on `farmer_profiles` / `supply_confirmations` / `goods_receipt_lines` fails by design (column grants hide private keys). Always list columns.
- Local phone sign-in: test numbers `+919999900001`–`04`, code `123456` (config.toml). Other numbers fail (placeholder SMS provider, nothing sent). `04` is used by the public `/delete-account` E2E test.
- Tests: `SEED-VEG-02` is reserved for inventory tests (posted stock counts for every date). Inventory tests assert relative ATP and recall their batch at the end.
- `db lint` reports one `warning extra`: the unused `p_zone_id` in `private.product_availability_core`. It has been unused since Phase 1 on purpose; zone validation comes in Phase 5.
- Scheduling of `sweep-orphan-objects` on the hosted project (pg_cron + pg_net, with `CRON_SECRET`) is a deploy step (see `docs/runbooks/storage.md`).
- **DB advisor warning (pre-existing since Phase 5, `e394c2f`):** `supabase db advisors --fail-on warn` reports `multiple_permissive_policies` on `public.categories` (`categories_select` from the catalog migration and `categories_public_select` from customer browse, both for `authenticated` SELECT). CI's database job runs that step, so it will fail there. Fix with a migration that merges the two `authenticated` policies (keep a separate `anon` policy) and re-run pgTAP.
- `app.min_supported_version`, `support.contacts`, `store.display_name` and `customer.max_addresses` have no admin editor and no migration default: on a hosted project set them with SQL (`docs/runbooks/deployment.md`, step 4). `rate_limit.staff_login` is created by migration but not editable in Checkout settings.
- `/contact` shows "pending" for business and grievance-officer details: a small content change once the founders supply them.
- Integration and E2E suites sign in by phone OTP: running them back to back several times trips local Auth limits (`sms_sent` 30/hour, `token_verifications` 30/5 min in config.toml). Wait a few minutes between repeated runs.
- **Android 17 emulator:** denying the dev client's "nearby devices" (local network) prompt by hand blocks `10.0.2.2`, so the splash never finishes. Fix commands in `apps/mobile/e2e/README.md`.

## Next actions

1. **Phase 9 is done locally; production is gated.** Work through `docs/release/launch-checklist.md` with the founders: legal/regulatory gates (FSSAI, Legal Metrology, GST, consumer and DPDP rules, approved policy text), accounts (Supabase, Razorpay live, SMS provider + DLT, domain + admin host, GitHub environments, Expo, Firebase, Play Console, Apple), and confirmation of every prototype decision (27–59).
2. **When accounts exist:** set up staging with `docs/runbooks/deployment.md` (secrets list, Vault, settings, webhook), switch on `DEPLOY_ENABLED`, run the hosted restore drill (`docs/runbooks/backup-restore.md`), then production. Choose the admin website host and replace the artifact upload in `deploy.yml` with its deploy step. Confirm on the first deploy that the functions bundle the shared package.
3. **Android release:** application ID, FCM (`GOOGLE_SERVICES_JSON` + FCM V1 key), `EAS_PROJECT_ID`; preview build on real phones (including a cold-start notification tap, which the dev client can't test), then `docs/release/play-store.md`. iOS follows: `docs/release/ios-release-plan.md` (decide the iOS notification-prompt timing first).
4. Fix the pre-existing `categories` advisor warning before relying on CI's database job (Known follow-ups).
5. Running everything locally: runbooks › Local development sections, `docs/runbooks/local-development.md` (Phase 9: `pnpm dev:notify`, `pnpm drill:restore`) and `apps/mobile/e2e/README.md`. **Phase 9 added a native module** (`expo-notifications`): rebuild the dev APK (recipe below) on any machine with an older build.

## Environment notes (Windows dev machine)

- **Start Docker Desktop first:** `%LOCALAPPDATA%\Programs\DockerDesktop\Docker Desktop.exe`. Then `pnpm db:start`.
- **`supabase functions serve` restarts by itself (~40 s outage).** NTFS last-access updates are enabled on this machine (`fsutil behavior query disablelastaccess` → 2). The first read of a file in `supabase/functions` or `packages/shared/src` each hour (by the runtime, Metro, tsc, jest…) is reported as `File change detected … (WRITE)` and the CLI recreates the edge runtime. Requests during that window get 502/500 and suites fail at random. Workarounds: run the serve in a terminal you can see; before a long suite, read those folders once (`Get-ChildItem supabase\functions, packages\shared\src -Recurse -File | % { [IO.File]::ReadAllBytes($_.FullName) | Out-Null }`), wait for the one restart, then run. Permanent fix (admin, system-wide, the user's call): `fsutil behavior set disablelastaccess 3`.
- **Corporate TLS proxy and Node tools** (`expo install`, prebuild): set `NODE_OPTIONS=--use-system-ca` so Node trusts the Windows certificate store.
- **Shell env helper:** `. /c/Users/c9c4hp/.samkrushi-env.sh`. The shell's `~` is the network drive `Y:` (slow), so keep scratch files under `C:/Users/c9c4hp/skgen`. `/tmp` gets cleaned.
- Shell PATH helpers (Git Bash):
  ```bash
  export PATH="/c/Users/c9c4hp/AppData/Local/Programs/DockerDesktop/resources/bin:/c/Program Files/Microsoft/jdk-17.0.21.102-hotspot/bin:$PATH"
  export JAVA_HOME="C:\\Program Files\\Microsoft\\jdk-17.0.21.102-hotspot"
  export ANDROID_HOME="C:\\Users\\c9c4hp\\AppData\\Local\\Android\\Sdk"
  export JAVA_TOOL_OPTIONS="-Djavax.net.ssl.trustStoreType=Windows-ROOT"   # corporate TLS proxy (Gradle)
  ```
- **Local Android build (works):**
  ```bash
  . /c/Users/c9c4hp/.samkrushi-env.sh
  export SAMKRUSHI_CXX_DIR='C:\cx'          # short CMake staging dir (plugin apps/mobile/plugins/with-short-cxx-dir.js)
  cd apps/mobile && pnpm exec expo prebuild --platform android --no-install --clean
  printf 'sdk.dir=C:/Users/c9c4hp/AppData/Local/Android/Sdk\ncmake.dir=C:/Users/c9c4hp/AppData/Local/Android/Sdk/cmake/3.31.1\n' > android/local.properties
  cd android && ./gradlew.bat assembleDebug -PreactNativeArchitectures=x86_64   # then ./gradlew.bat --stop
  ```
  Requires the ninja ≥ 1.12 inside SDK cmake 3.31.1 (the user installed 1.13.2). Do not run the shell from inside `apps/mobile/android` during prebuild, because Windows locks the folder.
- For local Android builds, write `apps/mobile/android/local.properties` as `sdk.dir=C:/Users/c9c4hp/AppData/Local/Android/Sdk` (forward slashes). Afterwards run `gradlew --stop`, because Gradle daemons hold a lot of RAM.
- pnpm runs Node 24.22.3 automatically (`devEngines.runtime`). The machine's default Node is 26; that's fine.
- Bash heredocs containing non-ASCII characters (₹, ⇔) break in this shell. Write such files with an editor tool instead.
- **Reserved ports after a reboot:** Windows (WinNAT/Hyper-V) may reserve 54281–54380, so `supabase start` fails with "bind: access permissions" on 54322. Check with `netsh interface ipv4 show excludedportrange protocol=tcp`; fix in an **Administrator** PowerShell: `net stop winnat; net start winnat`.
- After restarting Metro, prewarm the bundle (curl the `entry.bundle` URL) or restart with `--clear` if it returns a 500 "Cannot read properties of undefined (reading 'get')".

## Verify the repo (run before and after work)

```bash
pnpm install
pnpm check                 # lint + typecheck + unit tests (Turborepo)
pnpm build
pnpm db:reset && pnpm db:test && pnpm db:lint && pnpm db:types:check
pnpm exec supabase db advisors --type all --fail-on warn
pnpm exec supabase functions serve --env-file supabase/functions/.env   # separate terminal
pnpm test:integration
pnpm turbo run test:e2e --filter=@samkrushi/admin-web
pnpm drill:restore         # backup/restore drill on the local database
```

Last full verification (2026-12-04, Phase 9):

- `pnpm format:check` clean; `pnpm turbo run lint typecheck test build`: 12/12 tasks
- pgTAP: **1574**; `db:lint` only the known `p_zone_id` warning; `db:types:check` up to date; advisors: one pre-existing warning (Known follow-ups)
- unit: **186** shared + 3 admin-web + 41 mobile
- integration: **67**
- Playwright E2E: **61**
- Maestro: **01–08** on the Phase 9 dev APK (03 and 06 failed once under machine load and passed on re-run; 05's policy check now accepts a published policy)
- `pnpm drill:restore`: passed
- Expo config resolves for development, preview and production (with a store ID set)

## Changelog

- **2026-12-04:** Phase 9 done on the local stack (notifications, reports, legal pages, monitoring, backups, pipelines, release docs; prototype decisions 50–59, ADR-0017). Production is gated by `docs/release/launch-checklist.md`.
  - **Backend** (`2f7f674`): notification outbox + dispatcher + push-token functions, 7 report RPCs + expenses, rate limits, policy publishing, System health; notify mock.
  - **Admin** (`62fd8b3`): Reports + CSV, Expenses, System health + Overview badge, Settings › Policies, public legal pages, optional Sentry.
  - **Mobile:** `expo-notifications` (prompt at first launch, token register/revoke, tap opens the order), policy screen opens the web page; new dev APK.
  - **Ops:** `pnpm drill:restore`; runbooks (notifications, reports, backup-restore, incidents, deployment); `deploy.yml` + `mobile-release.yml` (switched off by repo variables); release docs (Play Store, iOS timeline, launch checklist).
  - **Found while verifying:** on Android 13+ `getPermissionsAsync` reports `denied` (not `undetermined`) before the first request, so the first-launch prompt checks `canAskAgain`; Maestro 05 assumed no policy was ever published; the README phase table was stale.
- **2026-12-04:** Phase 8 done (cancellation, support, account deletion, COD cash; prototype decisions 42–49, ADR-0016).
  - **Backend** (`e729647`): migrations `20261204090000`–`090300`, seed `006`, five Edge Functions, Razorpay test-mode profiles.
  - **Admin** (`0d33ca3`): cancellation approvals, support inbox, account deletions, COD cash, public `/delete-account`.
  - **Mobile:** cancel sheet, Help & support, support chats with photos, Delete account; `expo-image-picker` + `expo-image-manipulator` (new dev APK).
  - **Docs:** `docs/api-contracts/support.md`, `docs/runbooks/support.md`, design-system Phase 8 notes, e2e README.
  - **Checks:** workspace 11/11 (shared 171, admin-web 3, mobile 32), pgTAP 1487, integration 61, admin E2E 53, Maestro 06 + 07 + 08 on the new APK, photo upload by hand.
  - **Fixes found while finishing:** `/delete-account` was prerendered static, so the nonce CSP blocked its scripts (now `force-dynamic`); E2E fixtures used passwords that fail the Auth policy; three E2E checks asserted success notices that unmount when the page refreshes (they now assert the recorded outcome).
  - Resumed in GitHub Copilot after the Cursor session ran out of budget right after building admin-web.
- **2026-11-23:** Phase 0 inspection and plan. Phase 1 foundation. Specs amended to v1.1 with ADRs 0001–0009. Phase 2 DB: 8 migrations, 592 pgTAP tests, hardened after an independent review (ADR-0011). Founder answers recorded (ADR-0010, refund labels, allocation order).
- **2026-11-24:** Long paths enabled by the user. Started Phase 3: added `AGENTS.md` and `PROGRESS.md`.
- **2026-11-24:** 3.2–3.3. Migrations `20261124090000_admin_context_and_farmers.sql` and `20261124090100_admin_supply_staff_reads.sql`:
  - `private.begin_admin_action` sets the audit context; errors use PT403/PT404/PT409/PT422.
  - Farmer create/update/status/photo, duplicate-phone guard, `SAM-FRM-######` codes.
  - Supply create/update/status with exact g→kg conversion.
  - Staff register/roles/status/name, `record_staff_login`; reads: `admin_list_farmers`, `admin_get_farmer`, `admin_list_supply`, `dashboard_overview`, `admin_product_availability`, `admin_list_staff`.
  - `consume_rate_limit` (service_role only, hashed keys).
  - New test `supabase/tests/006_admin_rpcs.test.sql`. **pgTAP: 668 passing.** Types regenerated.
- **2026-11-24:** 3.4–3.5:
  - Dev seed `supabase/seed/001_dev_reference.sql`: DEV categories, products, SKUs, placeholder prices, confirmation sources and settings. No suppliers or staff.
  - Local buckets `farmer-photos`, `supply-evidence` (private) and `product-images` (public) in `config.toml`.
  - Migration `20261124090200_bootstrap_super_admin.sql` plus `scripts/bootstrap-super-admin.mjs` (`pnpm bootstrap:super-admin`; refuses if a super_admin exists; rolls back the Auth user on failure).
  - Tests made independent of seed data and of pre-existing local users. Test `007_bootstrap.test.sql` added. **pgTAP: 684 passing.** Deps added: `@supabase/supabase-js` 2.119.2 and `@supabase/ssr` 0.12.7 (catalog), react-hook-form, `@hookform/resolvers` ~7.0.8, sharp, server-only.

- **2026-11-24:** 3.6 shared contracts in `packages/shared/src/`:
  - `access.ts`: roles and UI capability map;
  - `phone.ts`: Indian mobile → E.164;
  - `farmer.ts`: `FARMER_FIELD_RULES` dev defaults, create/update/status/list schemas, photo rules;
  - `supply.ts`, `staff.ts`: password policy, admin-assisted reset;
  - `catalog.ts`: customer API contract, status only, no raw quantities.

  96 unit tests passing.

- **2026-11-24:** Migration `20261124090300_staff_auth_events.sql` (audited Auth-side staff events). **pgTAP: 688.**
- **2026-11-24:** admin-web 3.7–3.11:
  - `src/proxy.ts`: per-request CSP nonce, session refresh, request id, redirect to `/login`.
  - `src/lib/{env,supabase/*,auth/session,server/*}.ts`; login/logout with rate limit and generic errors; `/account/password` forced change.
  - Dashboard shell (role-aware nav, IST date), Overview, Farmers (list/register/detail/edit/status/photo with signed URLs), Products & Availability (aggregation, supply list/create/edit/deactivate).
  - Local env: `apps/admin-web/.env.local` (git-ignored) holds the local keys from `supabase status`.

- **2026-11-24:** 3.14 Edge Functions:
  - `supabase/functions/{get-catalog,get-product-detail,health}` with `_shared/http.ts` (envelope, request id, CORS allow-list) and `_shared/catalog-service.ts` (service role plus `sku_availability`).
  - The pure builder `buildCatalogProducts` lives in `packages/shared/src/catalog.ts` and is unit-tested.
  - Deno imports shared code through `supabase/functions/deno.json`, which works in local serving.
  - Local serving: `pnpm exec supabase functions serve --env-file supabase/functions/.env` (copy from `.env.example`).
- **2026-11-24:** 3.15 `tests/integration`: Vitest + supabase-js with real JWTs. **12 passing:** RPC authz, HTTP status mapping, catalog API. Run with `pnpm test:integration` (needs stack and functions running).
- **2026-11-24:** Migration `20261124090400_rate_limit_status.sql`: login now counts only FAILED attempts (status check, then consume on failure). **pgTAP: 691.**
- **Gotcha:** test users who created data cannot be deleted (FK history). Test setups reuse accounts: reset password, upsert profile, replace roles.
- **Gotcha:** the local kong gateway adds `Access-Control-Allow-Origin: *` to function responses. Verify CORS on the hosted project.

- **2026-11-24:** 3.16–3.17. Playwright E2E (`apps/admin-web/e2e/`) covers WEB_ADMIN §19 MVP criteria 1–8, 10 and 11; criterion 9 (customer API) is covered by the integration tests. **24 passing.**
  - Fixes found by E2E: login rate limit counts only failures; quantities shown canonically ("4", not "4.0"); `upgrade-insecure-requests` only over HTTPS.
  - Test gotchas: Next's route announcer also has `role=alert` (scope to `main`); `browser.newContext()` inherits `storageState` (pass an empty one); labels of required fields end with " *".
  - pgTAP tests isolate themselves from leftover local data (rolled-back deletes in replica mode).
  - CI: new `integration-e2e` job on the full local stack.
  - Docs: `docs/api-contracts/{customer-catalog,admin-rpcs}.md`, runbooks `super-admin-bootstrap.md` and `storage.md`, updated `local-development.md`, both READMEs.

- **2026-11-26:** Phase 4 done.
  - **Migrations** `20261125100000–100200` (schema, RPCs, reads). The role check in `admin_create_po_from_supply` was moved before the supply read (no information leak), and a pgTAP test covers it.
  - **Tests:** pgTAP 009 (role matrix rows for every new table); shared `inventory.ts` contracts with tests; admin-web pages, nav and overview widgets; integration `inventory.test.ts`; E2E `inventory.spec.ts`.
  - **Docs:** `inventory-rpcs.md`, `runbooks/inventory.md`.

  **pgTAP 998, workspace checks 11/11, integration 22, E2E 27.**

- **2026-12-03:** Phase 7 done (fulfilment, dispatch, rider route, delivery code; prototype decisions 38–41, ADR-0015).
  - **Backend:** migrations `20261203090000_fulfilment.sql`, `20261203090100_fulfilment_rpcs.sql`; packing consumes reservations as `sale` movements (pool → batch allocation at pack), short packs refunded automatically; assign/reassign/return (stock back, full refund, COD voided); rider RPCs; encrypted re-viewable 4-digit delivery code with HMAC check and lockout; Edge Function `get-delivery-otp`; seed `005_dev_fulfilment.sql`.
  - **Admin:** `/picking`, `/dispatch`, `/rider`, order detail fulfilment info. **Mobile:** delivery-code card, Orders-tab action, adjustment bill line.
  - **Dev tooling:** `pnpm dev:fulfil [+phone] [--out]`; Maestro `07-delivery-code` (chained in `e2e:android`).
  - **Docs:** `docs/api-contracts/fulfilment.md`, `docs/runbooks/fulfilment.md`, e2e README.
  - **Checks:** workspace 11/11, pgTAP 1371 (012: 62), db lint (known warning only), types current, integration 54, admin E2E 45, mobile unit 29, shared 155, Maestro 06 + 07 passed, `format:check` clean.
  - The session was resumed in Cursor after the previous agent hit its budget while writing `scripts/dev-fulfil.mjs`. The Cursor session verified the script, added Maestro 07 and the docs, ran the full verification and committed.
- **2026-12-02:** Admin web portal designs (requested by the user alongside Phase 6).
  - `docs/ui/admin-mockups/`: 20 desktop screens in 6 flows (sign in; overview, farmers, farmer detail, register farmer, products & availability, add supply; purchase orders, receive goods, inventory; orders, order detail, dispatch board, two rider mobile-web screens; payments & refunds, support; staff & roles, audit history, settings). Renders in `out/`.
  - Figma file `GyEkt7vUM9s5S40SNUinYb` ("SAMKRUSHI — Admin Web Portal"), one page per flow. `render.mjs` / `capture.mjs` accept `MOCKUP_DIR=admin-mockups`; captures now run one at a time.
  - Handoff section added to `docs/ui/design-system.md`. No app code or migrations changed.

- **2026-12-03:** Phase 6 done (checkout and payments, prototype decisions 27–37, ADR-0014).
  - **Backend:** orders + snapshots, quotes, payments, provider events, single-use checkout sessions, refunds, payment exceptions; per-product availability lock shared with stock writes; idempotent create-order with atomic stock + slot reservation; webhook state machine; expiry/reconciliation jobs on pg_cron (Vault URL + cron secret); 8 Edge Functions; `tools/razorpay-mock`.
  - **Admin:** hosted payment page `/pay/[token]`, orders, cancellation with automatic full refund, refunds, payment exceptions, checkout settings.
  - **Mobile:** quote review, payment, Custom Tabs hand-off, status screens, order status, Orders tab, pending checkout recovery.
  - **Checks:** pgTAP 1309, integration 50, admin E2E 37, mobile unit 27, workspace 11/11, Maestro 6/6 (06-checkout new).
- **2026-12-01:** Phase 5 done.
  - **Maestro:** CLI 2.13.0, verified against GitHub's published SHA-256, at `C:/Users/c9c4hp/tools/maestro`, not in the repo. Five flows under `apps/mobile/e2e/maestro` (launch subflow handles the dev launcher, permissions and dev menu), run with `pnpm --filter @samkrushi/mobile e2e:android`.
  - **Fix found by e2e:** a wrong OTP showed "code has expired". Supabase returns one error for both cases, so the message now covers both (+ unit test).
  - **Docs:** customer browse API contract.
  - **Checks:** Maestro 5/5, mobile tests 22, workspace 11/11, pgTAP 1171, integration 32, admin E2E 27.

- **2026-12-01:** 5.7 Android customer UI built to the v2 designs.
  - The Figma read quota was exhausted, so the repo mockups were the source.
  - **Backend:** category groups and images, catalog group filter, home banners setting, DEV storefront seed and `pnpm dev:storefront`.
  - **App:** tokens, components and 20 routes; focus-aware status bar; cart price acceptance; customer cache reset only when the user changes.
  - **Checks:** pgTAP 1171, workspace 11/11, integration 32, admin E2E 27, mobile tests 20. Android debug APK built (x86_64) and every screen checked on the emulator.

- **2026-12-01:** 5.6 v2 designs (production style).
  - `docs/ui/mockups/`: HTML/CSS mockups (`index.html`, `style.css`, `screens.js`), 29 rendered PNGs in `out/`, 37 Wikimedia Commons photos (`img/raw`), 27 background-removed cut-outs (`img/cut`), `img/CREDITS.md`, tools `cutout.mjs` / `render.mjs` / `capture.mjs` (sharp and Playwright from `apps/admin-web`).
  - Figma file `F5vJaQPSz3Z0830sW2zpvN` with one page per flow. `docs/ui/design-system.md` rewritten for v2. No app code or migrations changed.

- **2026-11-30:** 5.6 UI designs (v1, later rejected by the user).
  - Figma file `37OxZMdDeaZIodaB77wN6I` (Cigna org): variables (4 colours, radii, spacing), Poppins text styles, 48 Lucide icon components, 19 components, and 7 flow boards / 57 Android screens covering splash → PIN → browse → product → cart → sign-in → checkout → payment → orders → account/support.
  - Repo: `docs/ui/design-system.md` (handoff), `docs/ui/brand/samkrushi-logo-{color,white}.png` (transparent crops of `logo.png`; `logo bg removed.png` is not actually transparent), business decision 26, inventory brand line updated. No code or migrations changed.

- **2026-11-25/26:** Phase 3 completion:
  - founder answers recorded (business-decisions 17–20, ADR-0012);
  - migration `20261125090000_phase3_completion.sql` (evidence key RPC, `scheduled_job_runs`, `storage_orphan_candidates`);
  - supply evidence upload + signed-URL view;
  - Edge Function `sweep-orphan-objects`;
  - Expo plugin `with-short-cxx-dir.js`; local Android debug APK builds (user upgraded ninja to 1.13.2);
  - test helper `tests.sqlstate_of`.

  **pgTAP 711, integration 15, E2E 24.**

## Open founder decisions that affect Phase 3

Full list: `docs/business-decisions.md`. Dev defaults are in use until decided:

- which farmer fields are required, and whether a farmer is active on creation (dev default: ADMIN_DASHBOARD §16, active on creation);
- farmer code format (dev: `SAM-FRM-000001`);
- viewer access to phones and photos (dev: phones masked, photos hidden);
- the list of supply confirmation sources (dev placeholders);
- launch catalog and prices (dev: synthetic `DEV` items only);
- storage provider and upload limits (dev: Supabase Storage, 5 MB JPEG/PNG/WebP);
- staff login identifier and password-reset method (dev: email only, admin-assisted reset);
- customer catalog exposure (dev: status + `maxOrderable`, no raw quantities);
- refund `cancelled` label (Phase 8);
- customer remedy for a supply shortfall (Phase 4/6).
