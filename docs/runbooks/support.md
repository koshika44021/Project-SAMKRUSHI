# Runbook: cancellations, support, account deletion and COD cash (Phase 8)

Design: [ADR-0016](../adr/0016-customer-orders-support-deletion-cod.md). Contract: [support API](../api-contracts/support.md). Prototype values: business decisions 42–49 (each **needs founder confirmation before production**).

## Cancellation requests (operations)

- Customers cancel **on their own** before picking starts (`pending_payment`, `confirmed`). Stock and the slot are released at once and a paid order is refunded in full automatically.
- Once picking has started (`processing`, `packed`) the app sends a **request**. It appears in **Orders › Cancellation requests** and on the order page.
  - **Approve:** the order is cancelled. Held stock is released, packed stock goes back to its batches, a rider assignment that hasn't left is closed, and the paid amount is refunded.
  - **Reject:** write a short note. The customer sees it on the order screen and the order continues.
- While a request is open, the rider can't mark the order out for delivery. Decide it before dispatch.
- Out for delivery and later: not cancellable. Use failed delivery → return (fulfilment runbook) if the customer refuses the order.

## Support inbox (support agents)

- **Support** lists open and waiting tickets. Filter by status or assignee, or search by ticket number, order number or customer name.
- **Reply to customer** is visible in the app. **Internal note** is for staff only and never reaches the app. Replying doesn't change the status: set "Waiting on customer" yourself when you need an answer.
- Set the status (open, waiting on customer, resolved, closed) and assign a ticket to yourself or another agent. A customer reply reopens a resolved ticket; a closed ticket takes no more replies, so close only when nothing is left to do.
- Photos open through a short-lived link (60 seconds). Don't download or forward them.
- Support can't change payments. For a refund or cancellation, open the linked order and ask operations or finance.
- **Family members** (release m2, ADR-0019) are visible only to the customer: no staff role can see their names or age groups, and the audit history leaves them out. If a customer asks about them, point them to the app's Family tab, where they can change or remove members (Member 1, the customer, stays). Deleting the account removes them.

## Account deletion requests (support agents, super_admin)

1. The customer re-verifies the phone with a code (app, or the public page `/delete-account`) and asks. Open orders or pending refunds block the request.
2. **Customers › Account deletions** lists requests (the sidebar's Customers item shows how many are waiting). Approve only when the row says "No open orders or refunds"; the database checks again.
3. Approving removes the name, phone, email, addresses, family members, support photos and message text, then closes sign-in. Orders, payments and refunds stay, without personal details.
4. If a step fails after the data was removed (photos or sign-in), the row stays **Processing**. Use **Finish** to retry.
5. Reject with a note the customer can read (for example, an unresolved dispute).

## COD cash (finance)

1. Open **COD cash** and pick the delivery date. Each rider shows deliveries, cash collected (recorded at delivery), cash deposited and the difference.
2. **Record cash** for each deposit. A correction is a negative amount with a note. Deposits are never edited or deleted.
3. **Close day** when the rider is settled. A difference needs a reason (for example, "rider pays the rest tomorrow"). A closed day takes no more deposits; record a later payment on the day it arrives.

## Production checklist

- **Confirm with founders:** decisions 42–47 (cancellation rules, topics, photo limits, contacts, deletion and retention, COD process) and decision 48 ("Refund cancelled").
- **Settings:** `rate_limit.support` (only in the dev seed), `support.attachment_policy`, real `support.contacts` (phone, email, hours) in **Settings › Store & contacts**.
- **Storage:** create the private bucket `support-attachments` (5 MB, JPEG/PNG/WebP) on the hosted project. The owner-read storage policy comes with the migration.
- **Store listing:** the public account deletion URL is `https://<admin domain>/delete-account` (Google Play data-deletion requirement).
- **Razorpay webhooks:** configure the webhook URL and secret once a hosted environment exists (decision 49).

## Local development

- Test numbers `+919999900001`–`04`, code `123456` (config.toml). `04` is kept for the public deletion page E2E test.
- Maestro `08-support` (after `06-checkout`): cancels a held order, starts a support chat and checks that account deletion is blocked while 06's order is active.
- Photos on the emulator: `adb push photo.jpg /sdcard/Pictures/`, then `adb shell am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Pictures/photo.jpg`. The system photo picker then lists it (no permission prompt).
