# SAMKRUSHI — Release m2 specification

**Version:** 0.1 (2026-12-11) · **Branch:** `release-m2-2027.1` · **Status:** requirements agreed with the founder; designs in review (phase M2-1).

This spec adds five features to the release 1 platform. Where it changes earlier behaviour, it governs (decision 60). Everything else still applies: the master spec, the ADRs and the business decisions (backend authoritative, money in paise, migrations only, RLS and audit on every table, no invented business values).

## 1. Scope and phases

| Phase | Deliverable                                                                                   |
| ----- | --------------------------------------------------------------------------------------------- |
| M2-0  | Plan, this spec, decisions 60–76, handover files                                              |
| M2-1  | Mockups for every new or restyled screen, in new Figma files, reviewed by the founder         |
| M2-2  | Admin web restyled to the designs, plus the design features that have no backend yet (§2)    |
| M2-3  | Family tab (§3)                                                                               |
| M2-4  | Nutrient values (§4)                                                                          |
| M2-5  | Packs, family-based suggestions, pack reminder (§5)                                           |
| M2-6  | Milk and wallet (§6)                                                                          |
| M2-7  | Hardening, full verification, runbooks, launch-checklist additions                            |

No screen is built before its mockup is approved (decision 62).

## 2. Admin web restyle (M2-2)

1. **Designs.** The m1 admin designs (`docs/ui/admin-mockups/`, Figma "SAMKRUSHI — Admin Web Portal") and the m2 admin mockups (`docs/ui/m2-admin/`). Same tokens and type as the app: orange `#F98029`, deep `#CF490C`, white `#FDFDFD`, ink `#000000`, tint `#FFF4EC`, tint-2 `#FFE9D9`, surface `#F7F5F3`, Poppins.
2. **Every page** is restyled, including pages that had no m1 mockup and the public pages (hosted payment page, legal pages, contact, delete-account, forbidden, change password) and the rider route.
3. **Behaviour doesn't change:** role checks, server rules, routes and test ids stay; the existing E2E suite keeps passing.
4. **Navigation** follows the design's groups: Overview · Catalog & supply · Operations · Orders · Customers · Finance · Admin. Pages the m1 designs didn't place, and the new m2 pages, get a place in the m2 mockups.
5. **Design features built for real** (decision 63):
   - **Global search** (Ctrl K) across farmers, products, orders and customers. Server-side, role-aware; viewers see masked phone numbers.
   - **Staff notifications:** an in-app list with unread counts for events staff act on (for example support tickets, cancellation requests, payment and operations exceptions, System health problems). The initial event list is settled in the M2-2 ADR.
   - **Customers:** list and detail (profile, addresses, orders, support chats, wallet). Staff never see family details (§3.5).
   - **Overview:** greeting, farmer-confirmed supply chart by business date (8 and 30 days) and a "Recent updates" feed from the audit log, filtered by role.
   - **Delivery slots** in Settings: zones, dates, windows, cutoff and capacity, edited with a reason and audited. This replaces seed-only slots.

## 3. Family (M2-3)

1. **Tab:** the bottom bar becomes Home · Categories · Orders · Family · Account.
2. **Member:** optional name and an age group. A member without a name shows as "Member N", where N is its position.
3. **Age groups:** Child 1–12 · Teen 13–18 · Adult above 18 (decisions 83, 92). Age groups start at 1 year; there is no group for babies under 1. All children share one daily amount (decisions 87, 91).
4. **Account holder:** created automatically as Member 1, with no age group until the customer picks one. Member 1 can't be removed.
5. **Limits and privacy:** up to 10 members (setting `family.max_members`). Family needs sign-in. Data is stored on the server, readable and writable only by its owner; staff can't see it. It is deleted with the account. Children's details are personal data under the DPDP Act, so family data joins the privacy review in the launch checklist.
6. **Use:** pack suggestions (§5.6) and milk suggestions (§6.10).

## 4. Nutrient values (M2-4)

