# ADR-0018: Admin web restyle and the design features (release m2, phase M2-2)

- **Status:** Accepted
- **Date:** 2026-12-13
- **Deciders:** Founders (decisions 62–63; m2 designs approved on 2026-12-12); engineering (design)

## Context

Decision 63 and M2 spec §2 require every admin page to match the designs: the m1 admin designs in `docs/ui/admin-mockups/` and the approved m2 admin mockups in `docs/ui/m2-admin/`. The design features that have no backend yet must also be built: global search, staff notifications, Customers, the Overview supply chart and activity feed, and the delivery-slot editor. Behaviour, roles, routes and test ids stay the same.

The admin app is Next.js 16 (App Router) with Tailwind CSS v4. Pages build their UI from `src/components/ui/primitives.tsx` and `client.tsx`. Today's styling is a placeholder: green `brand-600`/`brand-700` tokens and the system font.

## Decision

### 1. Design tokens and font

- `src/app/globals.css` declares the design tokens in Tailwind's `@theme`:
  - orange `#F98029`, deep `#CF490C`, white `#FDFDFD`, ink `#000000`;
  - ink-2 `rgba(0,0,0,.62)`, ink-3 `rgba(0,0,0,.42)`, line `rgba(0,0,0,.08)`, line-2 `rgba(0,0,0,.14)`;
  - tint `#FFF4EC`, tint-2 `#FFE9D9`, surface `#F7F5F3`;
  - the "high in" green `#15803D` (decision 88).
- The old `brand-600` and `brand-700` names map to orange and deep, so pages that use them change colour without edits.
- Poppins 400, 500, 600 and 700 is self-hosted with `next/font/local`. The files live in `src/app/fonts/` with their SIL Open Font License, copied from `@expo-google-fonts/poppins`, which the Android app already uses. Builds never fetch fonts from the network.
- Sizes follow the designs:
  - body text 13 px; page title 24 px bold; card title 15 px semibold; table headings 11 px uppercase;
  - controls 38–42 px high with a 10–11 px radius; cards with a 16 px radius.

### 2. Primitives and icons

- `primitives.tsx` keeps its exports and props, so pages compile unchanged: `Button`, `buttonClass`, `Badge`, `Alert`, `Card`, `PageHeader`, `EmptyState`, `Table`, `Th`, `Td`, `Pagination`, `Field`, `inputClass`, `cx` and `formatDateTimeIst`. Each one takes the matching design style: `.btn`, `.pill`, `.card`, `.ph`, `.crumb`, the table, `.pager`, `.input` and `.note`.
- Badge tones map to the design pills: success → `ok`, warning → `warn`, danger → `dk`, neutral → `mute`, info → `out`. A new `active` tone is the orange `go` pill.
- New primitives replace layouts that pages build by hand today: `Tabs` (links with counts), `Segmented`, `Kpi`, `Toolbar`, `Who` (avatar, name and a second line), `Thumb`, `Avatar`, `Note` and `ProgressBar`. `client.tsx` gains a `Drawer` built on the native `<dialog>`, like `ConfirmDialog`.
- Icons are inline SVG paths from Lucide (ISC licence) in `src/components/ui/icons.tsx`, the same set the mockups use. No icon package is added.

### 3. Shell

- **Sidebar (248 px):** the logo with the "ADMIN" tag, then the design's groups: Overview · Catalog & supply · Operations · Orders · Customers · Finance · Admin. Items have icons, the active bar and, where the design shows them, count badges (§6).
  - Items stay role-filtered with the existing `capabilities`. The database still re-checks every query.
  - Labels follow the designs, for example "Staff & roles", "Audit history" and "Receiving & quality". E2E tests that find links by the old labels are updated; nothing else in them changes.
- **Tabs instead of sidebar items.** Pages the design shows as tabs keep their routes. The sidebar marks the parent item as active, and the page shows the tabs:
  - Orders: Orders · Cancellation requests (`/orders`, `/orders/cancellations`).
  - Customers: Customers · Account deletions (`/customers`, `/account-deletions`).
  - Payments & refunds: Payments · Refunds · Payment exceptions · COD cash (`/payments`, `/payments/refunds`, `/payment-exceptions`, `/cod`). Wallets joins in M2-6.
  - Reports: Reports · Expenses.
  - Settings: Store & contacts · Service zones & PINs · Delivery slots · Fees & limits · Policies · Pause deliveries, under `/settings/...`. Fees & limits is today's `/settings/checkout`. Packs and Nutrition targets join in M2-5 and M2-4.
  - Milk (M2-6) and System health keep their own sidebar items.
