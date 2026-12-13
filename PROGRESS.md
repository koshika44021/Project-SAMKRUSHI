# SAMKRUSHI — progress and handover (release m2)

> **Agents:** read this file first, then `AGENTS.md`. Update it after every task: tick the box, add a dated changelog line, refresh "Next actions". If you stop for any reason (for example, credits running out), first record the exact state under "In progress". The next agent must be able to continue from this file alone.

**Branch:** `release-m2-2027.1` (created from `release-m1-2027.1` at `c44551d`) · **Last updated:** 2026-12-13 · **Current phase:** M2-2, admin web restyle (M2-1 mockups approved on 2026-12-12)

Release m1 (master phases 0–9) is complete. Its log is archived in [`docs/release/m1-progress.md`](docs/release/m1-progress.md). Production launch is still gated by [`docs/release/launch-checklist.md`](docs/release/launch-checklist.md).

## What m2 delivers

Spec: [`docs/specs/SAMKRUSHI_M2_SPEC.md`](docs/specs/SAMKRUSHI_M2_SPEC.md). Decisions 60–90 in [`docs/business-decisions.md`](docs/business-decisions.md).

1. **Admin web restyle.** Every admin page matches the admin designs (colours, Poppins, components). The design features that have no backend yet are built for real: global search, staff notifications, Customers, the Overview supply chart and activity feed, and the delivery-slot editor.
2. **Family tab** (Home · Categories · Orders · Family · Account): household members by age group.
3. **Nutrient values** on every product, from IFCT 2017, shown for the selected pack size.
4. **Packs** (3 days, 5 days, 1 week) replace single-item shopping, with family-based suggestions in grams and a "pack running out" notification.
5. **Milk:** calendar booking up to one month ahead, paid upfront, with cancelled days refunded to a wallet.

## Phase status

| Phase | Deliverable                                                    | State                      |
| ----- | -------------------------------------------------------------- | -------------------------- |
| M2-0  | Plan, spec, decisions, handover files, git identity            | Done                       |
| M2-1  | Mockups (app and admin) in new Figma files — **UI checkpoint** | Done (approved 2026-12-12) |
| M2-2  | Admin web restyle and the admin features from the designs      | In progress (ADR-0018)     |
| M2-3  | Family                                                         | Not started                |
| M2-4  | Nutrient values                                                | Not started                |
| M2-5  | Packs, family-based suggestions, pack reminder notification    | Not started                |
| M2-6  | Milk and wallet                                                | Not started                |
| M2-7  | Hardening, full verification, release docs                     | Not started                |

The user agreed this order on 2026-12-11. Each phase starts with an ADR for its design (next free number: ADR-0018) and its detailed checklist here, and ends with the checks in "Verify the repo" and a commit.

## Rules for m2 (summary; `AGENTS.md` has the full list)

- **UI checkpoint:** build no screen until the user has approved its mockup. The user reviews in Figma and replies with changes.
- **Git:** commits are authored and committed only as `Manoj Koshika <koshikamanoj44021@gmail.com>` (repo-local git config). No AI attribution anywhere in git. This clone also has a local `commit-msg` hook (`.git/hooks/`, not versioned) that rejects other identities and attribution trailers.
- **Never invent business values.** Pack pricing, milk products and prices, wallet rules and nutrition targets stay DEV placeholders until the user decides (open decisions in `docs/business-decisions.md`).
- **Nutrition data:** IFCT 2017 values may be loaded in dev and test. Production stays blocked until NIN's written permission is recorded (decision 69).

## M2-1 checklist: mockups (UI checkpoint)

The mockups are HTML in the repo, built with the m1 components and styles, rendered to PNG, then imported into **new** Figma files in the Cigna organisation. The m1 Figma files are not touched. Paths and commands: `docs/ui/design-system.md` › "Release m2 designs".

- [x] 1.1 Figma files created in the Cigna organisation (2026-12-11), both empty until the import (1.4):
  - app: "SAMKRUSHI — M2 Android App (review)", key `vzPtI2tXal18wmnNhYXRap`, https://www.figma.com/design/vzPtI2tXal18wmnNhYXRap
  - admin: "SAMKRUSHI — M2 Admin Web Portal (review)", key `kgDm2qR2L2MErq1sGxeIvc`, https://www.figma.com/design/kgDm2qR2L2MErq1sGxeIvc
- [x] 1.2 App mockups, rev 1, in `docs/ui/m2-app/` (26 screens in 5 flows; `index.html` loads the m1 `mockups/style.css` and `screens.js`, then `m2.css` and `screens.js` from `m2-app`):
  - [x] A · Family: tab with only the account holder, tab with members, add/edit member sheet, signed-out state
  - [x] B · Packs: Home with the pack selector, category listing inside a pack, product detail with nutrient values, My packs (cart) with pack checkboxes and suggestions, "Fill my pack" sheet, payment for packs, order with packs, My orders, "pack running out" notification
  - [x] C · Nutrient values: all nutrients open, "About these values" sheet
  - [x] D · Milk: Home option 1 (Milk card), Home option 2 (Packs | Milk switch), Milk home, booking calendar, day editor sheet, milk payment, my milk schedule, cancel a day, wallet, milk delivery code
  - [x] E · Account with Wallet, Milk and Family rows
