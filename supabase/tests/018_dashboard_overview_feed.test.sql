-- M2-2 step 2.6 (ADR-0018 §7): the Overview supply chart and the Recent updates feed.
-- Chart: roles, validation, kilograms across mass units, count units apart, inactive and
-- other-date records left out. Feed: entity types by role, staff actions only, no before or
-- after values, labels, order and limits. The chart uses a business date years ahead and
-- the feed uses audit rows timed after now, so other local data never interferes.
-- DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
create temporary table ids (k text primary key, id uuid);
grant select on actors, ids to authenticated, service_role, anon;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
create function tests.iid(p_key text) returns uuid language sql stable as
  $$ select id from ids where k = p_key $$;
-- Computed once as the test owner (anon may not call current_business_date()).
create temporary table cfg as select public.current_business_date() + 3333 as end_date;
grant select on cfg to authenticated, service_role, anon;
create function tests.end_date() returns date language sql stable as
  $$ select end_date from cfg $$;
-- The point for one day of the 8-day series that ends at tests.end_date().
create function tests.point(p_back integer) returns jsonb language sql stable as $$
  select p from jsonb_array_elements(public.dashboard_supply_series(tests.end_date(), 8) -> 'points') p
   where (p ->> 'date')::date = tests.end_date() - p_back
$$;
-- Which of this file's audit rows the caller's feed shows.
create function tests.feed_has(p_key text) returns boolean language sql stable as $$
  select exists (
    select 1 from jsonb_array_elements(public.dashboard_recent_updates(50)) i
     where (i ->> 'id')::uuid = tests.iid(p_key)
  )
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super',    tests.create_user('s26-super', '{super_admin}', true)),
  ('ops',      tests.create_user('s26-ops', '{operations_admin}', true)),
  ('finance',  tests.create_user('s26-fin', '{finance_admin}', true)),
  ('support',  tests.create_user('s26-support', '{support_agent}', true)),
  ('viewer',   tests.create_user('s26-viewer', '{viewer}', true)),
  ('rider',    tests.create_user('s26-rider', '{rider}', true)),
  ('cust',     tests.create_user('s26-cust', '{customer}', false));

-- Catalog and supply fixtures.
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000026c1', 's26-cat', 'DEV S26');
insert into public.products (id, product_code, category_id, name, slug, base_unit) values
  ('00000000-0000-0000-0000-0000000026a1', 'DEV-S26-TOM', '00000000-0000-0000-0000-0000000026c1',
   'DEV S26 Tomato', 'dev-s26-tomato', 'kg'),
  ('00000000-0000-0000-0000-0000000026a2', 'DEV-S26-SAF', '00000000-0000-0000-0000-0000000026c1',
   'DEV S26 Saffron', 'dev-s26-saffron', 'g'),
  ('00000000-0000-0000-0000-0000000026a3', 'DEV-S26-PAL', '00000000-0000-0000-0000-0000000026c1',
   'DEV S26 Palak', 'dev-s26-palak', 'bunch');
insert into public.suppliers (id, supplier_code, name, supplier_type, status) values
  ('00000000-0000-0000-0000-0000000026f1', 'SAM-FRM-926001', 'DEV S26 Farmer One', 'farmer', 'active'),
  ('00000000-0000-0000-0000-0000000026f2', 'SAM-FRM-926002', 'DEV S26 Farmer Two', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('s26_src', 'DEV S26 source')
on conflict do nothing;
with s as (
  insert into public.supply_confirmations
    (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
  values
    ('00000000-0000-0000-0000-0000000026f1', '00000000-0000-0000-0000-0000000026a1', tests.end_date(),
     120.5, 'kg', 's26_src', tests.uid('ops'), now())
  returning id
) insert into ids select 'supply', id from s;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at,
   status, deactivated_at, change_reason)
values
  ('00000000-0000-0000-0000-0000000026f2', '00000000-0000-0000-0000-0000000026a1', tests.end_date(),
   80, 'kg', 's26_src', tests.uid('ops'), now(), 'active', null, null),
  ('00000000-0000-0000-0000-0000000026f1', '00000000-0000-0000-0000-0000000026a2', tests.end_date(),
   500, 'g', 's26_src', tests.uid('ops'), now(), 'active', null, null),
  ('00000000-0000-0000-0000-0000000026f1', '00000000-0000-0000-0000-0000000026a3', tests.end_date(),
   45, 'bunch', 's26_src', tests.uid('ops'), now(), 'active', null, null),
  ('00000000-0000-0000-0000-0000000026f1', '00000000-0000-0000-0000-0000000026a1', tests.end_date() - 2,
   40, 'kg', 's26_src', tests.uid('ops'), now(), 'active', null, null),
  ('00000000-0000-0000-0000-0000000026f2', '00000000-0000-0000-0000-0000000026a1', tests.end_date() - 2,
   999, 'kg', 's26_src', tests.uid('ops'), now(), 'inactive', now(), 'DEV withdrawn'),
  ('00000000-0000-0000-0000-0000000026f1', '00000000-0000-0000-0000-0000000026a1', tests.end_date() + 1,
   777, 'kg', 's26_src', tests.uid('ops'), now(), 'active', null, null);

-- ============================================================ supply chart
select tests.authenticate_as_anon();
select throws_ok(format($$ select public.dashboard_supply_series(%L, 8) $$, tests.end_date()), '42501', null,
  'anon cannot read the supply chart');
reset role;
select tests.authenticate_as(tests.uid('cust'));
select throws_ok(format($$ select public.dashboard_supply_series(%L, 8) $$, tests.end_date()), 'PT403', null,
  'a customer cannot read the supply chart');
reset role;
select tests.authenticate_as(tests.uid('finance'));
select throws_ok(format($$ select public.dashboard_supply_series(%L, 8) $$, tests.end_date()), 'PT403', null,
  'finance has no supply widgets, so no chart');
reset role;
select tests.authenticate_as(tests.uid('support'));
select throws_ok(format($$ select public.dashboard_supply_series(%L, 8) $$, tests.end_date()), 'PT403', null,
  'support has no chart');
reset role;

select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$ select public.dashboard_supply_series(%L, 7) $$, tests.end_date()), 'PT422', null,
  'only 8 or 30 days');
