-- Phase 5 (ADR-0013): serviceability, delivery slot state, phone sign-up
-- provisioning, customer addresses (ownership, default, archive), profile,
-- app config and the public category list. DEV synthetic data only.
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
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('cust',  tests.create_user('p5-cust', '{customer}', false)),
  ('cust2', tests.create_user('p5-cust2', '{customer}', false)),
  ('ops',   tests.create_user('p5-ops', '{operations_admin}', true));

-- Zones: active, suspended, inactive. PINs 9991xx are test-only.
insert into public.service_zones (id, code, name, status, suspension_message, is_test) values
  ('00000000-0000-0000-0000-0000000005a1', 'P5-ACTIVE', 'DEV P5 Active', 'active', null, true),
  ('00000000-0000-0000-0000-0000000005a2', 'P5-SUSP', 'DEV P5 Suspended', 'suspended', 'DEV paused for maintenance', true),
  ('00000000-0000-0000-0000-0000000005a3', 'P5-OFF', 'DEV P5 Inactive', 'inactive', null, true);
insert into public.zone_pin_codes (pin_code, zone_id, is_active) values
  ('999101', '00000000-0000-0000-0000-0000000005a1', true),
  ('999102', '00000000-0000-0000-0000-0000000005a2', true),
  ('999103', '00000000-0000-0000-0000-0000000005a3', true),
  ('999104', '00000000-0000-0000-0000-0000000005a1', false);
insert into public.delivery_slots (zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity, status) values
  ('00000000-0000-0000-0000-0000000005a1', public.current_business_date() + 1, '06:00', '08:00', now() + interval '6 hours', 10, 'open'),
  ('00000000-0000-0000-0000-0000000005a1', public.current_business_date() + 1, '08:00', '10:00', now() + interval '6 hours', 10, 'closed'),
  ('00000000-0000-0000-0000-0000000005a1', public.current_business_date() + 2, '06:00', '08:00', now() - interval '1 minute', 10, 'open'),
  ('00000000-0000-0000-0000-0000000005a1', public.current_business_date() + 3, '06:00', '08:00', now() + interval '3 days', 0, 'open'),
  ('00000000-0000-0000-0000-0000000005a2', public.current_business_date() + 1, '06:00', '08:00', now() + interval '6 hours', 10, 'open');

-- --------------------------------------------------------- serviceability
select tests.authenticate_as_service_role();
select is(public.get_serviceability('12345') ->> 'result', 'invalid_pin', 'five digits is an invalid PIN');
select is(public.get_serviceability('099999') ->> 'result', 'invalid_pin', 'PINs never start with 0');
select is(public.get_serviceability(' 99910a') ->> 'result', 'invalid_pin', 'non-digits are invalid');
select is(public.get_serviceability('999999') ->> 'result', 'not_serviceable', 'unknown PIN is not serviceable');
select is(public.get_serviceability('999101') ->> 'result', 'serviceable', 'PIN in an active zone is serviceable');
select is(public.get_serviceability(' 999101 ') #>> '{zone,code}', 'P5-ACTIVE', 'surrounding spaces are ignored; zone returned');
select is(public.get_serviceability('999101') -> 'nextDeliveryDates',
  jsonb_build_array(public.current_business_date() + 1),
  'next delivery dates list only dates with an available slot (closed, past-cutoff and full slots excluded)');
select is(public.get_serviceability('999102') ->> 'result', 'suspended', 'suspended zone is reported as suspended');
select is(public.get_serviceability('999102') ->> 'message', 'DEV paused for maintenance', 'suspension message is shown');
select is(public.get_serviceability('999102') -> 'nextDeliveryDates', '[]'::jsonb, 'suspended zone offers no dates');
select is(public.get_serviceability('999103') ->> 'result', 'not_serviceable', 'inactive zone is not serviceable');
select is(public.get_serviceability('999104') ->> 'result', 'not_serviceable', 'inactive PIN row is not serviceable');

-- ----------------------------------------------------------------- slots
select results_eq(
  $$select (d ->> 'date')::date - public.current_business_date(), s ->> 'startsAt', s ->> 'state'
    from jsonb_array_elements(public.get_delivery_slots('00000000-0000-0000-0000-0000000005a1')) d,
         jsonb_array_elements(d -> 'slots') s order by 1, 2$$,
  $$values (1, '06:00', 'available'), (1, '08:00', 'closed'), (2, '06:00', 'closed'), (3, '06:00', 'full')$$,
  'slot state is server-computed: open, closed, past cutoff, no capacity'
);
select throws_ok($$select public.get_delivery_slots('00000000-0000-0000-0000-0000000005a2')$$, 'PT404', null,
  'suspended zones offer no slots');
select tests.clear_authentication();

select tests.authenticate_as_anon();
select throws_ok($$select public.get_serviceability('999101')$$, '42501', null, 'serviceability is served by the Edge Function only');
select throws_ok($$select public.get_customer_app_config()$$, '42501', null, 'app config is served by the Edge Function only');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.get_delivery_slots('00000000-0000-0000-0000-0000000005a1')$$, '42501', null,
  'slots are served by the Edge Function only');
