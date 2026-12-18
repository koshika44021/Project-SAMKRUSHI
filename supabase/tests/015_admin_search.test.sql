-- M2-2 step 2.3 (ADR-0018 §4): global admin search. Groups by role, farmer phone masking,
-- phone search only for full-contact readers, 2-character minimum, literal matching of
-- LIKE wildcards, and no access for anon, customers and riders. DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
grant select on actors to authenticated, service_role, anon;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('super',    tests.create_user('s23-super', '{super_admin}', true)),
  ('ops',      tests.create_user('s23-ops', '{operations_admin}', true)),
  ('support',  tests.create_user('s23-support', '{support_agent}', true)),
  ('dispatch', tests.create_user('s23-dispatch', '{dispatch_admin}', true)),
  ('viewer',   tests.create_user('s23-viewer', '{viewer}', true)),
  ('rider',    tests.create_user('s23-rider', '{rider}', true)),
  ('cust',     tests.create_user('s23-cust', '{customer}', false));

insert into public.profiles (id, full_name, phone_e164)
values (tests.uid('cust'), 'DEV Searchable Customer', '+919915009876')
on conflict (id) do update set full_name = excluded.full_name, phone_e164 = excluded.phone_e164;

insert into public.suppliers (id, supplier_code, name, supplier_type, status)
values ('00000000-0000-0000-0000-0000000023f1', 'SAM-FRM-915001', 'DEV Searchable Farmer', 'farmer', 'active');
insert into public.supplier_contacts (supplier_id, contact_type, phone_e164)
values ('00000000-0000-0000-0000-0000000023f1', 'primary', '+919915001234');

insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable)
values (
  '00000000-0000-0000-0000-0000000023a1', 'DEV-SRCH-1',
  (select id from public.categories where kind = 'produce' order by created_at limit 1),
  'DEV Searchable Fruit', 'dev-searchable-fruit', 'kg', true
);

-- No access without a dashboard role.
select tests.authenticate_as_anon();
select throws_ok($$ select public.admin_search('DEV Searchable') $$, '42501', null,
  'anon cannot call admin_search');
reset role;
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$ select public.admin_search('DEV Searchable') $$, 'PT403', null,
  'a customer cannot search');
reset role;
select tests.authenticate_as(tests.uid('rider'));
select throws_ok($$ select public.admin_search('DEV Searchable') $$, 'PT403', null,
  'a rider cannot search');
reset role;

-- super_admin sees every group, with full farmer phones.
select tests.authenticate_as(tests.uid('super'));
select is(
  public.admin_search('DEV Searchable Farmer') -> 'farmers' -> 0 ->> 'code', 'SAM-FRM-915001',
  'super finds a farmer by name'
);
select is(
  public.admin_search('frm-915001') -> 'farmers' -> 0 ->> 'name', 'DEV Searchable Farmer',
  'super finds a farmer by code, case-insensitively'
);
select is(
  public.admin_search('9915001234') -> 'farmers' -> 0 ->> 'phone', '+919915001234',
  'super finds a farmer by phone digits and sees the full number'
);
select is(
  public.admin_search('DEV Searchable Fruit') -> 'products' -> 0 ->> 'code', 'DEV-SRCH-1',
  'super finds a product by name'
);
select is(
  jsonb_typeof(public.admin_search('DEV Searchable') -> 'orders'), 'array',
  'super gets an orders group'
);
select is(
  public.admin_search('Searchable Customer') -> 'customers' -> 0 ->> 'phone', '+919915009876',
  'super finds a customer by name'
);
select is(
  public.admin_search('99150 09876') -> 'customers' -> 0 ->> 'name', 'DEV Searchable Customer',
  'super finds a customer by phone digits with spaces'
);
select is(
  jsonb_array_length(public.admin_search('%%') -> 'farmers'), 0,
  'LIKE wildcards in the query are matched literally'
);
select is(
  public.admin_search('D'),
  jsonb_build_object('query', 'D', 'farmers', '[]'::jsonb, 'products', '[]'::jsonb,
    'orders', '[]'::jsonb, 'customers', '[]'::jsonb),
  'a one-character query returns empty groups'
);
reset role;

-- viewer: farmers with masked phones and no phone search; catalog; no orders or customers.
select tests.authenticate_as(tests.uid('viewer'));
select is(
  public.admin_search('DEV Searchable Farmer') -> 'farmers' -> 0 ->> 'phone', '+91******1234',
  'viewer sees a masked farmer phone'
);
select is(
  jsonb_array_length(public.admin_search('9915001234') -> 'farmers'), 0,
  'viewer cannot find a farmer by phone digits'
);
select is(
  public.admin_search('DEV Searchable Fruit') -> 'products' -> 0 ->> 'code', 'DEV-SRCH-1',
  'viewer finds products'
);
select ok(
  public.admin_search('DEV Searchable') -> 'orders' = 'null'::jsonb
    and public.admin_search('DEV Searchable') -> 'customers' = 'null'::jsonb,
  'viewer gets no orders or customers group'
);
reset role;

-- support_agent: no farmers; catalog, orders and customers.
select tests.authenticate_as(tests.uid('support'));
select is(public.admin_search('DEV Searchable') -> 'farmers', 'null'::jsonb,
  'support gets no farmers group');
select is(
  public.admin_search('Searchable Customer') -> 'customers' -> 0 ->> 'name', 'DEV Searchable Customer',
  'support finds customers'
);
select is(jsonb_typeof(public.admin_search('DEV Searchable') -> 'orders'), 'array',
  'support gets an orders group');
reset role;

-- dispatch_admin: orders only.
select tests.authenticate_as(tests.uid('dispatch'));
select ok(
  public.admin_search('DEV Searchable') -> 'farmers' = 'null'::jsonb
    and public.admin_search('DEV Searchable') -> 'products' = 'null'::jsonb
    and public.admin_search('DEV Searchable') -> 'customers' = 'null'::jsonb
    and jsonb_typeof(public.admin_search('DEV Searchable') -> 'orders') = 'array',
  'dispatch gets only the orders group'
);
reset role;

-- operations_admin: farmers with full phones, customers.
select tests.authenticate_as(tests.uid('ops'));
select is(
  public.admin_search('9915001234') -> 'farmers' -> 0 ->> 'code', 'SAM-FRM-915001',
  'operations finds a farmer by phone digits'
);
select is(
  public.admin_search('Searchable Customer') -> 'customers' -> 0 ->> 'name', 'DEV Searchable Customer',
  'operations finds customers'
);
reset role;

select * from finish();
rollback;
