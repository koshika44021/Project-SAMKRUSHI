# Fulfilment, dispatch and delivery code API (Phase 7)

Design: [ADR-0015](../adr/0015-fulfilment-dispatch-delivery-otp.md) and [ADR-0010](../adr/0010-delivery-otp-storage.md). Shared contracts: `packages/shared/src/fulfilment.ts`. Prototype values: business decisions 38–41.

- **Staff and rider actions** are `SECURITY DEFINER` RPCs called from admin-web server code with the caller's session. Each one checks the role, sets the audit context and accepts an optional `p_request_id`.
- **Errors** use the shared SQLSTATEs: `PT403` forbidden, `PT404` not found, `PT409` conflict (wrong state or `version_conflict`), `PT422` validation (`detail` names the field), `PT503` service unavailable.
- **Money** is integer paise. Packed quantities are whole packs of the ordered SKU.

## Customer

| Endpoint               | Query     | `data`                                                |
| ---------------------- | --------- | ----------------------------------------------------- |
| `GET get-delivery-otp` | `orderId` | `{ code, expiresAt, length }`. Response is `no-store` |
| `GET get-order-status` | `orderId` | Phase 6 payload plus `fulfilment` (described below)   |

**get-delivery-otp:**

- Order owner only, while the order has an active rider assignment (`assigned` or `out_for_delivery`) and is `packed`, `out_for_delivery` or `delivery_failed`.
- Issues the code on the first view and returns the **same** code on every later view.
- A new code is issued only after the old one is used, expired, locked by wrong attempts, or revoked by a reassignment or failure.
- Rate limit: `rate_limit.delivery.otpView`. The code never appears in logs, audit rows or other responses.

| Code                      | When                                                                  |
| ------------------------- | --------------------------------------------------------------------- |
| 401 / 403                 | Not signed in, or not a customer                                      |
| 404                       | Unknown order or another customer's order                             |
| 409 `CONFLICT`            | No rider assigned yet, or the order is past delivery                  |
| 429 `RATE_LIMITED`        | Too many views                                                        |
| 503 `SERVICE_UNAVAILABLE` | `delivery.otp_policy` invalid or the Vault key missing (fails closed) |

**`fulfilment` in the order status:**

- `riderName`: the assigned rider's first name, or `null`.
- `assignmentStatus`: `assigned` | `out_for_delivery` | `null`.
- `codeAvailable`: `true` when `get-delivery-otp` will return a code.
- `adjustmentPaise`: the value of items removed at packing (refunded for paid orders, not collected for COD).

## Picking and packing (operations_admin, super_admin)

| RPC                                                         | Notes                                                                                                                                                                          |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `admin_picking_queue(p_date)`                               | Also `viewer`. Confirmed and picking orders for a delivery date, without open payment exceptions. Each line lists its reserved `batches` and `awaitingReceipt` (pool hold)     |
| `admin_start_picking(p_order_id, p_expected_version)`       | `confirmed` → `processing`                                                                                                                                                     |
| `admin_pack_order(p_order_id, p_lines, p_expected_version)` | `p_lines: [{ orderItemId, packedQuantity }]` for **every** line, each 0 to the ordered quantity, at least one above 0. Returns `{ orderId, status, shortfallPaise, refundId }` |

**Packing:**

- Allowed from `confirmed` or `processing` with no open payment exception.
- Consumes stock under the product availability lock. Pool reservations are first moved onto batches with free on-hand (oldest first), then consumed as `sale` movements. Unused holds are released.
- If received stock doesn't cover the packed quantity, it fails with `PT409`. Pack less or wait for the goods receipt.
- **Short packs:** the missing value is stored as `fulfilment_adjustment_paise`. A paid order gets an automatic refund of that amount (`source = shortfall`); a COD order collects that much less. No substitution.

## Dispatch (dispatch_admin, operations_admin, super_admin)

| RPC                                                  | Notes                                                                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `admin_dispatch_board(p_date)`                       | `{ riders[], orders[] }`. Orders from `packed` onward, with locality, address line, amount, payment method and the latest assignment. No `viewer` (PII)            |
| `admin_assign_delivery(p_order_id, p_rider_user_id)` | Packed or failed orders, active staff with the `rider` role. Closes an earlier `assigned` row as `reassigned` and revokes its code. Refused while out for delivery |
| `admin_return_order(p_order_id, p_reason)`           | `delivery_failed` → `returned`. Puts consumed stock back (`return_to_stock`), refunds a paid order in full (`refund.policy`), voids COD                            |

The COD amount due is fixed on the assignment: the order total minus the packing adjustment.

## Rider (active staff with the `rider` role, own assignments only)

| RPC                                                                      | Notes                                                                                                                                        |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `rider_deliveries()`                                                     | Active assignments, plus deliveries finished in the last 18 hours: customer name, phone, address, packed item count, slot, COD due/collected |
| `rider_mark_out_for_delivery(p_assignment_id)`                           | `assigned` → `out_for_delivery` (order too)                                                                                                  |
| `rider_confirm_delivery(p_assignment_id, p_code, p_cod_collected_paise)` | Returns `{ result }`, described below                                                                                                        |
| `rider_mark_failed(p_assignment_id, p_reason)`                           | Reason required. Order → `delivery_failed`, code revoked                                                                                     |

**rider_confirm_delivery results:**

| `result`       | Meaning                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------- |
| `delivered`    | Code matched (constant-time HMAC compare). Code `used`, order `delivered`, COD `cash_collected`               |
| `wrong_code`   | Attempt counted and committed; `attemptsLeft` returned                                                        |
| `locked`       | Attempts exhausted. The customer's next view issues a new code                                                |
| `no_code`      | The customer hasn't opened the code for this assignment yet                                                   |
| `cod_mismatch` | Code is right but the collected amount isn't exactly `codDuePaise`. Nothing is changed, the code stays active |

The rider route also applies `rate_limit.delivery.otpConfirm` per rider before calling the RPC.

## Settings

| Key                   | Value                                                                         | Seeded by                         |
| --------------------- | ----------------------------------------------------------------------------- | --------------------------------- |
| `delivery.otp_policy` | `{ length: 4 \| 6, maxAttempts: 1–10 }` (prototype `{ 4, 5 }`)                | Migration                         |
| `rate_limit.delivery` | `{ otpView: { limit, windowSeconds }, otpConfirm: { limit, windowSeconds } }` | Dev seed only (set in production) |

Vault secret `samkrushi_delivery_otp_key` (at least 16 characters; use 32+ random) encrypts the codes. Without it, issuing and confirming fail closed.
