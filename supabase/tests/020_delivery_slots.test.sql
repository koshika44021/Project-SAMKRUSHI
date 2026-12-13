-- M2-2 step 2.7 (ADR-0018 §8): the delivery-slot editor. Roles, the slot rules (window,
-- cutoff, capacity against bookings, slots with orders keep their date and window, past
-- slots), versions, the audit row and the list. Uses its own DEV zone, so other local data
-- never interferes. DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
create temporary table ids (k text primary key, id uuid);
create temporary table cfg as select public.current_business_date() as today;
grant select on actors, ids, cfg to authenticated, service_role, anon;
grant insert on ids to authenticated;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
create function tests.iid(p_key text) returns uuid language sql stable as
  $$ select id from ids where k = p_key $$;
create function tests.day(p_offset integer) returns date language sql stable as
  $$ select today + p_offset from cfg $$;
-- A cutoff at the given IST time on the given day.
create function tests.at(p_day date, p_time time) returns timestamptz language sql stable as
  $$ select (p_day + p_time) at time zone 'Asia/Kolkata' $$;
create function tests.version(p_key text) returns integer language sql stable security definer as
  $$ select version from public.delivery_slots where id = (select id from ids where k = p_key) $$;
create function tests.slots() returns jsonb language sql stable as $$
  select public.admin_list_delivery_slots('00000000-0000-0000-0000-0000000027a1', tests.day(0), tests.day(10)) -> 'slots'
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super',    tests.create_user('s27s-super', '{super_admin}', true)),
  ('ops',      tests.create_user('s27s-ops', '{operations_admin}', true)),
  ('finance',  tests.create_user('s27s-fin', '{finance_admin}', true)),
  ('dispatch', tests.create_user('s27s-dispatch', '{dispatch_admin}', true)),
  ('viewer',   tests.create_user('s27s-viewer', '{viewer}', true)),
  ('cust',     tests.create_user('s27s-cust', '{customer}', false));
insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000027a1', 'S27-ZONE', 'DEV S27 Zone', 'active', true),
  ('00000000-0000-0000-0000-0000000027a2', 'S27-OTHER', 'DEV S27 Other Zone', 'active', true);

-- ================================================================ roles
select tests.authenticate_as_anon();
select throws_ok($$ select tests.slots() $$, '42501', null, 'anon cannot list slots');
reset role;
select tests.authenticate_as(tests.uid('finance'));
select throws_ok($$ select tests.slots() $$, 'PT403', null, 'finance cannot list slots');
reset role;
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok($$ select tests.slots() $$, 'PT403', null, 'a viewer cannot list slots');
reset role;
select tests.authenticate_as(tests.uid('dispatch'));
select is(tests.slots(), '[]'::jsonb, 'dispatch can read the slot list');
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '06:00', '08:00', tests.at(tests.day(1), '23:00'), 10, 'open', null, 'DEV new slot') $$,
  'PT403', null, 'dispatch cannot add slots');
select throws_ok($$ select public.admin_list_delivery_slots('00000000-0000-0000-0000-0000000027a1',
  tests.day(0), tests.day(40)) $$, 'PT422', null, 'the list covers up to 31 days');
reset role;

-- ============================================================ new slots
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '06:00', '08:00', tests.at(tests.day(1), '23:00'), 10, 'open', null, '') $$,
  'PT422', null, 'a reason is required');
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '08:00', '06:00', tests.at(tests.day(1), '23:00'), 10, 'open', null, 'DEV new slot') $$,
  'PT422', null, 'the window ends after it starts');
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '06:00', '08:00', tests.at(tests.day(2), '06:30'), 10, 'open', null, 'DEV new slot') $$,
  'PT422', null, 'the cutoff is before the window starts');
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '06:00', '08:00', tests.at(tests.day(1), '23:00'), -1, 'open', null, 'DEV new slot') $$,
  'PT422', null, 'capacity is not negative');
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(-1), '06:00', '08:00', tests.at(tests.day(-2), '23:00'), 10, 'open', null, 'DEV new slot') $$,
  'PT422', null, 'no slots in the past');
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '06:00', '08:00', now() - interval '1 minute', 10, 'open', null, 'DEV new slot') $$,
  'PT422', null, 'a new slot''s cutoff is still ahead');
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '06:00', '08:00', tests.at(tests.day(1), '23:00'), 10, 'maybe', null, 'DEV new slot') $$,
  'PT422', null, 'the status is open or closed');
select throws_ok($$ select public.admin_save_delivery_slot(null, null,
  tests.day(2), '06:00', '08:00', tests.at(tests.day(1), '23:00'), 10, 'open', null, 'DEV new slot') $$,
  'PT422', null, 'a new slot needs a zone');
reset role;