select throws_ok($$ select public.dashboard_supply_series(null, 8) $$, 'PT422', null, 'a date is required');
select is(jsonb_array_length(public.dashboard_supply_series(tests.end_date(), 8) -> 'points'), 8,
  'eight days give eight points');
select is(jsonb_array_length(public.dashboard_supply_series(tests.end_date(), 30) -> 'points'), 30,
  'thirty days give thirty points');
select is(
  (public.dashboard_supply_series(tests.end_date(), 8) -> 'points' -> 7 ->> 'date')::date, tests.end_date(),
  'the last point is the end date'
);
select is(tests.point(0) ->> 'kg', '201',
  'kilograms add up across farmers and mass units (120.5 kg + 80 kg + 500 g)');
select is(tests.point(0) -> 'other', '[{"unit": "bunch", "quantity": "45"}]'::jsonb,
  'count units are totalled apart from the weights');
select is(tests.point(2) ->> 'kg', '40', 'inactive records are left out');
select is(tests.point(1) ->> 'kg', '0', 'a day without supply is zero');
select is(tests.point(1) -> 'other', '[]'::jsonb, 'a day without supply has no count units');
reset role;
select tests.authenticate_as(tests.uid('viewer'));
select is(tests.point(0) ->> 'kg', '201', 'viewer reads the chart like the supply widgets');
reset role;

-- ====================================================== recent updates feed
with t as (
  insert into public.support_tickets (ticket_number, user_id, topic, status)
  values ('SAM-TKT-926001', tests.uid('cust'), 'other', 'open') returning id
) insert into ids select 'ticket', id from t;
with p as (
  insert into public.payment_exceptions (exception_type) values ('invalid_event') returning id
) insert into ids select 'payexc', id from p;

-- Audit rows timed after now, so they are the newest in the feed.
create function tests.audit(p_key text, p_actor uuid, p_type text, p_entity text, p_op text, p_minutes int)
returns void language sql as $$
  with a as (
    insert into public.audit_logs (occurred_at, actor_user_id, actor_role, action, entity_type, entity_id,
                                   before_data, after_data)
    values (now() + make_interval(mins => p_minutes), p_actor, 'test', p_type || '.' || p_op, p_type, p_entity,
            '{"secret": "before"}'::jsonb, '{"secret": "after"}'::jsonb)
    returning id
  ) insert into ids select p_key, id from a
