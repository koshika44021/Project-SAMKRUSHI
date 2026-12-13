# Runbook: deployment and environments (Phase 9)

Design: [ADR-0017](../adr/0017-notifications-reports-production-readiness.md) §7 (decision 59). ARCH §19.1–§19.2. **No hosting, store or messaging accounts exist yet**: this is the plan to follow once they do. The pipelines are in place but switched off (`DEPLOY_ENABLED`).

## Environments

| Environment | Supabase project       | Payments               | Admin website         | App build                    |
| ----------- | ---------------------- | ---------------------- | --------------------- | ---------------------------- |
| Local       | `supabase start`       | `tools/razorpay-mock`  | `pnpm start` on :3000 | Dev client APK + Metro       |
| Staging     | `samkrushi-staging`    | Razorpay **test** keys | Host to be chosen     | EAS `preview` (internal APK) |
| Production  | `samkrushi-production` | Razorpay **live** keys | Host to be chosen     | EAS `production` (Play AAB)  |

Never point a staging build at production, and never test live payments or account deletion in production.

## Pipelines (`.github/workflows`)

| Workflow             | Trigger                                                             | What it does                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml`             | Every push to `main`/`release-*` and every PR                       | Lint, typecheck, unit tests, build; migrations from empty + pgTAP + db lint + types; integration + admin E2E                                       |
| `deploy.yml`         | Push to `release-*` → staging; manual **Run workflow** → production | Waits for CI on the same commit; `supabase db push`, function secrets, `supabase functions deploy`; builds admin-web and uploads it as an artifact |
| `mobile-release.yml` | Manual only                                                         | EAS build (`preview` or `production`) and, optionally, submit to the Play internal track                                                           |

**Switches** (GitHub › Settings › Secrets and variables › Actions):

- Repository variable `DEPLOY_ENABLED=true` turns on `deploy.yml`. Without it every deploy job is skipped.
- Repository variable `MOBILE_RELEASE_ENABLED=true` turns on `mobile-release.yml`.
- GitHub **environments** `staging` and `production` hold the secrets below. Give `production` **required reviewers** (founders) so a production deploy waits for approval (ARCH §19.2).

## Secrets list

Keep the real values in a password manager owned by the founders, never in Git. Each line says where the value lives.

**GitHub environment secrets (`staging`, `production`):**

| Secret                                 | Used for                                                               |
| -------------------------------------- | ---------------------------------------------------------------------- |
| `SUPABASE_ACCESS_TOKEN`                | Supabase CLI login (a personal access token of a deploy account)       |
| `SUPABASE_PROJECT_REF`                 | The project to deploy to                                               |
| `SUPABASE_DB_PASSWORD`                 | `supabase db push`                                                     |
| `FUNCTION_SECRETS_ENV`                 | The whole Edge Function secrets file (below), one `KEY=value` per line |
| `NEXT_PUBLIC_SUPABASE_URL`             | admin-web build                                                        |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | admin-web build                                                        |
| `EXPO_TOKEN`                           | EAS builds (`mobile-release.yml`)                                      |

**Edge Function secrets** (`FUNCTION_SECRETS_ENV`, applied with `supabase secrets set --env-file`):

| Key                                                                 | Notes                                                                                       |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `APP_ENV`                                                           | `staging` or `production`                                                                   |
| `PUBLIC_SUPABASE_URL`                                               | `https://<ref>.supabase.co`                                                                 |
| `ALLOWED_ORIGINS`                                                   | The admin website origin                                                                    |
| `CRON_SECRET`                                                       | 32+ random characters; the **same** value goes into Vault `samkrushi_cron_secret`           |
| `ORPHAN_GRACE_SECONDS`                                              | `86400` unless the founders decide otherwise                                                |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | Test keys on staging, live keys on production. **Never** set `RAZORPAY_API_BASE_URL`        |
| `PAYMENT_PAGE_BASE_URL`                                             | `https://<admin domain>` (hosted payment page)                                              |
| `APP_RETURN_URLS`                                                   | `samkrushi://checkout/return` (production), `samkrushi-preview://checkout/return` (staging) |
| `EXPO_ACCESS_TOKEN`                                                 | Only if Expo enhanced push security is on. **Never** set `EXPO_PUSH_URL`                    |
| `SMS_PROVIDER`, `SMS_API_URL`, `SMS_API_KEY`                        | `none` until a provider is chosen ([notifications runbook](notifications.md))               |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT`                                  | Optional                                                                                    |

`SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are injected by Supabase; don't set them.

**Supabase Vault** (SQL editor, once per project; pg_cron reads them):

| Name                         | Value                                                          |
| ---------------------------- | -------------------------------------------------------------- |
| `samkrushi_functions_url`    | `https://<ref>.supabase.co/functions/v1`                       |
| `samkrushi_cron_secret`      | Same as `CRON_SECRET`                                          |
| `samkrushi_delivery_otp_key` | 32+ random bytes, base64 ([fulfilment runbook](fulfilment.md)) |

```sql
select vault.create_secret('<value>', 'samkrushi_functions_url');
```

