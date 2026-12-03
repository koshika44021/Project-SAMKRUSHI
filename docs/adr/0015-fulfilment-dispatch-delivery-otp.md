# ADR-0015: Fulfilment, dispatch, rider route and delivery OTP

- **Status:** Accepted
- **Date:** 2026-12-03
- **Deciders:** Founders (decisions 38–41, 2026-12-03, prototype values); engineering (design)

## Context

Master Phase 7 covers:

- picking and packing;
- substitution;
- delivery assignment;
- a restricted rider web route with OTP/proof and COD entry;
- the customer's delivery-OTP display (master §4.5, §13.6; WEB_ADMIN §13–§14; ARCH §7.9, §9.3–§9.4; ADR-0010).

Confirmed orders already hold their stock as non-expiring reservations, either on batches or on the date's supply pool (ADR-0014).

## Decision

### 1. Order flow

Order status (ADR-0014):

- `confirmed`
- → `processing` (picking started)
- → `packed`
- → `out_for_delivery`
- → `delivered` | `delivery_failed`

From `delivery_failed`:

- **Reattempt:** reassign, then the rider marks it out again, back to `out_for_delivery`.
- **Return:** `returned`.

Every change writes `order_status_history`. Assignment is not an order status: an active `delivery_assignments` row means "assigned".

### 2. Packing consumes stock (decision 40)

`admin_pack_order` (operations, super_admin) runs under the product availability lock. It records the packed packs per line.

- **Stock:** each product's packed base quantity is consumed from the order's batch reservations, oldest first. Pool reservations are first moved onto active batches with free on-hand (the "allocate at pack" step).
- **Ledger:** consumption writes `sale` movements and marks the reservations `consumed`. Any unused remainder is released.
- **Short packs:** a line packed below its ordered quantity is a shortfall. Substitution stays `no_substitution` (open founder decision). The missing items are removed, never replaced silently:
  - the shortfall amount is stored on the order (`fulfilment_adjustment_paise`);
  - a paid order gets an automatic refund of that amount;
  - a COD order collects that much less.
- **Allowed states:** packing is allowed from `confirmed` or `processing` with no open payment exception.

### 3. Dispatch

- **Assigning:** `admin_assign_delivery` (dispatch, operations, super_admin) assigns a packed or failed order to an active staff member holding the `rider` role. There is one active assignment per order (unique partial index).
- **Reassigning:** closes the previous assignment (`reassigned`) and revokes the delivery code.
- **Order and routing:** sequence is manual; GPS and route optimisation are deferred.
- **Returns:** `admin_return_order` turns a failed delivery into `returned`, writes `return_to_stock` movements for what was consumed, refunds a paid order in full automatically (`refund.policy`) and voids COD.

### 4. Rider route (decision 39)

- **Access:** `/rider` in admin-web, mobile-first, for the `rider` role only. Riders sign in with email and password like other staff; the dashboard stays closed to them.
- **Data:** `rider_deliveries()` returns the caller's active assignments only, with customer name, phone, address, item count and amount due.
- **Actions** (RPCs, assigned rider only):
  - mark out for delivery;
  - confirm delivery with the code and the COD amount;
  - mark failed with a required reason.
- **Limits:** a rider can't change prices, items, online payment state or other riders' orders. COD must be collected in full: the collected amount must equal the amount due.

### 5. Delivery code (decision 38; refines ADR-0010)

- **Format:** 4 digits, shown in the customer app only (no SMS). Settings: `delivery.otp_policy = { length: 4, maxAttempts: 5 }`.
- **Validity:** until delivered, or until the end of the IST delivery day (or of the current business day, for a later reattempt).
- **Issuing:** `get-delivery-otp` (owner, active assignment, rate-limited) issues the code lazily, stores it encrypted with `pgp_sym_encrypt` plus an HMAC, and returns the **same** code on every view.
- **Key:** Vault secret `samkrushi_delivery_otp_key`. Without it the function fails closed.
- **Rider check:** the HMAC is compared in constant time. Attempts are counted; after the limit the code locks, and the next customer view issues a new code. A match marks the code `used` in the delivery transaction.
- **Exposure:** the code is never in audit rows (code columns removed), logs, push messages or any other response.

### 6. Reads

- **Staff** (RLS): `delivery_assignments` for super, operations, dispatch, support and finance; `delivery_otps` metadata (no code columns) for super, operations and dispatch.
- **Customers:** the rider's first name and "code available" come through `get-order-status`.

## Consequences

- Stock leaves inventory only once, at packing. Returns put it back through the ledger, so ATP stays correct.
- Short packs are refunded automatically. A substitution policy later replaces only the refund step.
- COD cash reconciliation (rider deposits) and finance reports are master Phase 9 (reports) scope; the collected amount is recorded per assignment now.
- **Production:**
  - set the Vault OTP key (rotation runbook in `docs/runbooks/fulfilment.md`);
  - confirm the code length, expiry and attempts, and the rider sign-in method;
  - approve the short-pack refund rule.

## References

- Master §4.5, §10 Phase 7, §13.6; WEB_ADMIN §13–§14; ARCH §5.3, §7.9, §9.3–§9.4; ANDROID §4.22
- ADR-0007, ADR-0010, ADR-0012, ADR-0014
