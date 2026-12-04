# ADR-0016: Customer cancellation, support tickets, account deletion and COD reconciliation

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** Founders (decisions 42–49, 2026-12-04, prototype values); engineering (design)

## Context

Master Phase 8 covers order history, the tracking timeline (with terminal and exception states), cancellation, support tickets, account deletion requests and COD reconciliation (master §4.6, §10, §13.8; ANDROID §4.16–§4.21; WEB_ADMIN §12, §15–§16). History and the timeline exist since Phase 6–7. Razorpay test mode is now used locally (decision 49).

## Decision

### 1. Customer cancellation (decision 42)

- `order.cancellation_policy` becomes:
  - customer: `pending_payment`, `confirmed`, `processing`, `packed`;
  - approval required: `processing`, `packed`;
  - staff: the same four statuses.
- **Instant** (`cancel-order`, before picking): the order is cancelled at once through the same core as staff cancellation.
- **Request** (picking started): an `order_cancellation_requests` row (one open per order). Operations or super_admin approve or reject it with a note. While a request is open, the rider can't take the order out.
- **Core cancellation** (`private.cancel_order_core`, used by staff, customers and approvals):
  - releases active holds and the slot;
  - puts packed (consumed) stock back with `return_to_stock` movements;
  - closes an assignment that hasn't left yet (`cancelled`) and revokes its code;
  - voids unpaid and COD payments;
  - requests a full refund of the remaining captured balance (`refund.policy`).
- **Not cancellable:** `out_for_delivery` and later.
- **Reasons** (design 29): `ordered_by_mistake`, `slot_not_suitable`, `change_items`, `other` (text required).
- **Refunds** started by a customer cancellation are submitted by the function itself. Reconciliation retries any that stay `requested`.

### 2. Support tickets (decisions 43–45)

- **Tables:**
  - `support_tickets` (`SAM-TKT-######`, topic, optional own order, status `open` | `waiting_on_customer` | `resolved` | `closed`, assignee);
  - `support_messages` (customer or staff; `is_internal` notes are staff-only);
  - `support_attachments`.
- **Customers** read their own tickets, non-internal messages and attachments RLS-direct. Writes go through the functions `create-support-ticket`, `add-support-message` and `create-upload-url` (ownership checks, `rate_limit.support`).
- **Replies:** a customer reply reopens a resolved ticket; closed tickets take no replies.
- **Staff:** support_agent and super_admin work the inbox (design 17). They reply, add internal notes, assign, and set status. Operations and finance read tickets linked to orders through the order detail. Support can't change payments; it links to the order for cancellation or refund.
- **Attachments:**
  - Up to 3 per message, JPEG/PNG/WebP, 5 MB (`support.attachment_policy`).
  - The app re-encodes photos to JPEG before upload, which drops metadata.
  - Upload goes to a single-use signed URL in the private bucket `support-attachments`, under `<user id>/<attachment id>`.
  - When a message is sent, the server checks each attached object: owner, size, magic bytes. It strips any remaining metadata segments (JPEG APPn/COM, PNG text/EXIF chunks, WebP EXIF/XMP) and rewrites the object.
  - Full server-side re-encoding is deferred to a hosted image pipeline (Phase 9).
  - Owners read their own objects (storage policy on their folder); staff use 60-second signed URLs.
- **Contacts:** phone and hours are `support.contacts` DEV placeholders. "Chat with us" opens the ticket list.

### 3. Account deletion (decision 46)

- **Requesting:**
  - `request-account-deletion` requires a phone OTP sign-in within the last 10 minutes (JWT `amr`).
  - It refuses while an order is active (`pending_payment` … `delivery_failed`) or a refund is `requested` / `pending` / `manual_review`, and returns the blockers.
  - One open request per customer; the customer can withdraw it while it's waiting.
- **Approval:** super_admin or support_agent approve or reject. Approval re-checks the blockers, then anonymises:
  - profile: name, email, phone cleared, `anonymised_at` set;
  - addresses: scrubbed and archived;
  - order address snapshots: recipient, phone, lines and landmark removed, PIN, city and locality kept;
  - support: customer message text replaced, attachments deleted, tickets closed.

  admin-web then deletes the storage objects and soft-deletes the Auth user. The row stays for foreign keys, its identifiers are scrubbed and sign-in ends. Then it marks the request `completed`. A failure leaves it `processing`, and the step can be retried.

- **Kept:** orders, payments, refunds and the audit trail, without personal fields.
- **Public page:** `/delete-account` (admin-web, public) is the store-required web fallback: phone OTP on the page, then the same function.

### 4. COD reconciliation (decision 47)

- **Collected:** the sum of `cod_collected_paise` of a rider's deliveries on an IST business date.
- **Deposited:** finance (or super_admin) records deposits as `cod_deposits` rows (append-only). A correction is a negative row with a note.
- **Closing a day:** `cod_day_closures` stores collected, deposited and variance. A non-zero variance needs a reason. Closed days take no more deposits.
- **Reads:** finance, super_admin and dispatch.

### 5. Labels and payments

- Refund `cancelled` → "Refund cancelled" (decision 48).
- The hosted payment page passes the customer's sign-in phone to Razorpay as `prefill.contact` (migration `20261204090000`).

## Consequences

- One cancellation core keeps stock, slot, rider and refund effects identical for every actor.
- **Production:** confirm decisions 42–47 and set `rate_limit.support`. Create the `support-attachments` bucket and its storage policy on the hosted project. Configure Razorpay webhooks once a hosted environment exists.

## References

- Master §4.6, §10 Phase 8, §13.8; ANDROID §4.16–§4.21; WEB_ADMIN §12, §15–§16; ARCH §8.7
- ADR-0014, ADR-0015
