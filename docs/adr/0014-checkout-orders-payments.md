# ADR-0014: Checkout, orders, reservations, payments and refunds

- **Status:** Accepted
- **Date:** 2026-12-02
- **Deciders:** Founders (prototype values approved 2026-12-02; production confirmation pending, see business decisions 27–37)

## Context

- Master Phase 6 needs:
  - `get-checkout-quote`, idempotent `create-order` with atomic stock and slot reservation;
  - Razorpay Hosted/Standard Checkout (ADR-0008), `resume-payment`, pending checkout recovery;
  - the verified webhook, reservation-expiry and reconciliation jobs;
  - the payment exception queue, COD rules and refund foundations (master §4.3, §7, §13.1–§13.3; ARCH §7.7–§8.7).
- Reservations must use the same lock as availability (ADR-0007, ADR-0012).
- No Razorpay account is available yet. Development must exercise the real integration code without live credentials.

## Decision

### 1. Orders and state

**Tables:**

- `orders`, `order_items`, `order_status_history`;
- `checkout_quotes`, `payments`, `payment_events`, `checkout_sessions`;
- `refunds`, `payment_exceptions`.

**Order fields:**

- `order_number` is `SAM-ORD-` + 6 digits (prototype format).
- `order_items` keep immutable snapshots: name, SKU code, pack quantity, base unit, unit price, line total.
- `orders` keep the address snapshot (incl. `locality`), slot snapshot, totals, tax mode, policy versions and quote id.

**Order status** (ARCH §8.3; Phase 6 uses the first two plus `cancelled`):

- `pending_payment` → `confirmed` | `cancelled`
- later phases: `processing`, `packed`, `out_for_delivery`, `delivered`, `delivery_failed`, `returned`

**Payment status** is kept separately:

| Status                           | Meaning                                                       |
| -------------------------------- | ------------------------------------------------------------- |
| `pending`                        | Online payment not yet captured                               |
| `captured`                       | Online payment captured                                       |
| `voided`                         | No money will be collected: unpaid order cancelled or expired |
| `partially_refunded`, `refunded` | After a refund                                                |
| `cash_due`, `cash_collected`     | COD                                                           |

- A failed Razorpay _attempt_ doesn't fail the order: the customer may retry within the hold. The last attempt failure is recorded on `payments`.
- Every transition writes `order_status_history` (source `customer`, `admin`, `payment_webhook`, `reconciliation`, `system`).

### 2. Quote and create-order

**Quote:**

- `customer_get_checkout_quote` computes the quote on the server and stores it in `checkout_quotes`, with a fingerprint and expiry. It reserves nothing.
- The quote holds:
  - lines, subtotal, discount (0), delivery fee, tax, total;
  - payment methods with COD eligibility;
  - slot, address serviceability and issues.
- Client prices are never read.

**`customer_create_order`, in one transaction:**

1. Idempotency: an advisory lock on (customer, key). A repeat returns the same order; the same key with a different request gives a 409.
2. Lock the products (sorted) and the slot row.
3. Recompute the quote. If the fingerprint differs or there are issues, return `quote_changed` with a new quote, and create no order.
4. Book slot capacity (`booked_count < capacity`).
5. Insert the order, items and history.
6. Reserve stock: eligible on-hand batches first (FIFO), then the date's supply pool, never above ATP.
7. Online payment: create a `payments` row. COD: confirm the order with `cash_due`.

**Reservations:**

- They expire after `checkout.reservation_hold_seconds`.
- On capture they become non-expiring until fulfilment consumes them (Phase 7).

**Availability lock:** `private.lock_products()` takes one transaction advisory lock per product.

- It is per product, not per product/date, because on-hand batches serve every date.
- Triggers take the same lock on stock movements, batch status changes and supply changes, so checkout and stock changes serialize.

### 3. Hosted checkout

- `create-order` / `resume-payment` (Edge Functions) create the Razorpay order on the server with the server amount, and attach it through a service-only RPC.
- They then issue a **single-use, opaque checkout-session token**. Only its SHA-256 is stored. It expires no later than the reservation, and a new session revokes older unused ones.
- If provider order creation fails in `create-order`, the order is cancelled and its reservations are released (compensation). `resume-payment` retries the creation instead.
- **Payment page:** `apps/admin-web` serves `/pay/[token]` (public route, same domain as the application, prototype decision 28).
  - It exchanges the token once on the server and runs Standard Checkout with the key id and the server-created order.
  - It then redirects to an allow-listed app return link (`APP_RETURN_URLS`), which only triggers a status query.
