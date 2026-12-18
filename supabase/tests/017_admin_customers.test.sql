-- M2-2 step 2.5 (ADR-0018 §5): Customers for staff. Roles, search, the list's order counts,
-- last order and status, the detail's orders, delivered value, addresses and support chats,
-- and no family data. Checks find this file's customers by name or id, so other local data
-- never interferes. DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
grant select on actors to authenticated, service_role, anon;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
-- This file's customers in the caller's list for a search text.
create function tests.found(p_search text) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(i), '[]'::jsonb)
    from jsonb_array_elements(public.admin_list_customers(p_search, 1, 100) -> 'items') i
   where (i ->> 'id')::uuid in (select user_id from actors where label like 'cust%')
$$;
create function tests.row_for(p_label text) returns jsonb language sql stable as $$
  select i from jsonb_array_elements(public.admin_list_customers('DEV S25', 1, 100) -> 'items') i
   where (i ->> 'id')::uuid = tests.uid(p_label)
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super',    tests.create_user('s25-super', '{super_admin}', true)),
  ('ops',      tests.create_user('s25-ops', '{operations_admin}', true)),
  ('finance',  tests.create_user('s25-fin', '{finance_admin}', true)),
  ('support',  tests.create_user('s25-support', '{support_agent}', true)),
  ('dispatch', tests.create_user('s25-dispatch', '{dispatch_admin}', true)),
  ('viewer',   tests.create_user('s25-viewer', '{viewer}', true)),
  ('rider',    tests.create_user('s25-rider', '{rider}', true)),
  ('cust',     tests.create_user('s25-cust', '{customer}', false)),
  ('cust2',    tests.create_user('s25-cust2', '{customer}', false)),
  ('cust3',    tests.create_user('s25-cust3', '{customer}', false)),
  ('cust4',    tests.create_user('s25-cust4', '{customer}', false));

insert into public.profiles (id, full_name, phone_e164) values
  (tests.uid('cust'),  'DEV S25 Alpha Customer', '+919925000001'),
  (tests.uid('cust2'), 'DEV S25 Beta 50%_Customer', '+919925000002'),
  (tests.uid('cust3'), 'DEV S25 Gamma Customer', '+919925000003'),
  (tests.uid('cust4'), 'DEV S25 Delta Customer', '+919925000004')
on conflict (id) do update set full_name = excluded.full_name, phone_e164 = excluded.phone_e164;
-- A staff member's profile is never a customer.
insert into public.profiles (id, full_name, phone_e164) values
  (tests.uid('ops'), 'DEV S25 Staff Not Customer', '+919925000009')
on conflict (id) do update set full_name = excluded.full_name;

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000025a1', 'S25-ZONE', 'DEV S25 Zone', 'active', true);
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000025b1', '00000000-0000-0000-0000-0000000025a1',
   public.current_business_date() + 1, '06:00', '08:00', now() + interval '6 hours', 50);
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city,
                                       state, pin_code, serviceability, zone_id, is_default, archived_at)
values
  ('00000000-0000-0000-0000-0000000025c1', tests.uid('cust'), 'home', 'DEV S25 Alpha', '+919925000001',
   'DEV House 25', 'DEV Madhapur', 'DEV City', 'DEV State', '999825', 'serviceable',
   '00000000-0000-0000-0000-0000000025a1', true, null),
  ('00000000-0000-0000-0000-0000000025c2', tests.uid('cust'), 'work', 'DEV S25 Alpha', '+919925000001',
   'DEV Office 25', 'DEV Kondapur', 'DEV City', 'DEV State', '999825', 'serviceable',
   '00000000-0000-0000-0000-0000000025a1', false, null),
  ('00000000-0000-0000-0000-0000000025c3', tests.uid('cust'), 'other', 'DEV S25 Alpha', '+919925000001',
   'DEV Old House', 'DEV Archived', 'DEV City', 'DEV State', '999825', 'serviceable',
   '00000000-0000-0000-0000-0000000025a1', false, now());

-- Orders straight into the table (the flows that create them have their own tests).
create function tests.order(p_id uuid, p_user uuid, p_number text, p_status text, p_total bigint,
                            p_adjust bigint, p_placed timestamptz)
returns void language sql as $$
  insert into public.orders (id, order_number, user_id, status, payment_status, payment_method,
                             subtotal_paise, delivery_fee_paise, tax_mode, tax_configured, total_paise,
                             fulfilment_adjustment_paise, zone_id, delivery_slot_id, delivery_date,
                             slot_starts_at, slot_ends_at, shipping_address_snapshot, idempotency_key,
                             request_fingerprint, placed_at, confirmed_at, delivered_at, cancelled_at)
  values (p_id, p_number, p_user, p_status::public.order_status,
          case p_status when 'pending_payment' then 'pending' when 'cancelled' then 'voided' else 'captured' end
            ::public.payment_status,
          'online', p_total, 0, 'inclusive', false, p_total, p_adjust,
          '00000000-0000-0000-0000-0000000025a1', '00000000-0000-0000-0000-0000000025b1',
          public.current_business_date() + 1, '06:00', '08:00', '{"locality": "DEV Madhapur"}'::jsonb,
          'idem-' || replace(p_id::text, '-', ''), repeat('a', 64), p_placed,
          case when p_status <> 'pending_payment' then p_placed end,
          case when p_status = 'delivered' then p_placed + interval '1 day' end,
          case when p_status = 'cancelled' then p_placed + interval '1 hour' end)