1. **Source:** IFCT 2017 — Longvah T., Ananthan R., Bhaskarachary K., Venkaiah K. (2017). *Indian Food Composition Tables*. ICMR–National Institute of Nutrition, Hyderabad. The data comes from the community digitisation (`github.com/ifct2017/ifct2017`); every value used is spot-checked against the official PDF (`nin.res.in/ebooks/IFCT2017.pdf`).
2. **Permission:** the IFCT copyright page requires NIN's prior written permission to store the data electronically for a product. Dev and test load the real values (decision 69). Production stays blocked until the permission letter is recorded.
3. **Not in IFCT** (for example toned milk, curd): values from the supplier's FSSAI label, with the source shown as "Supplier label".
4. **Storage:** per product, per 100 g of edible portion, with the IFCT food code, source, data version and a status (draft → approved by staff with a reason, audited).
5. **Nutrients:** energy (kcal), protein, fat, carbohydrate, dietary fibre, calcium, iron, magnesium, potassium, vitamin C, folate, vitamin A (β-carotene) and vitamin B12. IFCT stores energy in kJ (`enerc`): kcal = kJ ÷ 4.184. Check the unit of every column (g, mg, µg).
6. **Display in the app** (decisions 70, 84–85, 88, 98):
   - **Product detail:** the key values (energy, protein, carbs, fibre) appear as small tags right under the product name. The "High in" highlights follow, each with a green double arrow up, Lucide `chevrons-up` (decision 88). There are no "Low in" highlights: they applied to nearly every vegetable (decision 98, which drops the grey down arrow of decision 88). "All nutrients" opens a compact grid of all 13 values without long scrolling.
   - **Everywhere else:** every product card and product row (home, categories, search, listings, packs, orders, suggestions) shows the key values and highlights in small type.
   - **Size:** a small dropdown replaces the size boxes; sizes go up to 5 kg.
   - Values are shown **for the selected size**: value per 100 g × net grams ÷ 100 (if 1 kg of carrot shows 200 kcal, 500 g shows 100 kcal). The app computes this from server data, instantly when the size changes. Pack and order rows show values for the quantity in the pack.
   - Sizes sold by piece or bunch need an approximate net weight per SKU, entered by staff (decision 97).
7. **Highlight rule:** which nutrients count as "high" must follow an official rule. It follows the FSSAI nutrient-claim conditions (decision 96); ADR-0020 §5 gives the thresholds for approval, and until the founders approve them highlights are labelled DEV.
8. **Citation and disclaimer** appear wherever values are shown. The disclaimer reads "A guide only, not medical advice." (decision 99).
9. **Admin:** a nutrition editor per product (search IFCT foods by name or code, preview, approve) and a list of products without approved values.

## 5. Packs (M2-5)

1. **SAMKRUSHI sells produce only in packs:** 3 days, 5 days and 1 week, and only these three; staff can't add pack types (decisions 65, 103). Single items can't be ordered on their own.
2. **A pack is one delivery** of items meant to last its number of days. Orders are one-time; nothing repeats.
3. **Choosing a pack:** a selector under the search bar on Home (3 days · 5 days · 1 week). 3 days is selected by default. Items added anywhere in the app (Home, categories, search, product detail) go into the selected pack.
4. **Several packs at once:** each pack type keeps its own list, and a customer can fill more than one. In the cart ("My packs") each pack shows its items, with quantities and removal, and a **checkbox** that chooses whether to order it now (decision 66). The checked packs go into one order with one payment, one delivery slot and one delivery fee (decision 78). Unchecked packs stay in the cart. A size may be in several packs: stock and its maximum per order count its total across the packs, and its minimum and step apply to each pack line (decision 101).
5. **Price:** the sum of the items' prices. Delivery fee and tax work as today. Pack-level pricing rules are an open decision (decision 67).
6. **Suggestions:** the family's members by age group × the pack's days × NIN reference grams per person per day for vegetables and fruit (decision 71). The amounts are set in Settings › Nutrition targets from the founder's ICMR–NIN summary: Teen and Adult 400 g vegetables and 100 g fruit, Child 250 g vegetables and 100 g fruit (decisions 87, 91). The founders get NIN's permission and all clearances before launch (decision 90). Shown as a coverage meter per pack and a "Fill my pack" action that adds suggested items and quantities, which the customer can edit. It suggests vegetables and fruit available for the delivery date and not yet in the pack, each at its smallest size, ticked until the gap is closed, then up to two more unticked (decision 100). Without family data, the pack shows a prompt to add the family.
7. **Signed-out customers** can build packs and sign in at checkout, as today. The packs survive sign-in; the m1 cart revalidation applies.
8. **Reminder:** one push notification when a delivered pack's days are over, suggesting the next pack. It is a notification only; the app shows no reorder prompts (decision 68). It goes out at 8:30 AM on the pack's last day (decision 83). The delivery day is day 1, so a 3-day pack delivered on Monday ends on Wednesday (decision 102).
9. **Staff:** orders, order detail, picking and dispatch show each order's packs and their items. Each pack is packed separately and labelled.
10. This replaces the earlier idea of one pack per checkout (founder, 2026-12-11).

