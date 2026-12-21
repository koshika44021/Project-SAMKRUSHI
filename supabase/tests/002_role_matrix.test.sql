-- Role matrix (WEB_ADMIN §3, ADR-0005): read visibility per role and table,
-- write denial for every client role, RPC authorization, viewer masking.
begin;
\ir _helpers.psql
select * from no_plan();

-- ---------------------------------------------------------------- fixtures
create temporary table actors (label text primary key, user_id uuid);
grant select on actors to anon, authenticated, service_role;

insert into actors values
  ('super_admin',      tests.create_user('super',    '{super_admin}',      true)),
  ('operations_admin', tests.create_user('ops',      '{operations_admin}', true)),
  ('finance_admin',    tests.create_user('finance',  '{finance_admin}',    true)),
  ('dispatch_admin',   tests.create_user('dispatch', '{dispatch_admin}',   true)),
  ('support_agent',    tests.create_user('support',  '{support_agent}',    true)),
  ('rider',            tests.create_user('rider',    '{rider}',            true)),
  ('viewer',           tests.create_user('viewer',   '{viewer}',           true)),
  ('customer',         tests.create_user('customer', '{customer}',         false)),
  ('inactive_ops',     tests.create_user('inactive', '{operations_admin}', true, false)),
  ('staff_no_role',    tests.create_user('norole',   '{}',                 true)),
  ('anon',             null);

insert into public.profiles (id, full_name) select user_id, 'Customer' from actors where label = 'customer';

insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000000c1', 'dev-cat', 'DEV Category');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable)
  values ('00000000-0000-0000-0000-0000000000a1', 'DEV-A', '00000000-0000-0000-0000-0000000000c1',
          'DEV Product A', 'dev-product-a', 'kg', true);
insert into public.product_skus (product_id, sku_code, label, pack_quantity, sale_unit, price_paise)
  values ('00000000-0000-0000-0000-0000000000a1', 'DEV-A-1KG', '1 kg', 1, 'pack', 100);
insert into public.product_images (product_id, storage_key, alt_text)
  values ('00000000-0000-0000-0000-0000000000a1', 'products/dev-a.webp', 'DEV image');
-- M2-4 (ADR-0020): one IFCT reference food and the product's values from it.
insert into public.ifct_foods (code, name, food_group, energy_kj, protein_g, fat_g, carbohydrate_g, fibre_g,
  calcium_mg, iron_mg, magnesium_mg, potassium_mg, vitamin_c_mg, folate_ug, beta_carotene_ug, data_version)
  values ('Z901', 'RM test food', 'Other Vegetables', 100, 1, 0.5, 4, 2, 20, 1, 15, 200, 10, 20, 100, 'RM test data');
insert into public.product_nutrition (product_id, source, ifct_code, energy_kcal, protein_g, fat_g, carbohydrate_g, data_version)
  values ('00000000-0000-0000-0000-0000000000a1', 'ifct_2017', 'Z901', 23.9, 1, 0.5, 4, 'RM test data');

insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000000f1', 'SAM-FRM-900001', 'DEV Farmer One', 'farmer', 'active');
insert into public.farmer_profiles (supplier_id, land_area_value, land_area_unit, photo_storage_key)
  values ('00000000-0000-0000-0000-0000000000f1', 2.5, 'acre', 'farmers/dev-photo.webp');
insert into public.supplier_contacts (supplier_id, contact_type, phone_e164)
  values ('00000000-0000-0000-0000-0000000000f1', 'primary', '+919900001234');

insert into public.supply_confirmation_sources (code, label) values ('dev_phone_call', 'DEV phone call');
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
  select '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000a1',
         public.current_business_date() + 1, 10, 'kg', 'dev_phone_call', user_id, now()
  from actors where label = 'super_admin';

insert into public.app_settings (key, value, description) values ('dev.example', '1', 'DEV example setting');
insert into public.scheduled_job_runs (job_name, status, finished_at) values ('dev-job', 'succeeded', now());
insert into public.policy_versions (policy_type, version_number, title, body_markdown)
  values ('delivery', 1, 'DEV delivery policy', 'Content pending founder/legal approval');