$$;
select tests.order('00000000-0000-0000-0000-0000000025d1', tests.uid('cust'), 'S25-0001', 'delivered',
                   30000, 2000, now() - interval '5 days');
select tests.order('00000000-0000-0000-0000-0000000025d2', tests.uid('cust'), 'S25-0002', 'cancelled',
                   12000, 0, now() - interval '3 days');
select tests.order('00000000-0000-0000-0000-0000000025d3', tests.uid('cust'), 'S25-0003', 'confirmed',
                   9900, 0, now() - interval '1 hour');
select tests.order('00000000-0000-0000-0000-0000000025d4', tests.uid('cust2'), 'S25-0004', 'delivered',
                   5000, 0, now() - interval '40 days');
-- Refunds on the delivered order: an admin refund counts against the value, a shortfall
-- refund doesn't (its items are already left out through the adjustment).
insert into public.payments (id, order_id, amount_paise, status, captured_amount_paise, captured_at,
                             provider_payment_id)
values ('00000000-0000-0000-0000-0000000025e1', '00000000-0000-0000-0000-0000000025d1', 30000,
        'captured', 30000, now() - interval '5 days', 'pay_s25delivered');
insert into public.refunds (order_id, payment_id, amount_paise, reason, status, source, idempotency_key,
                            processed_at)
values
  ('00000000-0000-0000-0000-0000000025d1', '00000000-0000-0000-0000-0000000025e1', 1500, 'DEV admin refund',
   'processed', 'admin', 's25-refund-admin-0001', now()),
  ('00000000-0000-0000-0000-0000000025d1', '00000000-0000-0000-0000-0000000025e1', 2000, 'DEV shortfall',
   'processed', 'shortfall', 's25-refund-short-0001', now()),
  ('00000000-0000-0000-0000-0000000025d1', '00000000-0000-0000-0000-0000000025e1', 700, 'DEV pending refund',
   'requested', 'admin', 's25-refund-pend-00001', null);

insert into public.support_tickets (ticket_number, user_id, order_id, topic, status)
values ('SAM-TKT-925001', tests.uid('cust'), '00000000-0000-0000-0000-0000000025d1', 'other', 'open');
insert into public.account_deletion_requests (user_id) values (tests.uid('cust2'));
update public.profiles set full_name = null, phone_e164 = null, anonymised_at = now() where id = tests.uid('cust3');
insert into public.notification_tokens (user_id, token, platform)
values (tests.uid('cust'), 'ExponentPushToken[s25devtoken0001]', 'android');

-- No access without a role that reads customers.
select tests.authenticate_as_anon();
select throws_ok($$ select public.admin_list_customers() $$, '42501', null,
  'anon cannot list customers');
reset role;
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$ select public.admin_list_customers() $$, 'PT403', null,
  'a customer cannot list customers');
reset role;
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok($$ select public.admin_list_customers() $$, 'PT403', null,
  'a viewer cannot list customers (personal data)');
select throws_ok(format($$ select public.admin_get_customer(%L) $$, tests.uid('cust')), 'PT403', null,
  'a viewer cannot open a customer');
reset role;
select tests.authenticate_as(tests.uid('dispatch'));
select throws_ok($$ select public.admin_list_customers() $$, 'PT403', null,
  'dispatch cannot list customers');
reset role;
select tests.authenticate_as(tests.uid('rider'));
select throws_ok($$ select public.admin_list_customers() $$, 'PT403', null,
  'a rider cannot list customers');
reset role;

-- The list: search, counts, last order, area and status. cust3 has no name or phone after
-- anonymisation, so searches can't find it.
select tests.authenticate_as(tests.uid('super'));
select is(jsonb_array_length(tests.found('DEV S25')), 3, 'super lists the customers by name');
select is(jsonb_array_length(public.admin_list_customers('Staff Not Customer') -> 'items'), 0,
  'staff profiles are not customers');
select is(tests.found('99250 00001') -> 0 ->> 'name', 'DEV S25 Alpha Customer',
  'a customer is found by phone digits with spaces');
select is(jsonb_array_length(tests.found('%_')), 1,
  'LIKE wildcards in the search are matched literally');