select tests.clear_authentication();

-- ------------------------------------------------------- phone sign-up
insert into auth.users (id, phone, aud, role) values ('00000000-0000-0000-0000-0000000005f1', '919900003333', 'authenticated', 'authenticated');
insert into auth.users (id, email, aud, role) values ('00000000-0000-0000-0000-0000000005f2', 'p5-staff@test.invalid', 'authenticated', 'authenticated');
select is((select phone_e164 from public.profiles where id = '00000000-0000-0000-0000-0000000005f1'), '+919900003333',
  'phone sign-up creates a profile with the E.164 phone');
select is((select array_agg(role::text) from public.user_roles where user_id = '00000000-0000-0000-0000-0000000005f1'),
  array['customer'], 'phone sign-up gets the customer role only');
select is((select count(*)::int from public.user_roles where user_id = '00000000-0000-0000-0000-0000000005f2'), 0,
  'email (staff) accounts never get the customer role automatically');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000005f2'), 0,
  'email accounts get no customer profile automatically');

-- -------------------------------------------------------------- addresses
select tests.authenticate_as(tests.uid('cust'));
select tests.put('a', public.customer_save_address(null, null, 'home', 'DEV Recipient', '+919900004444',
  'DEV House 1, DEV Street', null, 'Near DEV Park', 'DEV Locality', 'DEV City', 'DEV State', '999101', false, 'p5-req-a'));