-- Procurement / inventory fixtures (Phase 4) on a separate product so the
-- availability assertions below are unaffected. Inserted as the owner, in
-- the order the line guards allow (lines only while the document is draft).
insert into public.products (id, product_code, category_id, name, slug, base_unit)
  values ('00000000-0000-0000-0000-0000000000a2', 'DEV-INV', '00000000-0000-0000-0000-0000000000c1', 'DEV Inventory', 'dev-inv', 'kg');
insert into public.purchase_orders (id, po_number, supplier_id, expected_date)
  values ('00000000-0000-0000-0000-0000000000b1', 'RM-PO-1', '00000000-0000-0000-0000-0000000000f1', public.current_business_date());
insert into public.purchase_order_lines (id, purchase_order_id, line_number, product_id, ordered_quantity, unit)
  values ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b1', 1, '00000000-0000-0000-0000-0000000000a2', 5, 'kg');
update public.purchase_orders set status = 'sent', sent_at = now() where id = '00000000-0000-0000-0000-0000000000b1';
insert into public.goods_receipts (id, receipt_number, purchase_order_id, supplier_id, received_by)
  select '00000000-0000-0000-0000-0000000000b3', 'RM-GRN-1', '00000000-0000-0000-0000-0000000000b1',
         '00000000-0000-0000-0000-0000000000f1', user_id from actors where label = 'super_admin';
insert into public.goods_receipt_lines (id, goods_receipt_id, purchase_order_line_id, product_id, received_quantity, accepted_quantity)
  values ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-0000000000b2',
          '00000000-0000-0000-0000-0000000000a2', 5, 5);
update public.goods_receipts set status = 'posted', posted_at = now(),
       posted_by = (select user_id from actors where label = 'super_admin')
 where id = '00000000-0000-0000-0000-0000000000b3';
insert into public.product_batches (id, batch_code, product_id, supplier_id, goods_receipt_line_id, received_at, initial_quantity, status, status_reason)
  values ('00000000-0000-0000-0000-0000000000b5', 'RM-B-1', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000f1',
          '00000000-0000-0000-0000-0000000000b4', now(), 5, 'recalled', 'DEV recall');
insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta)
  values ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-0000000000a2', 'receipt', 5);
insert into public.inventory_reservations (product_id, business_date, quantity, status)
  values ('00000000-0000-0000-0000-0000000000a2', public.current_business_date(), 1, 'released');
insert into public.product_recalls (id, recall_number, reason) values ('00000000-0000-0000-0000-0000000000b6', 'RM-RC-1', 'DEV recall');
insert into public.product_recall_batches (recall_id, batch_id)
  values ('00000000-0000-0000-0000-0000000000b6', '00000000-0000-0000-0000-0000000000b5');
insert into public.operations_exceptions (exception_type, product_id) values ('supply_shortfall', '00000000-0000-0000-0000-0000000000a2');

