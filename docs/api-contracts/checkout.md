# Checkout, orders and payments API (Phase 6)

Design: [ADR-0014](../adr/0014-checkout-orders-payments.md) and [ADR-0008](../adr/0008-payment-checkout-mode.md). Shared contracts: `packages/shared/src/checkout.ts` and `razorpay.ts`. Prototype values: business decisions 27–37.

All endpoints are Edge Functions with the shared envelope.

- **Customer functions** verify the caller's JWT and run the database functions with it, so they act on `auth.uid()` only.
- **Money** is integer paise and **quantities** are decimal strings.
- **Client prices are never read:** request schemas strip them.

## Customer

| Endpoint                           | Body / query                                                                                                         | `data`                                                                  |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `POST get-checkout-quote`          | `{ packs: [{ packType, lines: [{ skuId, quantity }] }], addressId, slotId, paymentMethod: online\|cod, useWallet? }` | Server quote, described below. Reserves nothing                         |
| `POST create-order`                | Quote body + `{ quoteId, idempotencyKey, returnUrl }`                                                                | `{ outcome: created\|existing, order, paymentAction }`, described below |
| `POST resume-payment`              | `{ orderId, returnUrl }`                                                                                             | `{ orderId, paymentAction }`, described below                           |
| `GET get-order-status`             | `orderId`                                                                                                            | Order status, described below                                           |
| RPC `customer_order_list(p_group)` | `all\|active\|delivered\|cancelled`                                                                                  | The caller's own orders, described below                                |

**Quote:**

- Lines: price, `maxOrderable` and `issues[]`.
- Subtotal, discount (0), `deliveryFeePaise`, `tax { mode, amountPaise: 0, configured: false }`, `totalPaise`.
- The wallet (ADR-0022 §6, decision 106): `walletBalancePaise`, `useWallet`, `walletPaise` (paid from the wallet first: the smaller of the balance and the total when `useWallet` is true) and `onlinePaise` (what the online payment takes; 0 for COD, which never uses the wallet). `useWallet` is false unless sent; a request without it is priced and fingerprinted as before. A non-boolean value is a 400.
- Delivery slot and address serviceability.
- `paymentMethods` (COD availability with a reason), published `policies`.
- Global `issues[]`, `canPlaceOrder`, `quoteId`, `expiresAt`.

**create-order:**

- `paymentAction` is `{ type: hosted_checkout, url, expiresAt }` or `{ type: none, reason: cod_confirmed\|already_paid\|order_closed\|wallet_paid }`.
- With `useWallet` the wallet part is debited when the order is placed and the hosted page charges the rest (`order.walletPaise`, `order.onlinePaise`). An order the wallet covers is confirmed and paid at once, without an online payment: `wallet_paid`. A wallet balance that changed since the quote answers `QUOTE_CHANGED`.
- A repeat with the same `idempotencyKey` returns the same order (`existing`).

**resume-payment:**

- Issues a fresh single-use session for an owned `pending_payment` order whose hold is active.
- Never creates an order.
- Creates the provider order if an earlier attempt could not.

**Order status:**