select is(jsonb_array_length(tests.found('S25-0001')), 0, 'the list does not search order numbers');
select is(tests.row_for('cust') ->> 'orderCount', '3', 'the list counts every order');
select is(tests.row_for('cust') #>> '{lastOrder,orderNumber}', 'S25-0003', 'the last order is the newest');
select is(tests.row_for('cust') ->> 'area', 'DEV Madhapur', 'the area is the default address locality');
select is(tests.row_for('cust') ->> 'status', 'active', 'a customer is active');
select is(tests.row_for('cust2') ->> 'status', 'deletion_requested',
  'an open deletion request shows on the customer');
select is(jsonb_typeof(tests.row_for('cust4') -> 'lastOrder'), 'null', 'no orders, no last order');
select is(tests.row_for('cust4') ->> 'orderCount', '0', 'no orders, a zero count');
select is(jsonb_typeof(tests.row_for('cust4') -> 'area'), 'null', 'no address, no area');
reset role;
select tests.authenticate_as(tests.uid('ops'));
select is(
  (select array_agg(x.i ->> 'id' order by x.ord)
     from jsonb_array_elements(tests.found('DEV S25')) with ordinality as x (i, ord)),
  array[tests.uid('cust')::text, tests.uid('cust2')::text, tests.uid('cust4')::text],
  'customers with the most recent order come first, those without orders last'
);
select is(
  (public.admin_list_customers('DEV S25', 1, 2) -> 'pagination') ->> 'totalPages', '2',
  'pages follow the page size'
);
select is(jsonb_array_length(public.admin_list_customers('DEV S25', 3, 2) -> 'items'), 0,
  'a page past the end is empty');
select is(((public.admin_list_customers(null, 1, 1000) -> 'pagination') ->> 'pageSize')::int, 100,
  'the page size is capped at 100');
select ok(((public.admin_list_customers() -> 'summary') ->> 'total')::int >= 3,
  'the summary counts all customers');
select ok(((public.admin_list_customers() -> 'summary') ->> 'orderedLast30Days')::int >= 1,
  'the summary counts customers who ordered in the last 30 days');
reset role;

-- The detail.
select tests.authenticate_as(tests.uid('finance'));
select is(public.admin_get_customer(tests.uid('cust')) ->> 'name', 'DEV S25 Alpha Customer',
  'finance opens a customer');
select is(public.admin_get_customer(tests.uid('cust')) #>> '{orderStats,total}', '3', 'orders are counted');
select is(public.admin_get_customer(tests.uid('cust')) #>> '{orderStats,delivered}', '1',
  'delivered orders are counted');
select is(public.admin_get_customer(tests.uid('cust')) #>> '{orderStats,cancelled}', '1',
  'cancelled orders are counted');
select is(public.admin_get_customer(tests.uid('cust')) #>> '{orderStats,deliveredPaise}', '26500',
  'delivered value: total less items not packed, less processed refunds other than shortfall');
select is(public.admin_get_customer(tests.uid('cust')) -> 'recentOrders' -> 0 ->> 'orderNumber', 'S25-0003',
  'recent orders are newest first');
select is(jsonb_array_length(public.admin_get_customer(tests.uid('cust')) -> 'addresses'), 2,
  'archived addresses are left out');
select is(public.admin_get_customer(tests.uid('cust')) -> 'addresses' -> 0 ->> 'locality', 'DEV Madhapur',
  'the default address comes first');
select is(public.admin_get_customer(tests.uid('cust')) -> 'pushPlatforms', '["android"]'::jsonb,
  'devices with notifications allowed are listed by platform');
select is(jsonb_typeof(public.admin_get_customer(tests.uid('cust')) -> 'supportTickets'), 'null',
  'finance gets no support chats');
select is(
  (select array_agg(k order by k) from jsonb_object_keys(public.admin_get_customer(tests.uid('cust'))) k),
  array['addresses', 'anonymisedAt', 'deletion', 'id', 'lastSignInAt', 'name', 'orderStats', 'phone',
        'pushPlatforms', 'recentOrders', 'since', 'status', 'supportTickets', 'wallet'],
  'the detail has no family data'
);
select throws_ok(format($$ select public.admin_get_customer(%L) $$, tests.uid('ops')), 'PT404', null,
  'a staff member is not a customer');
select throws_ok($$ select public.admin_get_customer('00000000-0000-0000-0000-0000000025ff') $$, 'PT404', null,
  'an unknown id is not found');
reset role;
select tests.authenticate_as(tests.uid('support'));
select is(public.admin_get_customer(tests.uid('cust')) -> 'supportTickets' -> 0 ->> 'ticketNumber',
  'SAM-TKT-925001', 'support sees the customer''s support chats');
select is(public.admin_get_customer(tests.uid('cust')) -> 'supportTickets' -> 0 ->> 'orderNumber',
  'S25-0001', 'a chat shows its order');
select is(public.admin_get_customer(tests.uid('cust2')) #>> '{deletion,status}', 'requested',
  'the detail shows the deletion request');
select is(public.admin_get_customer(tests.uid('cust3')) ->> 'status', 'deleted',
  'an anonymised customer is deleted');
select is(public.admin_get_customer(tests.uid('cust3')) ->> 'name', null,
  'an anonymised customer has no name');
select ok(public.admin_get_customer(tests.uid('cust3')) ->> 'anonymisedAt' is not null,
  'the detail says when the customer was anonymised');
select is(public.admin_get_customer(tests.uid('cust3')) -> 'recentOrders', '[]'::jsonb,
  'a customer without orders has an empty order list');
reset role;

select * from finish();
rollback;