- **Header (68 px):** the global search field with Ctrl K (§4), the business-date chip (keeps `data-testid="header-business-date"`), the notifications bell (§6) and help.
  - _Amended 2026-12-13 (decision 94):_ Help opens the tech support contact with Call (`tel:`) and WhatsApp (`wa.me`) links. The number is the server-only env value `TECH_SUPPORT_PHONE` in E.164 (placeholder `+919999999992`); without it the panel says the contact isn't set yet.
- **Staff card:** the avatar, the name (keeps `data-testid="staff-name"`), the role and a sign-out button with the accessible name "Sign out" sit at the bottom of the sidebar, as designed.
- **Narrow screens:** the designs are desktop-only. Below 1024 px the sidebar collapses behind a menu button, so tablets and phones stay usable.

### 4. Global search (Ctrl K)

- RPC `admin_search(p_query text)` (SECURITY DEFINER, pinned `search_path`) returns up to 5 results per group: farmers, products, orders and customers.
  - A group appears only if the caller's roles may view it, using the same rules as the pages (`viewFarmers`, `viewCatalog`, `viewOrders`, `viewCustomers`).
  - It matches names, codes, order numbers and the last 4 or more digits of a phone number. Queries shorter than 2 characters return nothing.
  - Viewers get masked phone numbers, as on the Farmers page. Other roles see what their pages already show.
- The overlay is a client component. It calls a server action, debounced by 250 ms, which calls the RPC. Results link to the existing detail pages.

### 5. Customers

- A new capability `viewCustomers` covers super_admin, operations_admin, finance_admin and support_agent. Customer data is personal data, so viewers and riders don't get it, and dispatch keeps its board.
- `admin_list_customers(p_search, p_page, p_page_size)` lists customers with their order count, last order and delivered value.
- `admin_get_customer(p_customer_id)` returns the profile, addresses, recent orders, support tickets and deletion status. Family members are never returned (M2 spec §3.5). The wallet section joins in M2-6.
- _Amended 2026-12-13 (as built in step 2.5):_
  - The list shows the design's columns (customer, phone, area, orders, last order, status), last order first, with a summary for the KPI cards (all customers, new this week, ordered in the last 30 days). The delivered value is on the detail page ("Spent"), counted as Reports count net sales: order totals less items not packed, less processed refunds other than shortfall refunds.
  - A customer is active, has a deletion requested (an open request) or is deleted (anonymised). Search matches the name, or 4 or more phone digits; LIKE wildcards are matched literally.
  - Support chats are returned only to the roles that work support (super_admin, support_agent); for operations and finance they are null and the card is hidden.
  - The sidebar item is "Customers" (Account deletions is its tab) and carries the deletion-request badge. The Milk bookings and Wallet balance tabs, and the milk and wallet columns, join in M2-6.

### 6. Staff notifications

- There is no new event table. `admin_attention_items()` returns the open items the caller's roles act on, newest first, read from existing tables:
  - support tickets waiting for staff (super_admin, support_agent);
  - pending cancellation requests (super_admin, operations_admin);
  - pending account deletion requests (super_admin, support_agent);
  - open payment exceptions (super_admin, finance_admin);
  - open operations exceptions (super_admin, operations_admin, finance_admin);
  - System health problems from the existing `admin_system_health` checks (super_admin, operations_admin, finance_admin).