**Admin website host** (when chosen): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_FUNCTIONS_URL`, `APP_ENV=production`, `RAZORPAY_KEY_ID` (public key id), optional `SENTRY_DSN`/`SENTRY_ENVIRONMENT`. **Never** `RAZORPAY_CHECKOUT_SIMULATOR` or `RAZORPAY_API_BASE_URL`. Also `TECH_SUPPORT_PHONE` (E.164), the number the dashboard Help button shows (decision 94); replace the placeholder +919999999992 with the real number before launch.

**EAS** (expo.dev › project › Environment variables, per environment): `ANDROID_APPLICATION_ID`, `IOS_BUNDLE_IDENTIFIER`, `APP_DISPLAY_NAME`, `APP_SCHEME`, `EAS_PROJECT_ID`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_WEB_BASE_URL`, file variable `GOOGLE_SERVICES_JSON`. The Play upload key is managed by EAS credentials.

## First-time setup of a hosted environment

Do staging first, end to end, then repeat for production.

1. **Supabase:** create the project (region close to Hyderabad, for example Mumbai `ap-south-1`); choose the plan with backups ([backup runbook](backup-restore.md)). Enable the `pg_cron` and `pg_net` extensions (Database › Extensions).
2. **Auth:** phone sign-in with an SMS provider for OTPs (Supabase Auth › Providers › Phone); disable email sign-up for customers; set the password policy (lower, upper, digit; minimum 12) for staff; site URL = admin domain.
3. **Schema:** run `deploy.yml` (or locally `supabase link --project-ref <ref>` then `supabase db push`). Never run the dev seed (`supabase/seed/*`) on a hosted project.
4. **Settings the migrations don't create** (they come only from the dev seed, which never runs on a hosted project):
   - In the admin (**Settings › Fees & limits**, super_admin, with a reason): `checkout.quote_ttl_seconds`, `payment.status_check_min_interval_seconds`, `notification.sms_templates`.
   - In the admin (**Settings › Store & contacts**, super_admin, with a reason; since M2-2): the store name (`store.display_name`) and the support phone, email and hours (`support.contacts`). Both are created as customer-visible.
   - **Delivery area:** create each service zone with SQL (`insert into public.service_zones (code, name) values ('<CODE>', '<founder-approved name>');`; the change is audited). Then add its PIN codes in **Settings › Service zones & PINs** and its slots in **Settings › Delivery slots** (super_admin or operations, with a reason). **Settings › Pause deliveries** pauses one zone or all of them with a message for customers.
   - With SQL (no admin editor yet; the change is audited): `app.min_supported_version` (`{"android": "0.1.0", "ios": "0.1.0"}`), `customer.max_addresses`. For example:

     ```sql
     insert into public.app_settings (key, value, description, is_customer_visible)
     values ('customer.max_addresses', '<founder-approved number>', 'Founder-approved address limit', true)
     on conflict (key) do update set value = excluded.value;
     ```

   - The migrations create the rest with prototype values (rate limits since Phase 9, decision 58); review them all. The payments, fulfilment, support and notifications runbooks list what to confirm.
5. **Storage:** create the private buckets listed in the [storage runbook](storage.md) and the `support-attachments` bucket ([support runbook](support.md)).
6. **Secrets:** function secrets and Vault (above). Then deploy functions (`deploy.yml`). **First deploy check:** the functions import the shared package through `supabase/functions/deno.json` (`../../packages/shared/src`); confirm in the deploy log that every function bundled, and that `health` and `get-app-config` answer.
7. **Jobs:** check `select jobname, schedule from cron.job` lists `samkrushi-expire-reservations`, `samkrushi-reconcile-payments`, `samkrushi-expire-checkout-sessions`, `samkrushi-dispatch-outbox`; schedule `sweep-orphan-objects` ([storage runbook](storage.md#orphan-sweep-master-131)). After a few minutes System health › "Scheduled jobs not running" must be 0.
8. **First super_admin:** [super-admin bootstrap runbook](super-admin-bootstrap.md).
9. **Razorpay webhook** (decision 49): dashboard › Webhooks › add `https://<ref>.supabase.co/functions/v1/razorpay-webhook`, secret = `RAZORPAY_WEBHOOK_SECRET`, events `payment.captured`, `payment.failed`, `order.paid`, `refund.created`, `refund.processed`, `refund.failed`. Send a test event and check `payment_events`.
10. **Admin website:** deploy the build artifact (or connect the host to the repo) with the env above; check `/api/health` and that every page sends the nonce CSP header.
11. **Smoke test on staging:** sign in to the admin, place a test order from a preview APK with the Razorpay test card, pack, assign, deliver with the code, refund part of it, check Reports and System health.
12. **Restore drill** on the hosted backup ([backup runbook](backup-restore.md)).

## Releasing

- **Database and functions:** merge to the release branch → staging deploys after CI passes. For production, open Actions › Deploy › **Run workflow** on the same commit and approve the `production` environment. Migrations are forward-only; a fix is a new migration.
- **Admin website:** deploy the artifact of the same run (or the host's build of the same commit).
- **Android app:** Actions › Mobile release › `production` build, submit to the internal track, test, then promote in Play Console ([Play Store guide](../release/play-store.md)). Raise `app.min_supported_version` (SQL, above) only when an old app version must stop working.
- **Rollback:** functions and admin website: redeploy the previous commit. Database: no down-migrations; write a corrective migration. App: halt the staged rollout in Play Console.
