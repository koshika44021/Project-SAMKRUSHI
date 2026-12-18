-- M2-6 step 6.2 (ADR-0022 §2): the milk catalog. The volume units and the
-- product kind, milk kept out of produce (supply, the availability pool, the
-- pack quote), daily limits and the locked count, the booking window and
-- cutoff, Milk › Products & limits (design m2-admin 12), bottle weights and
-- the app's availability. DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table ctx (key text primary key, val jsonb);
grant select, insert, update on ctx to authenticated, service_role;
create function tests.uid(p_key text) returns uuid language sql stable as
  $$ select (val #>> '{}')::uuid from ctx where key = p_key $$;
create function tests.ctx(p_key text) returns jsonb language sql stable as
  $$ select val from ctx where key = p_key $$;
create function tests.put(p_key text, p_val jsonb) returns void language sql as
  $$ insert into ctx values (p_key, p_val) on conflict (key) do update set val = excluded.val $$;
-- As one user: the SQLSTATE of a statement ('00000' when it succeeds).
create function tests.state_as(p_key text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(tests.uid(p_key));
  v := tests.sqlstate_of(p_sql);
  perform tests.clear_authentication();
  return v;
end;
$$;
-- A size's current version (the RPCs guard edits with it).
create function tests.kv(p_sku uuid) returns integer language sql stable security definer set search_path = '' as
  $$ select version from public.product_skus where id = p_sku $$;
-- One size of a milk list or availability result.
create function tests.size_in(p_list jsonb, p_sku uuid) returns jsonb language sql immutable as $$
  select s from jsonb_array_elements(p_list -> 'products') p, jsonb_array_elements(p -> 'sizes') s
  where s ->> 'skuId' = p_sku::text
$$;
create function tests.days_of(p_availability jsonb, p_sku uuid) returns jsonb language sql immutable as $$
  select s -> 'days' from jsonb_array_elements(p_availability -> 'sizes') s where s ->> 'skuId' = p_sku::text
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

select tests.put('super', to_jsonb(tests.create_user('m29-super', '{super_admin}', true)));
select tests.put('ops', to_jsonb(tests.create_user('m29-ops', '{operations_admin}', true)));
select tests.put('fin', to_jsonb(tests.create_user('m29-fin', '{finance_admin}', true)));
select tests.put('support', to_jsonb(tests.create_user('m29-support', '{support_agent}', true)));
select tests.put('dispatch', to_jsonb(tests.create_user('m29-dispatch', '{dispatch_admin}', true)));
select tests.put('viewer', to_jsonb(tests.create_user('m29-viewer', '{viewer}', true)));
select tests.put('cust', to_jsonb(tests.create_user('m29-cust', '{customer}', false)));

-- A milk product with a 500 ml size (limit 2) and a 1 L size (limit 10, at most 3 a day), and a
-- produce product with a 1 kg size.
insert into public.products (id, product_code, category_id, name, slug, base_unit, quantity_precision, kind, is_listable)
select '00000000-0000-0000-0000-0000000029a1', 'T29-MILK', c.id, 'T29 Milk (DEV)', 't29-milk', 'ml', 0, 'milk', true
from public.categories c where c.code = 'milk';
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise,
                                 min_order_packs, max_order_packs, order_step_packs) values
  ('00000000-0000-0000-0000-0000000029b1', '00000000-0000-0000-0000-0000000029a1', 'T29-MILK-500', '500 ml', 500, 'bottle', 3400, 1, null, 1),
  ('00000000-0000-0000-0000-0000000029b2', '00000000-0000-0000-0000-0000000029a1', 'T29-MILK-1000', '1 L', 1000, 'bottle', 6400, 1, 3, 1);
insert into public.milk_size_limits (sku_id, daily_limit) values
  ('00000000-0000-0000-0000-0000000029b1', 2), ('00000000-0000-0000-0000-0000000029b2', 10);
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000029c1', 't29-veg', 'T29 Vegetables');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000029a2', 'T29-TOMATO', '00000000-0000-0000-0000-0000000029c1', 'T29 Tomato (DEV)', 't29-tomato', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000029b3', '00000000-0000-0000-0000-0000000029a2', 'T29-TOM-1KG', '1 kg', 1, 'pack', 4000);

-- ------------------------------------------------------------ units, kind
select results_eq(
  $$select code, dimension::text, to_canonical_factor, is_base_unit_allowed, is_sale_unit_allowed
    from public.units where code in ('ml', 'l', 'bottle') order by code$$,
  $$values ('bottle', 'count', null::numeric, false, true), ('l', 'volume', 1::numeric, false, false),
           ('ml', 'volume', 0.001::numeric, true, false)$$,
  'ml is milk''s base unit, litres are for totals, bottles are sold');
select is(public.convert_quantity(1500, 'ml', 'l'), 1.5::numeric, '1,500 ml is 1.5 L');
select is((select kind::text from public.categories where code = 'milk'), 'milk', 'milk has its own category');
select is((select kind::text from public.products where id = '00000000-0000-0000-0000-0000000029a2'), 'produce',
  'products are produce unless they are milk');

select throws_ok($$insert into public.products (product_code, category_id, name, slug, base_unit, quantity_precision, kind)
  values ('T29-BAD1', '00000000-0000-0000-0000-0000000029c1', 'T29 Bad', 't29-bad1', 'ml', 0, 'milk')$$,
  '23514', null, 'milk sits in a milk category');
select throws_ok($$insert into public.products (product_code, category_id, name, slug, base_unit)
  values ('T29-BAD2', '00000000-0000-0000-0000-0000000029c1', 'T29 Bad', 't29-bad2', 'ml')$$,
  '23514', null, 'produce is not measured by volume');
select throws_ok($$insert into public.products (product_code, category_id, name, slug, base_unit, kind)
  select 'T29-BAD3', c.id, 'T29 Bad', 't29-bad3', 'kg', 'milk' from public.categories c where c.code = 'milk'$$,
  '23514', null, 'milk is measured in ml');
select throws_ok($$insert into public.products (product_code, category_id, name, slug, base_unit, quantity_precision, kind)
  select 'T29-BAD4', c.id, 'T29 Bad', 't29-bad4', 'ml', 3, 'milk' from public.categories c where c.code = 'milk'$$,
  '23514', null, 'milk sizes are whole millilitres');
select throws_ok($$update public.products set kind = 'milk' where id = '00000000-0000-0000-0000-0000000029a2'$$,
  '23514', null, 'a product keeps its kind');
select throws_ok($$insert into public.categories (code, name, kind, parent_id)
  values ('t29-sub', 'T29 Sub', 'milk', '00000000-0000-0000-0000-0000000029c1')$$,
  '23514', null, 'a category and its group hold the same kind');
select throws_ok($$insert into public.product_skus (product_id, sku_code, label, pack_quantity, sale_unit, price_paise)
  values ('00000000-0000-0000-0000-0000000029a1', 'T29-MILK-PACK', '750 ml', 750, 'pack', 100)$$,
  '23514', null, 'milk is sold by the bottle');
select throws_ok($$insert into public.product_skus (product_id, sku_code, label, pack_quantity, sale_unit, price_paise)
  values ('00000000-0000-0000-0000-0000000029a2', 'T29-TOM-BTL', '1 kg', 1, 'bottle', 100)$$,
  '23514', null, 'only milk is sold by the bottle');
select throws_ok($$update public.product_skus set pack_quantity = 600 where id = '00000000-0000-0000-0000-0000000029b1'$$,
  '23514', null, 'a bottle keeps its volume; staff add a size instead');
select lives_ok($$update public.product_skus set approx_net_grams = 515 where id = '00000000-0000-0000-0000-0000000029b1'$$,
  'a bottle size carries the weight of its milk (decision 97)');
select throws_ok($$insert into public.milk_size_limits (sku_id, daily_limit) values ('00000000-0000-0000-0000-0000000029b3', 5)$$,
  '23514', null, 'only milk sizes have a daily limit');

-- ------------------------------------------------------- not produce
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000029f1', 'SAM-FRM-929001', 'T29 Farmer (DEV)', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('t29_src', 'T29 source') on conflict do nothing;
select throws_ok(format(
  $$insert into public.supply_confirmations (supplier_id, product_id, business_date, quantity, unit,
      confirmation_source, confirmed_by, confirmed_at)
    values ('00000000-0000-0000-0000-0000000029f1', '00000000-0000-0000-0000-0000000029a1',
            public.current_business_date() + 1, 10, 'ml', 't29_src', %L, now())$$, tests.uid('super')),
  '23514', 'milk has no farmer supply, purchase orders, batches or order lines', 'milk has no farmer supply');
select is((select count(*)::int from pg_trigger
            where not tgisinternal and tgname in ('supply_confirmations_produce_only', 'purchase_order_lines_produce_only',
                                                  'product_batches_produce_only', 'order_items_produce_only')),
  4, 'supply, purchase order lines, batches and order lines take produce only');
select is((select count(*)::int from private.product_availability_core(public.current_business_date() + 1, null,
            array['00000000-0000-0000-0000-0000000029a1', '00000000-0000-0000-0000-0000000029a2']::uuid[])),
  1, 'the availability pool (catalog, quote, Products & availability) holds produce only');

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000029d1', 'T29-ZONE', 'DEV T29 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999291', '00000000-0000-0000-0000-0000000029d1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000029d2', '00000000-0000-0000-0000-0000000029d1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 5);
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000029d3', tests.uid('cust'), 'home', 'DEV T29 Customer', '+919999929001',
        'DEV House 29', 'DEV Locality', 'DEV City', 'DEV State', '999291', 'serviceable',
        '00000000-0000-0000-0000-0000000029d1', true);
