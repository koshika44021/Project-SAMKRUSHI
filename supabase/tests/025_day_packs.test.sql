-- M2-5 (ADR-0021): the three pack types (decisions 65, 103), daily amounts per
-- age group, the pack settings, the quote and create-order with packs
-- (decisions 66, 78, 101). DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
create temporary table ctx (key text primary key, val jsonb);
grant select on actors to authenticated, service_role, anon;
grant select, insert, update on ctx to authenticated, service_role;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
create function tests.ctx(p_key text) returns jsonb language sql stable as $$ select val from ctx where key = p_key $$;
create function tests.put(p_key text, p_val jsonb) returns void language sql as
  $$ insert into ctx values (p_key, p_val) on conflict (key) do update set val = excluded.val $$;
-- Checkout request with packs [(packType, lines)], fixture address + slot.
create function tests.req(p_packs jsonb, p_method text default 'online') returns jsonb
language sql stable as $$
  select jsonb_build_object('packs', p_packs, 'addressId', tests.ctx('address') #>> '{}',
                            'slotId', tests.ctx('slot') #>> '{}', 'paymentMethod', p_method)
$$;
create function tests.pack(p_type text, p_lines jsonb) returns jsonb language sql immutable as
  $$ select jsonb_build_object('packType', p_type, 'lines', p_lines) $$;
-- Current versions: the admin E2E changes these rows and puts them back, which bumps them,
-- so the tests read the version instead of assuming a fresh database.
create function tests.pv(p_code text) returns integer language sql stable security definer set search_path = '' as
  $$ select version from public.day_pack_types where code::text = p_code $$;
create function tests.tv(p_group text) returns integer language sql stable security definer set search_path = '' as
  $$ select version from public.nutrition_targets where age_group::text = p_group $$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('cust',    tests.create_user('p25-cust', '{customer}', false)),
  ('cust2',   tests.create_user('p25-cust2', '{customer}', false)),
  ('super',   tests.create_user('p25-super', '{super_admin}', true)),
  ('ops',     tests.create_user('p25-ops', '{operations_admin}', true)),
  ('finance', tests.create_user('p25-fin', '{finance_admin}', true)),
  ('viewer',  tests.create_user('p25-view', '{viewer}', true));

-- Zone, PIN, slot; one product with 10 kg confirmed supply and two sizes:
-- 1 kg (at most 3 per order) and 500 g (2 at a time).
insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000025a1', 'P25-ZONE', 'DEV P25 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999251', '00000000-0000-0000-0000-0000000025a1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 5);
select tests.put('slot', '"00000000-0000-0000-0000-0000000025b1"');

insert into public.categories (id, code, name) values
  ('00000000-0000-0000-0000-0000000025c1', 'p25-cat', 'DEV P25'),
  ('00000000-0000-0000-0000-0000000025c2', 'p25-veg', 'DEV P25 Vegetables'),
  ('00000000-0000-0000-0000-0000000025c3', 'p25-fruit', 'DEV P25 Fruit');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000025d1', 'P25-TOMATO', '00000000-0000-0000-0000-0000000025c1', 'DEV P25 Tomato',
   'dev-p25-tomato', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise,
                                 min_order_packs, max_order_packs, order_step_packs) values
  ('00000000-0000-0000-0000-0000000025e1', '00000000-0000-0000-0000-0000000025d1', 'P25-TOM-1KG', '1 kg', 1, 'pack', 4000, 1, 3, 1),
  ('00000000-0000-0000-0000-0000000025e2', '00000000-0000-0000-0000-0000000025d1', 'P25-TOM-500G', '500 g', 0.5, 'pack', 2200, 2, null, 2);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000025f1', 'SAM-FRM-925001', 'DEV P25 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('p25_src', 'DEV P25 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000025f1', '00000000-0000-0000-0000-0000000025d1',
        public.current_business_date() + 1, 10, 'kg', 'p25_src', tests.uid('super'), now());

insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000025a9', tests.uid('cust'), 'home', 'DEV P25 Customer', '+919999925001',
        'DEV House 25', 'DEV Locality', 'DEV City', 'DEV State', '999251', 'serviceable',
        '00000000-0000-0000-0000-0000000025a1', true);
select tests.put('address', '"00000000-0000-0000-0000-0000000025a9"');

