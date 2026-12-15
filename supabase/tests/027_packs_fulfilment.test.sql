-- M2-5 step 5.5 (ADR-0021 §6): packs in the picking queue, packing progress
-- and the pick list, pack labels, the dispatch board and the rider route.
-- DEV synthetic data.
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
  ('cust',     tests.create_user('p27-cust', '{customer}', false)),
  ('ops',      tests.create_user('p27-ops', '{operations_admin}', true)),
  ('dispatch', tests.create_user('p27-disp', '{dispatch_admin}', true)),
  ('viewer',   tests.create_user('p27-view', '{viewer}', true)),
  ('rider',    tests.create_user('p27-rider', '{rider}', true));

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000027a1', 'P27-ZONE', 'DEV P27 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999271', '00000000-0000-0000-0000-0000000027a1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000027b1', '00000000-0000-0000-0000-0000000027a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 50);
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000027c1', 'p27-cat', 'DEV P27');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000027d1', 'P27-TOMATO', '00000000-0000-0000-0000-0000000027c1', 'DEV P27 Tomato',
   'dev-p27-tomato', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000027e1', '00000000-0000-0000-0000-0000000027d1', 'P27-TOM-1KG', '1 kg', 1, 'pack', 4000),
  ('00000000-0000-0000-0000-0000000027e2', '00000000-0000-0000-0000-0000000027d1', 'P27-TOM-500G', '500 g', 0.5, 'pack', 2200);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000027f1', 'SAM-FRM-927001', 'DEV P27 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('p27_src', 'DEV P27 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000027f1', '00000000-0000-0000-0000-0000000027d1',
        public.current_business_date() + 1, 20, 'kg', 'p27_src', tests.uid('ops'), now());
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000027a9', tests.uid('cust'), 'home', 'DEV P27 Customer', '+919999927001',
        'DEV House 27', 'DEV P27 Locality', 'DEV City', 'DEV State', '999271', 'serviceable',
        '00000000-0000-0000-0000-0000000027a1', true);

