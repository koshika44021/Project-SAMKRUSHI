# ADR-0021: Packs, family suggestions and the pack reminder (release m2, phase M2-5)

- **Status:** Accepted. Sections 2–9 follow the M2 spec and the approved designs. The four points in section 10 are proposals for the user; until they are answered they run with the DEV defaults written there (open decisions in `docs/business-decisions.md`).
- **Date:** 2026-12-15
- **Deciders:** Founders (decisions 65–68, 71, 78, 83, 87, 89, 91, 92; the pack designs approved on 2026-12-12); engineering (design)

## Context

M2 spec §5 replaces single-item shopping with packs of 3 days, 5 days and 1 week. The approved designs are flow B in `docs/ui/m2-app/` (Home with the pack selector, category listing, My packs, "Fill my pack", payment, order with packs, My orders, the reminder) and, in `docs/ui/m2-admin/`, orders (05, 06), picking by pack (08), dispatch and rider stops (09, 10), Settings › Packs (28) and Settings › Nutrition targets (29).

- **Cart:** local only (ADR-0013). The shared `revalidateCart` flags lines; the server never trusts client prices.
- **Checkout** (ADR-0014): `private.compute_quote` prices `{ lines, addressId, slotId, paymentMethod }`, with each SKU at most once; `customer_create_order` recomputes it, books the slot, writes `orders` and `order_items` (unique per order and SKU, at most 100 lines) and reserves stock per product. The flat delivery fee and the minimum order apply once per order.
- **Fulfilment** (ADR-0015): `admin_pack_order` records the packed quantity per order item and consumes stock per product.
- **Words:** m1 already uses "pack" for a size's quantity (`pack_quantity`, `min_order_packs`, `order_step_packs`, `order_packing_lines`). To keep the two apart, the database and code call the m2 packs **day packs**. Customers and staff still read "3-day pack".
- **Family** (ADR-0019): members with an age group (child 1–12, teen 13–18, adult above 18), readable only by their owner.

## Decision

### 1. Scope

In M2-5: pack types, packs in the cart and checkout, orders with packs for customers and staff, picking and labels by pack, the coverage meter and "Fill my pack", nutrition targets, the reminder, and the nutrient line on cart, pack and order rows (ADR-0020 §6). Not in M2-5: the Packs | Milk switch and the wallet row on the payment screen (M2-6), pack pricing rules (open, decision 67) and the pack reports (M2-7).

### 2. Pack types

- Table `public.day_pack_types`: `code` (`three_day`, `five_day`, `one_week`), `name`, `days` (1–31), `is_default` (exactly one, and it must be shown), `is_visible` ("Shown in the app"), `suggestions_enabled`, `display_order`, `version` and timestamps. Audited; dashboard staff read it through RLS; no client writes.
- The migration adds the three types of decision 65: 3-day pack (3 days, default), 5-day pack (5) and 1-week pack (7).
- `admin_save_day_pack_type(...)` creates or edits a type with a reason. New capability `managePackSettings` (super_admin, operations_admin, like `manageDeliverySettings`). Types are hidden, never deleted, because orders refer to them.
- Price: the sum of the items (decision 67). There are no price columns until the pricing rules are decided.
- `get-app-config` returns the shown types (code, name, days, default) for the app.

### 3. Cart

- The local cart keeps one list per pack type and remembers the selected pack: the default type until the customer picks another in the selector under the search bar. Items added anywhere go into the selected pack. The same size may be in several packs.
- Each pack has an "order now" tick (decision 66). Unticked packs stay in the cart. A cart from before M2-5 moves into the default pack once.
- Revalidation (ADR-0013) runs per pack line, and checks stock on the total of a size across the ticked packs.
- Signed-out customers build packs as before; the packs survive sign-in (decision 65).

### 4. Quote and order