- An item is unread when it is newer than the new `staff_profiles.notifications_seen_at` column. Opening the panel calls `admin_mark_notifications_seen()`.
- The sidebar count badges use the same counts. The panel refreshes every 60 s while the browser tab is visible.
- _Amended 2026-12-13 (as built in step 2.4):_
  - **Bookmark table.** The bookmark lives in a new table `staff_notification_state` (`user_id`, `seen_at`, `seen_health`) instead of a `staff_profiles` column. `staff_profiles` is audited, and the audit trigger skips only no-op updates, so writing the column on every panel open would fill `audit_logs`. The new table holds no business data and is not audited, like `notification_outbox`. RLS is on and only the RPCs reach it (role-matrix row with no access).
  - **System health.** `admin_attention_items()` returns the failing checks of `admin_system_health()` as a `health` list (null for roles without System health). A problem is unread when its count has grown since the caller last opened the panel (`seen_health` keeps the counts). The panel shows them as one "System health" row that names the worst check, and the System health sidebar item counts the failing checks.
  - **No missed items.** The list carries `asOf` (server time). Opening the panel reads the list again and calls `admin_mark_notifications_seen(p_as_of)` with that time, so an item that arrives in between stays unread. The bookmark is never later than now and never moves backwards.
  - **Transport.** The bell polls a route handler, `GET /api/notifications`, because the client sends server actions one at a time and a poll would delay staff actions. Marking seen is a server action. The layout reads the first list on the server.
  - Sidebar badges, as in the design: Exceptions (operations exceptions), Orders (cancellation requests), Customers (deletion requests; on Account deletions until step 2.5), Support (chats waiting for staff) and System health. Payment exceptions have no badge; they appear in the panel.

### 7. Overview

- The greeting uses the staff member's first name and the IST time of day. The date chips set the business date the page shows.
- **Supply chart:** `dashboard_supply_series(p_end_date, p_days)` (8 or 30 days) adds up farmer-confirmed supply per business date for products sold by weight, in kilograms, shown as tonnes from 1,000 kg. Weights can't be added across units, so products sold by piece or bunch are counted separately in the tooltip.
- **Recent updates:** `dashboard_recent_updates(p_limit)` returns a safe view of recent audit events: time, actor name, entity type, action and a label. It covers only the entity types the caller can view and never includes old or new values. This is the explicit, scoped delegation that ADR-0005 rule 6 requires; the full Audit history stays super_admin-only.
- _Amended 2026-12-13 (as built in step 2.6):_
  - The date chips are Today and the next two business dates, plus the selected date when it is another one (`?date=`). The page still opens on today. "Add supply" shows for the roles that manage supply.
  - The chart ends at the selected date; 8 or 30 days (`?days=30`). It counts active records with a quantity above zero, as the "supply records" KPI does. Mass units are converted to kg (500 g counts as 0.5 kg); each count unit (bunch, piece) is totalled on its own and shown in the bar's tooltip.
  - The feed shows changes made by staff only, so orders that customers place in the app don't flood it. Entity types by role: supply (supply roles), farmers, products, purchase orders, goods receipts and operations exceptions (inventory roles), orders, payment exceptions and refunds (payment roles), support chats and account deletion requests (support roles), and staff, settings and policies (super_admin). The label is the record's current name or number (no amounts or quantities; deletion requests have no label).
  - The design's "Needs attention" card holds the supply alerts the page already had (zero supply, expired and inactive records, inactive farmers with supply); "Recent updates" replaces the "Recent supply updates" list.

### 8. Settings editors

- **Delivery slots:** `admin_list_delivery_slots(p_zone_id, p_from, p_to)` lists slots with booked counts. `admin_save_delivery_slot(...)` creates or changes a slot's window, cutoff, capacity and status, with `p_reason`, `p_request_id` and the row `version` (optimistic concurrency).
  - Rules: the window ends after it starts; the cutoff is before the window starts; capacity can't go below the orders already booked; slots with orders are closed, never deleted.
  - Roles: super_admin and operations_admin. This replaces seed-only slots (ADR-0013).
  - _Amended 2026-12-13 (as built in step 2.7):_ two more rules protect booked orders, which keep a copy of their slot's date and window: a slot that has orders keeps its date and window (staff close it and add a new one), and slots in the past can't be added or changed. A new slot's cutoff must still be ahead. No slot is ever deleted. Two slots of a zone can't start at the same time on the same day. The list (`admin_list_delivery_slots`, up to 31 days) is also open to dispatch, as zones and slots already are; it returns the zones for the picker. The page shows one zone and one delivery date (default tomorrow) with date chips for the next 7 days, and the slot drawer has the date, window, cutoff (IST date and time), capacity, open or closed, and the reason. Capability `manageDeliverySettings` (super_admin, operations_admin) also covers the zone and pause editors.
