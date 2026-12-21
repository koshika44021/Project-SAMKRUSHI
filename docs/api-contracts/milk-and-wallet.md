# Milk and wallet (release m2, M2-6)

Design: [ADR-0022](../adr/0022-milk-and-wallet.md). Zod contracts: `packages/shared/src/milk.ts` and `wallet.ts`. Bookings, payment, changes and delivery are added by steps 6.3 to 6.5.

## `GET /functions/v1/get-milk-catalog` (public)

Guests may plan milk and sign in at Continue, so no session is needed. The function reads with the service role.

`data` (`milkCatalogDataSchema`):

| Field           | Meaning                                                                                        |
| --------------- | ---------------------------------------------------------------------------------------------- |
| `businessDate`  | Today in Asia/Kolkata, by server time                                                          |
| `firstDate`     | The first bookable date: tomorrow (its cutoff, 00:00 IST at its start, hasn't passed)          |
| `lastDate`      | Today's date next month, or the last day of a shorter month (decisions 73, 83)                 |
| `firstCutoffAt` | When `firstDate` closes, ISO-8601 (decision 74)                                                |
| `products[]`    | Listed milk products: id, code, slug, name, local name, description, images, approved values   |
| `…sizes[]`      | Listed bottle sizes, smallest first: `skuId`, `label` ("1 L"), `volumeMl`, `pricePaise`, …     |
| `…sizes[].days` | Every date of the window with `maxBottles`, the most one booking can take there (0: none left) |

A size also carries `minBottles`, `stepBottles`, `maxBottles` (per customer and date, or null when only the daily limit applies) and `netGrams` (the weight of the milk, which scales the values per 100 g; null until staff enter it). Values are per 100 g; highlights for milk use the conditions per 100 ml (`liquidHighlights`, DEV until decision 96 is approved). Errors: `VALIDATION_ERROR` for a method other than GET, `INTERNAL_ERROR` when the catalog can't be read.

## Booking milk (customer Edge Functions, step 6.3)

All four need the customer's JWT (`Authorization: Bearer …`) and use the `rate_limit.checkout` buckets named below. Errors follow the API envelope; the database's safe messages are mapped in `supabase/functions/_shared/customer.ts`.

| Function                   | Bucket          | Request                                                                                                                            | `data`                                                                                                                                                                                                                                           |
| -------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST get-milk-quote`      | `quote`         | `milkBookingRequestSchema`: `productId`, `addressId`, `useWallet`, `days[]` (`date`, `skuId`, `bottles`; 1 to 62 dates, each once) | `milkQuoteSchema`: the days with prices, cutoffs and `issues`, `subtotalPaise`, `deliveryFeePaise` (always 0, decision 105), `walletBalancePaise`, `walletPaise`, `onlinePaise`, the window, booking `issues`, `canBook`, `quoteId`, `expiresAt` |
| `POST create-milk-booking` | `createOrder`   | the request + `quoteId`, `idempotencyKey` (16–64 of `A–Z a–z 0–9 _ -`), `returnUrl` (allow-listed)                                 | `createMilkBookingDataSchema`: `outcome` (`created` or `existing`), `booking` (`milkBookingSummarySchema`), `paymentAction` (`hosted_checkout` with the page URL, or `none` with `wallet_paid` when the wallet covered it)                       |
| `GET get-milk-booking`     | `orderStatus`   | `?bookingId=`                                                                                                                      | `milkBookingSummarySchema`; while the booking waits for payment the server may ask the provider first (throttled)                                                                                                                                |
| `POST resume-milk-payment` | `resumePayment` | `{ bookingId, returnUrl }`                                                                                                         | `{ bookingId, paymentAction }`; 409 with a reason when the booking is paid, closed, past its hold, under review or was paid from the wallet                                                                                                      |

- Day issues: `date_closed` (outside the window or past its cutoff, with `firstDate` and `lastDate`), `size_unavailable`, `quantity_invalid_step` (`minBottles`, `stepBottles`), `quantity_above_max` (`maxBottles` still allowed for that customer and date), `sold_out` (`bottlesLeft`). Booking issues: `product_unavailable`, `address_not_found`, `address_not_serviceable` (with the serviceability `result` and `message`). `MILK_ISSUE_MESSAGES` has the app's words.
- `create-milk-booking` answers 409 `QUOTE_CHANGED` with `{ reason: changed | expired | issues, quote }` in `error.payload` (`milkQuoteChangedPayloadSchema`) when the recomputed quote differs, has expired or has issues. The same idempotency key returns the same booking; a different request with it is a 409.
- The hosted page is the order page (`/pay/<token>`); it shows "Milk booking #SAM-MLK-…", the days, bottles and dates, the milk total, the wallet part and the free delivery, and returns to `returnUrl` with `bookingId` and `result` instead of `orderId`.
- My milk reads the RPC `customer_milk_days(p_from)` directly (`myMilkDataSchema`), as the Orders tab reads `customer_order_list`.

## Changing and cancelling a paid day (customer Edge Functions, step 6.4)

A day's paid milk of one product and size (a "line") can change or be cancelled until the day's cutoff, 00:00 IST at its start (decision 74), by server time. The three functions need the customer's JWT and use the `rate_limit.checkout` buckets named below.

| Function                     | Bucket        | Request                                                                                                                                                                                      | `data`                                                                                                                                                                                                                                                                                                           |
| ---------------------------- | ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST get-milk-change-quote` | `quote`       | `milkDayChangeRequestSchema`: `productId`, `date`, `skuId` (the size booked), `newSkuId` (the size wanted; the same size when left out), `bottles` (1–999), `useWallet` (true when left out) | `milkChangeQuoteSchema`: `from` (the line now: size, bottles, amount; null when the day has none), `to` (the milk after the change), `payablePaise`, `creditPaise`, `differencePaise` (payable − credit), `walletBalancePaise`, `walletPaise`, `onlinePaise`, `cutoffAt`, `issues`, `canChange`. Nothing is held |
| `POST change-milk-day`       | `createOrder` | the request + `expectedDifferencePaise` (the quote's `differencePaise`), `idempotencyKey`, `returnUrl` (allow-listed)                                                                        | `changeMilkDayDataSchema`: `outcome` (`applied`, `pending_payment` or `existing`), `change` (`milkDayChangeSchema`), `paymentAction` (`hosted_checkout` while the change waits for its online part, otherwise null)                                                                                              |
| `POST cancel-milk-day`       | `createOrder` | `{ productId, date, skuId }`                                                                                                                                                                 | `cancelMilkDayDataSchema`: `cancelled` with `bottles`, `creditedPaise` and the wallet's `balancePaise`, or `already_cancelled` with `balancePaise`                                                                                                                                                               |

- **Prices** (decision 109): the bottles that stay keep the price they were booked at; added bottles, or a new size, cost the size's price today; fewer bottles are credited at the price paid for them, newest first.
- **Less milk** (fewer bottles, or a cheaper size) is applied at once and the difference reaches the wallet (`milk_day_changed`). **More milk** is paid at once, from the wallet first (decision 106): a change the wallet covers is applied at once; otherwise the change waits for its online part (`pending_payment`) and the day keeps its old milk until the capture applies it. An unpaid change lapses with its hold (`cancelled`) and its wallet part comes back. While a change waits, the day can't change again (issue `change_pending`) or be cancelled (409).
- More milk is a **change booking** (`SAM-MLK-…`, `kind: change`) with its own payment and a hold that ends no later than the day's cutoff. `get-milk-booking` reads it and `resume-milk-payment` opens its payment again. The booking summary's `creditPaise` is the part the replaced milk pays for a new size; the hosted page shows it as "Already paid".
- Change issues: `date_closed` (with `cutoffAt`), `day_not_found`, `change_pending`, `unchanged`, `size_unavailable`, `quantity_invalid_step` (`minBottles`, `stepBottles`), `quantity_above_max` (`maxBottles` still allowed for that customer and date), `sold_out` (`bottlesLeft`). `MILK_CHANGE_ISSUE_MESSAGES` has the app's words.
- `change-milk-day` answers 409 `QUOTE_CHANGED` with `{ reason: changed | issues, quote }` in `error.payload` (`milkChangeQuoteChangedPayloadSchema`) when the recomputed difference isn't `expectedDifferencePaise` or the change has issues. The same idempotency key returns the same change (`existing`, with a new payment page while it waits); a different request with it is a 409.
- `cancel-milk-day` answers 409 when the day has closed or a change to it waits for its payment, and 404 when the day has no paid milk of that size. A skip is a cancellation, not 0 bottles.

## Milk › Products & limits (staff RPCs)

super_admin and operations_admin change milk, each change with a reason (at least 3 characters) and audited; the viewer reads. Finance, support and dispatch are refused (`PT403`).

| RPC                                                                                                                               | Result                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_list_milk_sizes(p_date?)`                                                                                                  | `{ date, firstDate, lastDate, products: [{ …, nutrition, sizes: [{ …, dailyLimit, booked }] }] }`; `booked` is for `date`, the first bookable date by default                                                     |
| `admin_update_milk_size(p_sku_id, p_expected_version, p_price_paise, p_daily_limit, p_listed, p_reason, p_request_id?)`           | `{ skuId, version, pricePaise, listed, dailyLimit }`. `PT409 version_conflict` for a stale version; `PT422` for a price outside ₹0.01–₹1,00,000 or a limit outside 0–1,00,000; `PT404` for a size that isn't milk |
| `admin_add_milk_size(p_product_id, p_product_name, p_volume_ml, p_price_paise, p_daily_limit, p_listed, p_reason, p_request_id?)` | Exactly one of `p_product_id` and `p_product_name`. `{ productId, skuId, label, version }`. `PT422` outside 500 ml–2 L (decision 72); `PT409` for a second size of the same volume or a product name in use       |
| `admin_set_milk_photo(p_product_id, p_storage_key, p_reason, p_request_id?)`                                                      | `{ productId, storageKey, previousKey }`; the key must be `products/<product id>/<uuid>.webp`                                                                                                                     |

A size's weight for the nutrient values is set with `admin_set_sku_net_weight`, as for piece and bunch sizes (decision 97).

## The wallet at pack checkout (step 6.3 part 3)

The pack checkout endpoints are described in [checkout.md](checkout.md). In short (decision 106):

- `get-checkout-quote` and `create-order` take `useWallet` (false unless sent; the app ticks it when the wallet has money). The quote returns `walletBalancePaise`, `walletPaise` and `onlinePaise`; the hosted page charges `onlinePaise` and shows the wallet line.
- An order the wallet covers is confirmed and paid at once: `paymentAction` `none` with `wallet_paid`, no online payment, `resume-payment` answers 409.
- An unpaid order that lapses or is cancelled gives its wallet part back (`payment_returned`). A refund goes to the card or UPI first and the rest to the wallet at once (`order_refund`); `create-refund` returns `walletPaise`, and `refundId` null when everything went to the wallet. `get-order-status` lists both as `walletCredits`; `cancel-order` returns `walletPaise`.
- Ledger entries that come from a refund or a return carry an idempotency key (the refund's key, or `returned:<order id>`), so a retry never credits twice.

## Wallet (staff RPCs, step 6.1)

| RPC                                                                                                                        | Roles          | Result                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_adjust_wallet(p_user_id, p_kind 'credit' \| 'payout', p_amount_paise, p_expected_version, p_reason, p_request_id?)` | finance, super | `{ entryId, balancePaise, version }`; `PT422` for a payout above the balance; `PT409 version_conflict`; `PT409` for a deleted account |
| `admin_list_wallets(p_search?, p_page?, p_page_size?)`                                                                     | finance, super | Wallets by highest balance with the week's KPIs                                                                                       |
| `admin_get_wallet(p_user_id)`                                                                                              | finance, super | Balance, version and the newest 200 entries with reasons and staff names                                                              |