select is(tests.ctx('a') -> 'isDefault', 'true'::jsonb, 'the first address becomes the default');
select is(tests.ctx('a') #>> '{serviceability,result}', 'serviceable', 'the server checks serviceability on save');
select tests.put('b', public.customer_save_address(null, null, 'work', 'DEV Recipient', '+919900004444',
  'DEV Office 2', null, null, 'DEV Locality', 'DEV City', 'DEV State', '999999', false));
select is(tests.ctx('b') #>> '{serviceability,result}', 'not_serviceable', 'an unserviceable address can be saved with its result');
select is(tests.ctx('b') -> 'isDefault', 'false'::jsonb, 'later addresses are not default unless asked');
select tests.put('c', public.customer_save_address(null, null, 'other', 'DEV Other', '+919900005555',
  'DEV Flat 3', 'DEV Block C', null, 'DEV Locality', 'DEV City', 'DEV State', '999102', true));
select is((select count(*)::int from public.customer_addresses where is_default), 1, 'exactly one default address');
select is((select id from public.customer_addresses where is_default), (tests.ctx('c') ->> 'id')::uuid, 'make-default moves the default');
select is((select zone_id from public.customer_addresses where id = (tests.ctx('c') ->> 'id')::uuid),
  '00000000-0000-0000-0000-0000000005a2'::uuid, 'a suspended zone is stored with the address');
select is((select line1 from public.customer_addresses where id = (tests.ctx('a') ->> 'id')::uuid), 'DEV House 1, DEV Street',
  'the owner reads own addresses');

select throws_ok($$select public.customer_save_address(null, null, 'home', 'DEV R', '9900004444', 'DEV line', null, null,
  'DEV Loc', 'DEV City', 'DEV State', '999101')$$, 'PT422', null, 'contact phone must be +91 E.164');
select throws_ok($$select public.customer_save_address(null, null, 'home', 'DEV R', '+919900004444', 'DEV line', null, null,
  'DEV Loc', 'DEV City', 'DEV State', '99910')$$, 'PT422', null, 'PIN must be 6 digits');
select throws_ok($$select public.customer_save_address(null, null, 'home', 'DEV R', '+919900004444', '   ', null, null,
  'DEV Loc', 'DEV City', 'DEV State', '999101')$$, 'PT422', null, 'address line 1 is required');
select throws_ok(format($$select public.customer_save_address(%L, 99, 'home', 'DEV R', '+919900004444', 'DEV line', null, null,
  'DEV Loc', 'DEV City', 'DEV State', '999101')$$, tests.ctx('a') ->> 'id'), 'PT409', null, 'stale address version is rejected');
-- (a's version moved on when c became the default; read the current one.)
select tests.put('a2', public.customer_save_address((tests.ctx('a') ->> 'id')::uuid,
  (select version from public.customer_addresses where id = (tests.ctx('a') ->> 'id')::uuid), 'home', 'DEV Recipient',
  '+919900004444', '  DEV   House 1A  ', null, null, 'DEV Locality', 'DEV City', 'DEV State', '999104', false));
select is((select line1 from public.customer_addresses where id = (tests.ctx('a') ->> 'id')::uuid), 'DEV House 1A',
  'input is normalised (trimmed, single spaces)');
select is(tests.ctx('a2') #>> '{serviceability,result}', 'not_serviceable', 'editing reruns the serviceability check');
select tests.clear_authentication();

-- Max addresses (setting; DEV value set here for the test).
insert into public.app_settings (key, value, description) values ('customer.max_addresses', '3', 'DEV test value')
  on conflict (key) do update set value = excluded.value;
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.customer_save_address(null, null, 'home', 'DEV R', '+919900004444', 'DEV line', null, null,
  'DEV Loc', 'DEV City', 'DEV State', '999101')$$, 'PT409', null, 'the address count limit is enforced');
select tests.clear_authentication();

-- Ownership
select tests.authenticate_as(tests.uid('cust2'));
select is((select count(*)::int from public.customer_addresses), 0, 'customers never see other customers'' addresses');
select throws_ok(format($$select public.customer_save_address(%L, 2, 'home', 'X', '+919900006666', 'X line', null, null,
  'X loc', 'X city', 'X st', '999101')$$, tests.ctx('a') ->> 'id'), 'PT404', null, 'cannot edit another customer''s address');
select throws_ok(format($$select public.customer_archive_address(%L, 2)$$, tests.ctx('a') ->> 'id'), 'PT404', null,
  'cannot archive another customer''s address');
select throws_ok(format($$select public.customer_set_default_address(%L)$$, tests.ctx('a') ->> 'id'), 'PT404', null,
  'cannot take over another customer''s address');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select public.customer_save_address(null, null, 'home', 'DEV R', '+919900004444', 'DEV line', null, null,
  'DEV Loc', 'DEV City', 'DEV State', '999101')$$, 'PT403', null, 'staff cannot use customer address functions');
select is((select count(*)::int from public.customer_addresses), 0, 'staff cannot read customer addresses directly');
select tests.clear_authentication();

-- Default switch and archive
select tests.authenticate_as(tests.uid('cust'));
select lives_ok(format($$select public.customer_set_default_address(%L)$$, tests.ctx('b') ->> 'id'), 'set another default');
select is((select id from public.customer_addresses where is_default), (tests.ctx('b') ->> 'id')::uuid, 'default switched');
select throws_ok(format($$select public.customer_archive_address(%L, 1)$$, tests.ctx('b') ->> 'id'), 'PT409', null,
  'archive checks the version');
select lives_ok(format($$select public.customer_archive_address(%L, %s)$$, tests.ctx('b') ->> 'id',
  (select version from public.customer_addresses where id = (tests.ctx('b') ->> 'id')::uuid)), 'archive own address');
select is((select count(*)::int from public.customer_addresses where id = (tests.ctx('b') ->> 'id')::uuid), 0,
  'archived addresses are hidden from the owner');
select is((select count(*)::int from public.customer_addresses where is_default), 0, 'archiving the default leaves no default (no silent promotion)');
select throws_ok(format($$select public.customer_archive_address(%L, 99)$$, tests.ctx('b') ->> 'id'), 'PT404', null,
  'an archived address cannot be archived again');
select tests.clear_authentication();
select is((select archived_at is not null from public.customer_addresses where id = (tests.ctx('b') ->> 'id')::uuid), true,
  'archive is soft (the row is kept for order snapshots)');
select isnt(tests.sqlstate_of(format($$delete from public.customer_addresses where id = %L$$, tests.ctx('b') ->> 'id')), '00000',
  'addresses are never deleted (even by the owner role)');

-- Audit redaction
select ok(exists (select 1 from public.audit_logs where entity_type = 'customer_addresses' and entity_id = tests.ctx('a') ->> 'id'
                  and request_id = 'p5-req-a' and actor_role = 'customer'
                  and after_data ->> 'line1' = '[redacted]' and after_data ->> 'contact_phone' like '+91******%'),
  'address audit rows carry the actor and redact address lines and phone');

-- ----------------------------------------------------------------- profile
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_update_profile('  DEV Customer  ', ' DEV@Example.Invalid ') ->> 'email', 'dev@example.invalid',
  'email is optional and normalised');
select is((select full_name from public.profiles where id = tests.uid('cust')), 'DEV Customer', 'name saved');
select throws_ok($$select public.customer_update_profile('DEV', 'not-an-email')$$, 'PT422', null, 'email must be valid');
select throws_ok($$select public.customer_update_profile('', null)$$, 'PT422', null, 'name is required');
select throws_ok($$update public.profiles set full_name = 'x'$$, '42501', null, 'profiles are not written directly');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select public.customer_update_profile('Staff', null)$$, 'PT403', null, 'staff cannot use the customer profile function');
select tests.clear_authentication();

