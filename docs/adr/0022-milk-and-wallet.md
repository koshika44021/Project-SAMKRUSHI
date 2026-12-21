# ADR-0022: Milk bookings and the SAMKRUSHI wallet (release m2, phase M2-6)

- **Status:** Accepted. Sections 2–11 follow the M2 spec and the approved designs. The user accepted the five proposals of section 12 on 2026-12-18 (decisions 104–108).
- **Date:** 2026-12-18
- **Deciders:** Founders (decisions 72–77, 79–82, 89, 93, 104–108; the milk and wallet designs approved on 2026-12-12); engineering (design)

## Context

M2 spec §6 adds milk, booked by the day up to a month ahead and paid upfront, and a wallet that collects cancelled days and pays for packs and milk. The approved designs are flow D in `docs/ui/m2-app/` (Home · Milk 19, Book milk 20, change one day 21, milk payment 22, My milk 23, cancel a day 24, wallet 25, milk delivery with code 26) with the account screens (27, 28), and in `docs/ui/m2-admin/` the Milk page (11, 12), dispatch and rider stops with milk (09, 10), the milk KPI of picking (08), Customers (03, 04), Payments & refunds › Wallets (22, 23), Settings › Fees & limits (27) and System health (26).

What m1 and M2-5 give us:

- **Catalog** (ADR-0006): products with a base unit and sizes (`product_skus`: pack quantity, price, minimum, step, maximum). The units are kg, g, piece, bunch and pack. Produce availability comes from farmers' confirmed supply per date (ADR-0007).
- **Checkout** (ADR-0014, ADR-0021): a quote, then `customer_create_order` with packs; stock and slot held for 15 minutes (decision 33); the hosted Razorpay page `/pay/[token]`; capture only through the verified webhook or a provider lookup; the expiry job, reconciliation, payment exceptions and refunds. `payments`, `checkout_sessions` and `refunds` require an order; `payment_events` and `payment_exceptions` may name one. The delivery fee is a flat ₹50 per order (decision 31); COD is off (decision 32).
- **Fulfilment** (ADR-0015): one active rider assignment per order. The 4-digit code belongs to the order and its assignment, is created when the customer first opens it and is checked when the rider confirms; reassignment revokes it.
- **Delivery slots:** rows per zone and date with a window, cutoff and capacity, created by staff (the DEV seed creates the next 14 days).
- **Account deletion** (decision 46): blocked while an order is active or a refund is pending.
- **Family and targets** (ADR-0019, ADR-0021 §7): members by age group; `nutrition_targets.milk_ml` (child and teen 500 ml, adult 300 ml; decision 89).
- **Nutrition** (ADR-0020): values per 100 g, shown for a size from its net grams; piece and bunch sizes use a weight that staff enter (decision 97). The FSSAI Schedule I conditions for liquids were left for milk (§5).
- **Settings** (decision 36): checkout rules are `app_settings` rows that super_admin edits with a reason.

## Decision

### 1. Scope

Milk products and daily limits; bookings by the day, paid upfront; changes and cancellations until each day's cutoff, with credits to the wallet; the wallet ledger, used for packs and milk, with staff credits and payouts; milk on the dispatch board and the rider route with the shared delivery code; the app screens of flow D, the wallet on the pack payment, and the account screens. Reports for milk and the wallet are M2-7 (open decision).

### 2. Milk catalog

