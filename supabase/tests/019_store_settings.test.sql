-- M2-2 step 2.7 (ADR-0018 §8): Store & contacts through the settings RPC. super_admin only,
-- a reason every time, validation of the name and the contacts, optimistic versions, the
-- audit row, and customer visibility when a setting is created. DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
grant select on actors to authenticated, service_role, anon;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
create function tests.version(p_key text) returns integer language sql stable security definer as
  $$ select version from public.app_settings where key = p_key $$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super', tests.create_user('s27-super', '{super_admin}', true)),
  ('ops',   tests.create_user('s27-ops', '{operations_admin}', true));

-- Validation.
select ok(private.valid_store_setting('store.display_name', '"SAMKRUSHI"'), 'a store name is valid');
select ok(not private.valid_store_setting('store.display_name', '"S"'), 'a one-letter name is not');
select ok(not private.valid_store_setting('store.display_name', '" SAMKRUSHI"'), 'no leading spaces');
select ok(not private.valid_store_setting('store.display_name', '42'), 'the name is text');
select ok(private.valid_store_setting('support.contacts',
  '{"phone": "+919999999992", "email": "help@example.invalid", "hours": "7 AM to 7 PM"}'),
  'phone, email and hours are valid contacts');
select ok(not private.valid_store_setting('support.contacts',
  '{"phone": "99999 99992", "email": "help@example.invalid", "hours": "7 AM to 7 PM"}'),
  'the phone is in E.164');
select ok(not private.valid_store_setting('support.contacts',
  '{"phone": "+919999999992", "email": "not-an-email", "hours": "7 AM to 7 PM"}'),
  'the email needs an @ and a domain');
select ok(not private.valid_store_setting('support.contacts',
  '{"phone": "+919999999992", "email": "help@example.invalid"}'), 'all three contacts are needed');
select ok(not private.valid_store_setting('support.contacts',
  '{"phone": "+919999999992", "email": "help@example.invalid", "hours": "7 AM", "x": "y"}'),
  'no other keys');
select ok(not private.valid_store_setting('checkout.delivery_fee', '{"mode": "flat", "amountPaise": 0}'),
  'checkout keys are not store keys');

-- Only super_admin, always with a reason.
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$ select public.admin_update_checkout_setting('store.display_name', '"DEV S27 Store"',
  tests.version('store.display_name'), 'DEV rename', null) $$, 'PT403', null,
  'operations cannot change the store name');
reset role;
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$ select public.admin_update_checkout_setting('store.display_name', '"DEV S27 Store"',
  tests.version('store.display_name'), '', null) $$, 'PT422', null, 'a reason is required');
select throws_ok($$ select public.admin_update_checkout_setting('store.display_name', '"S"',
  tests.version('store.display_name'), 'DEV rename', null) $$, 'PT422', null, 'an invalid name is refused');
select throws_ok($$ select public.admin_update_checkout_setting('store.display_name', '"DEV S27 Store"',
  -1, 'DEV rename', null) $$, 'PT409', null, 'a stale version is refused');
select lives_ok($$ select public.admin_update_checkout_setting('store.display_name', '"DEV S27 Store"',
  tests.version('store.display_name'), 'DEV rename for the test', 's27-req-0001') $$,
  'super changes the store name');
reset role;
select is((select value #>> '{}' from public.app_settings where key = 'store.display_name'), 'DEV S27 Store',
  'the new name is stored');
select is(
  (select reason from public.audit_logs
    where entity_type = 'app_settings' and entity_id = 'store.display_name' and request_id = 's27-req-0001'),
  'DEV rename for the test', 'the change is audited with its reason'
);

-- A missing setting is created as customer-visible.
delete from public.app_settings where key = 'support.contacts';
select tests.authenticate_as(tests.uid('super'));
select lives_ok($$ select public.admin_update_checkout_setting('support.contacts',
  '{"phone": "+919999999992", "email": "help@example.invalid", "hours": "7 AM to 7 PM"}', null,
  'DEV contacts for the test', null) $$, 'super creates the support contacts');
reset role;
select ok((select is_customer_visible from public.app_settings where key = 'support.contacts'),
  'customers can read the new contacts');
select is((select value ->> 'phone' from public.app_settings where key = 'support.contacts'), '+919999999992',
  'the contacts are stored');

-- Checkout settings still validate as before.
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$ select public.admin_update_checkout_setting('checkout.delivery_fee', '"DEV"',
  tests.version('checkout.delivery_fee'), 'DEV bad value', null) $$, 'PT422', null,
  'checkout settings keep their own validation');
reset role;

select * from finish();
rollback;
