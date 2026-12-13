-- M2-2 step 2.8 (ADR-0018 §9): the Payments and Refunds lists. Roles, status filters,
-- counts, summaries, paging and who asked for a refund. Rows made in this file are the
-- newest, so other local data never pushes them off the first page. DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
grant select on actors to authenticated, service_role, anon;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
-- This file's rows in a list result.
create function tests.has(p_list jsonb, p_id text) returns boolean language sql immutable as $$
  select exists (select 1 from jsonb_array_elements(p_list -> 'items') i where i ->> 'id' = p_id)
$$;
create function tests.item(p_list jsonb, p_id text) returns jsonb language sql immutable as $$
  select i from jsonb_array_elements(p_list -> 'items') i where i ->> 'id' = p_id
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super',   tests.create_user('s29-super', '{super_admin}', true)),
  ('finance', tests.create_user('s29-fin', '{finance_admin}', true)),
  ('ops',     tests.create_user('s29-ops', '{operations_admin}', true)),
  ('support', tests.create_user('s29-support', '{support_agent}', true)),
  ('viewer',  tests.create_user('s29-viewer', '{viewer}', true)),
  ('cust',    tests.create_user('s29-cust', '{customer}', false));

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000029a1', 'S29-ZONE', 'DEV S29 Zone', 'active', true);
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000029b1', '00000000-0000-0000-0000-0000000029a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 50);
insert into public.orders (id, order_number, user_id, status, payment_status, payment_method, subtotal_paise,
                           delivery_fee_paise, tax_mode, tax_configured, total_paise, zone_id, delivery_slot_id,
                           delivery_date, slot_starts_at, slot_ends_at, shipping_address_snapshot, idempotency_key,
                           request_fingerprint, confirmed_at)
values
  ('00000000-0000-0000-0000-0000000029d1', 'S29-0001', tests.uid('cust'), 'confirmed', 'captured', 'online', 30000, 0,
   'inclusive', false, 30000, '00000000-0000-0000-0000-0000000029a1', '00000000-0000-0000-0000-0000000029b1',
   public.current_business_date() + 1, '06:00', '08:00', '{"locality": "DEV"}', 's29-order-key-000001', repeat('c', 64),
   now()),
  ('00000000-0000-0000-0000-0000000029d2', 'S29-0002', tests.uid('cust'), 'pending_payment', 'pending', 'online', 5000, 0,
   'inclusive', false, 5000, '00000000-0000-0000-0000-0000000029a1', '00000000-0000-0000-0000-0000000029b1',
   public.current_business_date() + 1, '06:00', '08:00', '{"locality": "DEV"}', 's29-order-key-000002', repeat('d', 64),
   null);
insert into public.payments (id, order_id, amount_paise, status, captured_amount_paise, captured_at, provider_payment_id)
values
  ('00000000-0000-0000-0000-0000000029e1', '00000000-0000-0000-0000-0000000029d1', 30000, 'captured', 30000,
   now() - interval '1 day', 'pay_s29captured'),
  ('00000000-0000-0000-0000-0000000029e2', '00000000-0000-0000-0000-0000000029d2', 5000, 'pending', 0, null, null);
insert into public.refunds (id, order_id, payment_id, amount_paise, reason, status, source, idempotency_key,
                            requested_by, failure_reason)
values
  ('00000000-0000-0000-0000-0000000029f1', '00000000-0000-0000-0000-0000000029d1',
   '00000000-0000-0000-0000-0000000029e1', 1000, 'DEV missing item', 'requested', 'admin', 's29-refund-key-00001',
   tests.uid('finance'), null),
  ('00000000-0000-0000-0000-0000000029f2', '00000000-0000-0000-0000-0000000029d1',
   '00000000-0000-0000-0000-0000000029e1', 500, 'DEV damaged item', 'failed', 'admin', 's29-refund-key-00002',
   null, 'DEV provider error');

