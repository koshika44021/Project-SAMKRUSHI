# Runbook: backups and restore (Phase 9)

Design: [ADR-0017](../adr/0017-notifications-reports-production-readiness.md) §5 (decision 57). ARCH §19.4.

## What must survive

| Data                                                                 | Where                                   | Backed up by                                   |
| -------------------------------------------------------------------- | --------------------------------------- | ---------------------------------------------- |
| Orders, payments, refunds, stock ledger, suppliers, customers, audit | Supabase Postgres (`public`, `private`) | Supabase daily backups / PITR (plan-dependent) |
| Accounts (customer phone sign-in, staff email)                       | Supabase Postgres (`auth`)              | Same                                           |
| Farmer photos, supply evidence, support photos, product images       | Supabase Storage buckets                | **Not** in database backups: see below         |
| Function secrets, Vault secrets                                      | Supabase project settings / Vault       | **Not** backed up: kept in the secrets list    |
| Code, migrations, configuration                                      | Git                                     | GitHub                                         |

## Hosted project (before launch)

1. **Choose the plan with backups.** Daily backups need a paid plan; Point-in-Time Recovery (PITR) is an add-on. Record the plan, retention and PITR window in the launch checklist. Founders decide the plan.
2. **Run the hosted restore drill (launch gate):**
   1. In the Supabase dashboard, restore the latest backup **into a new project** (never over production).
   2. Apply the function secrets and Vault secrets from the secrets list ([deployment runbook](deployment.md)).
   3. Compare: migration version (`select max(version) from supabase_migrations.schema_migrations`), row counts of `orders`, `payments`, `refunds`, `inventory_movements`, `product_batches`, `auth.users`, and one known order end to end in the admin.
   4. Record the date, the backup used, how long the restore took (your real recovery time) and the result in the launch checklist. Delete the scratch project.
3. **Storage objects:** buckets are not in database backups. Before launch decide (founders) between a scheduled copy of the buckets to another store (for example `rclone` to an R2/S3 bucket) and accepting the loss of photos in a disaster. Orders, payments and stock do not depend on photos.
4. **Repeat** the drill every quarter and after any major migration.

## Local drill

```bash
pnpm db:start
pnpm drill:restore          # add --keep to inspect the scratch database afterwards
```

`scripts/backup-drill.mjs` dumps `auth`, `public`, `private`, `storage` and the migration history from the local database (`pg_dump -Fc`), restores it into the scratch database `samkrushi_restore_drill` on the same server, and fails unless:

- `pg_restore` reports no errors;
- every table exists with a row count between the counts taken just before and just after the dump (scheduled jobs keep writing meanwhile);
- the content of `orders`, `order_items`, `payments`, `refunds`, `inventory_movements`, `product_batches`, `cod_deposits`, `operating_expenses` and `policy_versions` is identical;
- the migration version and the counts of RLS-enabled tables, RLS policies, functions, triggers and table grants match.

It prints the dump size and how long the dump and restore took. Last run (2026-12-04, local dev data): dump 5.7 s / 1.4 MB, restore 85 s, 82 tables, 2,285 rows: **passed**.

## Restoring production (disaster)

1. **Stop writes:** stop admin-web and disable the cron jobs (`select cron.unschedule(jobname) from cron.job where jobname like 'samkrushi-%'`). Customers can't order while the project is down anyway.
2. Restore with PITR to just before the incident, or the latest daily backup, **into a new project** if the old one is unusable.
3. Re-apply secrets (function secrets, Vault: `samkrushi_functions_url`, `samkrushi_cron_secret`, `samkrushi_delivery_otp_key`), redeploy functions, point admin-web and the app config at the new project if it changed.
4. Re-schedule the cron jobs (re-run the job section of the migrations or `cron.schedule` from them).
5. **Reconcile what happened after the restore point:** Razorpay dashboard payments and refunds (run `reconcile-payments`), COD cash collected by riders, deliveries made. Record each correction with a reason.
6. Write an incident note ([incidents runbook](incidents.md)).