-- Phase 5 fixtures: one test zone, PIN, slot and a customer address.
insert into public.service_zones (id, code, name, is_test) values ('00000000-0000-0000-0000-0000000000d1', 'RM-ZONE', 'RM test zone', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999801', '00000000-0000-0000-0000-0000000000d1');
insert into public.delivery_slots (zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity)
  values ('00000000-0000-0000-0000-0000000000d1', public.current_business_date() + 1, '06:00', '08:00', now() + interval '1 day', 10);
insert into public.customer_addresses (user_id, recipient_name, contact_phone, line1, locality, city, state, pin_code, serviceability, zone_id, is_default)
  select user_id, 'RM Customer', '+919900001111', 'RM line one', 'RM Locality', 'RM City', 'RM State', '999801', 'serviceable',
         '00000000-0000-0000-0000-0000000000d1', true
  from actors where label = 'customer';
-- M2-3: the customer's profile above already added its Member 1 (household_members).
-- M2-5 (ADR-0021): one order of the customer with one pack, inserted as the owner.
insert into public.orders (id, order_number, user_id, payment_status, payment_method, subtotal_paise,
  delivery_fee_paise, tax_mode, tax_configured, total_paise, zone_id, delivery_slot_id, delivery_date,
  slot_starts_at, slot_ends_at, shipping_address_snapshot, idempotency_key, request_fingerprint)
select '00000000-0000-0000-0000-0000000000e1', 'RM-ORD-1', a.user_id, 'pending', 'online', 100, 0, 'inclusive', false, 100,
       s.zone_id, s.id, s.slot_date, s.starts_at, s.ends_at, '{}'::jsonb, 'rm-order-idempotency-01', repeat('a', 64)
from actors a cross join public.delivery_slots s
where a.label = 'customer' and s.zone_id = '00000000-0000-0000-0000-0000000000d1';
insert into public.order_day_packs (order_id, position, day_pack_code, name_snapshot, days_snapshot, item_count, subtotal_paise)
  values ('00000000-0000-0000-0000-0000000000e1', 1, 'three_day', '3-day pack', 3, 1, 100);
-- M2-6 (ADR-0022 §6): the customer's wallet with one entry, through the only writer.
select private.wallet_post(user_id, 'milk_day_cancelled', 3400) from actors where label = 'customer';
-- M2-6 (ADR-0022 §2): a milk size with its daily limit and a booked bottle.
insert into public.products (id, product_code, category_id, name, slug, base_unit, quantity_precision, kind, is_listable)
  select '00000000-0000-0000-0000-0000000000a3', 'DEV-RM-MILK', c.id, 'DEV RM Milk', 'dev-rm-milk', 'ml', 0, 'milk', true
  from public.categories c where c.code = 'milk';
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise)
  values ('00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000a3', 'DEV-RM-MILK-500', '500 ml', 500, 'bottle', 3400);
insert into public.milk_size_limits (sku_id, daily_limit) values ('00000000-0000-0000-0000-0000000000a4', 10);
select private.milk_count_change('00000000-0000-0000-0000-0000000000a4', public.current_business_date() + 1, 1);
-- M2-6 (ADR-0022 §3): the customer's milk booking with one day, inserted as the owner.
insert into public.milk_bookings (id, booking_number, user_id, product_id, status, address_snapshot, zone_id, first_date,
  last_date, days_count, bottles_count, subtotal_paise, wallet_paise, online_paise, idempotency_key, request_fingerprint,
  confirmed_at)
select '00000000-0000-0000-0000-0000000000e2', 'SAM-MLK-900001', a.user_id, '00000000-0000-0000-0000-0000000000a3',
       'confirmed', '{}'::jsonb, '00000000-0000-0000-0000-0000000000d1', public.current_business_date() + 1,
       public.current_business_date() + 1, 1, 1, 3400, 0, 3400, 'rm-milk-idempotency-01', repeat('b', 64), now()
from actors a where a.label = 'customer';
insert into public.milk_booking_days (booking_id, user_id, delivery_date, sku_id, size_label_snapshot, volume_ml, bottles,
  unit_price_paise, amount_paise)
select '00000000-0000-0000-0000-0000000000e2', a.user_id, public.current_business_date() + 1,
       '00000000-0000-0000-0000-0000000000a4', '500 ml', 500, 1, 3400, 3400
from actors a where a.label = 'customer';
-- M2-6 (ADR-0022 §5): a change of that day, and the day's dairy list.
insert into public.milk_day_changes (user_id, product_id, delivery_date, from_sku_id, from_bottles, from_paise, to_sku_id,
  to_bottles, to_paise, credit_paise, from_day_ids, status, idempotency_key, request_fingerprint, applied_at)
select a.user_id, '00000000-0000-0000-0000-0000000000a3', public.current_business_date() + 1,
       '00000000-0000-0000-0000-0000000000a4', 2, 6800, '00000000-0000-0000-0000-0000000000a4', 1, 3400, 3400,
       array[(select d.id from public.milk_booking_days d where d.booking_id = '00000000-0000-0000-0000-0000000000e2')],
       'applied', 'rm-milk-change-0001', repeat('c', 64), now()
