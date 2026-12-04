-- =============================================================================
-- DEV-ONLY Phase 8 seed (ADR-0016). Never run in production.
-- Production: set rate_limit.support in the Checkout settings page (ops
-- approval of the values first).
-- =============================================================================

insert into public.app_settings (key, value, description, is_customer_visible) values
  ('rate_limit.support',
   '{"cancelOrder": {"limit": 10, "windowSeconds": 60}, "createTicket": {"limit": 10, "windowSeconds": 300}, "addMessage": {"limit": 30, "windowSeconds": 60}, "uploadUrl": {"limit": 30, "windowSeconds": 60}, "accountDeletion": {"limit": 5, "windowSeconds": 300}}',
   'DEV placeholder rate limits for cancel-order, support tickets, messages, upload URLs and account deletion; ops approval before production.', false)
on conflict (key) do nothing;
