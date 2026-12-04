# Notifications, reports, policies and System health API (Phase 9)

Design: [ADR-0017](../adr/0017-notifications-reports-production-readiness.md). Shared contracts: `packages/shared/src/notifications.ts`, `reports.ts`, `csv.ts`, `error-reporting.ts`. Prototype values: business decisions 50–59. Runbooks: [notifications](../runbooks/notifications.md), [reports](../runbooks/reports.md).

## Push tokens (customer)

| Endpoint                   | Body                                                   | `data`                 |
| -------------------------- | ------------------------------------------------------ | ---------------------- |
| `POST register-push-token` | `{ token, platform: 'android' \| 'ios' }`              | `{ registered: true }` |
| `POST revoke-push-token`   | `{ token, reason?: 'logout' \| 'permission_revoked' }` | `{ revoked: boolean }` |

- Signed-in customers only (`401` otherwise). Rate limit `rate_limit.push` (`register`, `revoke`; prototype 10 per 5 minutes each).
- `token` must be an Expo push token (`ExponentPushToken[…]` / `ExpoPushToken[…]`, `EXPO_PUSH_TOKEN`). The token itself is never logged or audited (the audit row redacts it).
- Registering a token that belongs to another account **moves** it to the caller (the phone changed hands). Revoking only affects the caller's own token; an unknown token returns `revoked: false`.
- RPCs behind them: `customer_register_push_token(p_token, p_platform)`, `customer_revoke_push_token(p_token, p_reason)`.

**App behaviour** (`apps/mobile/src/features/notifications`): Android channel `orders`; the permission prompt once at first launch (decision 52); the token registered whenever a customer signs in and when Expo reports a new token; revoked with `permission_revoked` when the permission is found withdrawn on returning to the app, and with `logout` before signing out. A tap opens `/order/[id]` once the session is restored (`notificationTarget`).

## Notification outbox and dispatcher

Written by database triggers in the same transaction as the business change; nothing reads it back into orders or payments.

| Event              | Trigger                                                              | Channels (`notification.policy`) |
| ------------------ | -------------------------------------------------------------------- | -------------------------------- |
| `order_confirmed`  | `order_status_history` → `confirmed`                                 | push, sms                        |
| `out_for_delivery` | → `out_for_delivery`                                                 | push, sms                        |
| `delivered`        | → `delivered`                                                        | push, sms                        |
| `delivery_failed`  | → `delivery_failed`                                                  | push                             |
| `order_cancelled`  | → `cancelled`                                                        | push                             |
| `refund_processed` | `refunds.status` → `processed`                                       | push, sms                        |
| `payment_failed`   | `payments.last_attempt_failed_at` set while the order awaits payment | push                             |

