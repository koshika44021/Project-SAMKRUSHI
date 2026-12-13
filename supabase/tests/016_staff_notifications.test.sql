-- M2-2 step 2.4 (ADR-0018 §6): staff notifications. Items per role, System health problems,
-- unread counts and the seen bookmark, no direct table access, and no access for anon,
-- customers and riders. Checks look for this file's own items by id, so other local data
-- never interferes. DEV synthetic data.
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
-- Does the caller's attention list contain this item?
create function tests.sees(p_key text) returns boolean language sql stable as $$
  select exists (
    select 1 from jsonb_array_elements(public.admin_attention_items() -> 'items') i
     where (i ->> 'id')::uuid = tests.iid(p_key)
  )
$$;
create function tests.total() returns int language sql stable as $$
  select coalesce(sum(v::int), 0)::int
    from jsonb_each_text(public.admin_attention_items() -> 'counts') as c(k, v)
$$;
-- The unread flag of one of this file's items in the caller's list.
create function tests.item_unread(p_key text) returns boolean language sql stable as $$
  select (i ->> 'unread')::boolean
    from jsonb_array_elements(public.admin_attention_items() -> 'items') i
   where (i ->> 'id')::uuid = tests.iid(p_key)
$$;
-- The caller's health problem for one check key (null when the check is OK).
create function tests.health(p_key text) returns jsonb language sql stable as $$
  select h from jsonb_array_elements(public.admin_attention_items() -> 'health') h
   where h ->> 'key' = p_key
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super',   tests.create_user('s24-super', '{super_admin}', true)),
  ('ops',     tests.create_user('s24-ops', '{operations_admin}', true)),
  ('ops2',    tests.create_user('s24-ops2', '{operations_admin}', true)),
  ('finance', tests.create_user('s24-fin', '{finance_admin}', true)),
  ('support', tests.create_user('s24-support', '{support_agent}', true)),
  ('viewer',  tests.create_user('s24-viewer', '{viewer}', true)),
  ('rider',   tests.create_user('s24-rider', '{rider}', true)),
  ('cust',    tests.create_user('s24-cust', '{customer}', false));

with t as (
  insert into public.support_tickets (ticket_number, user_id, topic, status)
  values ('SAM-TKT-916001', tests.uid('cust'), 'other', 'open') returning id
) insert into ids select 'ticket', id from t;
with d as (
  insert into public.account_deletion_requests (user_id) values (tests.uid('cust')) returning id
) insert into ids select 'deletion', id from d;
with p as (
  insert into public.payment_exceptions (exception_type) values ('invalid_event') returning id
) insert into ids select 'payment', id from p;
with x as (
  insert into public.operations_exceptions (exception_type) values ('over_receipt') returning id
) insert into ids select 'operations', id from x;

-- No access without a dashboard role.
select tests.authenticate_as_anon();
select throws_ok($$ select public.admin_attention_items() $$, '42501', null,
  'anon cannot read attention items');
reset role;
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$ select public.admin_attention_items() $$, 'PT403', null,
  'a customer cannot read attention items');
select throws_ok($$ select public.admin_mark_notifications_seen(now()) $$, 'PT403', null,
  'a customer cannot mark notifications seen');
reset role;
select tests.authenticate_as(tests.uid('rider'));
select throws_ok($$ select public.admin_attention_items() $$, 'PT403', null,
  'a rider cannot read attention items');
reset role;

-- The bookmark table is reachable only through the RPCs.
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$ select * from public.staff_notification_state $$, '42501', null,
  'staff cannot read the bookmark table directly');
reset role;

-- Items per role.
select tests.authenticate_as(tests.uid('super'));
select ok(
  tests.sees('ticket') and tests.sees('deletion') and tests.sees('payment') and tests.sees('operations'),
  'super sees tickets, deletion requests, payment and operations exceptions'
);
select ok(public.admin_attention_items() ->> 'asOf' is not null, 'the list says when it was read');
reset role;
select tests.authenticate_as(tests.uid('ops'));
select ok(tests.sees('operations'), 'operations sees operations exceptions');
select ok(
  not tests.sees('payment') and not tests.sees('ticket') and not tests.sees('deletion'),
  'operations does not see payment exceptions, tickets or deletion requests'
);
reset role;
select tests.authenticate_as(tests.uid('finance'));
select ok(tests.sees('payment') and tests.sees('operations'),
  'finance sees payment and operations exceptions');
select ok(not tests.sees('ticket') and not tests.sees('deletion'),
  'finance does not see tickets or deletion requests');
