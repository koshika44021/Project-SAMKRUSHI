# Runbook: customer notifications (Phase 9)

Design: [ADR-0017](../adr/0017-notifications-reports-production-readiness.md) §1. Contract: [notifications API](../api-contracts/notifications.md). Prototype values: business decisions 50–52 (each **needs founder confirmation before production**).

## What is sent

| Event                                       | Push | SMS |
| ------------------------------------------- | ---- | --- |
| Order confirmed                             | yes  | yes |
| Out for delivery                            | yes  | yes |
| Delivered                                   | yes  | yes |
| Delivery failed                             | yes  | —   |
| Order cancelled                             | yes  | —   |
| Refund processed                            | yes  | yes |
| Payment failed (while the order is on hold) | yes  | —   |
| Pack ends today (release m2, ADR-0021 §8)   | yes  | —   |

- The channel per event is the setting `notification.policy` (Settings › Fees & limits, super_admin). SMS text is `notification.sms_templates`: DEV placeholders until the templates are registered with DLT (decision 51). The pack reminder is push only (decision 68): the policy refuses an SMS for it.
- Content: the order number only. Never the delivery code, amounts, addresses or names. A push carries `{ type, orderId }` so a tap opens the order; the pack reminder opens Home instead.
- **Pack reminder:** when an order is delivered, each of its packs gets a last day (the delivery date + its days − 1, decision 102). The SQL job `samkrushi-pack-reminders` (every 15 minutes, logged in `scheduled_job_runs` as `pack-reminders`) queues one push per delivered pack whose last day is today, once the send time in `packs.reminder` has passed (8:30 AM, decision 83). Its text is the `title` (with `{pack}` replaced by the pack name) and `body` of that setting (design m2-app 14). With the policy's push switched off, due packs are marked as handled and nothing is sent.
- A notification never changes an order, payment or refund. If sending fails, the order is unaffected.

## How it works

1. A business change (status history row, refund processed, failed payment attempt) writes one `notification_outbox` row per channel in the same transaction. The dedupe key makes it idempotent.
2. pg_cron runs `dispatch-outbox` every minute (`samkrushi-dispatch-outbox`, logged in `scheduled_job_runs`). It claims due rows and sends them.
3. **Push:** the Expo push API, to every active device token of the customer. `DeviceNotRegistered` deactivates the token. No token → `skipped`.
4. **SMS:** the provider adapter (`SMS_PROVIDER=http`) posts `{ to, templateId, variables, text }` to `SMS_API_URL` with `SMS_API_KEY`. The phone is read at send time; an anonymised account has none → `skipped`.
5. **Retries:** 1, 2, 4, 8 minutes, then `failed` after 5 attempts.

## Watching it

- **System health** (`/system-health`): "Failed notifications (24 h)", "Notifications waiting too long" and today's sent/waiting/failed/skipped counts. The recent failures list shows the event, channel, order number and error (no phone numbers or tokens).
- The Overview badge appears when either check needs attention.

## Common problems

| Symptom                                | Check                                                                                                                                                                                             |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Everything waiting, nothing sent       | Is `dispatch-outbox` running? System health › "Scheduled jobs not running". Check the Vault secrets `samkrushi_functions_url` and `samkrushi_cron_secret`, then the function logs (`job_failed`). |
| Push failing with `InvalidCredentials` | FCM credentials missing or wrong in Expo (EAS › Credentials › Android › FCM V1 service account key).                                                                                              |
| Push "skipped"                         | The customer has no active token: notifications denied on the phone, signed out, or the app has never registered (build without `EAS_PROJECT_ID`/`google-services.json`).                         |
| SMS failing with 4xx                   | Template ID or sender not approved (DLT), or the API key is wrong. Fix the template in Settings › Fees & limits; new events then use it. Already-failed rows are not resent.                      |
| SMS failing with 5xx/timeouts          | Provider outage. Rows retry automatically for about 15 minutes, then fail. Nothing else is affected.                                                                                              |
| Switch SMS off quickly                 | Set the function secret `SMS_PROVIDER=none` (rows become `skipped`), or remove `"sms"` from the events in `notification.policy`.                                                                  |

Failed rows are **not** resent automatically after the fifth attempt; a customer who missed an update can always see the order status in the app.

## Before production

- **Confirm with founders:** decisions 50–52 (events, channels, the permission prompt at first launch).
- **Push (Android):**
  1. Create a Firebase project and Android app with the approved application ID; download `google-services.json`.
  2. In EAS, upload it as the file environment variable `GOOGLE_SERVICES_JSON` (production and preview), and upload the FCM V1 service-account key under Credentials.
  3. Set `EAS_PROJECT_ID` (from `eas init`) so the app can request Expo push tokens.
  4. Optional: enable Expo "enhanced push security" and set the function secret `EXPO_ACCESS_TOKEN`.
  5. Do **not** set `EXPO_PUSH_URL` in production (the official Expo endpoint is the default).
- **SMS:** choose a provider (decision 51), register the sender ID and the four templates with DLT, then set `SMS_PROVIDER=http`, `SMS_API_URL` and `SMS_API_KEY`, and paste the approved template IDs and text into `notification.sms_templates`. If the provider's API differs from the generic `{ to, templateId, variables, text }` body, adapt `supabase/functions/_shared/notify.ts` (one function).
- **Settings:** `rate_limit.push` exists after the migration; review the values.

## Local development

```bash
pnpm dev:notify          # tools/notify-mock on :54398 (Expo push + SMS endpoints)
pnpm exec supabase functions serve --env-file supabase/functions/.env   # notification block from .env.example
```

- `GET :54398/_dev/messages` lists what was "sent"; `POST :54398/_dev/fail-next {target: push|sms, status, times?}` makes the next sends fail; `POST :54398/_dev/reset` clears it.
- The local dev APK has no FCM credentials and no EAS project id, so it registers no push token. The flow is covered by `tests/integration/src/notifications.test.ts` (outbox → dispatcher → mock) and the mobile unit tests (tap routing).