- [x] 1.3 Admin mockups, rev 1, in `docs/ui/m2-admin/` (34 screens in 8 flows; `screens.js` has the helpers and flows A–D, `screens-2.js` flows E–H and the board):
  - [x] Pages with no m1 mockup: cancellation requests, picking & packing, COD cash, account deletions, exceptions, receiving list, new purchase order, purchase order detail, batch detail, reports, expenses, system health, checkout settings (Settings › Fees & limits), policies, hosted payment page, public legal page, public delete-account, forbidden, change password
  - [x] Design features to build: global search, notifications panel, customers list, customer detail
  - [x] Packs: pack types settings, orders with packs, order detail with packs, picking by pack, dispatch and rider stops
  - [x] Nutrient values: product nutrition list and editor (IFCT match), nutrition targets by age group
  - [x] Milk and wallet: milk bookings by date, products and daily limits (edit), milk in dispatch and on the rider route, customer wallets
- [x] 1.4 Rev 1 rendered to `out/` without page errors and imported into Figma (app 5 frames, admin 8 frames, one per flow on each file's only page) (2026-12-12)
- [x] 1.5 Review 1 (2026-12-12) applied as "rev 2" of the mockups:
  - [x] Decisions 77–86 in `docs/business-decisions.md` (matching open rows resolved; new open rows: Child group split, "low" arrow colour) and `docs/specs/SAMKRUSHI_M2_SPEC.md` updated: milk = Packs | Milk switch (option 2); several ticked packs = one order, payment, slot and fee; one delivery code per customer per delivery (pack + milk share it, different customers get separate codes); failed milk delivery = call and redeliver, staff can credit the day to the wallet from the dashboard; wallet pays for packs and milk, never expires, can't be withdrawn, SAMKRUSHI pays balances out itself (staff record a payout), staff still see the balance and ledger; account deletion blocked until the wallet is ₹0 with an alert to the customer; pack reminder 8:30 AM on the last day; ages Child 0–12, Teen 13–18, Adult above 18; booking window ends on the last day of a shorter next month; NIN child/teen amounts supplied by the user (record as "to verify against DGI 2024").
  - [x] App (`docs/ui/m2-app`, rev 2 done 2026-12-12: 28 screens; `screens.js` = helpers and flows A–B, `screens-2.js` = flows C–E and the board; density rules at the end of `m2.css`): product detail shows key nutrient values as small tags right under the product name; size boxes replaced by a small size dropdown (sizes up to 5 kg) plus an open-dropdown state; highlights get a green up arrow (high) and a red down arrow (low); "All nutrients" becomes a compact grid with no long scrolling; every product card everywhere (home rails, listing, search, "you may also like", pack lines, order lines, fill-my-pack) shows compact nutrient values (kcal, protein, carbs, fibre + arrows) in small type; compact spacing on all screens; remove the option 1 milk screens and add the switch to Home; add compact Categories and Search screens; wallet usable for packs on the payment screen; wallet text (no expiry, no withdrawal); shared delivery code note; new "Delete account — wallet balance" screen.
  - [x] Admin (`docs/ui/m2-admin`, rev 2 done 2026-12-12: 35 screens, new "Wallets · adjust balance (drawer)"; settings pages now size to their content): high/low arrows on nutrition highlights; dispatch failed milk card with Redeliver / Credit wallet; one code per customer at shared stops; Wallets "Adjust wallet" drawer (add credit, record payout); account deletion and public delete-account notes (wallet must be ₹0); settings rows for the decided rules; nutrition targets table with the user's NIN values marked "to verify" and the Child-group question.
  - [x] `docs/ui/design-system.md` › "Release m2 designs" rewritten for rev 2: display rules (compact density, nutrient values on cards, rows and product detail, arrow colours, size dropdown), rev 2 frame links, open points.
  - [x] Rendered without page errors (app 28, admin 35 screens), PNGs checked, and the changed flows imported into Figma as new frames "… · rev 2": app A–E (`12-2` to `16-2`), admin B, D, F, G, H (`14-2` to `18-2`). The rev 1 frames they replace are renamed "… · rev 1 (superseded)" and kept until the user agrees to delete them; admin A, C and E are renamed "… · unchanged in rev 2". The admin G caption still said only the adult NIN amounts were known; it now says the user's amounts are shown as "To verify" (fixed in `m2-admin/screens-2.js` and in the Figma frame).
  - [x] New open decision: whether milk suggestions use the NIN milk amounts (`docs/business-decisions.md`).
- [x] 1.6 Review 2 (2026-12-12) applied as "rev 3" of the mockups. The user reviews rev 3, then approves the start of building.
  - [x] Decisions 87–90 in `docs/business-decisions.md` and the spec: (87) all children share one daily amount; the value is open, and the mockups propose 250 g vegetables, 100 g fruit and 500 ml milk, the only values inside both of the user's ranges for 1–6 and 7–12 years; (88) "low" arrows use a neutral grey, and high arrows use a green double chevron (the user's sample icon; Lucide `chevrons-up` / `chevrons-down`, which the app already ships); (89) milk suggestions from the NIN milk amounts: Child and Teen 500 ml, Adult 300 ml a day; (90) the founders get NIN permissions and all clearances before go-live, so the user's values are used as given. Four answered open rows replaced by three new ones (Child amount, babies under 1, milk suggestion rounding).
  - [x] App rev 3 (`docs/ui/m2-app`): `arw` draws the cropped Lucide chevrons (stroke 4; green `#15803D`, grey `rgba(0,0,0,.62)`), used on every card, row and product detail; sample family totals use the one Child amount (3-day pack 4.4 kg vegetables, Fill my pack +1.5 kg); milk suggestion on Family (card), Home › Milk (strip with a meter) and Book milk (card with a meter and the closest one-size bookings); Family copy mentions milk.
  - [x] Admin rev 3 (`docs/ui/m2-admin`): `arw` in `screens.js` (exported in `M2H`) for the highlight chips, the Nutrition legend and the Settings arrows row; Nutrition targets with one row per app age group (Child "Proposed", Teen and Adult "Approved"), milk used for suggestions; `REV` constant in `screens-2.js`.
  - [x] Rendered without page errors (app 28, admin 35 screens), PNGs checked, and the changed flows imported as "… · rev 3" frames: app A–D (`21-2` to `24-2`), admin D (`25-2`) and G (`26-2`). The rev 1 frames that rev 2 replaced were deleted (the user agreed); the rev 2 frames that rev 3 replaced are renamed "… · rev 2 (superseded)" and moved to a second row. Every current frame is in the top row, in flow order, and is labelled with its revision.
  - [x] `docs/ui/design-system.md` › "Release m2 designs" updated for rev 3 (arrow and suggestion rules, links).