reset role;
select tests.authenticate_as(tests.uid('support'));
select ok(tests.sees('ticket') and tests.sees('deletion'), 'support sees tickets and deletion requests');
select ok(not tests.sees('payment') and not tests.sees('operations'),
  'support does not see exceptions');
select is(
  (select i ->> 'title' from jsonb_array_elements(public.admin_attention_items() -> 'items') i
    where (i ->> 'id')::uuid = tests.iid('ticket')),
  'SAM-TKT-916001', 'the ticket item carries its ticket number'
);
reset role;
select tests.authenticate_as(tests.uid('viewer'));
select is(public.admin_attention_items() -> 'items', '[]'::jsonb, 'viewer has no items');
select is(public.admin_attention_items() -> 'counts', '{}'::jsonb, 'viewer has no counts');
reset role;

-- System health problems: only for the roles that see System health.
insert into public.scheduled_job_runs (job_name, status, finished_at, error)
values ('s24-test-job', 'failed', now(), 'DEV test failure');
select tests.authenticate_as(tests.uid('support'));
select is(jsonb_typeof(public.admin_attention_items() -> 'health'), 'null',
  'support gets no System health problems');
reset role;
select tests.authenticate_as(tests.uid('viewer'));
select is(jsonb_typeof(public.admin_attention_items() -> 'health'), 'null',
  'viewer gets no System health problems');
reset role;
select tests.authenticate_as(tests.uid('super'));
select ok(tests.health('job_failures') is not null, 'super sees the failed job run as a problem');
reset role;
select tests.authenticate_as(tests.uid('finance'));
select ok(tests.health('job_failures') is not null, 'finance sees System health problems');
reset role;
select tests.authenticate_as(tests.uid('ops2'));
select is(
  (select count(*)::int from jsonb_array_elements(public.admin_attention_items() -> 'health') h
    where h ->> 'severity' = 'ok'),
  0, 'only failing checks are listed'
);
select is(tests.health('job_failures') ->> 'unread', 'true',
  'a problem is unread before the panel was opened');
select ok(public.admin_mark_notifications_seen(now()) is not null, 'operations marks notifications seen');
select is(tests.health('job_failures') ->> 'unread', 'false', 'a seen problem is read');
reset role;
insert into public.scheduled_job_runs (job_name, status, finished_at, error)
values ('s24-test-job', 'failed', now(), 'DEV second test failure');
select tests.authenticate_as(tests.uid('ops2'));
select is(tests.health('job_failures') ->> 'unread', 'true',
  'a problem whose count grew is unread again');
reset role;

-- Unread: everything before the first open, nothing after it, newer items again.
select tests.authenticate_as(tests.uid('support'));
select is((public.admin_attention_items() ->> 'unread')::int, tests.total(),
  'a staff member who never opened the panel has every item unread');
select is(public.admin_mark_notifications_seen(now() - interval '2 minutes'),
  now() - interval '2 minutes', 'the bookmark moves to the time of the list the panel showed');
select ok(tests.item_unread('ticket') and tests.item_unread('deletion'),
  'items newer than that list stay unread');
select is(public.admin_mark_notifications_seen(now()), now(), 'support marks everything seen');
select is((public.admin_attention_items() ->> 'unread')::int, 0, 'no unread after marking seen');
select is(public.admin_mark_notifications_seen(now() - interval '1 hour'), now(),
  'the bookmark never moves backwards');
reset role;
select tests.authenticate_as(tests.uid('finance'));
select is(public.admin_mark_notifications_seen(now() + interval '1 hour'), now(),
  'the bookmark is never later than now');
select is((public.admin_attention_items() ->> 'unread')::int, 0, 'finance has no unread');
select ok(tests.total() >= 2, 'counts still include seen items');
reset role;
with p as (
  insert into public.payment_exceptions (exception_type, created_at)
  values ('refund_mismatch', now() + interval '1 minute') returning id
) insert into ids select 'payment2', id from p;
select tests.authenticate_as(tests.uid('finance'));
select is((public.admin_attention_items() ->> 'unread')::int, 1, 'a newer item is unread again');
select is(
  (public.admin_attention_items() -> 'items' -> 0 ->> 'id')::uuid, tests.iid('payment2'),
  'items are newest first'
);
reset role;
select tests.authenticate_as(tests.uid('ops'));
select is((public.admin_attention_items() ->> 'unread')::int, tests.total(),
  'each staff member has their own bookmark');
reset role;

select * from finish();
rollback;