- Milk products are catalog products with `kind = 'milk'` (new enum `product_kind`, `produce` by default), in their own category. Their sizes are SKUs with the new units `ml` (the base unit; `l` for totals) and `bottle` (the sale unit): for example 500 ml, 1 L and 2 L. Produce screens, search and the pack quote never include them, and a booking takes only milk sizes.
- Each bottle size has a **daily limit**: bottles per date for all zones together (design 11: "500 ml 150 · 1 L 300 · 2 L 150"), in the new audited table `milk_size_limits`. A count of booked bottles per size and date (`milk_daily_counts`) is locked and updated in the same transaction as every booking, change and cancellation, so no date goes over its limit. Lowering a limit below what is booked keeps the booked days and refuses new ones.
- **Milk › Products & limits** (design 12), for super_admin and operations: price, photo, daily limit and "Listed in the app" per size, and "Add milk product", each change with a reason. Hiding a size stops new bookings; booked days still go out. A size's volume can't change once it exists (add a size instead). Paid days keep the price they were booked at.
- Milk types, sizes, prices and the dairy are open (M2 spec §6.1). The dev seed adds "Fresh cow milk (DEV)" in 500 ml, 1 L and 2 L with placeholder prices and limits.
- Milk has no batches and no stock movements: the dairy delivers each morning against the list frozen at midnight (section 5).
- **Nutrition:** a bottle's values come from its net weight, which staff enter like piece and bunch weights (decision 97). IFCT has whole cow and buffalo milk; other milk uses the dairy's label (M2 spec §6.9). Highlights use the Schedule I conditions for liquids (per 100 ml) and stay labelled DEV until the founders approve the rule (decision 96).
- **Built in step 6.2** (2026-12-18; migrations `20261218100000_volume_unit_dimension.sql` and `20261218100100_milk_catalog.sql`):
  - The unit dimension `volume` (ml with factor 0.001, litres with 1) and the sale unit `bottle`. `categories.kind` and `products.kind` never change; a product's kind matches its category's; milk is measured in whole ml and only milk by volume; milk sizes are sold by the bottle, only milk is, and a bottle keeps its volume. The migration adds the category `milk` that every milk product sits in; the app's Categories list asks for produce categories only.
  - Milk stays out of produce at the database: triggers refuse milk in supply records, purchase order lines, batches and order lines, and `private.product_availability_core` holds produce only, so `get-catalog`, the pack quote (a milk size is `unavailable`) and Products & availability never see it. `get-catalog` also asks for produce.
  - `private.milk_count_change(size, date, bottles)` takes or gives back bottles under a row lock and raises `milk_limit_reached` (PT409, with the bottles left) above the limit; a size without a limit takes none. `private.milk_booking_window(today)` gives tomorrow to today's date next month (Postgres clamps a shorter month to its last day); `private.milk_cutoff_at(date)` is 00:00 IST at the date's start.
  - Staff RPCs, super_admin and operations with a reason: `admin_update_milk_size` (price, daily limit, listing; the size's version guards the edit and always moves), `admin_add_milk_size` (a size of a milk product, or a new milk product with its first size: code `MILK-<NAME>`, slug from the code; bottles 500 ml to 2 L as decision 72 says, one size per volume) and `admin_set_milk_photo` (the server re-encodes the photo and stores it at `products/<product id>/<uuid>.webp`; the old key is deleted only when it is one of these). `admin_list_milk_sizes(date)` for super_admin, operations and the viewer. "Listed in the app" is the size's `is_active`. The add drawer had no mockup: it repeats the edit drawer's fields with a product choice and the bottle size in ml.
  - The app reads `get-milk-catalog` (public): listed sizes of listed milk products with prices, photos, approved values and the weight, the window, the first date's cutoff, and per size and date the most bottles one booking can take (`service_milk_availability`). The quote of step 6.3 checks again.
  - Liquid highlights (DEV, decision 96): Schedule I's per-100-ml conditions, with "high" twice the "source" condition: protein 10 % of the RDA (5.4 g), vitamins and minerals 15 % (for example calcium 150 mg), with the reference values of ADR-0020 §5; fibre has no per-100-ml condition. The values per 100 ml are the values per 100 g times the grams per ml of the first bottle with a weight. Whole cow milk (IFCT L002: protein 3.26 g, calcium 118 mg per 100 g) gets no "high in" highlight; the founders' advisers should confirm these conditions with the rest of decision 96.

### 3. Bookings

- `milk_bookings`: number `SAM-MLK-` + 6 digits (like decision 37), customer, product, address with its snapshot, zone, totals (the days, the wallet part, the online part), status `pending_payment`, `confirmed` or `cancelled`, hold expiry, request fingerprint and idempotency key. `milk_booking_days`: one row per booking and date with the size, bottles, price per bottle, amount and status (`booked`, `cancelled`, `out_for_delivery`, `delivered`, `failed`, `credited`). Customers read their own rows; dashboard staff read them; every change goes through an RPC.
- **Window** (decisions 73, 83): from the first date whose cutoff hasn't passed (tomorrow) up to the same date next month, or the last day of a shorter month.
- **Cutoff** (decision 74): a date can be booked, changed or cancelled until 00:00 IST at its start, decided by server time.
- Each date has one size and one or more bottles, following the size's minimum, step and maximum. The maximum counts every row the customer has for that size and date.
- Quote, then create, as for packs: Edge Functions `get-milk-quote` and `create-milk-booking` over `customer_milk_quote` and `customer_create_milk_booking`, with rate limits and shared Zod contracts. A booking needs sign-in and an address in a served zone; a paused zone takes no new bookings.
- "Book more days" (design 23) is a new booking for days the window now allows. My milk shows the customer's days from all bookings, by date.
- **Built in step 6.3 part 1** (2026-12-18; migration `20261218120000_milk_bookings.sql`; pgTAP `030_milk_bookings`):
  - `milk_bookings` and `milk_booking_days` as above; a booking also keeps its first and last date, the days and bottles, and the quote it came from. The customer reads their own and the order roles (`private.can_read_orders`) read all; the viewer doesn't, because bookings hold the address. No client writes; audited (the address snapshot redacted).
  - `customer_milk_quote(request)` stores the quote in `checkout_quotes`, with a fingerprint and TTL as for orders. Request: `productId`, `addressId`, `useWallet` and `days` (`date`, `skuId`, `bottles`). Day issues: `date_closed`, `size_unavailable`, `quantity_invalid_step`, `quantity_above_max` (with `maxBottles`), `sold_out` (with `bottlesLeft`); booking issues: `product_unavailable`, `address_not_found`, `address_not_serviceable` (a paused zone is not serviceable). With `useWallet` the wallet pays the smaller of its balance and the total; the rest is online.
  - `customer_create_milk_booking(request, quoteId, idempotencyKey)` locks the wallet and each size and date in sorted order, recomputes, and returns `quote_changed` with the new quote when anything differs. It takes the bottles through `private.milk_count_change`, posts the wallet part (`milk_payment`, naming the booking) and creates the payment for the online part. A booking the wallet covers is confirmed at once; the same key returns the same booking. Reads: `customer_get_milk_booking`, `customer_milk_days(from)` (My milk).
  - The payment tables take an order or a booking (`milk_booking_id`, exactly one). Bookings have their own payable check, provider order attach, checkout session and provider check claim; the hosted page's token exchange returns `kind` (`order` or `milk`) and, for milk, the dates, days, bottles and wallet part. A capture confirms a pending booking. A capture after the hold lapsed raises `capture_after_release` on the booking, which finance refunds to the card or UPI; a booking can't be re-reserved. Expiry and a payment that couldn't start release the booking: the bottles go back, the days and the booking are cancelled, the wallet part returns as `payment_returned` and the payment is voided. Reconciliation lists bookings' pending payments; refunds and their processing know bookings.
  - `private.deletion_blockers` adds `milk_booked`: a booked day today or later.
- **Built in step 6.3 part 2** (2026-12-21; migration `20261221090000_milk_payment_lists.sql`; integration `milk-booking.test.ts`; contracts in `docs/api-contracts/milk-and-wallet.md`):
  - Edge Functions `get-milk-quote`, `create-milk-booking`, `get-milk-booking` (with the throttled provider check) and `resume-milk-payment`, on the checkout rate-limit buckets. The Razorpay order for a booking carries `samkrushi_milk_booking_id` in its notes and the booking number as its receipt. A booking the wallet covers returns the payment action `none` with the new reason `wallet_paid`. When the provider order can't be created, or the provider isn't configured, a new booking is released at once.
  - `expire-reservations` also expires lapsed bookings, asking the provider first as for orders; its run counts add `milkCandidates`, `milkExpired`, `milkConfirmed` and `milkDeferred`. `reconcile-payments` needed no change: its candidates include bookings' payments and the provider order id leads the event to the booking.
  - The hosted payment page shows a booking's summary in the order page's card (no separate mockup: same layout, the milk lines of app design 22) and returns `bookingId` to the app on the same return link.
  - Payments & refunds: the Payments, Refunds and Payment exceptions lists show "SAM-MLK-…" for a booking (no booking page until step 6.6); a booking's exception offers Refund and Resolve, not Re-reserve. The public delete-account page shows the design 33 note.
  - Not changed: `refund_processed` pushes stay order-only (a booking refund only follows a payment problem, and the push opens an order); the staff notification and Overview feed rows of a booking's payment exception show no number until step 6.6.

### 4. Payment

- All days are paid upfront (decision 75) through the hosted Razorpay page used for orders. The wallet pays first (section 6, decision 106). Milk has no delivery fee (decision 105) and no COD.
- The payment tables learn bookings: `payments`, `checkout_sessions` and `refunds` take either an order or a booking (new `milk_booking_id`, with a check that exactly one is set); `payment_events` and `payment_exceptions` may name a booking. The webhook, provider lookups, reconciliation, the expiry job, late captures, amount mismatches and payment exceptions handle a booking like an order: a capture confirms it; a lapsed hold cancels it, frees its bottles and gives back its wallet part. The hold is the order hold (decision 33) and ends no later than the first day's cutoff.
- A booking is refunded only for payment problems (a late or wrong capture). Customer cancellations go to the wallet (decision 75).

### 5. Changes and cancellations

- **Cancel a day** (design 24) before its cutoff: the day becomes `cancelled` and its amount is credited to the wallet at once (decision 75). Other days stay booked.
- **Change a day** (design 21 after payment; decision 107) before its cutoff: a new size or number of bottles, or a skip. Less milk credits the difference to the wallet at once. More milk is paid at once, from the wallet first and the rest online: the extra is a small booking of its own (number, payment, hold) whose capture applies the change; until then the day keeps its old milk. A skip is a cancellation.
- "Book more days" books days not booked yet in the same way.
- After the cutoff a day can't change. At midnight the job `close-milk-bookings` (design 26) records the next day's bottles per size and zone, which become the Milk page's packing list and the order to the dairy.

### 6. Wallet

- `wallet_entries` is an append-only ledger per customer: the amount in paise (credits positive, debits negative), the kind, the order, booking or day it belongs to, a reason, the actor and the request id. Kinds: a cancelled milk day, a changed milk day, a failed milk day credited by staff, a staff credit, a payout, the wallet part of an order or a booking, payment returned (a hold lapsed or an unpaid order was cancelled) and a refund to the wallet. `wallets` keeps each customer's balance, locked and updated in the same transaction and never below ₹0. The job `wallet-check` compares the balances with the ledger and reports a difference on System health (design 26).
- The customer sees their balance and entries (design 25). Staff with Customers access see them on the customer detail (design 04). Finance and super_admin see Payments & refunds › Wallets (design 22) and only they can **add a credit** (for example a failed milk day, decision 80) or **record a payout** made outside the app (decision 81), each with an amount, a reason and an audit entry (design 23). A payout can't exceed the balance.
- The balance never expires and the customer can't withdraw it (decision 81).
- Account deletion is also blocked while the wallet holds money or milk is booked ahead (decision 82, design 28). The deletion screens and the staff list give both reasons. The ledger stays after a deletion, without the customer's name.
- **At payment** (decision 106): when the wallet has money, "Use wallet balance" is ticked, for milk and for packs. The quote takes the wallet amount the customer chose (up to the balance and the total); creating the order or booking debits it in the same transaction. Razorpay takes the rest; when the wallet covers everything, the order or booking is confirmed at once without an online payment. If the online payment isn't made before the hold ends, the debit is reversed ("payment returned").
- **Refunds** (decision 106): a refund of an order paid partly from the wallet (a short pack, a cancellation, a return) goes to the card or UPI first, up to the amount paid online, and the rest back to the wallet at once. An order paid only from the wallet is refunded to the wallet.
- **Built in step 6.3 part 3** (2026-12-21; migration `20261221120000_wallet_checkout.sql`; pgTAP `031_wallet_checkout`; integration `wallet-checkout.test.ts`):
  - **Model:** an order keeps its wallet part in `orders.wallet_paise`, fixed once placed, and its payment row is for the online part only. An order the wallet covers has no payment row: it is confirmed at once with payment status `captured`, its method stays `online` (nothing is collected online) and its stock is held without expiry. Rejected: a new payment method `wallet`, which needs an enum value in its own migration, a new method and status constraint and a label in every client for what `wallet_paise = total_paise` already says. COD never uses the wallet.
  - **Quote:** the pack request takes `useWallet`, off unless sent, so an app without the wallet row is priced as before. Only a ticked box is part of the normalized request, so requests without the wallet keep their m1 fingerprint (idempotent retries across the release keep working); with it, the wallet part joins the quote fingerprint and a balance that changed answers `quote_changed`. The quote adds `walletBalancePaise`, `useWallet`, `walletPaise` and `onlinePaise` (0 for COD).
  - **Create:** `customer_create_order` locks the products, the slot and then the wallet row (cancellations and expiry release the slot before they give the wallet part back), recomputes the quote and posts `order_payment` with the order id. `create-order` returns `none` with `wallet_paid` for an order the wallet covers; without the provider it now refuses before placing only when the box isn't ticked, and otherwise cancels a new order that still has an online part (the wallet part comes back).
  - **Unpaid orders:** expiry, the failed start of a payment and a cancellation before payment give the wallet part back as `payment_returned`, once (key `returned:<order>`).
  - **Refunds:** `private.create_refund` splits every order refund (staff, cancellation, short pack, return): the card or UPI first, up to captured minus earlier refunds, then the wallet part left, credited at once as `order_refund` with the refund's idempotency key. `wallet_entries.idempotency_key` (unique) makes a retry return the first result; `private.wallet_post` gains it (dropped and recreated again; callers keep working). A payment exception's refund stays with the provider (`private.create_provider_refund`, the m1 body). Re-reserve after a late capture is refused for an order with a wallet part: its wallet part already came back, so finance refunds the capture and the customer orders again.
  - **Payment status:** an order's status counts both parts (`private.order_refund_status`): refunded when the online captures and the wallet part that wasn't given back have all come back, otherwise partly refunded once anything has. The wallet part counts at once; the provider part when Razorpay confirms it. For an order without a wallet part this is the m1 status.
  - **Reads:** the order summary adds `walletPaise` and `onlinePaise`; the order status adds `walletCredits` (`order_refund` and `payment_returned` with amounts and times); `cancel-order` and the staff cancellations return `walletPaise`; `create-refund` returns the provider part (`refundId` and `status`, null when everything went to the wallet) and `walletPaise`. The hosted page adds the order's wallet line (as the milk summary does; app design 11's wallet row). The admin order page shows a "SAMKRUSHI wallet" row and the online amount in the Payment card, "Placed, paid from the wallet" in the timeline, wallet rows in Refunds, and the split in the Refund and Cancel dialogs; these are rows of the approved order page (design m2-admin 06), without a separate mockup.
  - **Not changed:** the sales report and the customer's delivered total subtract processed provider refunds only, so a staff refund to the wallet of a delivered order joins them with the milk and wallet reports of M2-7; `admin_pack_order` and `admin_return_order` keep their results (the wallet part shows on the order page).