- Request: `{ packs: [{ packType, lines: [{ skuId, quantity }] }], addressId, slotId, paymentMethod }`. At least one pack and each pack type at most once; 1 to 50 lines per pack (the m1 limit per cart) and at most 100 lines in all (the `order_items` limit); a SKU at most once per pack. A request without packs is refused: single items can't be ordered (decision 65). Nothing has launched, so there is no path for older apps.
- A pack type that is missing or hidden gives the issue `pack_type_unavailable`.
- Stock and `maxOrderable` are checked on a SKU's total across the packs (section 10.2). The size's minimum and step apply to each line.
- The quote returns `packs` (type, name, days, item count, subtotal, lines) and totals for the order. The fingerprint includes each line's pack.
- One order, one payment, one slot and one delivery fee for the ticked packs (decision 78). The minimum order applies to the order.
- Table `public.order_day_packs`: `order_id`, `position` (1…n, the label number), `day_pack_type_id`, snapshots of code, name and days, `item_count`, `subtotal_paise`, `last_day` (set at delivery, section 8) and `reminder_enqueued_at`. Audit trigger and RLS: the customer reads their own rows, staff read them with the orders roles. Only `customer_create_order`, the delivery transition and the reminder job write it.
- `order_items` gains `order_day_pack_id`. The unique key (order, SKU) becomes (order, day pack, SKU). Orders placed before M2-5 have no day packs and show their lines as before.
- `private.compute_quote` and `customer_create_order` are replaced in a new migration. Reservations stay per product, so a size in two packs reserves its total.

### 5. Orders in the app

- My packs (design 09): a card per pack with its tick, item count, members, total, meter and lines; "One delivery for the ticked packs"; bill details per pack; "Proceed to pay" with the ticked count.
- Home (design 05): the pack selector with each pack's items and total, the meter card with "Fill my pack", and a bar for the selected pack. Categories, the category listing and Search (designs 06–08) take the compact m2 layout and add to the selected pack.
- Payment (design 11): one row per ticked pack. Order detail (design 12) and My orders (design 13) show the packs and their lines. Cancelling still cancels the whole order.
- Every product row (pack lines, order lines, "Fill my pack") shows energy, protein and the main highlight for its quantity (ADR-0020 §6).

### 6. Staff

- Orders list and order detail (designs 05, 06): the number of packs and a section per pack.
- Picking & packing (design 08): the pick list stays a total per product for the slot; the packing panel lists each pack with its items and "label n of N"; "Pack labels" prints one label per pack (order number, customer, area, pack name, label number, item count). `admin_pack_order` keeps working per order item, so short lines are refunded as today.
- Dispatch and rider stops (designs 09, 10): the number of packs per stop.

### 7. Suggestions

- Table `public.nutrition_targets`, one row per age group: `vegetables_g`, `fruit_g` and `milk_ml` per person per day, `version`, audit; dashboard staff read it through RLS, customers get it through `get-app-config`. The migration adds the founder's values (M2 spec §5.6; decisions 87, 89, 91): child 250 g, 100 g, 500 ml; teen 400 g, 100 g, 500 ml; adult 400 g, 100 g, 300 ml. Milk suggestions use `milk_ml` from M2-6. Settings › Nutrition targets (design 29) edits them with a reason (`managePackSettings`).
- Setting `packs.suggestions`: `meterEnabled`, `fillEnabled`, and the category group codes that count as vegetables and as fruit. The migration leaves the groups empty, which hides the meter; the dev seed sets the DEV groups `vegetables` and `fruits`. Production sets them when the launch catalog exists.
- Target for a pack: the members' daily grams × the pack's days, for vegetables and for fruit (decision 71). Members come from the Family tab, and members without an age group don't count. The meter needs sign-in and at least one member with an age group; otherwise the pack shows a prompt to add the family (M2 spec §5.6).
- Coverage: each line's quantity × its size's net grams (ADR-0020 §3), summed for the lines whose product is in a vegetable or fruit group. Lines without a weight don't count.
- "Fill my pack" (design 10) lists products that may close the gaps; the customer unticks what they don't want and adds the rest. The shared function `suggestPackFill` computes it from `get-catalog` results for the vegetable and fruit groups, which carry availability for the delivery date and net grams (section 10.1). Suggestions are a convenience: checkout revalidates everything.
- `get-app-config` returns the targets and the setting. Settings › Packs (design 28) edits the setting and the reminder.