select tests.authenticate_as(tests.uid('ops'));
insert into ids
select 'slot', (public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1', tests.day(2),
  '06:00', '08:00', tests.at(tests.day(1), '23:00'), 10, 'open', null, 'DEV first slot', 's27-slot-0001') ->> 'id')::uuid;
reset role;
select ok(tests.iid('slot') is not null, 'operations adds a slot');
select is(
  (select reason from public.audit_logs
    where entity_type = 'delivery_slots' and entity_id = tests.iid('slot')::text and request_id = 's27-slot-0001'),
  'DEV first slot', 'the new slot is audited with its reason'
);
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$ select public.admin_save_delivery_slot(null, '00000000-0000-0000-0000-0000000027a1',
  tests.day(2), '06:00', '09:00', tests.at(tests.day(1), '23:00'), 5, 'open', null, 'DEV duplicate') $$,
  'PT409', null, 'two slots can''t start at the same time on the same day');
select is(jsonb_array_length(tests.slots()), 1, 'the list shows the slot');
select is(tests.slots() -> 0 ->> 'state', 'available', 'an open slot with room is available');
select is(tests.slots() -> 0 ->> 'hasOrders', 'false', 'a new slot has no orders');
reset role;

-- ======================================================== changing slots
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'), null, tests.day(2), '06:00',
  '08:30', tests.at(tests.day(1), '23:00'), 12, 'open', tests.version('slot') - 1, 'DEV stale') $$,
  'PT409', null, 'a stale version is refused');
select throws_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'),
  '00000000-0000-0000-0000-0000000027a2', tests.day(2), '06:00', '08:00', tests.at(tests.day(1), '23:00'), 10,
  'open', tests.version('slot'), 'DEV move zone') $$, 'PT422', null, 'a slot stays in its zone');
select lives_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'), null, tests.day(2), '06:00',
  '08:30', tests.at(tests.day(1), '22:00'), 12, 'open', tests.version('slot'), 'DEV longer window') $$,
  'a slot without orders can change its window');
reset role;
select is((select ends_at from public.delivery_slots where id = tests.iid('slot')), '08:30'::time,
  'the new window is stored');

-- Bookings: an order on the slot (straight into the table) and three booked places.
insert into public.orders (order_number, user_id, status, payment_status, payment_method, subtotal_paise,
                           delivery_fee_paise, tax_mode, tax_configured, total_paise, zone_id, delivery_slot_id,
                           delivery_date, slot_starts_at, slot_ends_at, shipping_address_snapshot, idempotency_key,
                           request_fingerprint, confirmed_at)
values ('S27-0001', tests.uid('cust'), 'confirmed', 'captured', 'online', 5000, 0, 'inclusive', false, 5000,
        '00000000-0000-0000-0000-0000000027a1', tests.iid('slot'), tests.day(2), '06:00', '08:30',
        '{"locality": "DEV"}'::jsonb, 's27-slot-order-000001', repeat('b', 64), now());
update public.delivery_slots set booked_count = 3 where id = tests.iid('slot');

select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'), null, tests.day(2), '07:00',
  '08:30', tests.at(tests.day(1), '22:00'), 12, 'open', tests.version('slot'), 'DEV later start') $$,
  'PT422', null, 'a slot with orders keeps its window');
select throws_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'), null, tests.day(3), '06:00',
  '08:30', tests.at(tests.day(2), '22:00'), 12, 'open', tests.version('slot'), 'DEV next day') $$,
  'PT422', null, 'a slot with orders keeps its date');
select throws_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'), null, tests.day(2), '06:00',
  '08:30', tests.at(tests.day(1), '22:00'), 2, 'open', tests.version('slot'), 'DEV fewer places') $$,
  'PT422', null, 'capacity can''t go below the orders already booked');
select lives_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'), null, tests.day(2), '06:00',
  '08:30', tests.at(tests.day(1), '20:00'), 3, 'closed', tests.version('slot'), 'DEV close early') $$,
  'a slot with orders can change its cutoff and capacity, and close');
select is(tests.slots() -> 0 ->> 'state', 'closed', 'a closed slot shows as closed');
select is(tests.slots() -> 0 ->> 'bookedCount', '3', 'the list shows the booked places');
select is(tests.slots() -> 0 ->> 'hasOrders', 'true', 'the list says the slot has orders');
reset role;

-- A slot in the past is history.
update public.delivery_slots set slot_date = tests.day(-1), cutoff_at = tests.at(tests.day(-2), '22:00')
 where id = tests.iid('slot');
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$ select public.admin_save_delivery_slot(tests.iid('slot'), null, tests.day(-1), '06:00',
  '08:30', tests.at(tests.day(-2), '22:00'), 3, 'open', tests.version('slot'), 'DEV reopen the past') $$,
  'PT422', null, 'past slots can''t be changed');
reset role;

select * from finish();
rollback;
