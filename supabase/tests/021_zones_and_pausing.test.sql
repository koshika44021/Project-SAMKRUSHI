-- M2-2 step 2.7 (ADR-0018 §8): Service zones & PINs and Pause deliveries. Roles, renaming,
-- adding, moving and removing PINs, pausing one zone or all with the customer message, and
-- the checkout path: a paused zone is not serviceable, its slots are closed, a new quote
-- can't be placed and an order from an earlier quote is refused. Uses its own DEV zones, so
-- other local data never interferes. DEV synthetic data.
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
create function tests.zone(p_id uuid) returns jsonb language sql stable as $$
  select z from jsonb_array_elements(public.admin_list_zones()) z where (z ->> 'id')::uuid = p_id
$$;
create function tests.zone_version(p_id uuid) returns integer language sql stable security definer as
  $$ select version from public.service_zones where id = p_id $$;
create function tests.svc(p_pin text) returns jsonb language sql stable security definer as $$
  select to_jsonb(s) from private.pin_serviceability(p_pin) s
$$;
create function tests.request() returns jsonb language sql stable as $$
  select jsonb_build_object(
    'packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000028e1', 'quantity', 1)))),
    'addressId', '00000000-0000-0000-0000-0000000028a9',
    'slotId', '00000000-0000-0000-0000-0000000028b1',
    'paymentMethod', 'online')
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super',    tests.create_user('s28-super', '{super_admin}', true)),
  ('ops',      tests.create_user('s28-ops', '{operations_admin}', true)),
  ('finance',  tests.create_user('s28-fin', '{finance_admin}', true)),
  ('dispatch', tests.create_user('s28-dispatch', '{dispatch_admin}', true)),
  ('cust',     tests.create_user('s28-cust', '{customer}', false));
insert into public.profiles (id, full_name, phone_e164) values (tests.uid('cust'), 'DEV S28 Customer', '+919999928001')
on conflict (id) do update set full_name = excluded.full_name, phone_e164 = excluded.phone_e164;

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000028a1', 'S28-ZONE', 'DEV S28 Zone', 'active', true),
  ('00000000-0000-0000-0000-0000000028a2', 'S28-OTHER', 'DEV S28 Other Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values
  ('999281', '00000000-0000-0000-0000-0000000028a1'),
  ('999282', '00000000-0000-0000-0000-0000000028a2');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000028b1', '00000000-0000-0000-0000-0000000028a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 50);
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000028c1', 's28-cat', 'DEV S28');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000028d1', 'S28-BEAN', '00000000-0000-0000-0000-0000000028c1', 'DEV S28 Beans',
   'dev-s28-beans', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000028e1', '00000000-0000-0000-0000-0000000028d1', 'S28-BEA-1KG', '1 kg', 1, 'pack', 3000);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000028f1', 'SAM-FRM-972801', 'DEV S28 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('s28_src', 'DEV S28 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000028f1', '00000000-0000-0000-0000-0000000028d1',
        public.current_business_date() + 1, 30, 'kg', 's28_src', tests.uid('ops'), now());
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000028a9', tests.uid('cust'), 'home', 'DEV S28 Customer', '+919999928001',
        'DEV House 28', 'DEV Locality', 'DEV City', 'DEV State', '999281', 'serviceable',
        '00000000-0000-0000-0000-0000000028a1', true);

-- ================================================================== roles
select tests.authenticate_as(tests.uid('finance'));
select throws_ok($$ select public.admin_list_zones() $$, 'PT403', null, 'finance cannot list zones');
reset role;
select tests.authenticate_as(tests.uid('dispatch'));
select is(tests.zone('00000000-0000-0000-0000-0000000028a1') -> 'pins', '["999281"]'::jsonb,
  'dispatch reads zones with their PINs');
select is(tests.zone('00000000-0000-0000-0000-0000000028a1') ->> 'openSlots', '1', 'the list counts open slots');
select throws_ok($$ select public.admin_rename_zone('00000000-0000-0000-0000-0000000028a1', 'DEV S28 New',
  tests.zone_version('00000000-0000-0000-0000-0000000028a1'), 'DEV rename') $$, 'PT403', null,
  'dispatch cannot rename zones');
select throws_ok($$ select public.admin_set_deliveries_paused(null, true, 'DEV paused', 'DEV pause') $$, 'PT403', null,
  'dispatch cannot pause deliveries');
reset role;

-- ================================================================= rename
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$ select public.admin_rename_zone('00000000-0000-0000-0000-0000000028a1', 'X',
  tests.zone_version('00000000-0000-0000-0000-0000000028a1'), 'DEV rename') $$, 'PT422', null,
  'a zone name has at least 2 characters');
select throws_ok($$ select public.admin_rename_zone('00000000-0000-0000-0000-0000000028a1', 'DEV S28 New',
  tests.zone_version('00000000-0000-0000-0000-0000000028a1') - 1, 'DEV rename') $$, 'PT409', null,
  'a stale version is refused');
select lives_ok($$ select public.admin_rename_zone('00000000-0000-0000-0000-0000000028a1', '  DEV S28 Renamed  ',
  tests.zone_version('00000000-0000-0000-0000-0000000028a1'), 'DEV rename', 's28-rename-01') $$,
  'operations renames a zone');
reset role;
select is((select name from public.service_zones where id = '00000000-0000-0000-0000-0000000028a1'),
  'DEV S28 Renamed', 'the trimmed name is stored');
select is((select reason from public.audit_logs where entity_type = 'service_zones' and request_id = 's28-rename-01'),
  'DEV rename', 'the rename is audited with its reason');

