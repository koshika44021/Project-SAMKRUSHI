# Runbook: picking, packing, dispatch and delivery (Phase 7)

Design: [ADR-0015](../adr/0015-fulfilment-dispatch-delivery-otp.md). Contract: [fulfilment API](../api-contracts/fulfilment.md).

## Daily flow

1. **Receive stock** for the delivery date (Goods Receiving, Phase 4). Orders whose holds are still on the supply pool show "awaiting receipt" on the picking list.
2. **Picking** (operations): pick the date and the slot. The pick list totals each product across the slot's packs, with the batches to pick from; the orders to pack follow. Start picking moves an order to `processing`. Since release m2 an order has up to three packs, each packed and labelled separately ([packs runbook](packs.md#picking-packing-and-delivery)).
3. **Packing** (operations): in the packing panel every line is ticked as packed in full; untick a line and enter what was packed, then **Pack order** and confirm. Stock leaves inventory here.
   - Packing less than ordered removes the missing items. A paid order gets an automatic refund of their value; a COD order collects that much less. There is no substitution.
   - "Not enough received stock" means the goods receipt isn't posted yet, or there isn't enough of it. Pack less or wait.
   - Orders with an open payment exception aren't listed. Resolve the exception first (Payments runbook).
4. **Dispatch** (dispatch, operations): assign each packed order to a rider. Reassigning before the rider leaves revokes the old delivery code.
5. **Rider** (`/rider`, phone browser): mark out for delivery, then at the door enter the customer's 4-digit code and, for COD, the exact amount collected. If the delivery can't happen, mark it failed with a reason.
6. **Failed deliveries** (dispatch board): reassign for another attempt, or mark returned. Returning puts the stock back, refunds a paid order in full and voids COD.

## Riders

- A rider is a staff account (email + password) with only the `rider` role, created in Staff & Users. Rider-only accounts are sent to `/rider`; the dashboard stays closed to them.
- Deactivating the staff account ends the rider's access immediately (the RPCs check an active rider on every call).
- A rider sees only their own deliveries and can't change items, prices or online payment state.

## Delivery code problems

| Message on `/rider`                              | Cause and fix                                                                                             |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| "Ask the customer to open “Show delivery code”…" | The customer hasn't opened the code yet. They open the order in the app and tap **Show delivery code**    |
| "That code doesn't match… N tries left."         | Ask the customer to read the code again                                                                   |
| "Too many wrong codes…"                          | Locked. The customer reopens the code in the app to get a new one                                         |
| "Collect the full cash amount…"                  | COD must equal the amount shown. Nothing changes until it matches                                         |
| Customer can't see the code at all               | The order must be packed and assigned. After a failed attempt it shows again once the order is reassigned |

The code expires at the end of the IST delivery day (or of today, for a later attempt). It is never sent by SMS and staff can't read it.

## Production checklist

- **Vault key:** create `samkrushi_delivery_otp_key` (32+ random characters). Without it, codes can't be issued or confirmed (fails closed).
  ```sql
  select vault.create_secret('<random 32+ chars>', 'samkrushi_delivery_otp_key', 'Delivery code encryption key');
  ```
- **Rate limits:** set `rate_limit.delivery` (`otpView`, `otpConfirm`) in **Settings › Fees & limits** (called Checkout settings before M2-2). It is only in the dev seed.
- **Delivery slots, zones and PINs** are edited in **Settings › Delivery slots** and **Settings › Service zones & PINs** (super_admin and operations, with a reason, since M2-2). A slot that has orders keeps its date and window: close it and add a new one. To stop new orders for a zone (or all zones) for a while, use **Settings › Pause deliveries** with the message customers see; orders already placed are not changed.
- **Confirm with founders** (decisions 38–41 are prototype values): code length, attempts and expiry; rider sign-in method; stock consumption at pack; the short-pack refund rule; substitution policy.

## Rotating the delivery-code key

Codes are short-lived (one delivery day), so rotation doesn't migrate old codes.

1. Pick a quiet time (no orders out for delivery), or accept that active codes stop working.
   In the SQL editor of the hosted project (database owner):

2. Update the secret: `select vault.update_secret((select id from vault.secrets where name = 'samkrushi_delivery_otp_key'), '<new key>');`
3. Revoke the active codes so customers get fresh ones on their next view: `update public.delivery_otps set status = 'revoked' where status = 'active';`
4. Record the rotation (date, operator, reason) in the operations log.

## Local development

```bash
pnpm dev:fulfil [+91 phone] [--out]
```

Moves the customer's latest confirmed order to "rider assigned" through the real RPCs: it creates DEV staff `dev-ops@samkrushi.invalid` and `dev-rider@samkrushi.invalid` (local password in `scripts/dev-fulfil.mjs`), receives stock, packs in full and assigns the DEV rider. `--out` also marks it out for delivery. Sign in to `/rider` as the DEV rider to finish the delivery with the code shown in the app. It refuses anything but a local stack.

## Not in Phase 7

- COD cash reconciliation (rider deposits, closing a day) arrived in Phase 8: see the [support runbook](support.md). Finance reports: master Phase 9.
- GPS, route optimisation and automatic sequencing.
- Substitutions (open founder decision).