select tests.authenticate_as(tests.uid('cust'));
select tests.put('q', public.customer_get_checkout_quote(jsonb_build_object(
  'packs', jsonb_build_array(jsonb_build_object('packType', 'three_day',
    'lines', '[{"skuId": "00000000-0000-0000-0000-0000000029b2", "quantity": 1}]'::jsonb)),
  'addressId', '00000000-0000-0000-0000-0000000029d3', 'slotId', '00000000-0000-0000-0000-0000000029d2',
  'paymentMethod', 'online')));
select tests.clear_authentication();
select is(tests.ctx('q') ->> 'canPlaceOrder', 'false', 'a pack cannot hold milk');
select is(tests.ctx('q') #>> '{lines,0,issues,0,type}', 'unavailable', 'a milk size is unavailable in a pack');

-- ------------------------------------------------------ the daily count
select is(private.milk_count_change('00000000-0000-0000-0000-0000000029b1', public.current_business_date() + 2, 2), 2,
  'a booking takes bottles of a size on a date');
select throws_ok($$select private.milk_count_change('00000000-0000-0000-0000-0000000029b1', public.current_business_date() + 2, 1)$$,
  'PT409', 'milk_limit_reached', 'no date goes over its daily limit');
select is(private.milk_count_change('00000000-0000-0000-0000-0000000029b1', public.current_business_date() + 2, -1), 1,
  'a cancelled bottle frees its place');
select throws_ok($$select private.milk_count_change('00000000-0000-0000-0000-0000000029b1', public.current_business_date() + 2, -5)$$,
  '23514', null, 'a count never goes below zero');
select throws_ok($$select private.milk_count_change('00000000-0000-0000-0000-0000000029b3', public.current_business_date() + 2, 1)$$,
  '23514', null, 'produce has no daily counts');
select is(tests.state_as('ops', $$update public.milk_daily_counts set booked_bottles = 0$$), '42501',
  'staff cannot change counts directly');
select is(tests.state_as('ops', $$update public.milk_size_limits set daily_limit = 999$$), '42501',
  'nor limits: only the RPC with a reason');
select throws_ok($$delete from public.milk_daily_counts$$, '42501', null, 'counts are never deleted');

-- ------------------------------------------------- window and cutoff
select results_eq($$select first_date, last_date from private.milk_booking_window()$$,
  $$select public.current_business_date() + 1, (public.current_business_date() + interval '1 month')::date$$,
  'customers book from tomorrow up to today''s date next month (decision 73)');
select results_eq($$select first_date, last_date from private.milk_booking_window('2027-01-31')$$,
  $$values ('2027-02-01'::date, '2027-02-28'::date)$$, 'a shorter month ends the window on its last day (decision 83)');
select results_eq($$select first_date, last_date from private.milk_booking_window('2027-02-21')$$,
  $$values ('2027-02-22'::date, '2027-03-21'::date)$$, 'on the 21st, up to the 21st of next month');
select is(private.milk_cutoff_at('2027-01-31'), '2027-01-30 18:30:00+00'::timestamptz,
  'a date closes at midnight IST at its start, 11:59 PM the night before (decision 74)');
select is(private.milk_max_bottles(1, 1, 3, 10), 3, 'a booking takes at most the size''s maximum');
select is(private.milk_max_bottles(2, 2, null, 7), 6, 'in the size''s steps');
select is(private.milk_max_bottles(2, 1, null, 1), 0, 'and none when fewer than the minimum are left');
select is(private.milk_size_label(500) || ' · ' || private.milk_size_label(1000) || ' · ' || private.milk_size_label(1250),
  '500 ml · 1 L · 1.25 L', 'sizes read in ml below a litre, else in litres');

-- --------------------------------------------- Milk › Products & limits
select is(tests.state_as('fin', $$select public.admin_list_milk_sizes()$$), 'PT403', 'finance does not open Milk');
select is(tests.state_as('support', $$select public.admin_list_milk_sizes()$$), 'PT403', 'support does not open Milk');
select is(tests.state_as('dispatch', $$select public.admin_list_milk_sizes()$$), 'PT403', 'dispatch does not open Milk');
select is(tests.state_as('cust', $$select public.admin_list_milk_sizes()$$), 'PT403', 'customers do not open Milk');
select tests.authenticate_as(tests.uid('viewer'));
select tests.put('list', public.admin_list_milk_sizes(public.current_business_date() + 2));
select tests.put('list0', public.admin_list_milk_sizes());
select tests.clear_authentication();
select is(tests.ctx('list0') ->> 'date', (public.current_business_date() + 1)::text, 'the list counts the first open date by default');
select is(tests.size_in(tests.ctx('list'), '00000000-0000-0000-0000-0000000029b1') - 'version' - 'skuId',
  '{"skuCode": "T29-MILK-500", "label": "500 ml", "volumeMl": 500, "pricePaise": 3400, "listed": true,
    "dailyLimit": 2, "booked": 1, "approxNetGrams": "515.0"}'::jsonb,
  'the viewer reads a size with its limit and the bottles booked for the date');