from actors a where a.label = 'customer';
insert into public.milk_day_totals (delivery_date, sku_id, zone_id, bottles, days)
  values (public.current_business_date() + 1, '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000d1', 1, 1);

-- --------------------------------------------------------- read visibility
-- expected: true = sees rows, false = sees nothing (0 rows or no privilege)
create temporary table expected (tbl text, label text, visible boolean);
grant select on expected to anon, authenticated, service_role;

insert into expected
select t.tbl, a.label, a.label = any (t.readers)
from (values
  ('suppliers',                   '{super_admin,operations_admin,finance_admin,viewer}'::text[]),
  ('farmer_profiles',             '{super_admin,operations_admin,finance_admin,viewer}'),
  ('supplier_contacts',           '{super_admin,operations_admin,finance_admin}'),
  -- Public category list (master §7): active rows for everyone, incl. anon.
  ('categories',                  '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,rider,viewer,customer,inactive_ops,staff_no_role,anon}'),
  ('products',                    '{super_admin,operations_admin,finance_admin,support_agent,viewer}'),
  ('product_skus',                '{super_admin,operations_admin,finance_admin,support_agent,viewer}'),
  ('product_images',              '{super_admin,operations_admin,finance_admin,support_agent,viewer}'),
  -- Nutrient values (ADR-0020): catalog readers; customers get approved values through the catalog functions.
  ('ifct_foods',                  '{super_admin,operations_admin,finance_admin,support_agent,viewer}'),
  ('product_nutrition',           '{super_admin,operations_admin,finance_admin,support_agent,viewer}'),
  ('sku_price_history',           '{super_admin,operations_admin,finance_admin}'),
  ('supply_confirmations',        '{super_admin,operations_admin,viewer}'),
  ('supply_confirmation_sources', '{super_admin,operations_admin,viewer}'),
  ('units',                       '{super_admin,operations_admin,finance_admin,support_agent,viewer}'),
  ('audit_logs',                  '{super_admin}'),
  ('app_settings',                '{super_admin}'),
  ('rate_limit_counters',         '{}'),
  -- Notifications bell bookmark (ADR-0018 §6): only through the notifications RPCs.
  ('staff_notification_state',    '{}'),
  ('scheduled_job_runs',          '{super_admin}'),
  ('policy_versions',             '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,viewer}'),
  -- Procurement / receiving / inventory (ADR-0012): ops full, finance read.
  ('purchase_orders',             '{super_admin,operations_admin,finance_admin}'),
  ('purchase_order_lines',        '{super_admin,operations_admin,finance_admin}'),
  ('goods_receipts',              '{super_admin,operations_admin,finance_admin}'),
  ('goods_receipt_lines',         '{super_admin,operations_admin,finance_admin}'),
  ('product_batches',             '{super_admin,operations_admin,finance_admin}'),
  ('inventory_movements',         '{super_admin,operations_admin,finance_admin}'),
  ('inventory_reservations',      '{super_admin,operations_admin,finance_admin}'),
  ('product_recalls',             '{super_admin,operations_admin,finance_admin}'),
  ('product_recall_batches',      '{super_admin,operations_admin,finance_admin}'),
  ('operations_exceptions',       '{super_admin,operations_admin,finance_admin}'),
  -- Phase 5 (ADR-0013): zones/PINs/slots for super/ops/dispatch; addresses own rows only.
  ('service_zones',               '{super_admin,operations_admin,dispatch_admin}'),
  ('zone_pin_codes',              '{super_admin,operations_admin,dispatch_admin}'),
  ('delivery_slots',              '{super_admin,operations_admin,dispatch_admin}'),
  ('customer_addresses',          '{customer}'),
  -- Family members (ADR-0019): the owner only; no staff role reads them.
  ('household_members',           '{customer}'),
  -- Packs (ADR-0021): pack types and daily amounts for dashboard staff (the app gets them from
  -- get-app-config); an order's packs for its customer and the order roles.
  ('day_pack_types',              '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,viewer}'),
  ('nutrition_targets',           '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,viewer}'),
  ('order_day_packs',             '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,customer}'),
  -- Wallet (ADR-0022 §6): the owner, finance and super_admin; the other Customers roles see a
  -- balance through admin_get_customer.
  ('wallets',                     '{super_admin,finance_admin,customer}'),
  ('wallet_entries',              '{super_admin,finance_admin,customer}'),
  -- Milk (ADR-0022 §2, §9): the Milk page roles; the app gets availability from get-milk-catalog.
  ('milk_size_limits',            '{super_admin,operations_admin,viewer}'),
  ('milk_daily_counts',           '{super_admin,operations_admin,viewer}'),
  -- Bookings hold the address: the owner and the order roles, no viewer.
  ('milk_bookings',               '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,customer}'),
  ('milk_booking_days',           '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,customer}'),
  -- Changes of paid days (ADR-0022 §5) as the days; the dairy list holds counts only (the Milk page roles).
  ('milk_day_changes',            '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,customer}'),
  ('milk_day_totals',             '{super_admin,operations_admin,viewer}'),
  -- own row only for these; listed readers can see rows
  ('profiles',                    '{customer}'),
  ('staff_profiles',              '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,viewer,rider,inactive_ops,staff_no_role}'),
  ('user_roles',                  '{super_admin,operations_admin,finance_admin,dispatch_admin,support_agent,viewer,rider,inactive_ops,customer}')
) as t(tbl, readers)
cross join actors a;

