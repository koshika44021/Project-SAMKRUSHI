-- =============================================================================
-- DEV-ONLY fulfilment seed (Phase 7, ADR-0015). Never run in production.
-- Production: create the Vault secret `samkrushi_delivery_otp_key` (random,
-- >= 32 chars) and the rate limits via the Checkout settings page.
-- =============================================================================

select vault.create_secret('dev-only-delivery-otp-key-change-me-0123456789', 'samkrushi_delivery_otp_key',
                           'DEV: key for encrypting delivery codes (ADR-0010)')
where not exists (select 1 from vault.secrets where name = 'samkrushi_delivery_otp_key');

insert into public.app_settings (key, value, description, is_customer_visible) values
  ('rate_limit.delivery',
   '{"otpView": {"limit": 30, "windowSeconds": 60}, "otpConfirm": {"limit": 20, "windowSeconds": 60}}',
   'DEV placeholder rate limits for delivery-code views (customer) and confirmations (rider); ops approval before production.', false)
on conflict (key) do nothing;