-- ================================================================== roles
select tests.authenticate_as_anon();
select throws_ok($$ select public.admin_list_payments() $$, '42501', null, 'anon cannot list payments');
reset role;
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$ select public.admin_list_payments() $$, 'PT403', null, 'operations cannot list payments');
select throws_ok($$ select public.admin_list_refunds() $$, 'PT403', null, 'operations cannot list refunds');
reset role;
select tests.authenticate_as(tests.uid('support'));
select throws_ok($$ select public.admin_list_refunds() $$, 'PT403', null, 'support cannot list refunds');
reset role;
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok($$ select public.admin_list_payments() $$, 'PT403', null, 'a viewer cannot list payments');
reset role;

-- =============================================================== payments
select tests.authenticate_as(tests.uid('finance'));
select ok(
  tests.has(public.admin_list_payments(null, 1, 100), '00000000-0000-0000-0000-0000000029e1')
    and tests.has(public.admin_list_payments(null, 1, 100), '00000000-0000-0000-0000-0000000029e2'),
  'finance lists payments'
);
select is(
  tests.item(public.admin_list_payments(null, 1, 100), '00000000-0000-0000-0000-0000000029e1') ->> 'orderNumber',
  'S29-0001', 'a payment links to its order'
);
select ok(
  tests.has(public.admin_list_payments('captured', 1, 100), '00000000-0000-0000-0000-0000000029e1')
    and not tests.has(public.admin_list_payments('captured', 1, 100), '00000000-0000-0000-0000-0000000029e2'),
  'the status filter keeps only captured payments'
);
select throws_ok($$ select public.admin_list_payments('lost') $$, 'PT422', null, 'an unknown status is refused');
select ok((public.admin_list_payments() #>> '{counts,captured}')::int >= 1
            and (public.admin_list_payments() #>> '{counts,pending}')::int >= 1,
  'counts per status');
select ok((public.admin_list_payments() #>> '{summary,capturedPaise7d}')::bigint >= 30000,
  'the summary adds up what was captured in the last 7 days');
select is(jsonb_array_length(public.admin_list_payments(null, 1, 1) -> 'items'), 1, 'paging applies the page size');
select is((public.admin_list_payments(null, 1, 1000) #>> '{pagination,pageSize}')::int, 100,
  'the page size is capped at 100');
reset role;

-- ================================================================ refunds
select tests.authenticate_as(tests.uid('super'));
select ok(
  tests.has(public.admin_list_refunds(null, 1, 100), '00000000-0000-0000-0000-0000000029f1')
    and tests.has(public.admin_list_refunds(null, 1, 100), '00000000-0000-0000-0000-0000000029f2'),
  'super lists refunds'
);
select is(
  tests.item(public.admin_list_refunds(null, 1, 100), '00000000-0000-0000-0000-0000000029f1') ->> 'requestedBy',
  'Test s29-fin', 'a refund names the staff member who asked for it'
);
select is(
  tests.item(public.admin_list_refunds(null, 1, 100), '00000000-0000-0000-0000-0000000029f2') ->> 'failureReason',
  'DEV provider error', 'a failed refund says why'
);
select ok(
  tests.has(public.admin_list_refunds('open', 1, 100), '00000000-0000-0000-0000-0000000029f1')
    and not tests.has(public.admin_list_refunds('open', 1, 100), '00000000-0000-0000-0000-0000000029f2'),
  'open refunds are the ones still in progress'
);
select ok(tests.has(public.admin_list_refunds('failed', 1, 100), '00000000-0000-0000-0000-0000000029f2'),
  'one status at a time');
select throws_ok($$ select public.admin_list_refunds('lost') $$, 'PT422', null, 'an unknown status is refused');
select ok((public.admin_list_refunds() #>> '{summary,openPaise}')::bigint >= 1000,
  'the summary adds up the open refunds');
reset role;

select * from finish();
rollback;
