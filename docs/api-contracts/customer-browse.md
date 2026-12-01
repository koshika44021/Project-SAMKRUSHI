# Customer browse API (Phase 5)

Design: [ADR-0013](../adr/0013-customer-identity-serviceability-addresses.md). Shared contracts: `packages/shared/src/customer.ts`, `cart.ts`, `catalog.ts`.

All endpoints are Edge Functions with the shared envelope. Public reads use the service role and return customer-safe data only. Address functions verify the caller's JWT inside the function (`getUser`) and run the database functions **with that JWT**, so they act on `auth.uid()` only.

## Public reads

| Endpoint                   | Query                                                                                                             | `data`                                                                                                                                                                                                                                                                 |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET get-app-config`       | —                                                                                                                 | `{ settings, policies, serverBusinessDate, serverTime }`. Settings are only the `app_settings` rows marked customer-visible (store name, support contacts, COD flag, checkout mode, minimum app version, `home.banners`). The app reads them through `readAppConfig()` |
| `GET get-serviceability`   | `pin`                                                                                                             | `{ pin, result, zone, message, nextDeliveryDates }`. Fields are listed below                                                                                                                                                                                           |
| `GET get-delivery-slots`   | `zoneId`, `from?`, `days? (1–31)`                                                                                 | `{ zoneId, days: [{ date, slots: [{ id, startsAt, endsAt, cutoffAt, state }] }] }`. Fields are listed below                                                                                                                                                            |
| `GET get-catalog`          | `businessDate`, `zoneId?`, `categoryCode?`, `q?`, `productIds?`, `includeUnavailable?`, `page`, `pageSize (≤100)` | `{ businessDate, products, pagination }`. Parameters are described below                                                                                                                                                                                               |
| `GET get-product-detail`   | `businessDate`, `productId` or `slug`                                                                             | Unchanged from [Phase 3](customer-catalog.md)                                                                                                                                                                                                                          |
| Category list (RLS-direct) | `select id, code, name, display_order, parent_id, image_storage_key from categories`                              | Active rows only. `anon` reads them; this is the only `anon` table grant                                                                                                                                                                                               |

**`get-serviceability` fields:**

- `result` is one of `serviceable`, `suspended`, `not_serviceable`, `invalid_pin`.
- An invalid PIN is a normal 200 result.
- `zone` is `{ id, code, name }` or `null`.
- `message` is the server's suspension text, if any.
- `nextDeliveryDates` lists dates that have an available slot.

**`get-delivery-slots` fields:**

- `startsAt` and `endsAt` are `HH:MM` in Asia/Kolkata.
- `cutoffAt` is checked against server time.
- `state` is `available`, `full` or `closed`.
- A suspended or unknown zone returns 404.

**`get-catalog` parameters:**

- `q` is matched on the server against the product, local and category names, ignoring accents and case.
- `categoryCode` may name a **group** (for example `vegetables`), which matches every child category. Each product carries `category.groupCode`.
- `productIds` is a comma-separated list of at most 50 ids, used for cart revalidation.
- Unavailable products are hidden unless `includeUnavailable=true` (founder decision 17).

## Customer writes (signed in, `customer` role)

| Endpoint                                                   | Body                                                                                                                                   | Result / errors                                                                     |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `POST save-address`                                        | `{ action: "create", address }`, `{ action: "update", addressId, expectedVersion, address }` or `{ action: "set_default", addressId }` | `{ id, version, isDefault, serviceability? }`. Errors are listed below              |
| `POST archive-address`                                     | `{ addressId, expectedVersion }`                                                                                                       | `{ id, archived: true }`. A soft archive (founder decision 25); see below           |
| Profile (RPC `customer_update_profile(full_name, email?)`) | —                                                                                                                                      | `{ fullName, email, phone }`. The phone is the sign-in identity and is not editable |

**`save-address` notes:**

- The server normalises the input and reruns serviceability on every save.
- An address that isn't serviceable is still saved, together with its result.
- Errors:
  - 400 `VALIDATION_ERROR`, with field errors;
  - 401 when not signed in;
  - 403 for staff accounts;
  - 404 for another customer's address;
  - 409 for a stale version or the address limit (`customer.max_addresses`).

**`archive-address` notes:**

- The default flag is cleared, and no other address is promoted automatically.
- Orders keep their own address snapshot (Phase 6).

`address` fields:

- `label` (`home`, `work`, `other`), `recipientName`, `contactPhone` (Indian mobile);
- `line1`, `line2?`, `landmark?`, `locality`, `city`, `state`, `pinCode`;
- `makeDefault`.

## Sign-in

Customers sign in with Supabase Auth phone OTP (founder decision 22). Locally, only the `[auth.sms.test_otp]` numbers in `supabase/config.toml` can sign in (`+91 99999 000xx`, code `123456`); nothing is sent. A phone sign-up gets a profile and the `customer` role from a database trigger.

## Cart

The cart is local only and never a reservation. The app revalidates it against `get-catalog?productIds=…&includeUnavailable=true` for the delivery date. `revalidateCart()` flags these issues and never changes lines:

- `sku_inactive`
- `unavailable`
- `price_changed` (the customer can accept the new price)
- `quantity_above_max`
- `quantity_invalid_step`

Totals are an estimate. The server quote (Phase 6) decides.