### 7. Delivery

- **Window** (decision 104): all milk comes 6–8 AM on every booked day (setting `milk.delivery_window`), whatever slots exist that day. Milk uses no delivery-slot capacity, so slots don't have to exist a month ahead.
- **One delivery per customer, address and window** (decision 79): a rider assignment can carry a pack order and the same customer's milk days for the same date, address and window (a link table from assignments to milk days). Assigning either one brings the other to the same rider; reassigning moves both and revokes the code. The code belongs to the assignment, so the order screen and the milk screen show the same code; different customers always get their own. The rider enters it once, which delivers everything on that stop. A milk-only stop is an assignment without an order. A customer's two pack orders in one window stay two stops, as in m1.
- **Failed milk delivery** (decision 80): the rider marks it failed with a reason. Dispatch calls the customer, then **Redeliver** (assign again) or **Credit wallet** (the day's amount with a reason; the day becomes `credited`).
- The dispatch board (design 09) shows milk next to pack orders ("Show: Packs and milk"), with "Same customer as … · one code". The rider route (design 10) counts packs and milk deliveries, and each stop shows both. Picking & packing shows the slot's milk bottles (design 08). In the app's milk timeline, "Packed" means a rider has the milk.

### 8. App

- Home gets the **Packs | Milk** switch (decision 77). Home · Milk (design 19): the next delivery with its cutoff, the family suggestion with a meter, the milk products with sizes and nutrient values, My milk and the wallet.
- **Book milk** (design 20): the suggestion (decisions 89, 93: the members' daily milk, the meter against the booking, the closest bookings with one size below and one above), size and bottles per day, quick fill (every day, alternate days, weekdays, clear), two months of calendar, and a sheet per day for its size, bottles or a skip (design 21). Signed-out customers can plan and sign in at Continue, as with packs.
- **Payment** (design 22): the booking, "Use wallet balance", the bill and Pay online. The pack payment (design 11) gets the same wallet row.
- **My milk** (design 23) with change and cancel (design 24), the **wallet** (design 25), a **milk delivery** with its code (design 26), Account with My milk and the wallet (design 27), and the blocked deletion (design 28).

### 9. Staff

- **Milk** page (`/milk`, in the sidebar under Orders): Bookings by date (design 11: KPIs, the bottles booked for the next 14 days or a month, a date by size and zone against the daily limit, the printed packing list), Products & limits (design 12) and the date's deliveries. super_admin and operations change milk; the viewer reads counts without customer data.
- **Customers** (designs 03, 04): the milk and wallet columns, tabs and KPIs, and the wallet card on the customer detail.
- **Payments & refunds › Wallets** (designs 22, 23). The Payments list also shows bookings' payments.
- **Settings › Fees & limits** (design 27): a Milk card and a "Wallet and delivery code" card. The milk window and the cutoff are a setting that super_admin edits with a reason, like the other checkout settings (decision 36); the other rows are fixed by the decisions.
- **Settings › Policies:** a "Milk and wallet terms" policy, published once its text is approved (open decision).
- **System health:** the jobs `close-milk-bookings` and `wallet-check`.

### 10. Notifications

Push only, no SMS (decision 108), as new types in the notification policy: `milk_booking_confirmed`, `milk_out_for_delivery` (not sent when a pack order on the same stop already sends "out for delivery"), `milk_delivery_failed` and `wallet_credited` (a cancelled, changed or failed day, or a staff credit). Nothing at the midnight cutoff. Tapping one opens My milk or the wallet.

### 11. Tests

- pgTAP: the new tables (RLS, grants, audit, role-matrix rows); limits and daily counts; the window and the cutoff by server time; quote and booking; capture, expiry and late capture for bookings; wallet debits, credits and payouts, never below ₹0; cancelling and changing a day; a stop with a pack order and milk sharing one code; a failed day credited; the deletion blockers.
- Shared unit tests: the window and cutoff, the milk suggestion and closest bookings, quick fill, the booking request, the wallet on the bill.
- Integration: quote and book with and without the wallet, payment through the mock, cancel a day, the wallet at pack checkout.
- Admin E2E: Milk products and limits, bookings by date, a wallet credit and payout, dispatch and the rider with a shared stop, a failed day credited.
- Mobile unit tests and Maestro: Home · Milk, Book milk, payment with the wallet, My milk with a cancelled day, the wallet, the pack payment with the wallet, deletion blocked by the wallet.

### 12. Questions answered on 2026-12-18

The spec and designs left five points open. The user accepted the five proposals:

1. Milk delivery window: 6–8 AM for all milk, without slot capacity (decision 104, section 7).
2. Milk delivery fee: none (decision 105, section 4).
3. The wallet at payment, ticked and used first, and refunds to the card or UPI first (decision 106, section 6).
4. Changing a paid day: less milk credited to the wallet, more paid at once (decision 107, section 5).
5. Milk notifications: push only (decision 108, section 10).

## Consequences

- New tables `milk_size_limits`, `milk_daily_counts`, `milk_bookings`, `milk_booking_days`, the assignment link for milk days, `wallets` and `wallet_entries`; a product kind and new units; the payment tables reference bookings; assignments and codes can carry milk; new settings, jobs, notification types and a policy type; the pack checkout learns the wallet.
- Payments keep one pipeline: the hosted page, the webhook, reconciliation, payment exceptions and refunds work for bookings too.
- An order without milk keeps the m1 behaviour: a stop of its own with its own code.

## References

- M2 spec §6–§7; decisions 31–37, 46, 50, 72–77, 79–83, 89, 93, 96, 97, 104–108.
- Designs: `docs/ui/m2-app/` flow D and the account flow; `docs/ui/m2-admin/` flows B, C and F and Settings.
- ADR-0006, ADR-0007, ADR-0010, ADR-0014, ADR-0015, ADR-0019, ADR-0020, ADR-0021.