- **Row:** `{ event_type, channel, user_id, order_id, dedupe_key, payload: { orderId, orderNumber }, status, attempt_count, next_attempt_at, last_error, provider_reference }`. `dedupe_key` = `event:subject:channel` (unique), so a repeated trigger is ignored.
- **Push message** (`pushMessage`): `{ title, body, data: { type, orderId }, channelId: 'orders', sound: 'default', priority: 'high' }`. The body names the order number only.
- **SMS** (`renderSmsTemplate`): `notification.sms_templates[event] = { templateId, text }`; the only variable is `{orderNumber}`. The adapter posts `{ to, templateId, variables: { orderNumber }, text }` with `Authorization: Bearer <SMS_API_KEY>`.
- **`POST dispatch-outbox`** (`x-cron-secret` only, pg_cron every minute, single-flight, logged in `scheduled_job_runs`): claims up to 100 due rows (and rows stuck in `processing` for 10 minutes), sends, records the outcome. `data: { claimed, sent, skipped, failed, retried, tokensDeactivated }`, or `{ skipped: true, reason: 'already running' }`.
- **Service RPCs** (service_role only): `service_claim_notifications(p_limit)` (`for update skip locked`, marks `processing`), `service_notification_recipient(p_user)` (active tokens + phone at send time), `service_finish_notification(p_id, p_outcome, p_error, p_reference)` (`sent` \| `retry` \| `failed` \| `skipped`; retries back off 1, 2, 4, 8 minutes, final failure after 5 attempts), `service_deactivate_push_token(p_token)` (Expo `DeviceNotRegistered`).
- **Expo tickets** (`classifyExpoTicket`): `ok` → sent; `DeviceNotRegistered` → token deactivated; `MessageTooBig`, `InvalidCredentials`, `MismatchSenderId` → failed (they won't fix themselves); `MessageRateExceeded` and anything else → retry. With `EXPO_ACCESS_TOKEN` set the request carries `Authorization: Bearer <token>`.

## Reports (finance_admin, super_admin)

All seven take `(p_from date, p_to date)`, IST business dates, `p_from ≤ p_to`, at most 366 days (`PT422` otherwise; `PT403` for other roles). Response schemas in `reports.ts`; amounts in paise.

| RPC                                  | `REPORTS` key        | Shape                                                                                                                                         |
| ------------------------------------ | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `admin_report_daily_sales`           | `daily-sales`        | `{ rows[date…], totals }`: delivered orders, items, discounts, fees, tax, refunds, net, cost, cost-missing lines, expenses, contribution, AOV |
| `admin_report_product_sales`         | `product-sales`      | `{ rows[product, skus[], quantity, sales, cost, margin, margin %] }`                                                                          |
| `admin_report_refunds_cancellations` | `refunds`            | `{ rows[date…], openRefunds, bySource }`                                                                                                      |
| `admin_report_payments`              | `payments`           | `{ rows[date: captured, refunded, net online, COD collected, gateway fees], openPaymentExceptions, pendingPayments }`                         |
| `admin_report_wastage`               | `wastage`            | `{ rows[date, product, kind, quantity, cost], totals }`                                                                                       |
| `admin_report_supplier_purchases`    | `supplier-purchases` | `{ rows[supplier: POs, ordered value, receipts, accepted value, reject lines, cost missing] }`                                                |
| `admin_report_repeat_customers`      | `repeat-customers`   | `{ customers, repeatCustomers, repeatRatePercent, newCustomers, returningCustomers, distribution }` (counts only)                             |

Definitions: decision 53 and the [reports runbook](../runbooks/reports.md).

**CSV** (admin-web `GET /reports/csv?report=&from=&to=`, same roles, `403` otherwise, `no-store`): the same columns as the page, a totals row where the report has one, money as rupees with two decimals (`paiseToDecimal`), CRLF line ends. `csvCell` quotes `"`, `,` and line breaks and prefixes text starting with `=`, `+`, `-`, `@`, tab or CR with `'` (formula injection), except plain numbers.

## Expenses (finance_admin, super_admin)

`admin_record_expense(p_date, p_category, p_amount_paise, p_note, p_request_id)` → `{ id }`. Categories `packaging`, `labour`, `delivery`, `gateway_fees`, `other`; non-zero amount; a negative amount (correction) needs a note of 3+ characters; the date is today or up to 400 days back. `operating_expenses` is append-only (no update/delete for anyone) and audited; finance and super_admin read it directly (RLS).

## Policies and legal pages

- `admin_publish_policy(p_type, p_title, p_body_markdown, p_reason, p_request_id)` (super_admin, reason required) → `{ id, type, version }`. `p_type`: the five `PUBLISHABLE_POLICIES` (`privacy`, `terms`, `refund`, `cancellation`, `delivery`) or `substitution` (not shown publicly yet); title 3–200 characters, text 20–100,000. Creates the next `policy_versions` row as `published` and retires the previous published one; versions are never edited.
- `service_published_policies()` (service_role only) → `[{ type, version, title, bodyMarkdown, effectiveFrom }]`. The public pages read it from server code, never from the browser.
- Public pages (`LEGAL_PAGES`): `/privacy-policy`, `/terms`, `/refunds-and-cancellations`, `/delivery-policy`, plus `/contact` and `/delete-account`. Rendered dynamically; the text is shown as text (headings, lists, paragraphs; no HTML). Without a published version: `PENDING_LEGAL_TEXT`.
- `get-app-config` already returns the published policy versions; the app's policy screen opens `EXPO_PUBLIC_WEB_BASE_URL` + the page path (`legalPageUrl`).

## System health

`admin_system_health()` (super_admin, operations_admin, finance_admin; `PT403` otherwise) → `systemHealthSchema`:

- `checks[]`: `{ key, count, severity: 'ok' | 'warning' | 'critical' }` for `HEALTH_CHECKS` (jobs not running, job failures, payments stuck, negative stock, open payment exceptions, refunds needing attention, failed notifications, notification backlog, overdue reservations, open operations exceptions, unclosed COD days, stuck deletions);
- `notificationsToday { sent, pending, failed, skipped }`;
- `recentNotificationFailures[]` `{ at, event, channel, orderNumber, attempts, error }` and `recentJobFailures[]` `{ at, job, error }`. Counts and order numbers only: no names, phones or tokens.

`healthAlerts(health)` orders the non-OK checks worst first (System health page and the Overview badge).

## Error reporting (optional)

`sentryEnvelope(dsn, report)` builds a Sentry envelope request (`url`, `headers`, `body`) or returns `null` for a malformed DSN. `scrubErrorText` replaces email addresses, long numbers (phones, accounts), JWTs and other long token-like strings in messages. Used by admin-web `instrumentation.ts` (`onRequestError`) and the Edge Functions' `log('error')`; nothing is sent unless `SENTRY_DSN` is set.