-- =================================================================== PINs
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$ select public.admin_add_zone_pin('00000000-0000-0000-0000-0000000028a1', '012345', 'DEV pin') $$,
  'PT422', null, 'a PIN has 6 digits and doesn''t start with 0');
select lives_ok($$ select public.admin_add_zone_pin('00000000-0000-0000-0000-0000000028a1', '999283', 'DEV pin') $$,
  'operations adds a PIN');
select throws_ok($$ select public.admin_add_zone_pin('00000000-0000-0000-0000-0000000028a1', '999283', 'DEV pin') $$,
  'PT409', null, 'a PIN is added once');
select throws_ok($$ select public.admin_add_zone_pin('00000000-0000-0000-0000-0000000028a1', '999282', 'DEV pin') $$,
  'PT409', null, 'a PIN of another zone is refused');
select lives_ok($$ select public.admin_remove_zone_pin('999283', 'DEV pin out') $$, 'operations removes a PIN');
select throws_ok($$ select public.admin_remove_zone_pin('999283', 'DEV pin out') $$, 'PT404', null,
  'a removed PIN can''t be removed again');
select lives_ok($$ select public.admin_add_zone_pin('00000000-0000-0000-0000-0000000028a2', '999283', 'DEV pin move') $$,
  'a removed PIN can join another zone');
reset role;
select is(tests.svc('999283') ->> 'zone_id', '00000000-0000-0000-0000-0000000028a2',
  'serviceability follows the PIN to its new zone');

-- ============================================================ checkout path
select tests.authenticate_as(tests.uid('cust'));
select tests.put('quote', public.customer_get_checkout_quote(tests.request()));
reset role;
select is(tests.ctx('quote') ->> 'canPlaceOrder', 'true', 'an active zone takes orders');

select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$ select public.admin_set_deliveries_paused('00000000-0000-0000-0000-0000000028a1', true, '',
  'DEV pause') $$, 'PT422', null, 'pausing needs the message customers see');
select is((public.admin_set_deliveries_paused('00000000-0000-0000-0000-0000000028a1', true, 'DEV paused for rain',
  'DEV pause', 's28-pause-01') ->> 'changed')::int, 1, 'operations pauses one zone');
reset role;
select is(tests.svc('999281') ->> 'result', 'suspended', 'a paused zone is not serviceable');
select is(tests.svc('999281') ->> 'message', 'DEV paused for rain', 'customers get the pause message');
select is(tests.svc('999282') ->> 'result', 'serviceable', 'other zones keep taking orders');
select is(
  (select private.slot_state(s) from public.delivery_slots s where s.id = '00000000-0000-0000-0000-0000000028b1'),
  'closed', 'the slots of a paused zone are closed'
);
select is((select reason from public.audit_logs where entity_type = 'service_zones' and request_id = 's28-pause-01'),
  'DEV pause', 'the pause is audited with its reason');

select tests.authenticate_as(tests.uid('cust'));
select tests.put('paused_quote', public.customer_get_checkout_quote(tests.request()));
select tests.put('order', public.customer_create_order(tests.request(), (tests.ctx('quote') ->> 'quoteId')::uuid,
  's28-order-key-000001'));
reset role;
select is(tests.ctx('paused_quote') ->> 'canPlaceOrder', 'false', 'a new quote in a paused zone can''t be placed');
select ok(
  exists (select 1 from jsonb_array_elements(tests.ctx('paused_quote') -> 'issues') i
           where i ->> 'type' = 'address_not_serviceable' and i ->> 'result' = 'suspended'),
  'the quote says the address is paused'
);
select ok(
  exists (select 1 from jsonb_array_elements(tests.ctx('paused_quote') -> 'issues') i where i ->> 'type' = 'slot_closed'),
  'the quote says the slot is closed'
);
select is(tests.ctx('order') ->> 'outcome', 'quote_changed', 'an order from the earlier quote is refused');
select is((select count(*)::int from public.orders where user_id = tests.uid('cust')), 0, 'no order is created');

-- ================================================================ resume
select tests.authenticate_as(tests.uid('ops'));
select is((public.admin_set_deliveries_paused('00000000-0000-0000-0000-0000000028a1', false, null,
  'DEV resume') ->> 'changed')::int, 1, 'operations resumes the zone');
select is((public.admin_set_deliveries_paused('00000000-0000-0000-0000-0000000028a1', false, null,
  'DEV resume') ->> 'changed')::int, 0, 'resuming an active zone changes nothing');
reset role;
select is(tests.svc('999281') ->> 'result', 'serviceable', 'a resumed zone takes orders again');
select is((select suspension_message from public.service_zones where id = '00000000-0000-0000-0000-0000000028a1'),
  null, 'resuming clears the message');

-- ============================================================ all zones
select tests.authenticate_as(tests.uid('super'));
select ok((public.admin_set_deliveries_paused(null, true, 'DEV store closed today', 'DEV pause all') ->> 'changed')::int >= 2,
  'super pauses every zone');
reset role;
select ok(tests.svc('999281') ->> 'result' = 'suspended' and tests.svc('999282') ->> 'result' = 'suspended',
  'pausing all zones pauses each one');
select tests.authenticate_as(tests.uid('super'));
select lives_ok($$ select public.admin_set_deliveries_paused(null, false, null, 'DEV resume all') $$,
  'super resumes every zone');
reset role;
select ok(tests.svc('999281') ->> 'result' = 'serviceable' and tests.svc('999282') ->> 'result' = 'serviceable',
  'resuming all zones resumes each one');

select * from finish();
rollback;
