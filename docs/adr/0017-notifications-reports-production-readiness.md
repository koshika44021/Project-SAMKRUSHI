# ADR-0017: Notifications, reports, legal pages and production readiness

- **Status:** Accepted
- **Date:** 2026-12-04
- **Deciders:** Founders (decisions 50–59, 2026-12-04, prototype values); engineering (design)

## Context

Master Phase 9 covers reports, the notification outbox and dispatcher, push tokens, public legal pages, monitoring, backups and the restore drill, runbooks and Android release 1 (master §10, §13.1, §13.8, §13.11; ARCH §12–§13, §19; ANDROID §6.3, §6.6; WEB_ADMIN §15). No hosting, store or messaging accounts exist yet, so everything is built and tested on the local stack, and the deploy steps are prepared as guides and gated pipelines.

## Decision

### 1. Notification outbox (decisions 50–52)

- **Tables:**
  - `notification_tokens`: the customer's Expo push tokens (`token` unique, `platform`, `is_active`, deactivation reason).
  - `notification_outbox`: one row per event and channel (`push` | `sms`), with `dedupe_key` unique, a minimal `payload` (`orderId`, `orderNumber`), `status` (`pending` | `processing` | `sent` | `failed` | `skipped`), attempts and `next_attempt_at`.
- **Enqueued in the same transaction** as the business change, by triggers:
  - `order_status_history` → `order_confirmed`, `out_for_delivery`, `delivered`, `delivery_failed`, `order_cancelled`;
  - `refunds.status` → `processed` → `refund_processed`;
  - `payments.last_attempt_failed_at` while the order awaits payment → `payment_failed`.
- **Channels per event** come from `notification.policy` (decision 50). The dedupe key (`event:subject:channel`) makes enqueueing idempotent.
- **Dispatcher:** Edge Function `dispatch-outbox`, scheduled every minute through pg_cron → pg_net (`x-cron-secret`), single-flight and recorded in `scheduled_job_runs`. It claims due rows with `for update skip locked`.
  - **Push:** Expo push API (`EXPO_PUSH_URL`, optional `EXPO_ACCESS_TOKEN`) to every active token of the customer. A `DeviceNotRegistered` ticket deactivates the token. No token → `skipped`.
  - **SMS:** a provider-neutral adapter (`SMS_PROVIDER=none|http`, `SMS_API_URL`, `SMS_API_KEY`). The request carries the phone (read from the profile at send time), the template ID and the variables from `notification.sms_templates` (DEV placeholders until DLT registration, decision 51). No phone (anonymised account) → `skipped`.
  - **Retries:** exponential backoff (1, 2, 4, 8 minutes), `failed` after 5 attempts.
- **A notification never changes business state.** Outbox rows reference orders but nothing reads them back.
- **Content:** shared `notifications.ts` holds the text. Push = title + body with the order number, `data = { type, orderId }` for the deep link. Never the delivery code, amounts, addresses or names.
- **Tokens:** `register-push-token` and `revoke-push-token` (owner, `rate_limit.push`). The app asks for permission at first launch (decision 52), registers when signed in and on token refresh, and revokes on logout.
- **Local:** `tools/notify-mock` (`pnpm dev:notify`, port 54398) implements the Expo push endpoint and the generic SMS endpoint, records messages and can fail on demand.

### 2. Reports and expenses (decisions 53–54)

- Read-only RPCs for finance_admin and super_admin over a date range of IST dates:
  - daily sales and estimated contribution;
  - product/SKU sales with product cost and gross margin;
  - refunds and cancellations;
  - online payments reconciliation;
  - wastage and damage;
  - supplier purchases;
  - repeat customers.
- **Product cost** = sum of `sale` movements of the order × the batch's `unit_cost_paise` (the PO's agreed cost). A sale from a batch without a cost is counted as **cost missing** and never estimated.
- `operating_expenses`: daily totals by category, append-only, corrections as negative rows with a note, audited. Contribution subtracts the expenses of the same day.
- admin-web `/reports` (tabs, date range, CSV export of each report) and `/reports/expenses`.

### 3. Public legal pages (decision 55)

- `/privacy-policy`, `/terms`, `/refunds-and-cancellations` (refund + cancellation), `/delivery-policy`, `/contact`. `/delete-account` already exists.
- They render the published `policy_versions` text, read on the server with the service role. Without it, they show "Content pending founder/legal approval".
- **Publishing:** super_admin uses **Settings › Policies**. `admin_publish_policy` creates the next version, publishes it and retires the previous one (versions stay immutable).
- The app's policy screen opens the web page.

### 4. Monitoring (decision 56)

- `admin_system_health()` (super_admin, operations, finance) returns counts with thresholds:
  - failed or stuck scheduled jobs;
  - failed and overdue notifications;
  - orders awaiting payment past their hold;
  - open payment exceptions;
  - refunds in `manual_review` or stuck `requested`;
  - expired-but-active reservations;
  - negative on-hand batches;
  - open operations exceptions;
  - unclosed COD days;
  - deletion requests stuck in `processing`.
- admin-web `/system-health` lists them. The Overview shows a badge when anything needs attention.
- **Optional Sentry:** with `SENTRY_DSN` set, admin-web (`instrumentation.ts` `onRequestError`) and the Edge Functions report unhandled errors through Sentry's envelope endpoint. Only the error type, message, route and request ID are sent (no bodies, no PII). Without the DSN nothing is sent.

### 5. Backups (decision 57)

- `docs/runbooks/backup-restore.md`. `pnpm drill:restore` dumps the local database, restores it into a scratch database and checks it: no restore errors, every table's row count, the content of the money and stock tables, the migration version, RLS policies, functions, triggers and grants.
- The hosted drill is a launch gate.

### 6. Rate limits (decision 58)

- Migration creates `rate_limit.staff_login`, `rate_limit.checkout`, `rate_limit.delivery`, `rate_limit.support` and `rate_limit.push` with the dev values when missing (`on conflict do nothing`).

### 7. Delivery pipeline and release (decision 59)

- `.github/workflows/deploy.yml`:
  - staging on pushes to the release branch;
  - production by manual dispatch with the `production` environment (required reviewers);
  - both gated by the repository variable `DEPLOY_ENABLED`;
  - Supabase migrations, functions and secrets through the CLI;
  - the admin website is built and uploaded as an artifact until a host is chosen.
- `.github/workflows/mobile-release.yml`: manual EAS build/submit.
- **Android:**
  - `expo-notifications` with the `orders` channel;
  - `POST_NOTIFICATIONS` is the only new permission;
  - production stays blocked until the application ID is approved (ADR-0009).
- **iOS** plan: `docs/release/ios-release-plan.md`.

## Consequences

- Notification delivery failures are visible (System health) but never affect orders or payments.
- Reports are only as good as the recorded costs: POs without an agreed cost show "cost missing".
- **Production needs:**
  - an SMS provider and DLT templates;
  - FCM credentials for push (Expo);
  - legal text;
  - hosting accounts;
  - the hosted restore drill;
  - founder confirmation of decisions 50–59.

## References

- Master §10 Phase 9, §13.1, §13.7, §13.8, §13.11; ARCH §7.10, §12, §13, §19; ANDROID §6.3, §6.6; WEB_ADMIN §15–§17
- ADR-0009, ADR-0014, ADR-0016