select ok(tests.size_in(tests.ctx('list'), '00000000-0000-0000-0000-0000000029b3') is null, 'produce sizes are not listed');

select is(tests.state_as('viewer', $$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 6600, 12, true, 'T29 viewer')$$), 'PT403', 'the viewer cannot change milk');
select is(tests.state_as('fin', $$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 6600, 12, true, 'T29 finance')$$), 'PT403', 'finance cannot change milk');
select is(tests.state_as('ops', $$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2') + 1, 6600, 12, true, 'T29 stale')$$), 'PT409', 'a stale size version is refused');
select is(tests.state_as('ops', $$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b3',
  tests.kv('00000000-0000-0000-0000-0000000029b3'), 6600, 12, true, 'T29 produce')$$), 'PT404', 'produce sizes are not milk sizes');
select is(tests.state_as('ops', $$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 0, 12, true, 'T29 free')$$), 'PT422', 'a bottle has a price');
select is(tests.state_as('ops', $$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 6600, -1, true, 'T29 negative')$$), 'PT422', 'a limit is 0 or more');
select is(tests.state_as('ops', $$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 6600, 12, true, 'x')$$), 'PT422', 'a change needs a reason');

select tests.put('v', to_jsonb(tests.kv('00000000-0000-0000-0000-0000000029b2')));
select tests.authenticate_as(tests.uid('ops'));
select tests.put('u', public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 6600, 12, false, 'T29 new price and limit', 'm29-request'));
select tests.clear_authentication();
select is((tests.ctx('u') ->> 'version')::int, (tests.ctx('v') #>> '{}')::int + 1, 'the size''s version moves');
select results_eq($$select price_paise, is_active from public.product_skus where id = '00000000-0000-0000-0000-0000000029b2'$$,
  $$values (6600::bigint, false)$$, 'operations change the price and hide the size');
select is((select daily_limit from public.milk_size_limits where sku_id = '00000000-0000-0000-0000-0000000029b2'), 12,
  'and its daily limit');
select ok(exists (select 1 from public.sku_price_history h where h.sku_id = '00000000-0000-0000-0000-0000000029b2'
                   and h.price_paise = 6600 and h.reason = 'T29 new price and limit'),
  'the price history keeps the reason');
select ok(exists (select 1 from public.audit_logs where entity_type = 'milk_size_limits'
                   and entity_id = '00000000-0000-0000-0000-0000000029b2' and reason = 'T29 new price and limit'
                   and request_id = 'm29-request'),
  'the limit change is audited with the reason and request id');
select tests.put('v', to_jsonb(tests.kv('00000000-0000-0000-0000-0000000029b2')));
select tests.authenticate_as(tests.uid('ops'));
select tests.put('u', public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 6600, 14, false, 'T29 limit only'));
select tests.clear_authentication();
select is((tests.ctx('u') ->> 'version')::int, (tests.ctx('v') #>> '{}')::int + 1,
  'the version moves when only the limit changes');

-- Lowering a limit below what is booked keeps the booked days and refuses new ones.
select tests.authenticate_as(tests.uid('ops'));
select lives_ok(format($$select public.admin_update_milk_size('00000000-0000-0000-0000-0000000029b1', %s, 3400, 0, true,
  'T29 lower limit')$$, tests.kv('00000000-0000-0000-0000-0000000029b1')), 'a limit can go below what is booked');
select tests.clear_authentication();
select is((select booked_bottles from public.milk_daily_counts
            where sku_id = '00000000-0000-0000-0000-0000000029b1' and delivery_date = public.current_business_date() + 2),
  1, 'booked days stay booked');
select throws_ok($$select private.milk_count_change('00000000-0000-0000-0000-0000000029b1', public.current_business_date() + 3, 1)$$,
  'PT409', 'milk_limit_reached', 'and new bookings are refused');

-- Add milk product: a size of a milk product, or a new milk product with its first size.
select is(tests.state_as('viewer', $$select public.admin_add_milk_size('00000000-0000-0000-0000-0000000029a1', null,
  2000, 12400, 5, true, 'T29 viewer')$$), 'PT403', 'the viewer cannot add milk');
select is(tests.state_as('ops', $$select public.admin_add_milk_size('00000000-0000-0000-0000-0000000029a1', null,
  400, 2000, 5, true, 'T29 small')$$), 'PT422', 'bottles start at 500 ml (decision 72)');
select is(tests.state_as('ops', $$select public.admin_add_milk_size('00000000-0000-0000-0000-0000000029a1', null,
  2500, 2000, 5, true, 'T29 big')$$), 'PT422', 'and end at 2 L');
select is(tests.state_as('ops', $$select public.admin_add_milk_size('00000000-0000-0000-0000-0000000029a1', null,
  1000, 6400, 5, true, 'T29 again')$$), 'PT409', 'a product has one size per volume');
select is(tests.state_as('ops', $$select public.admin_add_milk_size(null, null, 1500, 9000, 5, true, 'T29 nothing')$$),
  'PT422', 'staff choose a milk product or name a new one');
select is(tests.state_as('ops', $$select public.admin_add_milk_size('00000000-0000-0000-0000-0000000029a2', null,
  1500, 9000, 5, true, 'T29 produce')$$), 'PT404', 'produce takes no bottle sizes');
select tests.authenticate_as(tests.uid('ops'));
select tests.put('a1', public.admin_add_milk_size('00000000-0000-0000-0000-0000000029a1', null, 2000, 12400, 5, true,
  'T29 two litres'));
select tests.put('a2', public.admin_add_milk_size(null, 'T29 Buffalo milk (DEV)', 1500, 9000, 20, false,
  'T29 new product'));
select tests.clear_authentication();
select results_eq(
  $$select k.sku_code, k.label, k.pack_quantity, k.sale_unit, k.price_paise, k.is_active, l.daily_limit
    from public.product_skus k join public.milk_size_limits l on l.sku_id = k.id
    where k.id = (tests.ctx('a1') ->> 'skuId')::uuid$$,
  $$values ('T29-MILK-2000', '2 L', 2000::numeric, 'bottle', 12400::bigint, true, 5)$$,
  'a 2 L bottle is added with its price and limit');
select results_eq(
  $$select p.product_code, p.slug, p.kind::text, p.base_unit, p.is_listable, c.code
    from public.products p join public.categories c on c.id = p.category_id
    where p.id = (tests.ctx('a2') ->> 'productId')::uuid$$,
  $$values ('MILK-T29-BUFFALO-MILK-DEV', 'milk-t29-buffalo-milk-dev', 'milk', 'ml', true, 'milk')$$,
  'a new milk product gets a code, a slug and the milk category');
select is((select label from public.product_skus where id = (tests.ctx('a2') ->> 'skuId')::uuid), '1.5 L',
  'its first size is labelled in litres');
select is(tests.state_as('ops', $$select public.admin_add_milk_size(null, 't29 buffalo milk (dev)', 1000, 9000, 20, false,
  'T29 same name')$$), 'PT409', 'product names are unique');
select ok(exists (select 1 from public.audit_logs where entity_type = 'products'
                   and entity_id = (tests.ctx('a2') ->> 'productId') and reason = 'T29 new product'),
  'the new product is audited with the reason');

-- The product photo: stored under the product's folder; the old key comes back to delete.
select is(tests.state_as('ops', $$select public.admin_set_milk_photo('00000000-0000-0000-0000-0000000029a1',
  'products/elsewhere/11111111-2222-4333-8444-555555555555.webp', 'T29 photo')$$), 'PT422',
  'a photo is stored under its product');
select is(tests.state_as('ops', $$select public.admin_set_milk_photo('00000000-0000-0000-0000-0000000029a2',
  'products/00000000-0000-0000-0000-0000000029a2/11111111-2222-4333-8444-555555555555.webp', 'T29 produce')$$), 'PT404',
  'produce photos are not changed here');
select tests.authenticate_as(tests.uid('ops'));
select tests.put('p1', public.admin_set_milk_photo('00000000-0000-0000-0000-0000000029a1',
  'products/00000000-0000-0000-0000-0000000029a1/11111111-2222-4333-8444-555555555555.webp', 'T29 first photo'));
select tests.put('p2', public.admin_set_milk_photo('00000000-0000-0000-0000-0000000029a1',
  'products/00000000-0000-0000-0000-0000000029a1/66666666-7777-4888-9999-000000000000.webp', 'T29 new photo'));
select tests.clear_authentication();
select is(tests.ctx('p1') ->> 'previousKey', null, 'the first photo replaces none');
select is(tests.ctx('p2') ->> 'previousKey',
  'products/00000000-0000-0000-0000-0000000029a1/11111111-2222-4333-8444-555555555555.webp',
  'a new photo hands back the old key to delete');
select is((select count(*)::int from public.product_images where product_id = '00000000-0000-0000-0000-0000000029a1'), 1,
  'the product keeps one photo');

-- Bottle weights (decision 97): staff enter them like piece and bunch weights.
select tests.authenticate_as(tests.uid('ops'));
select is(public.admin_set_sku_net_weight('00000000-0000-0000-0000-0000000029b2',
  tests.kv('00000000-0000-0000-0000-0000000029b2'), 1030, 'T29 weighed') ->> 'approxNetGrams', '1030.0',
  'operations weigh the milk in a bottle');
select tests.clear_authentication();

-- ------------------------------------------------ the app's availability
select is(tests.state_as('cust', $$select public.service_milk_availability()$$), '42501',
  'only the catalog function reads milk availability');
select tests.authenticate_as_service_role();
select tests.put('av', public.service_milk_availability());
select tests.clear_authentication();
select is(tests.ctx('av') ->> 'firstDate', (public.current_business_date() + 1)::text, 'the app books from tomorrow');
select is(tests.ctx('av') ->> 'lastDate', ((public.current_business_date() + interval '1 month')::date)::text,
  'up to today''s date next month');
select is(jsonb_array_length(tests.days_of(tests.ctx('av'), (tests.ctx('a1') ->> 'skuId')::uuid)),
  ((public.current_business_date() + interval '1 month')::date - public.current_business_date()),
  'each size lists every date of the window');
select is((select d ->> 'maxBottles' from jsonb_array_elements(tests.days_of(tests.ctx('av'), '00000000-0000-0000-0000-0000000029b1')) d
            where d ->> 'date' = (public.current_business_date() + 2)::text), '0',
  'a full date offers no bottles');
select is(tests.days_of(tests.ctx('av'), (tests.ctx('a1') ->> 'skuId')::uuid) #>> '{0,maxBottles}', '5',
  'a free date offers the bottles left');
select ok(tests.days_of(tests.ctx('av'), '00000000-0000-0000-0000-0000000029b2') is null, 'hidden sizes are not offered');
select ok(tests.days_of(tests.ctx('av'), (tests.ctx('a2') ->> 'skuId')::uuid) is null,
  'nor a size added as hidden');
select ok(tests.days_of(tests.ctx('av'), '00000000-0000-0000-0000-0000000029b3') is null, 'produce is not milk');

-- ------------------------------------------------------------------- RLS
select ok(tests.visible_rows(tests.uid('ops'), 'milk_size_limits') >= 4, 'operations read the daily limits');
select ok(tests.visible_rows(tests.uid('viewer'), 'milk_daily_counts') >= 1, 'the viewer reads the counts');
select is(tests.visible_rows(tests.uid('fin'), 'milk_size_limits'), 0::bigint, 'finance reads no limits');
select is(tests.visible_rows(tests.uid('cust'), 'milk_daily_counts'), 0::bigint, 'customers read no counts');

select * from finish();
rollback;