$$;
select tests.audit('a-supply', tests.uid('ops'), 'supply_confirmations', tests.iid('supply')::text, 'insert', 10);
select tests.audit('a-farmer', tests.uid('ops'), 'suppliers', '00000000-0000-0000-0000-0000000026f1', 'update', 9);
select tests.audit('a-payexc', tests.uid('finance'), 'payment_exceptions', tests.iid('payexc')::text, 'update', 8);
select tests.audit('a-ticket', tests.uid('support'), 'support_tickets', tests.iid('ticket')::text, 'update', 7);
select tests.audit('a-staff', tests.uid('super'), 'staff_profiles', tests.uid('ops')::text, 'update', 6);
select tests.audit('a-setting', tests.uid('super'), 'app_settings', 'store.display_name', 'update', 5);
select tests.audit('a-customer', tests.uid('cust'), 'support_tickets', tests.iid('ticket')::text, 'update', 11);
select tests.audit('a-system', null, 'supply_confirmations', tests.iid('supply')::text, 'update', 12);
select tests.audit('a-hidden', tests.uid('ops'), 'delivery_otps', gen_random_uuid()::text, 'insert', 13);
-- A sign-in only stamps last_login_at.
with a as (
  insert into public.audit_logs (occurred_at, actor_user_id, actor_role, action, entity_type, entity_id,
                                 before_data, after_data)
  values (now() + interval '14 minutes', tests.uid('ops'), 'test', 'staff_profiles.update', 'staff_profiles',
          tests.uid('ops')::text,
          jsonb_build_object('full_name', 'Test s26-ops', 'last_login_at', null, 'updated_at', '2026-01-01'),
          jsonb_build_object('full_name', 'Test s26-ops', 'last_login_at', now(), 'updated_at', now()))
  returning id
) insert into ids select 'a-login', id from a;

select tests.authenticate_as_anon();
select throws_ok($$ select public.dashboard_recent_updates() $$, '42501', null, 'anon cannot read the feed');
reset role;
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$ select public.dashboard_recent_updates() $$, 'PT403', null, 'a customer cannot read the feed');
reset role;
select tests.authenticate_as(tests.uid('rider'));
select throws_ok($$ select public.dashboard_recent_updates() $$, 'PT403', null, 'a rider cannot read the feed');
reset role;

select tests.authenticate_as(tests.uid('super'));
select ok(
  tests.feed_has('a-supply') and tests.feed_has('a-farmer') and tests.feed_has('a-payexc')
    and tests.feed_has('a-ticket') and tests.feed_has('a-staff') and tests.feed_has('a-setting'),
  'super sees every listed entity type'
);
select ok(not tests.feed_has('a-customer') and not tests.feed_has('a-system'),
  'only staff actions are shown');
select ok(not tests.feed_has('a-hidden'), 'entity types outside the list are never shown');
select ok(not tests.feed_has('a-login'), 'a sign-in is not shown as a staff change');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.dashboard_recent_updates(1) -> 0) k),
  array['action', 'actorName', 'at', 'entityId', 'entityType', 'id', 'label'],
  'an item has no before or after values'
);
select is(public.dashboard_recent_updates(1) -> 0 ->> 'id', tests.iid('a-supply')::text,
  'the newest staff change comes first');
select is(public.dashboard_recent_updates(1) -> 0 ->> 'label',
  'DEV S26 Tomato · DEV S26 Farmer One · ' || to_char(tests.end_date(), 'FMDD Mon'),
  'a supply change is labelled with product, farmer and date');
select is(public.dashboard_recent_updates(1) -> 0 ->> 'action', 'insert', 'the action is insert, update or delete');
select is(public.dashboard_recent_updates(1) -> 0 ->> 'actorName', 'Test s26-ops', 'the actor is named');
select is(jsonb_array_length(public.dashboard_recent_updates(2)), 2, 'the limit is applied');
select ok(jsonb_array_length(public.dashboard_recent_updates(1000)) <= 50, 'the limit is capped at 50');
select is(
  (select i ->> 'label' from jsonb_array_elements(public.dashboard_recent_updates(50)) i
    where (i ->> 'id')::uuid = tests.iid('a-setting')),
  'store.display_name', 'a setting is labelled with its key'
);
reset role;

select tests.authenticate_as(tests.uid('viewer'));
select ok(tests.feed_has('a-supply') and tests.feed_has('a-farmer'), 'viewer sees supply and farmer changes');
select ok(
  not tests.feed_has('a-payexc') and not tests.feed_has('a-ticket') and not tests.feed_has('a-staff')
    and not tests.feed_has('a-setting'),
  'viewer sees no payments, support, staff or settings changes'
);
reset role;
select tests.authenticate_as(tests.uid('finance'));
select ok(tests.feed_has('a-payexc') and tests.feed_has('a-farmer'), 'finance sees payment exceptions and farmers');
select ok(not tests.feed_has('a-supply') and not tests.feed_has('a-ticket') and not tests.feed_has('a-staff'),
  'finance sees no supply, support or staff changes');
reset role;
select tests.authenticate_as(tests.uid('support'));
select ok(tests.feed_has('a-ticket'), 'support sees support chats');
select ok(not tests.feed_has('a-supply') and not tests.feed_has('a-payexc') and not tests.feed_has('a-farmer'),
  'support sees no supply, payment or farmer changes');
reset role;

select * from finish();
rollback;
