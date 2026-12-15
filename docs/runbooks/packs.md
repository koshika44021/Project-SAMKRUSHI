# Runbook: packs (release m2, M2-5)

ADR-0021; decisions 65–68, 71, 78, 83, 87, 89, 91, 92, 100–103. Customers order produce in 3-day, 5-day and 1-week packs. The packs they tick at checkout go into one order with one payment, one delivery slot and one delivery fee (decision 78). A pack costs the sum of its items (decision 67); pack-level pricing rules are still open.

## Settings › Packs (super_admin, operations_admin)

Every change opens a drawer and needs a reason. The database checks the values, keeps the row's version (a change made elsewhere is refused) and writes the audit history with the reason and the request id.

- **Pack types:** the three types of decision 65; staff can't add or remove types (decision 103), and their days and names are fixed.
  - **Default:** the type Home selects for a new cart. Exactly one type is the default, and the default is always shown.
  - **Shown in the app:** a hidden type disappears from the Home selector. Orders already placed keep it; a cart that still holds it shows "This pack is not available right now. Move its items to another pack." and can't order it.
  - **Suggestions:** the coverage meter and "Fill my pack" for that type.
- **Pack reminder:** the send time (India time, on the pack's last day) and the push title and text. `{pack}` in the text becomes the pack's name. The last day is the delivery date + the pack's days − 1 (decision 102); the job `samkrushi-pack-reminders` runs every 15 minutes and sends one push per delivered pack. The notification policy keeps the reminder push only (no SMS).
- **"Fill my pack" suggestions:** the coverage meter and "Fill my pack" switches, and the categories that count as vegetables and as fruit. A group counts all its categories; a category can be in one list only. The meter and "Fill my pack" stay hidden in the app until both lists name a category.

## Settings › Nutrition targets (super_admin, operations_admin)

The daily amounts per person by age group (decisions 87, 89, 91, 92): Child 1–12 years, Teen 13–18, Adult above 18. Packs suggest vegetables and fruit from them; milk bookings (M2-6) suggest milk. A row shows **Approved** only while it equals the founders' amounts (child 250 g / 100 g / 500 ml, teen 400 / 100 / 500, adult 400 / 100 / 300). Any other value shows **Needs founder approval**; change the amounts only with the founders' written agreement and put it in the reason.

## How the app suggests

- **Family target:** each family member with an age group × the group's daily grams × the pack's days. Members without an age group don't count, and without any the strip asks the customer to add the family.
- **Coverage:** quantity × the size's net weight, for the items of the vegetable and fruit groups. Sizes without a weight (piece or bunch sizes not weighed yet in Products & availability › Nutrition) don't count.
- **"Fill my pack"** (decision 100): products of the two groups available for the delivery date and not yet in the pack, in catalog order, each at its smallest size, in the quantity that brings its group closest to the target; ticked only when it brings the group closer, then up to two unticked extras. The customer unticks anything they don't want. A size's maximum per order counts what the other packs hold (decision 101).

## Picking, packing and delivery

1. **Picking & packing** (operations): pick the date and the slot. The pick list totals each product across the slot's packs, with its batches and how much is packed. **Pick list** prints it.
2. Open an order from **Orders to pack**, then **Start picking**. The packing panel has one section per pack with its label number ("label 1 of 2"). Untick a line that isn't there in full and enter what was packed: the panel shows the shortfall, which is removed from the order and, for a paid order, refunded automatically (no substitution, decision 40).
3. **Pack order** confirms all the order's packs at once and takes the stock out of inventory. **Pack labels** prints one label per pack (order number, "n of N", pack, items, delivery date and slot, customer and area) for the slot, or for one order from its order page. Stick each label on its pack.
4. **Dispatch** shows each order's packs as chips; the rider route shows the stop's packs. All packs of an order go with one delivery code.

The viewer reads the picking queue and the pick list without customer names, and can't print labels. Orders from before packs count as one pack and one label.

## Before production

- [ ] Founders confirm the three pack types, the default and the reminder time and text (decisions 65, 68, 83, 102).
- [ ] The vegetable and fruit lists name the launch catalog's categories ([launch checklist](../release/launch-checklist.md)).
- [ ] The nutrition targets show **Approved** (the founders' amounts, decisions 87–92).
- [ ] Every piece and bunch size of a vegetable or fruit product has its weight, so the meter counts it ([nutrition runbook](nutrition.md)).

## Local development

- `pnpm dev:storefront` sets the DEV groups `vegetables` and `fruits` in `packs.suggestions`, so the meter and "Fill my pack" work after `pnpm db:reset`.
- `pnpm dev:fulfil [+91 phone] [--out]` packs the customer's latest confirmed order in full (receiving stock for it first), assigns the DEV rider and, with `--out`, sends the rider out.