### 8. Pack reminder

- When an order becomes `delivered`, each of its packs gets `last_day` = the delivery date (Asia/Kolkata) + days − 1, so the delivery day is day 1 (section 10.3).
- A pg_cron job (`samkrushi-pack-reminders`, every 15 minutes, a SQL function like `samkrushi-expire-checkout-sessions`) enqueues, for each delivered pack whose `last_day` is today and whose send time (setting `packs.reminder.sendAt`, 08:30, decision 83) has passed, one push notification of the new type `pack_ending`, and stamps `reminder_enqueued_at` so it is sent once. The run is logged in `scheduled_job_runs`; `dispatch-outbox` sends it.
- Text from the approved design 14: "Your 3-day pack ends today" and "Running low on fresh produce? Order your next pack for tomorrow morning." The pack name comes from the order. Tapping it opens Home. The app shows no reorder prompts (decision 68).
- Push only, to customers who allowed notifications (design 28).

### 9. Tests

- pgTAP: the new tables (RLS, grants, audit, role-matrix rows), pack types and targets RPCs, the quote with packs (pack rules, totals across packs, issues), order creation with packs, `last_day` at delivery and the reminder job (once per pack, not before the send time, not for undelivered orders).
- Shared unit tests: the cart model and its migration, revalidation across packs, targets and coverage, `suggestPackFill`.
- Integration: quote and create-order with two packs; app config with pack types and targets.
- Admin E2E: Settings › Packs and Nutrition targets, an order with two packs in order detail and packing.
- Mobile unit tests and Maestro flows: Home pack selector, adding to two packs, My packs with ticks, "Fill my pack", checkout of two packs and the order detail.

### 10. Proposals for the user (DEV defaults until answered)

1. **Which items "Fill my pack" suggests.** The spec and designs leave it open. Proposal: products in the vegetable and fruit groups, available for the delivery date and not in the pack yet, in the catalog's display order. Each gets its smallest size at the quantity that brings its group closest to the target. They are ticked until the gap is closed, followed by up to two more, unticked. The sheet shows a DEV tag until the founders approve.
2. **A size in two packs.** Stock is always checked on the total. Proposal: the size's maximum per order (`max_order_packs`) also applies to the total across the packs, as in m1, rather than per pack.
3. **The pack's last day.** Proposal: the delivery day counts as day 1, so a 3-day pack delivered on Monday ends on Wednesday and the reminder goes out on Wednesday at 8:30.
4. **Adding pack types.** Design 28 has "Add pack type", while decision 65 names three packs. Proposal: staff can add a type (1–31 days, with a reason), and a new type stays hidden until someone shows it.

## Consequences

- New tables `day_pack_types`, `order_day_packs` and `nutrition_targets`, one new column, two settings, a notification type and a job; the quote and order RPCs, the cart, checkout, orders, packing and dispatch screens change.
- An order is still one delivery with one code, one slot and one payment, so payments, refunds, cancellation and dispatch keep their rules.
- The pack reminder depends on push permission; customers without it get no reminder.

## References

M2 spec §5; decisions 65–68, 71, 78, 83, 87, 89, 91, 92; ADR-0013 (cart), ADR-0014 (checkout), ADR-0015 (fulfilment), ADR-0017 (notification outbox), ADR-0019 (family), ADR-0020 §3 and §6 (net grams, nutrient lines); designs `docs/ui/m2-app/` flow B and `docs/ui/m2-admin/` 05, 06, 08–10, 28, 29.