create function tests.atp() returns numeric language sql stable security definer as $$
  select atp from private.product_availability_core(public.current_business_date() + 1, null,
                                                    array['00000000-0000-0000-0000-0000000025d1'::uuid])
$$;
grant execute on function tests.atp() to authenticated, service_role;

-- ------------------------------------------------------- pack types, amounts
select results_eq(
  $$select code::text, name, days::int, is_default, is_visible from public.day_pack_types order by display_order$$,
  $$values ('three_day', '3-day pack', 3, true, true), ('five_day', '5-day pack', 5, false, true),
           ('one_week', '1-week pack', 7, false, true)$$,
  'three pack types, the 3-day pack the default (decision 65)');
select throws_ok($$update public.day_pack_types set days = 4 where code = 'three_day'$$, '23514', null,
  'a pack type''s days are fixed');
select throws_ok($$insert into public.day_pack_types (code, name, days, display_order) values ('two_week', '2-week pack', 14, 4)$$,
  '22P02', null, 'there is no fourth pack type (decision 103)');
select results_eq(
  $$select age_group::text as grp, vegetables_g, fruit_g, milk_ml from public.nutrition_targets order by age_group$$,
  $$values ('child', 250, 100, 500), ('teen', 400, 100, 500), ('adult', 400, 100, 300)$$,
  'daily amounts per person from the founder''s summary (decisions 87, 89, 91)');
select is((select value ->> 'sendAt' from public.app_settings where key = 'packs.reminder'), '08:30',
  'the reminder goes out at 8:30 AM (decision 83)');

-- --------------------------------------------------------------- staff RPCs
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok($$select public.admin_update_day_pack_type('five_day', 1, true, true, true, 'DEV viewer')$$,
  'PT403', null, 'viewer cannot change pack types');
select throws_ok($$select public.admin_update_nutrition_target('teen', 1, 400, 100, 500, 'DEV viewer')$$,
  'PT403', null, 'viewer cannot change daily amounts');
select throws_ok($$select public.admin_get_pack_settings()$$, 'PT403', null, 'viewer cannot read the pack settings');
select tests.clear_authentication();