- [x] 1.7 Review 3 (2026-12-12): the user accepted rev 3 and answered the last questions. **M2-1 is approved**; after review 2 the user had said "first make mockups with these changes i will review then you are good after this".
  - [x] Decisions 91–93: Child amount 250 g vegetables, 100 g fruit and 500 ml milk; age groups start at 1 year (Child 1–12, no group for babies under 1); Book milk offers the closest one-size bookings. Spec §3.3, §5.6 and §6.10 updated; the three open rows closed.
  - [x] Rev 4: app A (Child 1–12 years) and admin G (Child 1–12, all three amounts "Approved", notes) rendered without page errors and imported (`30-2`, `28-2`).
  - [x] Figma clean-up (user approved): every older frame deleted. Each file now has one frame per flow in flow order (app 5, admin 8), named with the revision in which the flow last changed. `docs/ui/design-system.md` › "Release m2 designs (approved 2026-12-12)" lists them.

## M2-2 checklist: admin web restyle and the design features

Design: [ADR-0018](docs/adr/0018-admin-restyle-and-design-features.md). References: `docs/ui/admin-mockups/` (m1 pages; `style.css` holds the exact sizes and colours) and `docs/ui/m2-admin/` (m2 pages). Admin app: Next.js 16.4.6 with Tailwind v4; read the guide in `node_modules/next/dist/docs/` (see `apps/admin-web/AGENTS.md`) before using a Next API. Keep routes, roles and test ids. Commit after each step.

- [x] 2.0 ADR-0018 and this checklist (2026-12-13).
- [x] 2.1 Foundation (2026-12-13):
  - `globals.css`: design tokens (`brand`, `brand-deep`, `ink`, `ink-2`, `ink-3`, `line`, `line-2`, `tint`, `tint-2`, `surface`, `head`, `up`), `brand-600`/`brand-700` mapped to the palette, and a temporary remap of the `slate-*` greys to the design neutrals (remove it at the end of 2.2, once no page uses slate). Body text 13 px.
  - Poppins 400–700 self-hosted with `next/font/local` (`src/app/fonts/`, `OFL.txt`); logo in `public/brand/`, excluded from the proxy matcher so the image optimizer can load it.
  - `primitives.tsx`: same exports restyled (Button adds `dark` and sizes; Badge tones map to the design pills and add `active` and `dot`; Card adds `description`, `flush`, `testId`; Table adds `bare`; Pagination shows page numbers), plus `Tabs`, `Segmented`, `Kpi`, `Toolbar`, `Avatar`, `Who`, `Note`, `ProgressBar`. `client.tsx`: design modal and a `Drawer`. `icons.tsx`: the mockups' Lucide set as JSX.
  - Shell: `layout.tsx` (grouped, role-aware sidebar; business-date chip; staff card with "Sign out"), `nav-links.tsx` (groups, icons, active bar), `shell-frame.tsx` (menu button below 1024 px), `section-tabs.tsx` (Orders · Cancellation requests; Payment exceptions · COD cash). Account deletions stays a sidebar item until 2.5; the search field and the bell come with 2.3 and 2.4.
  - E2E: selectors for the renamed links (`access.spec.ts`, `inventory.spec.ts`); `checkout-fixture.ts` now picks an active staff member as the supply confirmer (after `access.spec` deactivates one, the first row could be inactive).
  - Checks: lint, typecheck, unit tests and build pass; admin E2E 61/61 on the first clean run, and again after the fixture fix (59 + the support spec alone, see the environment notes). Integration 9/9 files (one rerun alone after an OTP cooldown).
  - Open at the time: the design's header help button had no destination (left out; built in 2.4 after decision 94).
- [ ] 2.2 Existing pages restyled to the m1 designs: Overview (layout only), Farmers (list, detail, register, edit), Products & availability (and the supply form), Procurement (list, new, detail, receive), Receiving, Inventory and batch detail, Exceptions, Orders and order detail, Cancellation requests (tab), Picking & packing, Dispatch, Support, COD cash, Payment exceptions, Reports and Expenses, System health, Settings › Fees & limits and Policies, Staff & roles, Audit history, Account deletions.
  - [x] Part 1 (2026-12-13): every page's palette classes swapped for design tokens (330 classes, 54 files) and the `slate-*` remap removed; double table dividers removed; design breadcrumbs and titles on 14 pages ("Receiving & quality", "Staff & roles", "Audit history", "Products & availability"); Farmers list (status tabs with counts, toolbar, avatar column, in-card pager); Orders (in-card status tabs with counts, plus Cancellation requests as the last tab, as in the m2 design; the cancellations page is titled "Orders" with a Waiting/All switch); Payments & refunds title and tab card on Payment exceptions and COD cash; Exceptions and Account deletions in the card-with-toolbar pattern; Overview KPI cards with icons; compact business-date picker. New primitive options: `Tabs inCard`, `Pagination inCard`, `toolbarInputClass`; `Kpi` puts its `testId` on the value. E2E updated for the new headings and the farmer phone column. Checks: lint, typecheck, unit, build; admin E2E 61/61.
  - [x] Part 2 (2026-12-13): dispatch board columns and tickets in the design's kanban style (`#efebe7` columns, 13 px tickets, count pills); Support assignee filter as a segmented control and the inbox in a 16 px card; file pickers styled as secondary buttons (`globals.css`). Order and farmer detail pages were checked on screenshots and already follow the design through the primitives. Checks: lint, typecheck, unit, build; admin E2E 61/61.
  - [ ] Part 3 (polish, can follow the features): tables of Receiving, Procurement, Inventory, Audit, Staff, Reports, Expenses, System health, Policies and Availability inside flush cards with toolbars and in-card pagers; form pages (register and edit farmer, supply, new purchase order, receive goods, expense) in the design's sections (`.fsec`); the purchase order, batch and receipt detail headers. Each page already uses the restyled primitives. Script that converts the filter-button list pattern: `C:\Users\c9c4hp\skgen\restore\listxf.ps1` (scratch, outside the repo).