## 6. Milk and wallet (M2-6)

1. **Products:** milk in bottles from 500 ml to 2 L. Products, sizes, prices, photos and the **daily limit** are managed in the dashboard the same way as produce (decision 72).
2. **Placement in the app:** a "Packs | Milk" switch at the top of Home (decision 77).
3. **Booking:** a calendar of the booking window. The customer selects dates and a bottle size and quantity per date. Shortcuts (every day, alternate days, weekdays) fill the window.
4. **Window:** from the first bookable date up to the same date next month (on the 21st, up to the 21st of next month) (decision 73). If next month is shorter, the window ends on its last day (decision 83).
5. **Cutoff:** a delivery on date D can be booked, changed or cancelled until **12:00 AM (midnight) IST at the start of D**, that is, until 11:59 PM the day before. Later dates can be changed until their own cutoff. Server time decides (decision 74). Until its cutoff a paid day can change its bottle size or number of bottles, or be skipped: less milk credits the difference to the wallet at once, more milk is paid at once, from the wallet first and the rest online (decision 107).
6. **Payment:** upfront for all booked days, through the Razorpay hosted checkout used for packs. Cancelled days are credited to the customer's **SAMKRUSHI wallet**, not refunded to the card or UPI account (decision 75). The wallet pays for packs and milk, never expires and can't be withdrawn by the customer. When a balance has to be paid out, SAMKRUSHI pays the customer outside the app and staff record the payout (decision 81). A customer can't delete their account while the wallet holds money: the app explains the pending balance and deletion waits until it is ₹0 (decision 82). When the wallet has money, "Use wallet balance" is ticked at payment for milk and for packs: the wallet pays first and Razorpay the rest, and an order or booking the wallet covers in full needs no online payment. If the online payment isn't made in time, the wallet amount goes back. A refund of an order paid partly from the wallet goes to the card or UPI first, up to the amount paid online, and the rest back to the wallet (decision 106). Milk has no delivery fee (decision 105).
7. **Delivery:** same zones, riders and delivery slots as packs, and every milk delivery has the 4-digit delivery code (decision 76). All milk comes 6–8 AM on every booked day and uses no slot capacity; a pack order delivered 6–8 AM to the same address is the same delivery (decision 104). A customer's pack order and milk delivery in the same delivery share one code; different customers always get their own (decision 79). If a milk delivery fails, staff call the customer and redeliver (decision 80).
8. **Staff:** milk products and daily limits, bookings by date (demand per bottle size and zone), milk deliveries in the dispatch flow, and each customer's wallet ledger (Finance). Staff with the finance or super admin role can add a wallet credit (for example for a failed delivery) or record a payout, each with a reason and audited (decisions 80–81). Balances and the ledger stay visible to staff after an account is deleted.
9. **Nutrient values:** IFCT has whole cow and whole buffalo milk; other milk uses the dairy's label values (§4.3).
10. **Milk suggestions** (decision 89): the family's members × the NIN milk amount per person per day (Child and Teen 500 ml, Adult 300 ml). Home › Milk and Book milk show the suggested litres a day and a meter against the booking. Book milk also offers the closest bookings with one bottle size, one below and one above the suggestion (for 1.6 L: 3 × 500 ml or 1 × 2 L) (decision 93). The customer chooses; nothing is booked automatically. Without family data, the app shows a prompt to add the family.
11. **Notifications** (decision 108): push only, no SMS: booking confirmed, the day's milk out for delivery (no second push when a pack goes with it), a failed delivery and a day credited to the wallet. Nothing at the midnight cutoff.

## 7. Cross-cutting rules

- New tables: RLS, grants, audit trigger, role-matrix test row. New endpoints: rate limits and shared Zod contracts.
- Cutoffs, booking windows and "days over" are computed in Asia/Kolkata from server time.
- Payments stay idempotent; wallet credits and debits are an append-only ledger with the balance derived from it.
- Every business rule gets a test (pgTAP, integration, unit, E2E or Maestro as fits).
- **Compact layout (decision 86):** every app screen uses the m2 density in `docs/ui/design-system.md` (smaller spacing, cards and type) so customers scroll less. This applies to m1 screens too when they are touched.

## 8. Open decisions

Listed in `docs/business-decisions.md` › "Open decisions for release m2".