- **Store & contacts:** `store.display_name` and `support.contacts` become editable through the existing settings RPC; a migration extends its allowlist. super_admin only. The deploy step that sets them by SQL is then no longer needed.
  - _Amended 2026-12-13 (as built in step 2.7):_ the allowlist is a second validator, `private.valid_store_setting()`, so the checkout validator that checkout reads at every quote stays as it was. The name is 2–60 characters with no outer spaces; the contacts are exactly a phone in E.164, an email and hours (3–120 characters). The admin form also accepts a 10-digit mobile and turns it into E.164 (shared `supportContactsSchema`). A setting created by the RPC is customer-visible. The dev seed's "DEV — not real contact" values don't pass, so they have to be replaced, not saved as they are.
  - All settings pages share one layout: the "Settings" header and the sections the caller's roles may open, in the design's order.
- **Service zones & PINs:** lists zones with their PIN codes. super_admin and operations_admin can rename a zone and add or remove a PIN, each with a reason.
  - _Amended 2026-12-13 (as built in step 2.7):_ `admin_list_zones()` (zones, dispatch included; active PINs, pause state, open slots ahead), `admin_rename_zone(...)` (2–120 characters, row version), `admin_add_zone_pin(...)` and `admin_remove_zone_pin(...)`. A PIN belongs to one zone: adding a PIN that another zone has is refused with that zone's name; removing keeps the row inactive for history, and adding it again (to any zone) reactivates it. Zones are not created or deleted in the admin; the deployment runbook creates them with SQL.
- **Pause deliveries:** uses the existing zone suspension (`service_zones.status = 'suspended'` with `suspension_message`), which serviceability already reports to the app. Staff pause and resume all zones or one zone, with a reason. super_admin and operations_admin. Step 4 confirms that quotes and checkout reject suspended zones and adds tests.
  - _Amended 2026-12-13 (as built in step 2.7):_ `admin_set_deliveries_paused(p_zone_id, p_paused, p_message, p_reason)`; a null zone means every zone that isn't inactive. Pausing needs the customer message (3–300 characters); resuming clears it. Confirmed by pgTAP (`021_zones_and_pausing`): a paused zone's PINs report `suspended` with the message, its slots are closed, a new quote can't be placed (`address_not_serviceable` and `slot_closed`), and an order from a quote made before the pause returns `quote_changed` without creating an order. Orders already placed are not changed.
- Every editor writes through a SECURITY DEFINER RPC that checks roles and records `request_id` and `reason`. The audit trigger covers the changed tables.

### 9. Payments & refunds

- Finance and super admin get read-only lists: `admin_list_payments(...)` and `admin_list_refunds(...)`, with status filters and links to the orders. Actions stay where they are today: payment exceptions, and refunds from the order.
- _Amended 2026-12-13 (as built in step 2.8):_ both lists are newest first with paging (up to 100 a page) and counts per status. Payments return a 7-day captured summary (amount and count); refunds return the open total, where "open" means requested, pending or in manual review, and name the staff member who asked (a customer cancellation shows "Customer", anything else without a staff member "System"). The m1 design's KPI cards are split across the two tabs (captured and waiting on Payments; in progress and failed on Refunds). Payments & refunds now opens on Payments; the Refunds tab shows the open count.

### 10. Tests and order of work

- Each RPC gets pgTAP tests (roles, masking, validation), plus a role-matrix row where a table changes. New pages get E2E tests. The existing E2E suite keeps passing; only selectors for renamed links change.
- Order of work, with a commit after each step:
  1. tokens, font, primitives, icons and the shell;
  2. the existing pages restyled to the m1 designs;
  3. search, notifications, Customers and the Overview;
  4. the settings editors and the payments hub;
  5. the public pages and the rider route.

### 11. Public pages and the rider route

_Added 2026-12-13 (as built in step 2.9)._ The designs are the m1 sign-in and rider screens and the m2 flow M2-H. Routes, roles, server rules and the payment page's Razorpay-only CSP stay as they were.