select ok(
  (tests.visible_rows(a.user_id, e.tbl) > 0) = e.visible,
  format('%s %s read %s', e.label, case when e.visible then 'CAN' else 'CANNOT' end, e.tbl)
)
from expected e join actors a using (label)
order by e.tbl, e.label;

-- Own-row scoping: non-super staff see only their own role rows.
select is(
  tests.visible_rows((select user_id from actors where label = 'operations_admin'), 'user_roles'),
  1::bigint, 'operations_admin sees only its own user_roles row'
);
select is(
  tests.visible_rows((select user_id from actors where label = 'super_admin'), 'user_roles'),
  (select count(*) from public.user_roles), 'super_admin sees every user_roles row'
);
select is(
  tests.visible_rows((select user_id from actors where label = 'rider'), 'staff_profiles'),
  1::bigint, 'rider sees only its own staff profile'
);
select is(
  tests.visible_rows((select user_id from actors where label = 'viewer'), 'staff_profiles'),
  1::bigint, 'viewer sees only its own staff profile (Staff/Users is super_admin-only)'
);
select is(
  tests.visible_rows((select user_id from actors where label = 'operations_admin'), 'staff_profiles'),
  1::bigint, 'operations_admin sees only its own staff profile'
);
select is(
  tests.visible_rows((select user_id from actors where label = 'super_admin'), 'staff_profiles'),
  (select count(*) from public.staff_profiles), 'super_admin sees every staff profile'
);
select is(
  tests.visible_rows((select user_id from actors where label = 'customer'), 'profiles'),
  1::bigint, 'customer sees only its own profile'
);