select tests.authenticate_as(tests.uid('ops'));
select tests.put('v', to_jsonb(tests.pv('five_day')));
select is(public.admin_update_day_pack_type('five_day', tests.pv('five_day'), true, true, true, 'DEV 5 days as the default') ->> 'version',
  ((tests.ctx('v') #>> '{}')::int + 1)::text, 'operations makes the 5-day pack the default');
select tests.clear_authentication();
select results_eq($$select code::text from public.day_pack_types where is_default$$, $$values ('five_day')$$,
  'one default only: the 3-day pack lost it');
select is((select reason from public.audit_logs where entity_type = 'day_pack_types' and entity_id = 'five_day'
           order by occurred_at desc limit 1), 'DEV 5 days as the default', 'pack type changes are audited with the reason');

select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select public.admin_update_day_pack_type('five_day', tests.pv('five_day'), true, false, true, 'DEV no default')$$,
  'PT422', null, 'the default can be moved, not switched off');
select throws_ok($$select public.admin_update_day_pack_type('three_day', tests.pv('three_day'), false, true, true, 'DEV hidden default')$$,
  'PT422', null, 'the default pack must be shown');
select throws_ok($$select public.admin_update_day_pack_type('three_day', tests.pv('three_day') - 1, true, true, true, 'DEV stale')$$,
  'PT409', 'version_conflict', 'a stale pack type version is refused');
select throws_ok($$select public.admin_update_day_pack_type('two_week', 1, true, false, true, 'DEV unknown')$$,
  'PT422', null, 'unknown pack types are refused');
select tests.put('v', to_jsonb(tests.pv('three_day')));
select is(public.admin_update_day_pack_type('three_day', tests.pv('three_day'), true, true, true, 'DEV default back') ->> 'version',
  ((tests.ctx('v') #>> '{}')::int + 1)::text, 'the default moves back to the 3-day pack');
select tests.put('v', to_jsonb(tests.pv('one_week')));
select is(public.admin_update_day_pack_type('one_week', tests.pv('one_week'), false, false, true, 'DEV hide 1 week') ->> 'version',
  ((tests.ctx('v') #>> '{}')::int + 1)::text, 'operations hides the 1-week pack');

select tests.put('v', to_jsonb(tests.tv('child')));
select is(public.admin_update_nutrition_target('child', tests.tv('child'), 260, 100, 500, 'DEV child amount') ->> 'version',
  ((tests.ctx('v') #>> '{}')::int + 1)::text, 'operations changes a daily amount');
select throws_ok($$select public.admin_update_nutrition_target('child', tests.tv('child'), 6000, 100, 500, 'DEV too much')$$,
  'PT422', null, 'daily amounts stay within 0 to 5,000');
select throws_ok($$select public.admin_update_nutrition_target('baby', 1, 100, 100, 100, 'DEV unknown')$$,
  'PT422', null, 'unknown age groups are refused');
select throws_ok($$select public.admin_update_nutrition_target('teen', tests.tv('teen') - 1, 400, 100, 500, 'DEV stale')$$,
  'PT409', 'version_conflict', 'a stale daily amount version is refused');

select tests.put('settings', public.admin_get_pack_settings());
select is(tests.ctx('settings') #>> '{reminder,value,sendAt}', '08:30', 'operations reads the pack settings');
select tests.put('s1', public.admin_update_pack_setting('packs.suggestions',
  '{"meterEnabled": true, "fillEnabled": true, "vegetableCategoryCodes": ["p25-veg"], "fruitCategoryCodes": ["p25-fruit"]}',
  (tests.ctx('settings') #>> '{suggestions,version}')::int, 'DEV vegetable and fruit groups'));
select is(tests.ctx('s1') ->> 'key', 'packs.suggestions', 'operations sets the vegetable and fruit groups');
select throws_ok(format($$select public.admin_update_pack_setting('packs.suggestions', %L, %s, 'DEV both lists')$$,
  '{"meterEnabled": true, "fillEnabled": true, "vegetableCategoryCodes": ["p25-veg"], "fruitCategoryCodes": ["p25-veg"]}',
  tests.ctx('s1') ->> 'version'), 'PT422', null, 'a category counts as vegetables or as fruit, not both');
select throws_ok(format($$select public.admin_update_pack_setting('packs.suggestions', %L, %s, 'DEV unknown code')$$,
  '{"meterEnabled": true, "fillEnabled": true, "vegetableCategoryCodes": ["no-such-category"], "fruitCategoryCodes": []}',
  tests.ctx('s1') ->> 'version'), 'PT422', null, 'category codes must exist');
select throws_ok(format($$select public.admin_update_pack_setting('packs.suggestions', %L, %s, 'DEV extra key')$$,
  '{"meterEnabled": true, "fillEnabled": true, "vegetableCategoryCodes": [], "fruitCategoryCodes": [], "x": 1}',
  tests.ctx('s1') ->> 'version'), 'PT422', null, 'unknown keys are refused');
select throws_ok(format($$select public.admin_update_pack_setting('packs.reminder', %L, %s, 'DEV bad time')$$,
  '{"sendAt": "8:30", "title": "Your {pack} ends today", "body": "Order your next pack."}',
  tests.ctx('settings') #>> '{reminder,version}'), 'PT422', null, 'the send time is HH:MM');
select is(public.admin_update_pack_setting('packs.reminder',
  '{"sendAt": "09:00", "title": "Your {pack} ends today", "body": "Order your next pack."}',
  (tests.ctx('settings') #>> '{reminder,version}')::int, 'DEV later reminder') ->> 'key', 'packs.reminder',
  'operations changes the reminder time and text');
select throws_ok($$select public.admin_update_pack_setting('checkout.delivery_fee', '5000', 1, 'DEV not a pack setting')$$,
  'PT422', null, 'only the two pack settings');
select throws_ok(format($$select public.admin_update_pack_setting('packs.suggestions', %L, 1, 'DEV stale')$$,
  '{"meterEnabled": false, "fillEnabled": true, "vegetableCategoryCodes": [], "fruitCategoryCodes": []}'),
  'PT409', 'version_conflict', 'a stale setting version is refused');
select tests.clear_authentication();

-- -------------------------------------------------------- quote with packs
select tests.authenticate_as(tests.uid('cust'));
-- The 1 kg size in both packs, the 500 g size (2 at a time) in the 5-day pack.
select tests.put('q1', public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1}]'),
  tests.pack('five_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1},
                           {"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 2}]')))));
select is(tests.ctx('q1') ->> 'canPlaceOrder', 'true', 'two packs can be ordered together');
select is((tests.ctx('q1') ->> 'subtotalPaise')::bigint, 12400::bigint, 'the subtotal adds up both packs');
select is((tests.ctx('q1') ->> 'deliveryFeePaise')::bigint, 5000::bigint, 'one delivery fee for the order (decision 78)');
select results_eq(
  $$select p ->> 'packType', (p ->> 'position')::int, (p ->> 'itemCount')::int, (p ->> 'subtotalPaise')::bigint
    from jsonb_array_elements(tests.ctx('q1') -> 'packs') p$$,
  $$values ('three_day', 1, 1, 4000::bigint), ('five_day', 2, 2, 8400::bigint)$$,
  'the quote sums each pack, with its label position');
select is((select count(*)::int from jsonb_array_elements(tests.ctx('q1') -> 'lines') l where l ->> 'packType' = 'five_day'),
  2, 'each quote line names its pack');

select tests.put('q2', public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 2}]'),
  tests.pack('five_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 2}]')))));
select is(tests.ctx('q2') ->> 'canPlaceOrder', 'false', 'a size''s maximum per order counts both packs (decision 101)');
select is(tests.ctx('q2') #>> '{lines,0,issues,0,type}', 'quantity_above_max', 'the lines are flagged');
select is(tests.ctx('q2') #>> '{lines,0,issues,0,maxOrderable}', '3', 'with the maximum for the whole order');
select is(public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 2}]'),
  tests.pack('five_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 18}]')))) ->> 'canPlaceOrder',
  'false', 'every size in every pack shares the product''s stock (2 kg + 9 kg > 10 kg)');
select is(public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('five_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 3}]')))) #>> '{lines,0,issues,0,type}',
  'quantity_invalid_step', 'the size''s step applies to each pack line');
select is(public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 2}]'),
  tests.pack('five_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 2}]')))) ->> 'canPlaceOrder',
  'true', 'two pack lines of a size each keep its step');

select tests.put('q3', public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('one_week', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 2}]')))));
select is(tests.ctx('q3') #>> '{packs,0,issues,0,type}', 'pack_type_unavailable', 'a hidden pack type is flagged');
select is(tests.ctx('q3') ->> 'canPlaceOrder', 'false', 'and cannot be ordered');

select throws_ok($$select public.customer_get_checkout_quote(jsonb_build_object(
  'lines', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 2}]'::jsonb,
  'addressId', tests.ctx('address') #>> '{}', 'slotId', tests.ctx('slot') #>> '{}', 'paymentMethod', 'online'))$$,
  'PT422', null, 'items without a pack are refused (decision 65)');
select throws_ok($$select public.customer_get_checkout_quote(tests.req('[]'::jsonb))$$, 'PT422', null,
  'an order needs at least one pack');
select throws_ok($$select public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1}]'),
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 2}]'))))$$,
  'PT422', null, 'each pack type appears once');
select throws_ok($$select public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('two_week', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1}]'))))$$,
  'PT422', null, 'unknown pack types are refused');
