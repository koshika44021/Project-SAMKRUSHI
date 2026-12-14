# Runbook: checkout, payments and refunds (Phase 6)

Design: [ADR-0014](../adr/0014-checkout-orders-payments.md). Contract: [checkout API](../api-contracts/checkout.md).

## Before production (founder/ops sign-off)

All prototype values (business decisions 27–37) are settings, edited in the admin **Settings › Fees & limits** page (`/settings/checkout`, called Checkout settings before M2-2; super_admin, with a reason, audited). Finance staff see payments and refunds in **Payments & refunds** (Payments and Refunds tabs, read-only; refunds are still started from the order). Confirm or change each one:

- delivery fee;
- minimum order;
- tax display;
- 15-minute hold;
- cancellation and refund policy;
- COD.

These keys are **dev-seed only** and must be set in production, otherwise checkout fails closed:

- `checkout.quote_ttl_seconds`
- `payment.status_check_min_interval_seconds`
- `rate_limit.checkout`

**Razorpay:**

1. Activate the account (KYC) and enable the payment methods.
2. Turn on **automatic capture**. Authorized-but-uncaptured payments are only counted by reconciliation.
3. Add a webhook to `https://<project>.supabase.co/functions/v1/razorpay-webhook` for `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed` and `refund.failed`.

**Function secrets** (`supabase secrets set`):

- `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
- `APP_ENV=production`
- `PAYMENT_PAGE_BASE_URL=https://<application domain>`
- `APP_RETURN_URLS=samkrushi://checkout/return`
- `CRON_SECRET`

Do **not** set `RAZORPAY_API_BASE_URL`: production refuses anything except api.razorpay.com.

**admin-web env:** set `RAZORPAY_KEY_ID` and `APP_ENV=production`. Never set `RAZORPAY_CHECKOUT_SIMULATOR`.

**Vault** (for pg_cron): create the secrets `samkrushi_functions_url` (`https://<project>.supabase.co/functions/v1`) and `samkrushi_cron_secret`. Without them the jobs silently skip.

**Payment page domain:** the hosted page runs on the application domain (decision 28). Android App Links for that domain still need `assetlinks.json`.

## Local development

```bash
pnpm db:start && pnpm dev:storefront
pnpm exec supabase functions serve --env-file supabase/functions/.env   # copy the payment block from .env.example
pnpm dev:payments                          # tools/razorpay-mock on :54399 (sends signed webhooks)
cd apps/admin-web && pnpm build && pnpm start   # payment page on :3000 (simulator via .env.local)
adb reverse tcp:3000 tcp:3000 && adb reverse tcp:8081 tcp:8081
```

- **Scheduled jobs:** the dev seed stores the local functions URL in Vault, so pg_cron runs `expire-reservations` (every minute) and `reconcile-payments` (every 5 minutes) automatically.
- **Mock test controls:**
  - `POST :54399/_dev/fail-next {pathPattern,status}` injects provider failures;
  - `POST :54399/_dev/orders/<id>/pay {outcome}` pays an order;
  - `GET :54399/_dev/state` shows the mock's state.

## Jobs

| Job                        | Schedule            | Run log              |
| -------------------------- | ------------------- | -------------------- |
| `expire-reservations`      | `* * * * *`         | `scheduled_job_runs` |
| `reconcile-payments`       | `*/5 * * * *`       | `scheduled_job_runs` |
| `expire-checkout-sessions` | `*/5 * * * *` (SQL) | `scheduled_job_runs` |

- **Schedules:** change with `select cron.alter_job(jobid, schedule := '...') from cron.job where jobname = 'samkrushi-...'`.
- **Single-flight:** a run older than 15 minutes without a finish is marked failed.
- **Failure:** check `scheduled_job_runs.error` and the function logs (`job_failed`). The jobs are idempotent; re-running them is safe.
- **Manual run:** `curl -X POST -H "x-cron-secret: $CRON_SECRET" https://<project>.supabase.co/functions/v1/reconcile-payments?minAgeSeconds=0`.

## Payment exception triage (admin → Payment exceptions)

An open exception blocks automatic changes on its order. Finance or super_admin resolves each one with a note; every action is audited.

| Type                                   | What to do                                                                                                                                               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `capture_after_release`                | The customer paid after the hold expired. **Re-reserve** if stock and slot allow (the order is confirmed again), otherwise **Refund**                    |
| `amount_mismatch`, `currency_mismatch` | Check the payment in the Razorpay dashboard, then **Refund** it, or resolve with a note                                                                  |
| `duplicate_capture`                    | A second payment for one order. Refund the extra payment in the Razorpay dashboard, then **Resolve**                                                     |
| `unknown_provider_order`               | A capture for a Razorpay order SAMKRUSHI doesn't know (another integration, or a manual dashboard order). Investigate in the dashboard, then **Resolve** |
| `refund_mismatch`                      | A refund event doesn't match our record. Compare in the dashboard, then **Resolve**                                                                      |

## Refunds

- **States:** `requested`, then `pending` (submitted), then `processed` (provider confirmed) or `failed`.
- **Unknown outcome:** a timeout or 5xx becomes `manual_review`. Check the Razorpay dashboard before pressing **Check / submit** on the order. Submission first looks for an existing provider refund carrying our id, so it never refunds twice.
- **Automatic refunds:** a staff cancellation of a paid order creates a full refund automatically (`refund.policy`). If the submission fails, reconciliation submits it within 5 minutes.
- **Display:** customers see a refund as completed only after Razorpay confirms it.