-- ------------------------------------------------------------ write denial
-- No client role can mutate business tables directly (insufficient_privilege).
create temporary table write_attempts (label text, sql text);
grant select on write_attempts to anon, authenticated, service_role;
insert into write_attempts
select a.label, w.sql
from actors a
cross join (values
  ($$insert into public.suppliers (supplier_code, name, supplier_type) values ('SAM-X-1', 'X', 'farmer')$$),
  ($$update public.suppliers set name = 'Hacked'$$),
  ($$update public.products set is_listable = true$$),
  ($$update public.product_skus set price_paise = 1$$),
  ($$delete from public.supply_confirmations$$),
  ($$insert into public.audit_logs (action, entity_type, entity_id) values ('x', 'x', 'x')$$),
  ($$insert into public.user_roles (user_id, role) values (auth.uid(), 'super_admin')$$),
  ($$update public.staff_profiles set is_active = true$$),
  ($$update public.app_settings set value = '2'$$),
  ($$insert into public.profiles (id) values (gen_random_uuid())$$),
  ($$update public.profiles set full_name = 'x'$$),
  ($$update public.farmer_profiles set land_area_value = 1$$),
  ($$insert into public.supplier_contacts (supplier_id, contact_type, phone_e164) values ('00000000-0000-0000-0000-0000000000f1', 'authorized', '+919900009999')$$),
  ($$insert into public.categories (code, name) values ('x-cat', 'X')$$),
  ($$delete from public.units$$),
  ($$update public.policy_versions set title = 'x'$$),
  ($$delete from public.product_images$$),
  ($$insert into public.sku_price_history (sku_id, price_paise) select id, 1 from public.product_skus limit 1$$),
  ($$insert into public.supply_confirmation_sources (code, label) values ('x_src', 'X')$$),
  ($$truncate public.suppliers cascade$$),
  ($$truncate public.audit_logs$$),
  ($$update public.purchase_orders set status = 'received'$$),
  ($$insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta) values ('00000000-0000-0000-0000-0000000000b5', '00000000-0000-0000-0000-0000000000a2', 'adjustment_increase', 100)$$),
  ($$update public.product_batches set status = 'active'$$),
  ($$update public.inventory_reservations set status = 'active'$$),
  ($$update public.operations_exceptions set status = 'resolved'$$),
  ($$delete from public.goods_receipt_lines$$),
  ($$insert into public.service_zones (code, name) values ('X-ZONE', 'X')$$),
  ($$update public.zone_pin_codes set is_active = false$$),
  ($$update public.delivery_slots set capacity = 0$$),
  ($$update public.customer_addresses set line1 = 'Hacked'$$),
  ($$insert into public.customer_addresses (user_id, recipient_name, contact_phone, line1, locality, city, state, pin_code, serviceability) values (auth.uid(), 'X', '+919900002222', 'X line', 'X loc', 'X city', 'X st', '999801', 'not_serviceable')$$),
  ($$update public.categories set name = 'Hacked'$$),
  -- Family members (ADR-0019): only through the customer RPCs.
  ($$update public.household_members set display_name = 'Hacked'$$),
  ($$insert into public.household_members (user_id, age_group) values (auth.uid(), 'adult')$$),
  ($$delete from public.household_members$$),
  -- Nutrient values (ADR-0020): only through the admin RPCs and the dev import.
  ($$update public.product_nutrition set status = 'approved', approved_at = now(), approval_reason = 'Hacked'$$),
  ($$insert into public.ifct_foods (code, name, food_group, energy_kj, protein_g, fat_g, carbohydrate_g, fibre_g, calcium_mg, iron_mg, magnesium_mg, potassium_mg, vitamin_c_mg, folate_ug, beta_carotene_ug, data_version) values ('Z902', 'X', 'X', 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'X')$$),
  ($$update public.product_skus set approx_net_grams = 1$$),
  -- Packs (ADR-0021): only through the staff RPCs and create-order.
  ($$update public.day_pack_types set is_visible = false$$),
  ($$update public.nutrition_targets set vegetables_g = 1$$),
  ($$update public.order_day_packs set last_day = current_date$$),
  ($$insert into public.order_day_packs (order_id, position, day_pack_code, name_snapshot, days_snapshot, item_count, subtotal_paise) values ('00000000-0000-0000-0000-0000000000e1', 2, 'five_day', 'X', 5, 1, 0)$$),
  -- Wallet (ADR-0022 §6): only through private.wallet_post.
  ($$update public.wallets set balance_paise = 100000$$),
  ($$insert into public.wallet_entries (user_id, kind, amount_paise, balance_after_paise) values (auth.uid(), 'staff_credit', 100, 100)$$),
  ($$delete from public.wallet_entries$$),
  -- Milk (ADR-0022 §2): limits through the staff RPCs, counts through the bookings.
  ($$update public.milk_size_limits set daily_limit = 100000$$),
  ($$insert into public.milk_daily_counts (sku_id, delivery_date, booked_bottles) values ('00000000-0000-0000-0000-0000000000a4', current_date + 9, 1)$$),
  ($$update public.milk_daily_counts set booked_bottles = 0$$),
  -- Milk bookings (ADR-0022 §3): only through the booking functions.
  ($$update public.milk_bookings set status = 'cancelled', cancelled_at = now()$$),
  ($$update public.milk_booking_days set bottles = 9$$),
  ($$delete from public.milk_bookings$$),
  -- Changes and the dairy list (ADR-0022 §5): only through the change functions and the job.
  ($$update public.milk_day_changes set status = 'cancelled', cancelled_at = now()$$),
  ($$insert into public.milk_day_totals (delivery_date, sku_id, zone_id, bottles, days) values (current_date + 9, '00000000-0000-0000-0000-0000000000a4', '00000000-0000-0000-0000-0000000000d1', 1, 1)$$),
  ($$update public.milk_day_totals set bottles = 0$$)
) as w(sql);