select throws_ok($$select public.customer_get_checkout_quote(tests.req(jsonb_build_array(tests.pack('three_day', '[]'))))$$,
  'PT422', null, 'an empty pack is refused');
select throws_ok($$select public.customer_get_checkout_quote(tests.req(jsonb_build_array(
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1},
                            {"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 2}]'))))$$,
  'PT422', null, 'a size appears once per pack');
select throws_ok($$select public.customer_get_checkout_quote(tests.req(jsonb_build_array(tests.pack('three_day',
  (select jsonb_agg(jsonb_build_object('skuId', gen_random_uuid(), 'quantity', 1)) from generate_series(1, 51))))))$$,
  'PT422', null, 'a pack holds at most 50 items');

-- ------------------------------------------------------ order with packs
select tests.put('o1', public.customer_create_order(tests.req(jsonb_build_array(
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1}]'),
  tests.pack('five_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1},
                           {"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 2}]'))),
  (tests.ctx('q1') ->> 'quoteId')::uuid, 'p25-idem-key-000001'));
select is(tests.ctx('o1') ->> 'outcome', 'created', 'the two packs become one order');
select results_eq(
  $$select p ->> 'packType', (p ->> 'position')::int, (p ->> 'itemCount')::int, (p ->> 'subtotalPaise')::bigint
    from jsonb_array_elements(tests.ctx('o1') #> '{order,packs}') p$$,
  $$values ('three_day', 1, 1, 4000::bigint), ('five_day', 2, 2, 8400::bigint)$$,
  'the order lists its packs with their label positions');
select is((select count(*)::int from jsonb_array_elements(tests.ctx('o1') #> '{order,items}') i
           where i ->> 'packType' is not null), 3, 'every order line names its pack');
-- The same packs in another order are the same request.
select is(public.customer_create_order(tests.req(jsonb_build_array(
  tests.pack('five_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e2", "quantity": 2},
                           {"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1}]'),
  tests.pack('three_day', '[{"skuId": "00000000-0000-0000-0000-0000000025e1", "quantity": 1}]'))),
  (tests.ctx('q1') ->> 'quoteId')::uuid, 'p25-idem-key-000001') ->> 'outcome', 'existing',
  'a retry returns the same order, whatever the order of the packs');
select is((select count(*)::int from public.order_day_packs), 2, 'the customer reads their order''s packs');
select is(jsonb_array_length(public.customer_get_order_status((tests.ctx('o1') #>> '{order,id}')::uuid) -> 'packs'), 2,
  'the order status shows the packs');
select results_eq(
  $$select p ->> 'packType', p ->> 'name', (p ->> 'itemCount')::int
    from jsonb_array_elements(public.customer_order_list('all') -> 0 -> 'packs') p$$,
  $$values ('three_day', '3-day pack', 1), ('five_day', '5-day pack', 2)$$,
  'My orders lists the order''s packs in label order');
select ok((public.customer_order_list('all') -> 0) ? 'deliveredAt', 'and when it was delivered');
select tests.clear_authentication();

select is((select count(*)::int from public.order_day_packs where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid), 2,
  'one row per pack');
select is((select count(*)::int from public.order_items
           where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid and sku_id = '00000000-0000-0000-0000-0000000025e1'),
  2, 'the same size is a line in each pack');
select is(tests.atp(), 7::numeric, 'stock is reserved for the total: 1 kg + 1 kg + 2 x 500 g');
select is((select booked_count from public.delivery_slots where id = '00000000-0000-0000-0000-0000000025b1'), 1,
  'one slot booking for both packs');
select is((select count(*)::int from public.payments where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid), 1,
  'one payment for both packs');
select ok(exists (select 1 from public.audit_logs a join public.order_day_packs dp on a.entity_id = dp.id::text
                  where a.entity_type = 'order_day_packs' and dp.order_id = (tests.ctx('o1') #>> '{order,id}')::uuid),
  'an order''s packs are audited');
select throws_ok(format($$update public.order_day_packs set subtotal_paise = 1 where order_id = %L$$,
  tests.ctx('o1') #>> '{order,id}'), '23514', null, 'a pack''s snapshot never changes');

select tests.authenticate_as(tests.uid('cust2'));
select is((select count(*)::int from public.order_day_packs), 0, 'another customer sees no packs');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select is((select count(*)::int from public.order_day_packs where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid), 2,
  'the order roles read the packs');
select tests.clear_authentication();

-- --------------------------------------------------------------- app config
select results_eq(
  $$select t ->> 'code', (t ->> 'isDefault')::boolean
    from jsonb_array_elements(public.get_customer_app_config() -> 'packTypes') t$$,
  $$values ('three_day', true), ('five_day', false)$$,
  'get-app-config lists the shown pack types and the default (the 1-week pack is hidden above)');
select is(jsonb_array_length(public.get_customer_app_config() -> 'nutritionTargets'), 3,
  'and the daily amounts of the three age groups');
select is(public.get_customer_app_config() #>> '{nutritionTargets,0,vegetablesG}', '260',
  'with the current values');
select ok(public.get_customer_app_config() -> 'settings' ? 'packs.suggestions', 'the suggestion setting reaches the app');
select ok(not (public.get_customer_app_config() -> 'settings' ? 'packs.reminder'),
  'the reminder setting stays on the server');

select * from finish();
rollback;