-- -------------------------------------------------------------- app config
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('p5.visible', '"DEV visible"', 'DEV test', true), ('p5.hidden', '"DEV hidden"', 'DEV test', false);
select tests.authenticate_as_service_role();
select is(public.get_customer_app_config() #>> '{settings,p5.visible}', 'DEV visible', 'customer-visible settings are returned');
select is(public.get_customer_app_config() -> 'settings' ? 'p5.hidden', false, 'staff-only settings are never returned');
select is(public.get_customer_app_config() -> 'settings' ? 'rate_limit.staff_login', false, 'operating secrets/limits are never returned');
select tests.clear_authentication();

-- ------------------------------------------------------------- categories
insert into public.categories (code, name, is_active) values ('p5-hidden-cat', 'DEV P5 Hidden', false);
select tests.authenticate_as_anon();
select ok((select count(*) from public.categories) > 0, 'anonymous browsers can list categories');
select is((select count(*)::int from public.categories where code = 'p5-hidden-cat'), 0, 'inactive categories are hidden from the public');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select ok((select count(*) from public.categories) > 0, 'customers can list categories');
select is((select count(*)::int from public.categories where code = 'p5-hidden-cat'), 0, 'inactive categories are hidden from customers');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select is((select count(*)::int from public.categories where code = 'p5-hidden-cat'), 1, 'staff who read the catalog also see inactive categories');
select tests.clear_authentication();
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and tablename = 'categories' and cmd = 'SELECT'
              and 'authenticated' = any(roles)), 1,
  'one SELECT policy for signed-in users (no overlapping permissive policies)');

select * from finish();
rollback;