create function tests.attempt_write(p_user_id uuid, p_sql text) returns text
language plpgsql as $$
begin
  if p_user_id is null then perform tests.authenticate_as_anon(); else perform tests.authenticate_as(p_user_id); end if;
  begin
    execute p_sql;
    perform tests.clear_authentication();
    return 'succeeded';
  exception when others then
    perform tests.clear_authentication();
    return sqlstate;
  end;
end;
$$;
grant execute on function tests.attempt_write(uuid, text) to anon, authenticated;

select is(
  tests.attempt_write(a.user_id, w.sql), '42501',
  format('%s is denied: %s', w.label, left(w.sql, 60))
)
from write_attempts w join actors a using (label);

-- ----------------------------------------------------------- RPC behaviour
select tests.authenticate_as((select user_id from actors where label = 'super_admin'));
select is((select is_active_staff from public.my_access()), true, 'my_access: super_admin is active staff');
select is((select roles from public.my_access()), '{super_admin}'::public.app_role[], 'my_access: super_admin roles');
select tests.clear_authentication();

select tests.authenticate_as((select user_id from actors where label = 'inactive_ops'));
select is((select is_active_staff from public.my_access()), false, 'my_access: inactive staff is not active staff');
select is((select roles from public.my_access()), '{}'::public.app_role[], 'my_access: inactive staff holds no effective roles');
select tests.clear_authentication();

select tests.authenticate_as((select user_id from actors where label = 'customer'));
select is((select is_active_staff from public.my_access()), false, 'my_access: customer is not staff');
select is((select roles from public.my_access()), '{customer}'::public.app_role[], 'my_access: customer role only');
select throws_ok(
  $$select * from public.product_availability(public.current_business_date())$$,
  '42501', null, 'customer cannot call product_availability directly'
);
select tests.clear_authentication();

select tests.authenticate_as((select user_id from actors where label = 'staff_no_role'));
select is((select is_active_staff from public.my_access()), false, 'my_access: staff profile without roles is not active staff');
select tests.clear_authentication();

select tests.authenticate_as((select user_id from actors where label = 'rider'));
select throws_ok(
  $$select * from public.product_availability(public.current_business_date())$$,
  '42501', null, 'rider cannot read availability'
);
select throws_ok(
  $$select * from public.supplier_contact_summaries(array['00000000-0000-0000-0000-0000000000f1'::uuid])$$,
  '42501', null, 'rider cannot read supplier contacts'
);
select tests.clear_authentication();

select tests.authenticate_as((select user_id from actors where label = 'inactive_ops'));
select throws_ok(
  $$select * from public.product_availability(public.current_business_date())$$,
  '42501', null, 'inactive operations staff cannot read availability'
);
select tests.clear_authentication();