- **Authority:** only `razorpay-webhook` or a server-side provider lookup (`get-order-status` early check, expiry and reconciliation jobs) may confirm a payment.
  - The webhook verifies the signature: HMAC-SHA256 of the exact raw body with the webhook secret.
  - It checks the provider order, amount, currency and a captured event, and enforces a unique event id.
  - Duplicate and out-of-order events are idempotent.

### 4. Exceptions, expiry, reconciliation, refunds

**Payment exceptions:**

- **Types:**
  - amount or currency mismatch;
  - unknown provider order;
  - capture after release;
  - duplicate capture;
  - refund mismatch;
  - an invalid event after signature verification.
- An open exception blocks automatic changes on its order.
- **Resolution** (finance or super_admin, audited):
  - re-reserve, if ATP and slot allow;
  - refund;
  - resolve with a reason.

**Jobs** (pg_cron; Edge Functions via pg_net with `x-cron-secret`; single-flight through `scheduled_job_runs`):

| Job                        | Behaviour                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `expire-reservations`      | Checks provider state first. Captured → record and confirm. Authorized/processing → defer. Otherwise expire: cancel, void, release, free the slot |
| `expire-checkout-sessions` | SQL                                                                                                                                               |
| `reconcile-payments`       | Pending payments and refunds against the provider                                                                                                 |

**Refunds:**

- **Who and what:** finance or super_admin, or automatically when staff cancel a captured order (`refund.policy`).
- **Bound:** a refund never exceeds captured minus prior non-failed refunds. Each refund needs a reason and an idempotency key.
- **Provider call:** `create-refund` calls the provider and moves the refund to `pending`. The webhook or reconciliation sets `processed` or `failed`.
- **Ambiguous provider errors** go to `manual_review`. Nothing is shown as refunded before the provider confirms.

**Staff cancellation:**

- `admin_cancel_order` (super_admin, operations_admin) is allowed for statuses in `order.cancellation_policy.staffCancellableStatuses` ("before fulfilment").
- It releases reservations and the slot, then voids or refunds the payment.
- Customer cancellation requests are master Phase 8. `get-order-status` already returns `cancellationEligibility`.

### 5. Configuration

**Settings** (`app_settings`, typed by shared Zod schemas, editable by super_admin on the admin Checkout settings page, audited):

- `checkout.delivery_fee`, `checkout.minimum_order_paise`, `tax.configuration`;
- `checkout.reservation_hold_seconds`, `checkout.quote_ttl_seconds`;
- `feature.cod_enabled`, `cod.policy`;
- `order.cancellation_policy`, `refund.policy`;
- `payment.status_check_min_interval_seconds`, `rate_limit.checkout`.

Checkout fails closed ("not configured") if a required setting is missing.

**Credentials** (server secrets only):

- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `RAZORPAY_API_BASE_URL`;
- `PAYMENT_PAGE_BASE_URL`, `APP_RETURN_URLS`.

**Local development** uses `tools/razorpay-mock`, an HTTP stand-in for the Razorpay REST endpoints used here, which sends signed webhooks.

- The page's "DEV payment simulator" replaces checkout.js only when `RAZORPAY_CHECKOUT_SIMULATOR=true`.
- Both are refused when `APP_ENV=production`.

## Consequences

- Concurrent checkouts can't oversell stock or overbook a slot: the same locks and ATP function are used.
- Stock changes briefly wait for in-flight checkouts. Deadlocks between multi-product receipts and checkouts are possible but rare; the database aborts one side, and the client may retry.
- Switching to live Razorpay is configuration only: keys, webhook secret, API base URL, simulator off, account auto-capture on. Authorized-but-uncaptured payments are deferred and surfaced by reconciliation.
- Tax is stored as `tax_paise = 0` with `tax_mode = inclusive` and `tax_configured = false` until a CA-approved configuration exists.

## References

- Master §4.3, §4.6, §7, §10, §13.1–§13.3, §13.7, §13.14
- ARCH §7.7–§7.8, §8.1–§8.7, §15.1–§15.2, §16
- ANDROID §4.11–§4.15, §4.17–§4.18, §6.4; WEB_ADMIN §12, §15, §16
- ADR-0003, ADR-0007, ADR-0008, ADR-0012, ADR-0013