- [x] 2.3 Global search (2026-12-13):
  - Migration `20261213090000_admin_search.sql`: `private.can_read_customers()` (super, operations, finance, support; ADR-0018 §5) and `public.admin_search(p_query)` (SECURITY DEFINER, pinned `search_path`, authenticated only). Up to 5 farmers, products, orders and customers; a group the caller may not see is JSON `null`; farmer phones masked unless the caller reads full contacts, and only those callers can search by phone; LIKE wildcards matched literally; under 2 characters returns empty groups. pgTAP `015_admin_search.test.sql` (anon, customer and rider refused; per-role groups for super, viewer, support, dispatch, operations).
  - UI: `src/app/(dashboard)/_search/` (`actions.ts` server action, `global-search.tsx` header field plus the m2 Ctrl K overlay with group tabs and counts, arrow keys, Enter and Esc); `adminSearchSchema` in `rpc-schemas.ts`; DB types regenerated. Customer results link to `/customers/<id>`, which arrives in 2.5.
  - E2E `search.spec.ts` (Ctrl K, 2-character prompt, product result opens availability; viewer has no orders or customers group). Checks: db:test 15/15 files (1,596 tests), db:lint, db:types:check, workspace typecheck, lint, unit, build; admin E2E 63/63.
- [x] 2.4 Staff notifications and the Help button (2026-12-13; ADR-0018 §3 and §6 amendments):
  - Migration `20261213100000_staff_notifications.sql`: table `staff_notification_state` (bookmark `seen_at` and `seen_health` per staff member; RLS on, no grants to clients, not audited because it is written on every panel open; role-matrix row with no access) instead of a `staff_profiles` column, which is audited. `private.can_view_system_health()`. `public.admin_attention_items()`: open support chats, cancellation requests, deletion requests, payment and operations exceptions for the caller's roles (newest 30, counts per kind, unread flags), plus the failing System health checks as `health` (null without System health; a problem is unread when its count grew since the last open), and `asOf`. `public.admin_mark_notifications_seen(p_as_of)`: moves the bookmark to the list the panel showed, never past now and never backwards. pgTAP `016_staff_notifications.test.sql` (37 tests).
  - UI: `src/app/(dashboard)/_notifications/` (`attention-provider.tsx` polls `GET /api/notifications` every 60 s while the tab is visible; `notifications-bell.tsx` is the m2 panel with Unread/All, "Mark all as read", one System health row and links to where staff act; `rows.ts` with unit tests; `actions.ts` marks seen). `src/app/api/notifications/route.ts`, `src/lib/server/attention.ts`, `attentionSchema` in `rpc-schemas.ts`. Sidebar badges (design `.cnt`) on Exceptions, Orders, Support, Account deletions and System health. The layout reads the first list on the server.
  - Help (decision 94): `help-button.tsx` shows the tech support number with Call and WhatsApp links; `TECH_SUPPORT_PHONE` in `.env.example` (placeholder `+919999999992`), `src/lib/env.ts`, the CI env file and `docs/runbooks/deployment.md`.
  - E2E `notifications.spec.ts` (new chat unread → opens the chat → read after reload; System health row and badge for operations without support chats; viewer has nothing; Help links). Checks: db:test 16/16 files (1,644 tests), db:lint, db:types:check, workspace typecheck, lint, unit, build; admin E2E 67/67.