select tests.authenticate_as((select user_id from actors where label = 'viewer'));
select is(
  (select atp from public.product_availability(public.current_business_date() + 1)
    where product_id = '00000000-0000-0000-0000-0000000000a1'),
  10.000::numeric, 'viewer can read availability'
);
select is(
  (select phone from public.supplier_contact_summaries(array['00000000-0000-0000-0000-0000000000f1'::uuid])),
  '+91******1234', 'viewer sees a masked supplier phone'
);
select is(
  (select is_masked from public.supplier_contact_summaries(array['00000000-0000-0000-0000-0000000000f1'::uuid])),
  true, 'viewer contact summary is flagged as masked'
);
select tests.clear_authentication();

select tests.authenticate_as((select user_id from actors where label = 'operations_admin'));
select is(
  (select phone from public.supplier_contact_summaries(array['00000000-0000-0000-0000-0000000000f1'::uuid])),
  '+919900001234', 'operations_admin sees the full supplier phone'
);
select tests.clear_authentication();

-- Availability is limited to supply readers + service_role (WEB_ADMIN §3:
-- farmer supply is No for finance, dispatch and support).
select tests.authenticate_as(a.user_id) from actors a where a.label = 'finance_admin';
select throws_ok($$select * from public.product_availability(public.current_business_date())$$,
  '42501', null, 'finance_admin cannot read availability');
select throws_ok($$select * from public.sku_availability(public.current_business_date())$$,
  '42501', null, 'finance_admin cannot read SKU availability');
select tests.clear_authentication();
select tests.authenticate_as(a.user_id) from actors a where a.label = 'dispatch_admin';
select throws_ok($$select * from public.product_availability(public.current_business_date())$$,
  '42501', null, 'dispatch_admin cannot read availability');
select throws_ok($$select * from public.sku_availability(public.current_business_date())$$,
  '42501', null, 'dispatch_admin cannot read SKU availability (prices/catalog)');
select tests.clear_authentication();
select tests.authenticate_as(a.user_id) from actors a where a.label = 'support_agent';
select throws_ok($$select * from public.product_availability(public.current_business_date())$$,
  '42501', null, 'support_agent cannot read availability');
select tests.clear_authentication();
select tests.authenticate_as(a.user_id) from actors a where a.label = 'customer';
select throws_ok($$select * from private.product_availability_core(public.current_business_date())$$,
  '42501', null, 'clients cannot call the private availability core');
select tests.clear_authentication();

-- Private object keys are not readable by any client (column grants).
select tests.authenticate_as(a.user_id) from actors a where a.label = 'viewer';
select throws_ok($$select photo_storage_key from public.farmer_profiles$$, '42501', null,
  'viewer cannot read farmer photo keys');
select throws_ok($$select evidence_storage_key from public.supply_confirmations$$, '42501', null,
  'viewer cannot read supply evidence keys');
select is((select has_photo from public.farmer_profiles where supplier_id = '00000000-0000-0000-0000-0000000000f1'), true, 'viewer sees only that a photo exists');
select is((select count(*)::int from public.staff_display_names(array[(select user_id from actors where label = 'super_admin')])),
  1, 'dashboard staff can resolve actor display names');
select tests.clear_authentication();
select tests.authenticate_as(a.user_id) from actors a where a.label = 'super_admin';
select throws_ok($$select photo_storage_key from public.farmer_profiles$$, '42501', null,
  'even super_admin reads photo keys only through server code (signed URLs)');
select tests.clear_authentication();
select tests.authenticate_as(a.user_id) from actors a where a.label = 'rider';
select throws_ok($$select * from public.staff_display_names(array[gen_random_uuid()])$$, '42501', null,
  'rider cannot resolve staff names');
select tests.clear_authentication();

select tests.authenticate_as_service_role();
select is(
  (select atp from public.product_availability(public.current_business_date() + 1)
    where product_id = '00000000-0000-0000-0000-0000000000a1'),
  10.000::numeric, 'service_role (Edge Functions) can read availability'
);
select tests.clear_authentication();

select * from finish();
rollback;