- Summary: items with `imageKey`, totals, delivery, address snapshot.
- `payment { status, attempt: none\|failed, underReview, canResume, reservationExpiresAt }`.
- `timeline[] { key, state: done\|current\|upcoming, at }`, ending with `cancelled`, `delivery_failed` or `returned` when applicable.
- `refunds[]` and `cancellationEligibility { allowed, requiresApproval, reason }`.
- `walletCredits[] { kind: order_refund\|payment_returned, amountPaise, createdAt }`: what came back to the wallet for the order, at once (a refund's wallet part, or the wallet part of an order not paid in time or cancelled before payment).
- `paymentStatus` counts both parts: refunded once the online captures and the wallet part are all back, partly refunded once anything is.
- While payment is pending, a throttled server-side Razorpay lookup may record a capture.

**cancel-order** (customer, ADR-0016): the `cancelled` result adds `walletPaise`, what went back to the wallet. A refund of an order paid partly from the wallet goes to the card or UPI first and the rest to the wallet (decision 106).

**Order list:**

- Each row: status, payment status, total, delivery, item count, up to four `imageKeys`, latest `refundStatus`.

### Errors

| Code                      | When                                                                                                                                                                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 400 `VALIDATION_ERROR`    | Bad body, or a return link that isn't allow-listed                                                                                                                                    |
| 401 / 403                 | Not signed in, or not a customer                                                                                                                                                      |
| 404                       | Unknown or another customer's quote or order                                                                                                                                          |
| 409 `QUOTE_CHANGED`       | Prices, stock, slot or fees changed, the quote expired, or it has issues. `error.payload = { reason: changed\|expired\|issues, quote }`                                               |
| 409 `CONFLICT`            | The idempotency key was reused for a different request, or the order isn't payable (`resume-payment`)                                                                                 |
| 429 `RATE_LIMITED`        | `retryAfter` is in `details`. Limits come from `rate_limit.checkout`                                                                                                                  |
| 503 `SERVICE_UNAVAILABLE` | A checkout setting is missing (fails closed), or the provider is unavailable. When `create-order` cannot create the provider order, the new order is cancelled and its holds released |

## Hosted payment page

`GET /pay/[token]` on the application domain (`apps/admin-web`, public route).

- **Token:** a 256-bit, single-use token whose expiry equals the hold. It is exchanged on the server (`service_open_checkout_session`).
- **Amount:** the online part. With a wallet part the summary shows a "Wallet" line (`walletPaise`).
- **Checkout:** runs Razorpay Standard Checkout with the key id and the server-created order.
- **Return:** redirects to an allow-listed app return link `<scheme>://checkout/return?orderId=&result=success|failed|dismissed|closed`. The `result` is only a hint; the app then calls `get-order-status`.
- **Local simulator:** `RAZORPAY_CHECKOUT_SIMULATOR=true` replaces checkout.js with a DEV simulator that drives `tools/razorpay-mock`.

## Provider and jobs

| Endpoint                                   | Auth                                                                               | Behaviour                                                                                                                                         |
| ------------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST razorpay-webhook`                    | HMAC-SHA256 of the raw body (`X-Razorpay-Signature`); unique `X-Razorpay-Event-Id` | Described below                                                                                                                                   |
| `POST create-refund`                       | Staff JWT                                                                          | Described below                                                                                                                                   |
| `POST expire-reservations`                 | `x-cron-secret` (pg_cron, every minute)                                            | Unpaid orders past their hold: look up the provider first. Captured → confirm; authorized → defer; otherwise cancel, void, release stock and slot |
| `POST reconcile-payments[?minAgeSeconds=]` | `x-cron-secret` (pg_cron, every 5 minutes)                                         | Pending payments and refunds against the provider; submits refunds left `requested`                                                               |

**razorpay-webhook:**

- **Events:** `payment.captured` / `order.paid` confirm once, after the provider order, amount and currency checks. `payment.failed` records the attempt. `refund.*` updates refunds.
- **Responses:** duplicates return 200; mismatches are quarantined as payment exceptions; a bad signature returns 401.

**create-refund:**

- **Body:** `{ refundId }` or `{ orderId, amountPaise?, reason, idempotencyKey }`.
- **Who:** finance/super_admin for any refund; operations only for its cancellation refund.
- **Rules:** bounded by captured minus prior refunds, plus the wallet part left; duplicate-safe (checks the provider for our refund id).
- **Wallet (decision 106):** the card or UPI gets up to what the online payment can still refund; the rest goes back to the wallet at once, with the same idempotency key. `data` is `{ refundId, status, walletPaise }`: the provider part, null when everything went to the wallet (an order paid only from the wallet), and the wallet part. A payment exception's refund stays with the provider.

## Admin (server actions → RPCs)

| RPC                                                                      | Roles                                                                                                                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_cancel_order(order, reason, version)`                             | super_admin, operations_admin; statuses in `order.cancellation_policy.staffCancellableStatuses`. Releases stock and slot; voids an unpaid payment and gives its wallet part back; a captured payment gets an automatic full refund request (`refund.policy`), split between the card or UPI and the wallet; the result adds `walletPaise` |
| `admin_request_refund`, `admin_refund_for_submission`                    | finance_admin, super_admin (operations: cancellation refunds only)                                                                                                                                                                                                                                                                        |
| `admin_resolve_payment_exception(id, resolve\|refund\|re_reserve, note)` | finance_admin, super_admin                                                                                                                                                                                                                                                                                                                |
| `admin_update_checkout_setting(key, value, version, reason)`             | super_admin; validated per key (also in `CHECKOUT_SETTINGS`)                                                                                                                                                                                                                                                                              |

Reads go through RLS:

- `orders`, `order_items` and `order_status_history`: super, operations, finance and support. Viewers can't read them (customer PII).
- `payments`, `payment_events`, `checkout_sessions`, `refunds` and `payment_exceptions`: super and finance.
