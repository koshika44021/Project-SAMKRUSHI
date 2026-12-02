-- =============================================================================
-- DEV-ONLY checkout seed (Phase 6, ADR-0014). Never run in production.
--
-- The founder-approved PROTOTYPE values (delivery fee, minimum order, tax
-- mode, 15-minute hold, cancellation/refund policy, COD off) are in the
-- migration. These are technical placeholders that need ops approval before
-- production; checkout fails closed without them.
-- =============================================================================

insert into public.app_settings (key, value, description, is_customer_visible) values
  ('checkout.quote_ttl_seconds', '600',
   'DEV placeholder: how long a checkout quote stays valid (ops approval before production).', false),
  ('payment.status_check_min_interval_seconds', '10',
   'DEV placeholder: minimum gap between provider status lookups per order (ops approval before production).', false),
  ('rate_limit.checkout',
   '{"quote": {"limit": 60, "windowSeconds": 60}, "createOrder": {"limit": 20, "windowSeconds": 60}, "resumePayment": {"limit": 20, "windowSeconds": 60}, "orderStatus": {"limit": 240, "windowSeconds": 60}}',
   'DEV placeholder rate limits per customer (master §13.7; ops approval before production).', false)
on conflict (key) do nothing;

-- Scheduled jobs call the local Edge Functions through the host gateway.
-- Matches CRON_SECRET in supabase/functions/.env.example (dev value only).
select vault.create_secret('http://host.docker.internal:54321/functions/v1', 'samkrushi_functions_url',
                           'DEV: Edge Functions base URL for pg_cron jobs')
where not exists (select 1 from vault.secrets where name = 'samkrushi_functions_url');
select vault.create_secret('dev-only-cron-secret-change-me', 'samkrushi_cron_secret',
                           'DEV: x-cron-secret for pg_cron jobs')
where not exists (select 1 from vault.secrets where name = 'samkrushi_cron_secret');

-- DEV policy text summarising the prototype decisions (legal review pending).
insert into public.policy_versions (policy_type, version_number, title, body_markdown, status, effective_from, published_at)
values
  ('cancellation', 1, 'Cancellation policy (DEV prototype)',
   E'**DEV prototype text — not approved by legal.**\n\nYou can cancel an order before we start preparing it. After that it can no longer be cancelled.',
   'published', now(), now()),
  ('refund', 1, 'Refund policy (DEV prototype)',
   E'**DEV prototype text — not approved by legal.**\n\nIf a paid order is cancelled, the full amount is refunded to the original payment method through Razorpay.',
   'published', now(), now())
on conflict (policy_type, version_number) do nothing;
