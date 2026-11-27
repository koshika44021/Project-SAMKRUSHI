-- =============================================================================
-- DEV-ONLY customer reference data (ADR-0013, founder decisions 23–24).
-- Everything here is SYNTHETIC and must never be loaded in production:
-- a fictitious "DEV Zone", test-only PIN codes (9990xx), generated slots and
-- placeholder contact strings. Real zones, PINs, slots and contacts are
-- entered by staff before launch.
-- =============================================================================

insert into public.service_zones (id, code, name, status, is_test) values
  ('5eed0000-0000-4000-8000-0000000000e1', 'DEV-ZONE', 'DEV Zone (synthetic)', 'active', true),
  ('5eed0000-0000-4000-8000-0000000000e2', 'DEV-ZONE-PAUSED', 'DEV Paused Zone (synthetic)', 'suspended', true)
on conflict (id) do nothing;
update public.service_zones set suspension_message = 'DEV — deliveries paused (synthetic test zone)'
where id = '5eed0000-0000-4000-8000-0000000000e2' and suspension_message is null;

insert into public.zone_pin_codes (pin_code, zone_id) values
  ('999001', '5eed0000-0000-4000-8000-0000000000e1'),
  ('999002', '5eed0000-0000-4000-8000-0000000000e1'),
  ('999003', '5eed0000-0000-4000-8000-0000000000e1'),
  ('999009', '5eed0000-0000-4000-8000-0000000000e2')
on conflict (pin_code) do nothing;

-- Synthetic slots for the next 14 business dates: two windows per day,
-- cutoff 23:00 IST on the previous day, capacity 50 (all DEV placeholders).
insert into public.delivery_slots (zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity)
select '5eed0000-0000-4000-8000-0000000000e1', d::date, w.starts_at, w.ends_at,
       ((d::date - 1)::timestamp + time '23:00') at time zone 'Asia/Kolkata', 50
from generate_series(public.current_business_date() + 1, public.current_business_date() + 14, interval '1 day') d
cross join (values (time '06:00', time '08:00'), (time '08:00', time '10:00')) as w(starts_at, ends_at)
on conflict (zone_id, slot_date, starts_at) do nothing;

-- Customer-visible settings (get-app-config). Placeholders, not real contacts.
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('store.display_name', '"SAMKRUSHI (DEV)"', 'DEV placeholder store display name (founder decision pending).', true),
  ('support.contacts', '{"phone": "DEV — not real contact", "email": "DEV — not real contact", "hours": "DEV — not real hours"}',
   'DEV placeholder support contacts (founder decision pending).', true),
  ('feature.cod_enabled', 'false', 'COD disabled by default until the COD policy is approved.', true),
  ('payment.checkout_mode', '"hosted"', 'Razorpay Hosted/Standard Checkout first (ADR-0008).', true),
  ('app.min_supported_version', '{"android": "0.0.0", "ios": "0.0.0"}', 'DEV placeholder minimum supported app versions.', true),
  ('customer.max_addresses', '20', 'DEV placeholder: maximum saved addresses per customer (abuse guard).', false)
on conflict (key) do nothing;