- **Sign in:** the market photo panel and the form ("Work email", "Password" with a show and hide button, "Forgot password? Ask an admin", the note about blocked attempts). The photo is a Wikimedia Commons image under CC BY-SA 4.0, credited under the photo and in `src/app/(auth)/login/CREDITS.md`. Below 1024 px only the form shows.
  - The design's "Keep me signed in" box is left out. Sessions already last until sign-out, and a shorter session when it is unticked would be new session behaviour; decision 95 (2026-12-14) confirms it isn't wanted.
- **Change password:** the design's card with a live checklist of the password rules. The checks come from `staffPasswordChecks` in the shared package, which the password schema also uses.
  - The design's "Current password" field is left out. The page opens after an admin reset, right after the staff member signed in with the temporary password, and checking it again would be a new server rule; decision 95 (2026-12-14) confirms it isn't wanted.
- **No access:** the staff member's roles, "Go to Overview" ("Go to my deliveries" for riders) and "Sign out".
- **Legal pages and Contact:** a top bar with the page links (the "Milk & wallet" terms join in M2-6) and a footer with the grievance line, pending like the Contact page. The page card shows "POLICY", the title and "Version N · effective <IST date>". The delete-account link stays on Contact.
- **Delete account:** the design's card. The flow keeps its three steps: phone, code, then the request with an optional reason. The code shows six boxes over one input (`CodeInput`, so paste and SMS autofill work). "resend in 0:59" becomes "Resend code" after 60 s, Supabase Auth's default wait between two codes; changing the number goes back to "Send code". The note lists today's blockers only; family, milk and wallet join in M2-3 and M2-6. The design footer's "Required by Google Play" line is an annotation, so the page uses the legal footer.
- **Hosted payment page:** the m2 mobile card with the order number, the amount, "N items · <date>, <window>" and the money lines (Items total, Discount, Delivery fee, and Tax when it is exclusive). They come from a new version of `service_open_checkout_session` (migration `20261213170000_payment_page_summary.sql`), which also returns `holdSeconds`, the seconds left on the stock and slot hold by the database clock. The token rules, the amount charged and the CSP don't change. The pack lines in the design join in M2-5.
  - "Your items are held for 14:32 more minutes" counts down on the device from the server's figure, so a wrong phone clock doesn't matter. When the hold ends, the page says so and offers only "Back to the app", because the order is released and a payment would only be refunded.
  - The button reads "Pay ₹… with Razorpay". The policy links open in a new tab, so the single-use page stays open.
- **Rider route:** the m1 designs 14 and 15. The list has the orange header ("Today · 6–8 AM", or the date), the delivered count, the COD total and a white progress bar. Each stop card shows the number (or a check), the short name, the order number, the address, the cash pill and a call button. The call button is a separate link, because the card itself is a link. The current stop (out for delivery, else the next one to start) has the m2 orange outline.
  - The stop page has the customer card with the call button, the delivery code in boxes (`CodeInput`), the cash card, "Mark delivered" and "Couldn't deliver". The boxes start at 4, as decision 38 sets the code length, and grow to 6, the most the server accepts, because the length is a setting the rider route can't read. Milk and pack chips join in M2-5 and M2-6.
- **Progress bars** draw the fill as an SVG width. The production CSP (`style-src` with a nonce) blocks `style` attributes, so the old styled fill always showed full.

## Consequences

- Pages take the design mostly through the primitives. Page layouts (KPI rows, tabs, toolbars, the dispatch board) are adjusted page by page.
- New RPCs and one new table for the notifications bookmark (§6 amendment). No existing table changes shape except the settings allowlist.
- The Overview supply total leaves out products not sold by weight.
- Steps 3 and 4 need Docker for the local Supabase stack.

## References

M2 spec §2 and §7; decisions 62–63 and 77–94; `docs/specs/SAMKRUSHI_WEB_ADMIN_SPEC.md`; ADR-0005 (roles, audit visibility), ADR-0011 (security model), ADR-0013 (zones and slots), ADR-0014 (payments and refunds), ADR-0016 (support, deletion, COD), ADR-0017 (system health).