- [x] 2.5 Customers (2026-12-13; ADR-0018 §5 amendment):
  - `viewCustomers` in `packages/shared/src/access.ts` (super_admin, operations, finance, support).
  - Migration `20261213110000_admin_customers.sql`: `private.customer_status()` (active, deletion requested, deleted), `private.customer_delivered_paise()` (delivered totals less items not packed, less processed refunds other than shortfall, as Reports count net sales), `public.admin_list_customers(p_search, p_page, p_page_size)` (last order first, name or 4+ phone digits, literal wildcards, summary for the KPI cards) and `public.admin_get_customer(p_customer_id)` (profile, last sign-in, push platforms, order stats, 10 recent orders, addresses without archived ones, deletion state, support chats only for support roles; no family data). pgTAP `017_admin_customers.test.sql` (45 tests).
  - UI: `/customers` (KPI cards, tab card with All customers and Account deletions, search, design columns) and `/customers/[id]` (Orders and Spent cards, recent orders, support chats, profile, addresses, the family note); `customers/status.ts`; `src/lib/format.ts` (phone and IST day formats, now shared with the Help button); `CustomersTabs` in `section-tabs.tsx`; Account deletions is a Customers tab (title "Customers"); the sidebar item "Customers" replaces "Account deletions" and carries the deletion badge. Global search results for customers now open a page.
  - E2E `customers.spec.ts` (super list → detail with support chat and family note; search result opens the customer; operations without support chats or the deletions tab; support sees deletions under Customers; viewer has no access). Checks: db:test 17/17 files (1,689 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; admin E2E 72/72.
- [x] 2.6 Overview (2026-12-13; ADR-0018 §7 amendment):
  - Migration `20261213120000_dashboard_overview_feed.sql`: `public.dashboard_supply_series(p_end_date, p_days)` (supply roles; 8 or 30 days; active records above zero; mass units in kg, each count unit on its own), `private.audit_entity_label()` (the record's current name or number, no values) and `public.dashboard_recent_updates(p_limit)` (staff changes only, entity types by role, no before or after values, sign-ins left out, limit 1–50). pgTAP `018_dashboard_overview_feed.test.sql` (36 tests).
  - UI (`overview/`): greeting with the first name and IST time of day; date chips (Today and the next two dates, plus the selected one) and "Add supply"; the existing KPIs and health badge; the supply chart (`supply-chart.tsx`, server-rendered SVG, tonnes from 1,000 kg, tooltips with bunches and pieces); "Needs attention" (the old Alerts and zero-supply lists); low supply with progress bars; "Recent updates" (`recent-updates.tsx`, links to each record, "Audit" for super admin). Helpers in `overview/format.ts` with unit tests.
  - E2E `overview.spec.ts` (greeting, date chips, 8/30 days, finance without the chart, the Audit link). Checks: db:test 18/18 files (1,725 tests), db:lint, db:types:check, lint, typecheck, unit, build; admin E2E 75/75.
- [x] 2.7 Settings editors: Delivery slots (`admin_list_delivery_slots`, `admin_save_delivery_slot` with its rules), Store & contacts (allowlist migration), Service zones & PINs, Pause deliveries (zone suspension; confirm quotes and checkout reject suspended zones); pgTAP and E2E tests. Done 2026-12-13 in three parts:
  - [x] Part 1 (2026-12-13): the Settings layout (`settings/layout.tsx`, `settings-shell.tsx`: "Settings" header with the section in the breadcrumb, the sections the roles may open in the design's order) used by Fees & limits and Policies; Store & contacts (`settings/store/`: store name and support phone, email and hours, each with a reason and the row version). Migration `20261213130000_settings_store_contacts.sql`: `private.valid_store_setting()` and `admin_update_checkout_setting` now also accepts the two store keys (created as customer-visible). Shared `storeDisplayNameSchema` and `supportContactsSchema` (customer.ts) with unit tests. pgTAP `019_store_settings.test.sql` (21 tests). E2E `settings.spec.ts` (super admin edits and the test restores the values; operations is refused); `payments.spec.ts` looks for the "Fees & limits" heading. The deployment runbook no longer sets these two by SQL. Checks: db:test 19/19 files (1,746 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; E2E settings, payments and reports specs 27/27.
  - [x] Part 2 (2026-12-13): Delivery slots. Capability `manageDeliverySettings` (super_admin, operations; shared `access.ts`). Migration `20261213140000_delivery_slot_editor.sql`: `admin_list_delivery_slots(p_zone_id, p_from, p_to)` (zones, dispatch included; up to 31 days; booked counts, state, whether a slot has orders) and `admin_save_delivery_slot(...)` (create or change with a reason and the version; window, cutoff, capacity against bookings, slots with orders keep their date and window, nothing in the past, no deletes, one start time per zone and day). Shared `deliverySlotSaveSchema` with unit tests. UI `settings/slots/` (zone picker, 7 date chips, the m1 table with booked bars and states, `slot-drawer.tsx` for add and edit); the Settings section and the sidebar Settings item now open for operations. pgTAP `020_delivery_slots.test.sql` (32 tests). E2E in `settings.spec.ts` (operations adds a slot on a far-future date, sees the window check, changes capacity and closes it; the test removes its slots; finance is refused). Checks: db:test 20/20 files (1,778 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; E2E settings 12/12.
  - [x] Part 3 (2026-12-13): Service zones & PINs and Pause deliveries. Migration `20261213150000_zones_and_pausing.sql`: `admin_list_zones`, `admin_rename_zone`, `admin_add_zone_pin`, `admin_remove_zone_pin` (soft, reactivated when added again), `admin_set_deliveries_paused` (one zone or all, customer message, reason). Shared `zoneRenameSchema`, `zonePinSchema`, `deliveriesPausedSchema` with unit tests. UI `settings/zones/` (zone cards with PIN chips, rename and remove drawers, add-PIN form; `zone-forms.tsx` also holds the pause drawer) and `settings/pause/` (the m1 "Pause all deliveries" card and a zone table); both sections in `settings/layout.tsx`; the sidebar Settings item opens Service zones & PINs for operations. pgTAP `021_zones_and_pausing.test.sql` (39 tests, including the quote and checkout path for a paused zone). E2E in `settings.spec.ts` (operations renames a zone, adds, re-adds and removes a PIN, pauses with a message and resumes; the test resets its own zone `E2E-ZONE-SET`). Deployment runbook: zones are created with SQL, PINs and slots in Settings. Checks: db:test 21/21 files (1,817 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; admin E2E 80/80.
- [x] 2.8 Payments & refunds hub (2026-12-13; ADR-0018 §9 amendment): migration `20261213160000_payments_hub_lists.sql` with `admin_list_payments(p_status, p_page, p_page_size)` and `admin_list_refunds(...)` (finance and super admin, read-only, status filters including "open" refunds, counts, summaries, who asked for a refund); pgTAP `022_payments_hub.test.sql` (20 tests). UI: `/payments` and `/payments/refunds` (KPI cards, status tabs with counts, tables linking to the orders, in-card pagers); `PaymentsTabs` now has Payments · Refunds · Payment exceptions · COD cash; the sidebar item opens Payments. Also fixed the pager: the current page number was invisible (`bg-white` and `bg-ink` on one element; `primitives.tsx`). E2E `payments-hub.spec.ts` (finance: a paid order in Payments and its failed refund in Refunds; operations refused). Checks: db:test 22/22 files (1,837 tests), db:lint, db:types:check, workspace typecheck, lint, unit, build; admin E2E 82/82.
- [ ] 2.9 Public pages and the rider route restyled: login, change password, no access, hosted payment page, legal pages, contact, delete account, rider list and stop.
- [ ] 2.10 Phase checks ("Verify the repo"), docs (`docs/specs/SAMKRUSHI_WEB_ADMIN_SPEC.md` where behaviour is added, runbook notes), commit.

## M2-3 to M2-7 (outline; each phase adds its detailed checklist when it starts)

- **M2-3 Family.** `household_members` table (owner-only RLS, audit, role-matrix row), Member 1 created automatically, limit 10 as a setting, removal with account deletion; shared Zod contracts; Family tab and the 5-tab bottom bar; pgTAP, integration, mobile unit and Maestro tests.
- **M2-4 Nutrient values.** IFCT 2017 import script and dev seed for the DEV catalog; nutrition per product per 100 g edible portion (IFCT code, source, status) with a staff editor and approval; net weight per SKU for scaling; app highlights banner, all-nutrients dropdown, citation and disclaimer.
- **M2-5 Packs.** Pack types as settings; one list per pack type in the cart; pack checkboxes at checkout; price = sum of items; quote, order and reservation changes; packs shown in orders, picking and dispatch; family-based suggestions; reminder push when a pack's days are over.
- **M2-6 Milk and wallet.** Milk products and daily limits in the dashboard; booking window to the same date next month; bottle size and quantity per date; midnight cutoff before each delivery date; upfront Razorpay payment; cancelled days credited to the wallet; wallet ledger; deliveries by the same riders with the 4-digit code.
- **M2-7 Hardening.** Full verification, runbooks (packs, milk, wallet, nutrition data), launch-checklist additions (NIN permission, nutrition claims review, wallet terms).

## In progress / partially done

- **M2-1** is done (approved 2026-12-12).
- **M2-2** started 2026-12-13 with ADR-0018 and the checklist above. Steps 2.1, 2.2 (parts 1–2) and 2.3 to 2.8 are done and committed; 2.9 (public pages and the rider route) is next, then 2.2 part 3 (polish) and 2.10. The local stack is running (Docker, Supabase with migration 20261213160000 applied). The user accepted the ADR-0018 defaults on 2026-12-13 (Customers roles, kg-only supply chart, building the extra design pages) and chose what the header Help button opens (decision 94; the real number is an open decision).
- **Mockup structure:** the m2 boards set `<base href>` to the m1 board and load its `style.css` and `screens.js` first, so they reuse the m1 helpers (app: `phone`, `abar`, `pc`, `cline`, `I`…; admin: `shell`, `head`, `cr`, `btn`, `pill`, `sel`, `kpi`, `tabs`, `table`, `who`, `prod`, `input`, `sw`…). The admin board replaces the m1 `NAV` with the m2 menu. Change a flow, re-render it, check the PNGs, then re-import only that flow. Rename the frame it replaces to "… · rev N (superseded)" and delete it only when the user agrees.
- **How to render:** `MOCKUP_DIR=m2-app` (or `m2-admin`) `pnpm exec node docs/ui/mockups/tools/render.mjs`, which writes PNGs to `docs/ui/<dir>/out/` (git-ignored). On Windows PowerShell set `$env:MOCKUP_DIR` first.
- **How to import into Figma** (after rendering checks): serve `docs/ui` with `python -m http.server 5178 --bind 127.0.0.1 --directory docs/ui`; for each flow call the Figma MCP `generate_figma_design` with the file key (no node id), then run `MOCKUP_DIR=<dir> node docs/ui/mockups/tools/capture.mjs <promptId> <flow>:<captureId> …` (jobs separated by spaces; a comma-joined list is read as one job with a broken id) and poll the capture id until it completes. Each flow arrives as a new frame on the file's only page, named after the page title (`<flow title> · rev N`); bump `REV` in both `screens-2.js` files first. Keep the layout: current frames in the top row in flow order, superseded frames in a second row. Captures don't use the View-seat read quota (20 reads a month; 2 used). The Figma MCP `use_figma` tool (plugin API) worked on these files for renaming frames and editing text (2026-12-12); whether it counts against the read quota is unknown.

## Next actions

1. M2-2 step 2.9: restyle the public pages and the rider route to the m2 designs (login, change password, no access, hosted payment page, legal pages, contact, delete account, rider list and stop; `docs/ui/m2-admin/screens-2.js` flow H). Keep routes, test ids and the payment page's Razorpay-only CSP.
2. Then 2.2 part 3 (page polish) and 2.10 (phase checks, `docs/specs/SAMKRUSHI_WEB_ADMIN_SPEC.md`, runbook notes, commit).

## Open questions for the user

Raise these during the mockup review if they're still open; record the answers as decisions.

The three mockup reviews answered the earlier questions (decisions 77–93). Still open (none blocks M2-2):

- **Milk products:** milk types, exact bottle sizes between 500 ml and 2 L (mockups: 500 ml, 1 L, 2 L), prices and the dairy supplier.
- **Pack pricing:** any rule beyond the sum of item prices (decision 67), such as discounts or a minimum value.
- **Highlight rule:** the "High in …" thresholds and the disclaimer text (DEV in the mockups).
- **Wallet terms text** for the policy page (no expiry, no withdrawal, how SAMKRUSHI pays out a balance).
- **New reports:** the mockups propose "Packs" and "Milk and wallet" reports; their columns and definitions are open.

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
pnpm dev:payments          # separate terminal: Razorpay stand-in on :54399 (E2E checkout tests)
pnpm dev:notify            # separate terminal: push + SMS stand-in on :54398
pnpm test:integration      # before E2E: it creates the +919999900004 customer the public deletion E2E test uses
pnpm turbo run test:e2e --filter=@samkrushi/admin-web
pnpm drill:restore         # backup/restore drill on the local database
```

Each m2 phase adds its own checks here (for example new Maestro flows).

## Known follow-ups carried over from m1

- Maestro `07-delivery-code` needs `pnpm dev:fulfil --out` after `06`; `pnpm --filter @samkrushi/mobile e2e:android` chains it. Don't run `pnpm check` while Maestro runs: Metro starves and the dev client hangs on "Connecting to the development server".
- Playwright inside a sandboxed shell may look in an empty browser cache. Set `PLAYWRIGHT_BROWSERS_PATH=%LOCALAPPDATA%\ms-playwright` (browsers are installed there).

- The local gateway adds `Access-Control-Allow-Origin: *` to functions. Verify CORS on the hosted project.
- Supabase-js `.select('*')` on `farmer_profiles` / `supply_confirmations` / `goods_receipt_lines` fails by design (column grants hide private keys). Always list columns.
- Local phone sign-in: test numbers `+919999900001`–`04`, code `123456` (config.toml). Other numbers fail (placeholder SMS provider, nothing sent). `04` is used by the public `/delete-account` E2E test.
- Tests: `SEED-VEG-02` is reserved for inventory tests (posted stock counts for every date). Inventory tests assert relative ATP and recall their batch at the end.
- `db lint` reports one `warning extra`: the unused `p_zone_id` in `private.product_availability_core`. It has been unused since Phase 1 on purpose; zone validation comes in Phase 5.
- Scheduling of `sweep-orphan-objects` on the hosted project (pg_cron + pg_net, with `CRON_SECRET`) is a deploy step (see `docs/runbooks/storage.md`).
- **DB advisor warning (pre-existing since Phase 5, `e394c2f`):** `supabase db advisors --fail-on warn` reports `multiple_permissive_policies` on `public.categories` (`categories_select` from the catalog migration and `categories_public_select` from customer browse, both for `authenticated` SELECT). CI's database job runs that step, so it will fail there. Fix with a migration that merges the two `authenticated` policies (keep a separate `anon` policy) and re-run pgTAP.
- `app.min_supported_version` and `customer.max_addresses` have no admin editor and no migration default: on a hosted project set them with SQL (`docs/runbooks/deployment.md`, step 4). `store.display_name` and `support.contacts` are set in Settings › Store & contacts since M2-2 step 2.7. `rate_limit.staff_login` is created by migration but not editable in Fees & limits.
- `/contact` shows "pending" for business and grievance-officer details: a small content change once the founders supply them.
- Integration and E2E suites sign in by phone OTP: running them back to back several times trips local Auth limits (`sms_sent` 30/hour, `token_verifications` 30/5 min in config.toml). Wait a few minutes between repeated runs.
- **Android 17 emulator:** denying the dev client's "nearby devices" (local network) prompt by hand blocks `10.0.2.2`, so the splash never finishes. Fix commands in `apps/mobile/e2e/README.md`.

## Changelog

- **2026-12-11:** M2-0 done and M2-1 started.
  - Local setup restored from the m1 backup (env files, builds and caches; `pnpm install`; `pnpm check` and `pnpm build` pass).
  - m2 plan: `docs/specs/SAMKRUSHI_M2_SPEC.md`, decisions 60–76 and the m2 open decisions in `docs/business-decisions.md`, this file, `AGENTS.md` for m2. The m1 log moved to `docs/release/m1-progress.md`.
  - Repo-local git identity set to the owner; local `commit-msg` guard added.
- **2026-12-12:** M2-1 app mockups: `docs/ui/m2-app/` (26 screens: family, packs, nutrient values, milk and wallet, account), DEV milk photo with `img/CREDITS.md`; `render.mjs` picks 2× for phone boards and 1.5× for admin boards (`MOCKUP_SCALE` overrides). Rendered without page errors; layouts checked on the PNGs. Figma files created (keys in the M2-1 checklist).
- **2026-12-12:** M2-1 admin mockups: `docs/ui/m2-admin/` (34 screens in 8 flows). Both boards rendered without page errors and imported into Figma (app 5 pages, admin 8 pages). `docs/ui/design-system.md` › "Release m2 designs" written; four more open decisions in `docs/business-decisions.md`. Waiting for the user's review.
- **2026-12-12:** Review 1 applied as rev 2 (M2-1 checklist 1.5).
  - Decisions 77–86 and the spec (`c7810b2`); app mockups rev 2 with 28 screens (`1e0b459`); admin mockups rev 2 with 35 screens (`f85283c`).
  - Changed flows imported into Figma as "… · rev 2" frames (app `12-2` to `16-2`, admin `14-2` to `18-2`). Old frames renamed, none deleted.
  - `docs/ui/design-system.md` › "Release m2 designs" rewritten (rev 2 display rules, frame links, open points). Admin G caption corrected. `docs/business-decisions.md`: open decision on milk suggestions added, and a garbled "§" fixed. Waiting for review 2.
- **2026-12-12:** Review 2 applied as rev 3 (M2-1 checklist 1.6).
  - Decisions 87–90 (one Child amount, double-chevron arrows with a grey "low", milk suggestions, NIN clearances by the founders); spec §3.3, §4.6, §5.6 and §6.10 updated.
  - App and admin mockups rev 3 rendered without page errors (28 and 35 screens). App A–D and admin D and G imported as "… · rev 3" frames (`21-2` to `24-2`; `25-2`, `26-2`).
  - Figma: the five superseded rev 1 frames in each file deleted (user approved); replaced rev 2 frames renamed and moved to a second row. `docs/ui/design-system.md` updated. Waiting for review 3.
- **2026-12-12:** Review 3 applied as rev 4; **M2-1 done and approved** (checklist 1.7).
  - Decisions 91–93 (Child amount, age groups from 1 year, closest milk bookings); spec §3.3, §5.6 and §6.10.
  - App A and admin G re-rendered (no page errors) and imported (`30-2`, `28-2`); every older Figma frame deleted. `docs/ui/design-system.md` › "Release m2 designs (approved 2026-12-12)".
- **2026-12-13:** M2-2 started: [ADR-0018](docs/adr/0018-admin-restyle-and-design-features.md) (tokens, self-hosted Poppins, primitives with the same exports, grouped shell, tabs for sub-pages, and the data design for search, notifications, Customers, Overview, settings editors and the payments hub), the M2-2 checklist, and the ADR index.
- **2026-12-13:** M2-2 step 2.1: design tokens, self-hosted Poppins, restyled primitives and icons, the grouped shell with section tabs (checklist 2.1 has the files). Lint, typecheck, unit tests and build pass; admin E2E 61/61; integration 9/9 files.
- **2026-12-13:** M2-2 step 2.2 part 1: design tokens on every page, breadcrumbs and design titles, Farmers and Orders list patterns, the Payments & refunds tab card, Overview KPI cards (checklist 2.2 has the list). Lint, typecheck, unit, build; admin E2E 61/61.
- **2026-12-13:** M2-2 step 2.2 part 2: dispatch kanban styles, Support segmented filter, styled file pickers; order and farmer detail checked. Lint, typecheck, unit, build; admin E2E 61/61.
- **2026-12-13:** M2-2 step 2.3: global search (migration `20261213090000_admin_search.sql`, pgTAP `015_admin_search`, Ctrl K overlay, `search.spec.ts`). db:test 15/15 files, db:lint, db:types:check, workspace typecheck, lint, unit, build; admin E2E 63/63.
- **2026-12-13:** M2-2 step 2.4: staff notifications (migration `20261213100000_staff_notifications.sql`, pgTAP `016_staff_notifications`, bell panel, `GET /api/notifications`, sidebar badges, `notifications.spec.ts`) and the Help button with the tech support contact (decision 94, `TECH_SUPPORT_PHONE`). ADR-0018 §3 and §6 amended (bookmark table instead of a `staff_profiles` column; System health problems in the list). db:test 16/16 files (1,644 tests), db:lint, db:types:check, workspace typecheck, lint, unit, build; admin E2E 67/67.
- **2026-12-13:** M2-2 step 2.5: Customers (`viewCustomers`; migration `20261213110000_admin_customers.sql`, pgTAP `017_admin_customers`; `/customers` and `/customers/[id]`; Account deletions as a Customers tab; `customers.spec.ts`). ADR-0018 §5 amended. db:test 17/17 files (1,689 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; admin E2E 72/72.
- **2026-12-13:** M2-2 step 2.6: Overview (migration `20261213120000_dashboard_overview_feed.sql`, pgTAP `018_dashboard_overview_feed`; greeting, date chips, supply chart, Needs attention, Recent updates; `overview.spec.ts`). ADR-0018 §7 amended. db:test 18/18 files (1,725 tests), db:lint, db:types:check, lint, typecheck, unit, build; admin E2E 75/75.
- **2026-12-13:** M2-2 step 2.7 part 1: Settings layout and Store & contacts (migration `20261213130000_settings_store_contacts.sql`, pgTAP `019_store_settings`, shared store schemas, `settings.spec.ts`; deployment runbook step 4 updated). ADR-0018 §8 amended. db:test 19/19 files (1,746 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; E2E settings, payments and reports 27/27.
- **2026-12-13:** M2-2 step 2.7 part 2: Delivery slots (`manageDeliverySettings`; migration `20261213140000_delivery_slot_editor.sql`, pgTAP `020_delivery_slots`; `settings/slots/` with the slot drawer; shared `deliverySlotSaveSchema`; E2E in `settings.spec.ts`). ADR-0018 §8 amended. db:test 20/20 files (1,778 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; E2E settings 12/12.
- **2026-12-13:** M2-2 step 2.7 part 3, which completes 2.7: Service zones & PINs and Pause deliveries (migration `20261213150000_zones_and_pausing.sql`, pgTAP `021_zones_and_pausing` including the quote and checkout path for a paused zone; `settings/zones/` and `settings/pause/`; shared zone schemas; E2E in `settings.spec.ts`; deployment runbook). ADR-0018 §8 amended. db:test 21/21 files (1,817 tests), db:lint, db:types:check, workspace typecheck, shared and admin unit tests, lint, build; admin E2E 80/80.
- **2026-12-13:** M2-2 step 2.8: Payments & refunds hub (migration `20261213160000_payments_hub_lists.sql`, pgTAP `022_payments_hub`; `/payments`, `/payments/refunds`; `payments-hub.spec.ts`) and the pager fix. ADR-0018 §9 amended. db:test 22/22 files (1,837 tests), db:lint, db:types:check, workspace typecheck, lint, unit, build; admin E2E 82/82.
