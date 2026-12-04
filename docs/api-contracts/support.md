# Customer orders, support, account deletion and COD API (Phase 8)

Design: [ADR-0016](../adr/0016-customer-orders-support-deletion-cod.md). Shared contracts: `packages/shared/src/support.ts` (tickets, deletion, COD) and the cancellation schemas in `packages/shared/src/checkout.ts`. Prototype values: business decisions 42–49.

- **Customer writes** are Edge Functions. Each one checks the caller's session and ownership and applies a per-customer rate limit from `rate_limit.support` (keys `cancelOrder`, `createTicket`, `addMessage`, `uploadUrl`, `accountDeletion`). Responses use the shared envelope.
- **Customer reads** are RLS-direct: own tickets, non-internal messages, own attached photos (storage policy on the `<user id>/` folder), own deletion requests and own cancellation requests.
- **Staff actions** are `SECURITY DEFINER` RPCs called from admin-web server code with the staff session. Each checks the role, sets the audit context and accepts an optional `p_request_id`. Errors use `PT403` / `PT404` / `PT409` (wrong state or `version_conflict`) / `PT422` (`detail` names the field).

## Cancellation (decision 42)

| Endpoint            | Body                                   | `data`                                                                                                                       |
| ------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `POST cancel-order` | `{ orderId, reasonCode, reasonText? }` | `{ outcome: 'cancelled', orderId, paymentStatus, refundId, refundStatus }` or `{ outcome: 'requested', orderId, requestId }` |

- `reasonCode`: `ordered_by_mistake` | `slot_not_suitable` | `change_items` | `other` (`other` needs `reasonText`, 3–300 characters).
- `order.cancellation_policy` decides the outcome: `pending_payment` and `confirmed` are cancelled at once; `processing` and `packed` create a request for operations; anything later is `409`.
- A paid order's refund is submitted to Razorpay by the function. If that fails, the refund stays `requested` and `reconcile-payments` retries it.
- `get-order-status` returns `cancellationEligibility { allowed, requiresApproval, reason }` and the latest `cancellationRequest { status, reasonCode, createdAt, decidedAt, decisionNote }`.

| Code                   | When                                                                            |
| ---------------------- | ------------------------------------------------------------------------------- |
| 400 `VALIDATION_ERROR` | Unknown reason, or `other` without text                                         |
| 404                    | Unknown order or another customer's order                                       |
| 409 `CONFLICT`         | Not cancellable in this status, payment under review, or a request already open |
| 429 `RATE_LIMITED`     | Too many attempts                                                               |

**Staff** (operations_admin, super_admin): `admin_list_cancellation_requests(p_status)`, `admin_decide_cancellation_request(p_cancellation_id, p_decision, p_note, p_expected_version)` (`reject` needs a note the customer sees). `admin_cancel_order` now also covers `processing` and `packed`. All paths share `private.cancel_order_core`: holds and slot released, packed stock returned (`return_to_stock`), an assignment that hasn't left is closed and its code revoked, unpaid/COD payments voided, the captured balance refunded in full. While a request is open, `rider_mark_out_for_delivery` refuses the order.

## Support tickets (decisions 43–45)

| Endpoint                     | Body                                        | `data`                                             |
| ---------------------------- | ------------------------------------------- | -------------------------------------------------- |
| `POST create-upload-url`     | `{ contentType, sizeBytes }`                | `{ attachmentId, uploadUrl, token, path, bucket }` |
| `POST create-support-ticket` | `{ topic, orderId?, body, attachmentIds? }` | `{ ticketId, ticketNumber, messageId, status }`    |
| `POST add-support-message`   | `{ ticketId, body, attachmentIds? }`        | `{ ticketId, messageId, status }`                  |

- **Topics:** `missing_damaged`, `delivery_slots`, `payments_refunds`, `account_addresses`, `other`. `orderId` must be the customer's own order. Ticket numbers are `SAM-TKT-` + 6 digits.
- **Messages:** 1–2000 characters. A customer reply reopens a `resolved` ticket; a `closed` ticket answers `409`.
- **Photos** (`support.attachment_policy`): up to 3 per message, JPEG/PNG/WebP, 5 MB each.
  1. `create-upload-url` registers a `pending` attachment at `<user id>/<attachment id>` in the private bucket `support-attachments` and returns a single-use signed upload URL.
  2. The app uploads with `storage.uploadToSignedUrl(path, token, bytes)`. The Android app re-encodes every photo to JPEG first (long edge ≤ 1600 px), which drops EXIF/GPS.
  3. When a message attaches it, the server checks owner, size and magic bytes, strips remaining metadata segments (JPEG APPn/COM, PNG text/EXIF, WebP EXIF/XMP) and rewrites the object. A mismatch answers `400` with the field `attachmentIds`.
- **Reads:** `support_tickets` (`SUPPORT_TICKET_COLUMNS`), `support_messages` (`is_internal` rows are never visible to customers), `support_attachments` (`attached` only); owners sign their own objects for display.

**Staff** (support_agent, super_admin; operations and finance read tickets linked to orders): `admin_list_support_tickets(p_status, p_assigned, …)`, `admin_get_support_ticket(p_ticket_id)`, `admin_reply_support_ticket(p_ticket_id, p_body, p_internal)` (a customer-visible reply bumps the ticket version), `admin_update_support_ticket(p_ticket_id, p_expected_version, p_status?, p_assignee?, p_unassign?)`. Staff open photos through admin-web `/support/attachments/[id]` (60-second signed URL after a capability check).

## Account deletion (decision 46)

| Endpoint                        | Body          | `data`                                                                               |
| ------------------------------- | ------------- | ------------------------------------------------------------------------------------ |
| `POST request-account-deletion` | `{ reason? }` | `{ outcome: 'requested' \| 'existing' \| 'blocked', requestId?, status?, blockers }` |

- **Step-up:** the session must come from a phone OTP verified within the last 10 minutes (JWT `amr`); otherwise `401` "Verify your phone number again". The app and the public page `/delete-account` send a fresh OTP first.
- **Blockers:** `active_order` (any order from `pending_payment` to `delivery_failed`) and `pending_refund` (`requested` / `pending` / `manual_review`). One open request per customer.
- **Customer RPCs:** `customer_account_deletion_status()` → `{ blockers, request }`; `customer_withdraw_account_deletion()` while `requested`.
- **Staff** (support_agent, super_admin): `admin_list_deletion_requests(p_status)`, `admin_decide_deletion_request(p_deletion_id, p_decision, p_note, p_expected_version)`. Approval re-checks blockers and anonymises (status `processing`); admin-web then deletes the photos, soft-deletes the Auth user and calls `admin_complete_deletion_request`. A failure leaves `processing`, and "Finish" retries.

## COD reconciliation (decision 47)

finance_admin and super_admin write; dispatch_admin also reads.

| RPC                                                                         | Notes                                                                                             |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `admin_cod_reconciliation(p_date)`                                          | Per rider for an IST business date: deliveries, collected, deposited, variance, deposits, closure |
| `admin_record_cod_deposit(p_rider_user_id, p_date, p_amount_paise, p_note)` | Append-only. A negative amount is a correction and needs a note. Refused once the day is closed   |
| `admin_close_cod_day(p_rider_user_id, p_date, p_reason)`                    | Stores collected, deposited and variance. A non-zero variance needs a reason                      |