-- Two packs, paid online: 3-day [1 kg × 2], 5-day [1 kg × 1, 500 g × 2] = 4 kg.
create function tests.place() returns uuid language plpgsql as $$
declare
  v_req jsonb := jsonb_build_object('packs', jsonb_build_array(
      jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(
        jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000027e1', 'quantity', 2))),
      jsonb_build_object('packType', 'five_day', 'lines', jsonb_build_array(
        jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000027e1', 'quantity', 1),
        jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000027e2', 'quantity', 2)))),
    'addressId', '00000000-0000-0000-0000-0000000027a9',
    'slotId', '00000000-0000-0000-0000-0000000027b1', 'paymentMethod', 'online');
  v_quote jsonb;
  v_order jsonb;
  v_id uuid;
begin
  perform tests.authenticate_as(tests.uid('cust'));
  v_quote := public.customer_get_checkout_quote(v_req);
  v_order := public.customer_create_order(v_req, (v_quote ->> 'quoteId')::uuid, 'p27-order-key-000001');
  perform tests.clear_authentication();
  v_id := (v_order #>> '{order,id}')::uuid;
  perform public.service_attach_provider_order(v_id, 'order_p27orderkey000001', (v_order #>> '{order,totalPaise}')::bigint, 'INR');
  perform public.service_record_payment_event(jsonb_build_object(
    'eventId', 'evt_p27-order-key-000001', 'eventType', 'payment.captured', 'source', 'webhook', 'signatureVerified', true,
    'providerOrderId', 'order_p27orderkey000001', 'providerPaymentId', 'pay_p27orderkey000001',
    'amountPaise', (v_order #>> '{order,totalPaise}')::bigint, 'currency', 'INR'));
  return v_id;
end;
$$;
create function tests.order_id() returns uuid language sql stable as $$ select (tests.ctx('o1') #>> '{}')::uuid $$;
create function tests.version() returns integer language sql stable as
  $$ select version from public.orders where id = tests.order_id() $$;
create function tests.queue() returns jsonb language sql stable as $$
  select o from jsonb_array_elements(public.admin_picking_queue(public.current_business_date() + 1)) o
  where o ->> 'id' = tests.order_id()::text
$$;
create function tests.progress() returns jsonb language sql stable as $$
  select s from jsonb_array_elements(public.admin_packing_progress(public.current_business_date() + 1)) s
  where s ->> 'slot' = '06:00-08:00'
$$;
create function tests.product() returns jsonb language sql stable as $$
  select p from jsonb_array_elements(tests.progress() -> 'products') p
  where p ->> 'productId' = '00000000-0000-0000-0000-0000000027d1'
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

-- The slot may already hold other orders of the local data: compare with the
-- counts before the fixture order.
select tests.authenticate_as(tests.uid('viewer'));
select tests.put('base', coalesce(tests.progress(),
  '{"packs": 0, "packedPacks": 0, "shortPacks": 0, "toPackOrders": 0}'::jsonb));
select tests.clear_authentication();
create function tests.delta(p_key text) returns integer language sql stable as
  $$ select (tests.progress() ->> p_key)::int - (tests.ctx('base') ->> p_key)::int $$;
grant execute on function tests.delta(text) to authenticated, service_role, anon;

select tests.put('o1', to_jsonb(tests.place()));
select is((select status::text from public.orders where id = tests.order_id()), 'confirmed', 'fixture order is paid');

-- ------------------------------------------------------------ picking queue
select tests.authenticate_as(tests.uid('ops'));
select results_eq(
  $$select p ->> 'packType', (p ->> 'position')::int, (p ->> 'itemCount')::int from jsonb_array_elements(tests.queue() -> 'packs') p$$,
  $$values ('three_day', 1, 1), ('five_day', 2, 2)$$,
  'the picking queue lists the order''s packs in label order');
select results_eq(
  $$select l ->> 'packType', l ->> 'skuLabel', (l ->> 'quantity')::int from jsonb_array_elements(tests.queue() -> 'lines') l$$,
  $$values ('three_day', '1 kg', 2), ('five_day', '1 kg', 1), ('five_day', '500 g', 2)$$,
  'each line names its pack, in pack order');
select is(tests.queue() ->> 'customerName', 'DEV P27 Customer', 'staff who pack see the customer');
select is(tests.queue() ->> 'locality', 'DEV P27 Locality', 'and the area');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select ok(tests.queue() ->> 'customerName' is null and tests.queue() ->> 'locality' is null,
  'the viewer reads the queue without the customer');
select tests.clear_authentication();

-- --------------------------------------------------------- packing progress
select tests.authenticate_as(tests.uid('viewer'));
select is(tests.delta('packs'), 2, 'the slot has two more packs to pack');
select is(tests.delta('packedPacks'), 0, 'none of them packed yet');
select is(tests.delta('toPackOrders'), 1, 'in one order');
select is(tests.product() ->> 'neededBase', '4', 'the pick list totals the product across the packs: 4 kg');
select is((tests.product() ->> 'packs')::int, 2, 'in 2 packs');
select is(tests.product() ->> 'packedBase', '0', 'nothing packed yet');
select results_eq(
  $$select z ->> 'packQuantity', (z ->> 'quantity')::int from jsonb_array_elements(tests.product() -> 'sizes') z$$,
  $$values ('0.5', 2), ('1', 3)$$,
  'and by size: 2 × 500 g and 3 × 1 kg');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('dispatch'));
select throws_ok($$select public.admin_packing_progress(public.current_business_date() + 1)$$, 'PT403', null,
  'dispatch does not read the packing floor');
select tests.clear_authentication();

-- --------------------------------------------------------------- pack labels
select tests.authenticate_as(tests.uid('ops'));
select results_eq(
  $$select l ->> 'packName', (l ->> 'position')::int, (l ->> 'packCount')::int, (l ->> 'itemCount')::int, l ->> 'customerName'
      from jsonb_array_elements(public.admin_pack_labels(public.current_business_date() + 1, '06:00-08:00')) l
     where l ->> 'orderId' = tests.order_id()::text$$,
  $$values ('3-day pack', 1, 2, 1, 'DEV P27 Customer'), ('5-day pack', 2, 2, 2, 'DEV P27 Customer')$$,
  'one label per pack: label 1 of 2 and 2 of 2');
select is(jsonb_array_length(public.admin_pack_labels(p_order_id => tests.order_id())), 2, 'labels for one order');
select is(jsonb_array_length(public.admin_pack_labels(public.current_business_date() + 1, '08:00-10:00')), 0,
  'another slot has no labels');
select throws_ok($$select public.admin_pack_labels()$$, 'PT422', null, 'labels need a date or an order');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok($$select public.admin_pack_labels(public.current_business_date() + 1)$$, 'PT403', null,
  'the viewer cannot print labels (they carry the customer''s name)');
select tests.clear_authentication();

-- --------------------------------------------- pack short, then the progress
-- Goods receipt first (Phase 4 flow), so stock can be packed.
select tests.authenticate_as(tests.uid('ops'));
select tests.put('po', public.admin_create_po_from_supply('00000000-0000-0000-0000-0000000027f1', public.current_business_date() + 1));
select public.admin_set_purchase_order_status((tests.ctx('po') ->> 'id')::uuid, 1, 'send');
select tests.put('grn', public.admin_create_goods_receipt((tests.ctx('po') ->> 'id')::uuid,
  jsonb_build_array(jsonb_build_object('poLineId', (select id from public.purchase_order_lines where purchase_order_id = (tests.ctx('po') ->> 'id')::uuid),
    'received', '20', 'accepted', '20', 'rejected', '0', 'damaged', '0'))));
select public.admin_post_goods_receipt((tests.ctx('grn') ->> 'id')::uuid, 1);
select ok(jsonb_array_length(tests.product() -> 'batches') = 1, 'the pick list names the batch to pick from');
-- The 5-day pack's 1 kg is missing: that pack is short.
select tests.put('pack', public.admin_pack_order(tests.order_id(), (
  select jsonb_agg(jsonb_build_object('orderItemId', i.id,
                   'packedQuantity', case when dp.day_pack_code = 'five_day' and i.sku_id = '00000000-0000-0000-0000-0000000027e1'
                                          then 0 else i.quantity end))
    from public.order_items i join public.order_day_packs dp on dp.id = i.order_day_pack_id
   where i.order_id = tests.order_id()), tests.version()));
select is((tests.ctx('pack') ->> 'shortfallPaise')::bigint, 4000::bigint, 'the missing kilo is refunded');
select is(tests.delta('packedPacks'), 2, 'both packs are packed');
select is(tests.delta('shortPacks'), 1, 'one of them short');
select is(tests.delta('toPackOrders'), 0, 'the order left the slot''s queue');
select ok(tests.progress() ->> 'startedAt' is not null, 'packing started at the first packed order');
select is(tests.product() ->> 'packedBase', '3', '3 of the 4 kg are packed');
select is(tests.queue(), null, 'a packed order leaves the picking queue');
select tests.clear_authentication();

-- ------------------------------------------------- dispatch and rider route
select tests.authenticate_as(tests.uid('dispatch'));
select results_eq(
  $$select p ->> 'name', (p ->> 'itemCount')::int
      from jsonb_array_elements(public.admin_dispatch_board(public.current_business_date() + 1) -> 'orders') o,
           jsonb_array_elements(o -> 'packs') p
     where o ->> 'id' = tests.order_id()::text$$,
  $$values ('3-day pack', 1), ('5-day pack', 2)$$,
  'the dispatch board shows the order''s packs');
select public.admin_assign_delivery(tests.order_id(), tests.uid('rider'));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('rider'));
select results_eq(
  $$select p ->> 'packType' from jsonb_array_elements(public.rider_deliveries()) d, jsonb_array_elements(d -> 'packs') p
     where d ->> 'orderId' = tests.order_id()::text$$,
  $$values ('three_day'), ('five_day')$$,
  'the rider''s stop shows the packs');
select tests.clear_authentication();

select * from finish();
rollback;
