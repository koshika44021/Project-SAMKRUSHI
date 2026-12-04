# Runbook: incidents (Phase 9)

ARCH §19.3 and §19.5, decision 56. Start at **System health** (`/system-health`, super_admin, operations, finance): it shows what needs attention, worst first.

## First steps for any incident

1. **Note the time** and what people see (screenshots, order numbers, the request ID from an error page or log line).
2. **Contain:** stop the harm before fixing the cause (for example pause a cron job, switch SMS off, hold a batch).
3. **Never edit data directly in the database.** Use the admin actions (they check the rules and write the audit log). If no action exists, write down the exact change and get a second person to review it.
4. **Afterwards** write a short note: timeline, cause, customers affected, what was corrected, what prevents a repeat.

## System health checks

| Check                             | Severity | What to do                                                                                                                                |
| --------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Scheduled jobs not running        | Critical | See [Scheduled job failure](#scheduled-job-failure)                                                                                       |
| Failed job runs (24 h)            | Warning  | Read the error in the "Recent job failures" list, then the job's runbook. Jobs are idempotent: once fixed they catch up on the next run   |
| Orders awaiting payment past hold | Critical | `expire-reservations` isn't running: fix jobs first. Then [payment captured but order pending](#payment-captured-but-order-still-pending) |
| Batches with negative stock       | Critical | Stop packing from those batches; [stock mismatch](#stock-mismatch-or-oversell)                                                            |
| Open payment exceptions           | Warning  | Triage in Payment exceptions ([payments runbook](payments.md#payment-exception-triage-admin--payment-exceptions))                         |
| Refunds needing attention         | Warning  | `manual_review` or not submitted for over an hour ([payments runbook](payments.md#refunds))                                               |
| Failed notifications (24 h)       | Warning  | [Notifications runbook](notifications.md#common-problems). Orders are unaffected                                                          |
| Notifications waiting too long    | Warning  | The dispatcher is behind or not running ([notifications runbook](notifications.md#common-problems))                                       |
| Stock holds past expiry           | Warning  | `expire-reservations` should release these; check jobs                                                                                    |
| Open operations exceptions        | Warning  | Resolve in Exceptions ([inventory runbook](inventory.md#exceptions))                                                                      |
| COD days not closed (30 days)     | Warning  | Record deposits and close the day ([support runbook › COD cash](support.md#cod-cash-finance))                                             |
| Account deletions not finished    | Warning  | Use **Finish** in Account deletions ([support runbook](support.md#account-deletion-requests-support-agents-super_admin))                  |

With `SENTRY_DSN` set, unhandled admin-web and Edge Function errors also arrive in Sentry with the route and request ID (no request bodies or personal data).

## Scenarios (ARCH §19.5)

### Payment captured but order still pending

The customer paid but the order shows "awaiting payment". Usually a late webhook. `reconcile-payments` (every 5 minutes) asks Razorpay and confirms the order. If the hold had already expired, a `capture_after_release` payment exception appears: **Re-reserve** or **Refund** ([payments runbook](payments.md#payment-exception-triage-admin--payment-exceptions)).

### Duplicate payment or duplicate webhook

Duplicate webhooks are ignored (each provider event is stored once). A second capture for the same order raises `duplicate_capture`: refund the extra payment in the Razorpay dashboard, then **Resolve**.

### Customer payment failure

The order stays on hold until the hold expires (15 minutes, decision 30) and the customer gets a "payment didn't go through" push. They can retry from the order screen. After expiry the order is cancelled and the stock released automatically; nothing to do.

### Stock mismatch or oversell

1. Stop packing from the affected batch (**Hold** in Inventory & Batches).
2. Count it and record a **stock correction** with the reason ([inventory runbook](inventory.md#stock-corrections)).
3. Orders that can't be packed: pack short (the missing items are refunded automatically) or cancel with a reason.

### Supplier short delivery or rejected batch

Receive what actually arrived; record rejects on the receipt with a reason ([inventory runbook](inventory.md#daily-flow-operations-admin)). Short stock reduces availability; orders already placed follow the stock-mismatch steps.

### Product recall or quality complaint

**Recall** the batch in Inventory & Batches: it is removed from sale and the orders that received it are listed ([inventory runbook](inventory.md#hold-release-recall)). Contact those customers through support; refund through the order. Keep the complaint as a support ticket.

### Rider accident or failed delivery

Rider safety first. Mark the delivery **failed** with the reason; the order returns to the store and can be re-attempted or cancelled and refunded ([fulfilment runbook](fulfilment.md#daily-flow)). Cash the rider carried is settled in COD cash with a reason.

### COD mismatch

Record what was actually deposited and close the day with a reason for the difference ([support runbook › COD cash](support.md#cod-cash-finance)). Never edit deliveries to make the numbers match.

### Account deletion request

[Support runbook › Account deletion requests](support.md#account-deletion-requests-support-agents-super_admin).

### Data or security incident

1. **Contain:** deactivate affected staff accounts (Staff), and rotate any key that may be exposed:
   - Supabase: secret (service-role) key, then update admin-web and function secrets;
   - Razorpay: key secret and webhook secret (dashboard, then `supabase secrets set`);
   - `CRON_SECRET` (function secret and Vault `samkrushi_cron_secret` together);
   - delivery-code key (Vault `samkrushi_delivery_otp_key`, [fulfilment runbook](fulfilment.md#rotating-the-delivery-code-key));
   - SMS API key, Expo access token, Sentry DSN.
2. **Assess:** the audit log (Audit) shows who changed what; Supabase logs show API access. Note which personal data may be affected.
3. **Notify:** the founders decide, with counsel, on notifying customers and the Data Protection Board under the DPDP Act (launch checklist). Do not contact customers before that decision.
4. **Recover:** restore from backup only if data was destroyed or altered ([backup runbook](backup-restore.md)).

### Database restore or provider outage

| Provider down            | Effect                                                                         | What to do                                                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supabase                 | App and admin unavailable                                                      | Supabase status page. Keep the printed pick list and delivery sheet (manual contingency); record deliveries and cash on paper and enter them when back. Restore: [backup runbook](backup-restore.md) |
| Razorpay                 | Online checkout fails; captured payments are confirmed later by reconciliation | Nothing to change: holds expire and stock returns. Tell customers through support if it lasts                                                                                                        |
| Expo push / SMS provider | Customers miss updates                                                         | Orders unaffected; rows retry for ~15 minutes, then fail. Switch SMS off if it misbehaves ([notifications runbook](notifications.md#common-problems))                                                |
| Admin host               | Staff can't use the admin                                                      | Redeploy the last good build ([deployment runbook](deployment.md))                                                                                                                                   |

### Scheduled job failure

Jobs: `expire-reservations` (every minute), `reconcile-payments` (5 min), `expire-checkout-sessions` (5 min, SQL), `dispatch-outbox` (every minute), `sweep-orphan-objects` (daily, hosted). Each run is logged in `scheduled_job_runs`.

1. System health › "Recent job failures" shows the error.
2. **Nothing runs at all:** check the Vault secrets `samkrushi_functions_url` and `samkrushi_cron_secret` (missing → jobs silently skip), the function secret `CRON_SECRET` (must equal the Vault value), and `select * from cron.job_run_details order by start_time desc limit 20`.
3. **A function fails:** its logs (`job_failed`, with the request ID). Fix the cause; the next run catches up (jobs are idempotent and single-flight; a run stuck over 15 minutes is marked failed).
4. **Manual run:** `curl -X POST -H "x-cron-secret: $CRON_SECRET" https://<project>.supabase.co/functions/v1/<job>`.
