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

## Milk › Products & limits (staff RPCs)

super_admin and operations_admin change milk, each change with a reason (at least 3 characters) and audited; the viewer reads. Finance, support and dispatch are refused (`PT403`).

| RPC                                                                                                                               | Result                                                                                                                                                                                                            |
| --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_list_milk_sizes(p_date?)`                                                                                                  | `{ date, firstDate, lastDate, products: [{ …, nutrition, sizes: [{ …, dailyLimit, booked }] }] }`; `booked` is for `date`, the first bookable date by default                                                     |
| `admin_update_milk_size(p_sku_id, p_expected_version, p_price_paise, p_daily_limit, p_listed, p_reason, p_request_id?)`           | `{ skuId, version, pricePaise, listed, dailyLimit }`. `PT409 version_conflict` for a stale version; `PT422` for a price outside ₹0.01–₹1,00,000 or a limit outside 0–1,00,000; `PT404` for a size that isn't milk |
| `admin_add_milk_size(p_product_id, p_product_name, p_volume_ml, p_price_paise, p_daily_limit, p_listed, p_reason, p_request_id?)` | Exactly one of `p_product_id` and `p_product_name`. `{ productId, skuId, label, version }`. `PT422` outside 500 ml–2 L (decision 72); `PT409` for a second size of the same volume or a product name in use       |
| `admin_set_milk_photo(p_product_id, p_storage_key, p_reason, p_request_id?)`                                                      | `{ productId, storageKey, previousKey }`; the key must be `products/<product id>/<uuid>.webp`                                                                                                                     |

A size's weight for the nutrient values is set with `admin_set_sku_net_weight`, as for piece and bunch sizes (decision 97).

## Wallet (staff RPCs, step 6.1)

| RPC                                                                                                                        | Roles          | Result                                                                                                                                |
| -------------------------------------------------------------------------------------------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_adjust_wallet(p_user_id, p_kind 'credit' \| 'payout', p_amount_paise, p_expected_version, p_reason, p_request_id?)` | finance, super | `{ entryId, balancePaise, version }`; `PT422` for a payout above the balance; `PT409 version_conflict`; `PT409` for a deleted account |
| `admin_list_wallets(p_search?, p_page?, p_page_size?)`                                                                     | finance, super | Wallets by highest balance with the week's KPIs                                                                                       |
| `admin_get_wallet(p_user_id)`                                                                                              | finance, super | Balance, version and the newest 200 entries with reasons and staff names                                                              |
