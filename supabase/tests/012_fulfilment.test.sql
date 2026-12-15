-- Phase 7 (ADR-0015): packing consumes stock (short packs refunded), picking
-- queue, dispatch (assign / reassign / return), rider-only actions, delivery
-- code (encrypted, same code on re-view, lockout, single use), COD collection.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table actors (label text primary key, user_id uuid);
create temporary table ctx (key text primary key, val jsonb);
grant select on actors to authenticated, service_role, anon;
grant select, insert, update on ctx to authenticated, service_role;
grant select on ctx to anon;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
create function tests.ctx(p_key text) returns jsonb language sql stable as $$ select val from ctx where key = p_key $$;
create function tests.put(p_key text, p_val jsonb) returns void language sql as
  $$ insert into ctx values (p_key, p_val) on conflict (key) do update set val = excluded.val $$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('cust',     tests.create_user('p7-cust', '{customer}', false)),
  ('cust2',    tests.create_user('p7-cust2', '{customer}', false)),
  ('ops',      tests.create_user('p7-ops', '{operations_admin}', true)),
  ('dispatch', tests.create_user('p7-disp', '{dispatch_admin}', true)),
  ('finance',  tests.create_user('p7-fin', '{finance_admin}', true)),
  ('rider1',   tests.create_user('p7-rider1', '{rider}', true)),
  ('rider2',   tests.create_user('p7-rider2', '{rider}', true)),
  ('norider',  tests.create_user('p7-support', '{support_agent}', true));

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000007a1', 'P7-ZONE', 'DEV P7 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999711', '00000000-0000-0000-0000-0000000007a1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000007b1', '00000000-0000-0000-0000-0000000007a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 50);
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000007c1', 'p7-cat', 'DEV P7');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000007d1', 'P7-ONION', '00000000-0000-0000-0000-0000000007c1', 'DEV P7 Onion', 'dev-p7-onion', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000007e1', '00000000-0000-0000-0000-0000000007d1', 'P7-ONI-1KG', '1 kg', 1, 'pack', 4000);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000007f1', 'SAM-FRM-970701', 'DEV P7 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('p7_src', 'DEV P7 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000007f1', '00000000-0000-0000-0000-0000000007d1',
        public.current_business_date() + 1, 20, 'kg', 'p7_src', tests.uid('ops'), now());
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000007a9', tests.uid('cust'), 'home', 'DEV P7 Customer', '+919999970001',
        'DEV House 7', 'DEV Locality', 'DEV City', 'DEV State', '999711', 'serviceable',
        '00000000-0000-0000-0000-0000000007a1', true);

create function tests.atp() returns numeric language sql stable security definer as $$
  select atp from private.product_availability_core(public.current_business_date() + 1, null,
                                                    array['00000000-0000-0000-0000-0000000007d1'::uuid])
$$;
-- Places an order for the fixture customer; online orders are paid (verified capture).
create function tests.place(p_qty integer, p_method text, p_key text) returns uuid language plpgsql as $$
declare
  v_req jsonb := jsonb_build_object('packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000007e1', 'quantity', p_qty)))),
                                    'addressId', '00000000-0000-0000-0000-0000000007a9',
                                    'slotId', '00000000-0000-0000-0000-0000000007b1', 'paymentMethod', p_method);
  v_quote jsonb;
  v_order jsonb;
  v_id uuid;
begin
  perform tests.authenticate_as(tests.uid('cust'));
  v_quote := public.customer_get_checkout_quote(v_req);
  v_order := public.customer_create_order(v_req, (v_quote ->> 'quoteId')::uuid, p_key);
  perform tests.clear_authentication();
  v_id := (v_order #>> '{order,id}')::uuid;
  if p_method = 'online' then
    perform public.service_attach_provider_order(v_id, 'order_' || replace(p_key, '-', ''), (v_order #>> '{order,totalPaise}')::bigint, 'INR');
    perform public.service_record_payment_event(jsonb_build_object(
      'eventId', 'evt_' || p_key, 'eventType', 'payment.captured', 'source', 'webhook', 'signatureVerified', true,
      'providerOrderId', 'order_' || replace(p_key, '-', ''), 'providerPaymentId', 'pay_' || replace(p_key, '-', ''),
      'amountPaise', (v_order #>> '{order,totalPaise}')::bigint, 'currency', 'INR'));
  end if;
  return v_id;
end;
$$;
create function tests.version(p_order uuid) returns integer language sql stable as $$ select version from public.orders where id = p_order $$;
create function tests.assignment(p_order uuid) returns uuid language sql stable as $$
  select id from public.delivery_assignments where order_id = p_order and status in ('assigned', 'out_for_delivery') $$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

-- COD enabled for this test only.
update public.app_settings set value = 'true' where key = 'feature.cod_enabled';

select tests.put('o1', to_jsonb(tests.place(2, 'online', 'p7-order-key-000001')));
select is((select status::text || '/' || payment_status::text from public.orders where id = (tests.ctx('o1') #>> '{}')::uuid),
  'confirmed/captured', 'fixture order is confirmed and paid');
select is(tests.atp(), 18::numeric, '2 kg reserved from the supply pool');

-- ------------------------------------------------ packing before receipt
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_pack_order(%L, %L, %s)$$, tests.ctx('o1') #>> '{}',
  jsonb_build_array(jsonb_build_object('orderItemId', (select id from public.order_items where order_id = (tests.ctx('o1') #>> '{}')::uuid), 'packedQuantity', 2)),
  tests.version((tests.ctx('o1') #>> '{}')::uuid)), 'PT409', null, 'nothing can be packed before the goods are received');
select is((select (l -> 'awaitingReceipt')::text from jsonb_array_elements(public.admin_picking_queue(public.current_business_date() + 1)) o,
           jsonb_array_elements(o -> 'lines') l where o ->> 'id' = tests.ctx('o1') #>> '{}'), 'true',
  'the picking queue shows lines still waiting for the goods receipt');

-- Goods receipt: 20 kg from the farmer supply, posted (Phase 4 flow).
select tests.put('po', public.admin_create_po_from_supply('00000000-0000-0000-0000-0000000007f1', public.current_business_date() + 1));
select public.admin_set_purchase_order_status((tests.ctx('po') ->> 'id')::uuid, 1, 'send');
select tests.put('grn', public.admin_create_goods_receipt((tests.ctx('po') ->> 'id')::uuid,
  jsonb_build_array(jsonb_build_object('poLineId', (select id from public.purchase_order_lines where purchase_order_id = (tests.ctx('po') ->> 'id')::uuid),
    'received', '20', 'accepted', '20', 'rejected', '0', 'damaged', '0'))));
select public.admin_post_goods_receipt((tests.ctx('grn') ->> 'id')::uuid, 1);
select is(tests.atp(), 18::numeric, 'receipt converts supply into stock without double counting');
select ok(jsonb_array_length((select o -> 'lines' -> 0 -> 'batches' from jsonb_array_elements(public.admin_picking_queue(public.current_business_date() + 1)) o
          where o ->> 'id' = tests.ctx('o1') #>> '{}')) = 1, 'the picking queue names the batch to pick from');

select is(public.admin_start_picking((tests.ctx('o1') #>> '{}')::uuid, tests.version((tests.ctx('o1') #>> '{}')::uuid)) ->> 'status',
  'processing', 'operations start picking');
-- Short pack: 1 of 2 packed.
select tests.put('pack1', public.admin_pack_order((tests.ctx('o1') #>> '{}')::uuid,
  jsonb_build_array(jsonb_build_object('orderItemId', (select id from public.order_items where order_id = (tests.ctx('o1') #>> '{}')::uuid), 'packedQuantity', 1)),
  tests.version((tests.ctx('o1') #>> '{}')::uuid)));
select tests.clear_authentication();
select is(tests.ctx('pack1') ->> 'status', 'packed', 'order packed');
select is((tests.ctx('pack1') ->> 'shortfallPaise')::bigint, 4000::bigint, 'the missing item is valued at its price');
select is((select amount_paise || '/' || source from public.refunds where id = (tests.ctx('pack1') ->> 'refundId')::uuid), '4000/shortfall',
  'a paid order gets an automatic refund of the shortfall');
select is((select sum(quantity_delta) from public.inventory_movements where reference_type = 'order'
           and reference_id = (tests.ctx('o1') #>> '{}')::uuid and movement_type = 'sale'), -1::numeric, 'packing writes a sale movement for 1 kg');
select is((select count(*)::int from public.inventory_reservations where reference_id = (tests.ctx('o1') #>> '{}')::uuid
           and status = 'active'), 0, 'no reservation stays active after packing');
select is(tests.atp(), 19::numeric, 'the unpacked kilogram is available again; the packed one is gone from stock');

-- ------------------------------------------------------------- dispatch
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_assign_delivery(%L, %L)$$, tests.ctx('o1') #>> '{}', tests.uid('norider')),
  'PT422', null, 'only active riders can be assigned');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('dispatch'));
select lives_ok(format($$select public.admin_assign_delivery(%L, %L)$$, tests.ctx('o1') #>> '{}', tests.uid('rider1')),
  'dispatch assigns a rider');
select throws_ok(format($$select public.admin_pack_order(%L, '[]', 1)$$, tests.ctx('o1') #>> '{}'), 'PT403', null,
  'dispatch cannot pack');
select lives_ok(format($$select public.admin_assign_delivery(%L, %L)$$, tests.ctx('o1') #>> '{}', tests.uid('rider2')),
  'dispatch reassigns to another rider');
select ok(jsonb_array_length(public.admin_dispatch_board(public.current_business_date() + 1) -> 'riders') >= 2, 'the board lists riders');
select tests.clear_authentication();
select is((select string_agg(status::text, ',' order by assigned_at) from public.delivery_assignments
           where order_id = (tests.ctx('o1') #>> '{}')::uuid), 'reassigned,assigned', 'reassignment closes the previous assignment');

-- ------------------------------------------------------- delivery code
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_get_order_status((tests.ctx('o1') #>> '{}')::uuid) #>> '{fulfilment,codeAvailable}', 'true',
  'the customer sees that a delivery code is available');
select tests.put('code1', public.customer_get_delivery_otp((tests.ctx('o1') #>> '{}')::uuid));
select ok(tests.ctx('code1') ->> 'code' ~ '^[0-9]{4}$', 'a 4-digit code (prototype policy)');
select is(public.customer_get_delivery_otp((tests.ctx('o1') #>> '{}')::uuid) ->> 'code', tests.ctx('code1') ->> 'code',
  'the same code on every view (ADR-0010)');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust2'));
select throws_ok(format($$select public.customer_get_delivery_otp(%L)$$, tests.ctx('o1') #>> '{}'), 'PT404', null,
  'other customers cannot get the code');
select tests.clear_authentication();
select is((select count(*)::int from public.audit_logs where entity_type = 'delivery_otps'
           and (after_data ? 'code_encrypted' or after_data ? 'code_hmac')), 0, 'code columns never reach the audit log');
select is((select count(*)::int from public.delivery_otps where encode(code_encrypted, 'escape') like '%' || (tests.ctx('code1') ->> 'code') || '%'), 0,
  'the code is not stored in plaintext');
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select code_encrypted from public.delivery_otps$$, '42501', null, 'staff cannot read the encrypted code');
select tests.clear_authentication();

-- ---------------------------------------------------------- rider actions
select tests.authenticate_as(tests.uid('rider1'));
select is(jsonb_array_length(public.rider_deliveries()), 0, 'a rider sees only their own deliveries');
select throws_ok(format($$select public.rider_mark_out_for_delivery(%L)$$, tests.assignment((tests.ctx('o1') #>> '{}')::uuid)),
  'PT404', null, 'another rider cannot act on the order');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('rider2'));
select is(public.rider_deliveries() -> 0 ->> 'customerName', 'DEV P7 Customer', 'the rider sees name, address and amount due');
select throws_ok(format($$select public.rider_confirm_delivery(%L, %L)$$, tests.assignment((tests.ctx('o1') #>> '{}')::uuid), tests.ctx('code1') ->> 'code'),
  'PT409', null, 'delivery needs the order to be out for delivery first');
select is(public.rider_mark_out_for_delivery(tests.assignment((tests.ctx('o1') #>> '{}')::uuid)) ->> 'status', 'out_for_delivery',
  'rider marks out for delivery');
select is(public.rider_confirm_delivery(tests.assignment((tests.ctx('o1') #>> '{}')::uuid), '0000') ->> 'result',
  case when tests.ctx('code1') ->> 'code' = '0000' then 'delivered' else 'wrong_code' end, 'a wrong code is refused');
select tests.clear_authentication();
select is((select attempts from public.delivery_otps where order_id = (tests.ctx('o1') #>> '{}')::uuid and status = 'active'), 1,
  'the failed attempt is counted (and committed)');
select tests.authenticate_as(tests.uid('rider2'));
select is(public.rider_confirm_delivery(tests.assignment((tests.ctx('o1') #>> '{}')::uuid), tests.ctx('code1') ->> 'code') ->> 'result',
  'delivered', 'the right code delivers the order');
select tests.clear_authentication();
select is((select status::text || '/' || payment_status::text from public.orders where id = (tests.ctx('o1') #>> '{}')::uuid),
  'delivered/captured', 'order delivered');
select is((select status::text from public.delivery_otps where order_id = (tests.ctx('o1') #>> '{}')::uuid order by created_at desc limit 1),
  'used', 'the code is single-use');
select is((select count(*)::int from public.order_status_history where order_id = (tests.ctx('o1') #>> '{}')::uuid
           and source = 'rider'), 2, 'rider steps are in the status history');

-- ------------------------------------------- COD + lockout + new code
select tests.put('o2', to_jsonb(tests.place(1, 'cod', 'p7-order-key-000002')));
select tests.authenticate_as(tests.uid('ops'));
select public.admin_pack_order((tests.ctx('o2') #>> '{}')::uuid,
  jsonb_build_array(jsonb_build_object('orderItemId', (select id from public.order_items where order_id = (tests.ctx('o2') #>> '{}')::uuid), 'packedQuantity', 1)),
  tests.version((tests.ctx('o2') #>> '{}')::uuid));
select public.admin_assign_delivery((tests.ctx('o2') #>> '{}')::uuid, tests.uid('rider2'));
select tests.clear_authentication();
select is((select cod_due_paise from public.delivery_assignments where order_id = (tests.ctx('o2') #>> '{}')::uuid), 9000::bigint,
  'COD due is the order total');
select tests.authenticate_as(tests.uid('cust'));
select tests.put('code2', public.customer_get_delivery_otp((tests.ctx('o2') #>> '{}')::uuid));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('rider2'));
select public.rider_mark_out_for_delivery(tests.assignment((tests.ctx('o2') #>> '{}')::uuid));
select is(public.rider_confirm_delivery(tests.assignment((tests.ctx('o2') #>> '{}')::uuid), tests.ctx('code2') ->> 'code', 5000) ->> 'result',
  'cod_mismatch', 'COD must be collected in full');
select is(public.rider_confirm_delivery(tests.assignment((tests.ctx('o2') #>> '{}')::uuid),
  case when tests.ctx('code2') ->> 'code' = '1111' then '2222' else '1111' end) ->> 'attemptsLeft', '4', 'wrong attempts are counted down');
select public.rider_confirm_delivery(tests.assignment((tests.ctx('o2') #>> '{}')::uuid),
  case when tests.ctx('code2') ->> 'code' = '1111' then '2222' else '1111' end) from generate_series(1, 3);
select is(public.rider_confirm_delivery(tests.assignment((tests.ctx('o2') #>> '{}')::uuid),
  case when tests.ctx('code2') ->> 'code' = '1111' then '2222' else '1111' end) ->> 'result', 'locked', 'the code locks after 5 wrong tries');
select is(public.rider_confirm_delivery(tests.assignment((tests.ctx('o2') #>> '{}')::uuid), tests.ctx('code2') ->> 'code', 9000) ->> 'result',
  'no_code', 'a locked code cannot be used any more');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select tests.put('code3', public.customer_get_delivery_otp((tests.ctx('o2') #>> '{}')::uuid));
select tests.clear_authentication();
select is((select count(*)::int from public.delivery_otps where order_id = (tests.ctx('o2') #>> '{}')::uuid), 2,
  'after a lockout the customer gets a new code');
select tests.authenticate_as(tests.uid('rider2'));
select is(public.rider_confirm_delivery(tests.assignment((tests.ctx('o2') #>> '{}')::uuid), tests.ctx('code3') ->> 'code', 9000) ->> 'result',
  'delivered', 'COD delivery with the new code and full cash');
select tests.clear_authentication();
select is((select payment_status::text from public.orders where id = (tests.ctx('o2') #>> '{}')::uuid), 'cash_collected', 'cash collected');
select is((select cod_collected_paise from public.delivery_assignments where order_id = (tests.ctx('o2') #>> '{}')::uuid
           and status = 'delivered'), 9000::bigint, 'collected amount recorded for reconciliation');

-- ------------------------------------------------- failed delivery + return
select tests.put('o3', to_jsonb(tests.place(3, 'online', 'p7-order-key-000003')));
select tests.authenticate_as(tests.uid('ops'));
select public.admin_pack_order((tests.ctx('o3') #>> '{}')::uuid,
  jsonb_build_array(jsonb_build_object('orderItemId', (select id from public.order_items where order_id = (tests.ctx('o3') #>> '{}')::uuid), 'packedQuantity', 3)),
  tests.version((tests.ctx('o3') #>> '{}')::uuid));
select public.admin_assign_delivery((tests.ctx('o3') #>> '{}')::uuid, tests.uid('rider1'));
select tests.clear_authentication();
select is(tests.atp(), 15::numeric, 'three more kilograms left stock at packing');
select tests.authenticate_as(tests.uid('rider1'));
select public.rider_mark_out_for_delivery(tests.assignment((tests.ctx('o3') #>> '{}')::uuid));
select throws_ok(format($$select public.rider_mark_failed(%L, '')$$, tests.assignment((tests.ctx('o3') #>> '{}')::uuid)),
  'PT422', null, 'a failed delivery needs a reason');
select tests.put('a3', to_jsonb(tests.assignment((tests.ctx('o3') #>> '{}')::uuid)));
select is(public.rider_mark_failed((tests.ctx('a3') #>> '{}')::uuid, 'DEV customer not reachable') ->> 'status', 'failed',
  'rider marks the delivery failed');
select tests.clear_authentication();
select is((select status::text from public.orders where id = (tests.ctx('o3') #>> '{}')::uuid), 'delivery_failed', 'order delivery failed');
select tests.authenticate_as(tests.uid('dispatch'));
select tests.put('ret', public.admin_return_order((tests.ctx('o3') #>> '{}')::uuid, 'DEV returned after a failed attempt'));
select tests.clear_authentication();
select is((select status::text from public.orders where id = (tests.ctx('o3') #>> '{}')::uuid), 'returned', 'order returned');
select is(tests.atp(), 18::numeric, 'returned stock is back in inventory');
select is((select amount_paise || '/' || source from public.refunds where id = (tests.ctx('ret') ->> 'refundId')::uuid), '17000/return',
  'a returned paid order is refunded in full');
select tests.authenticate_as(tests.uid('dispatch'));
select lives_ok(format($$select public.admin_refund_for_submission(%L)$$, tests.ctx('ret') ->> 'refundId'),
  'dispatch may submit the policy refund of a return');
select tests.clear_authentication();

-- ------------------------------------------------------------- privileges
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.rider_deliveries()$$, 'PT403', null, 'customers are not riders');
select throws_ok(format($$select public.admin_assign_delivery(%L, %L)$$, tests.ctx('o1') #>> '{}', tests.uid('rider1')),
  'PT403', null, 'customers cannot dispatch');
select is((select count(*)::int from public.delivery_assignments), 0, 'customers cannot read assignments');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('rider1'));
select throws_ok(format($$select public.admin_pack_order(%L, '[]', 1)$$, tests.ctx('o1') #>> '{}'), 'PT403', null, 'riders cannot pack');
select is((select count(*)::int from public.orders), 0, 'riders cannot read orders directly');
select is((select count(*)::int from public.delivery_assignments where rider_user_id <> tests.uid('rider1')), 0,
  'riders read only their own assignments');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select throws_ok(format($$select public.customer_get_delivery_otp(%L)$$, tests.ctx('o1') #>> '{}'), '42501', null, 'anon gets nothing');
select tests.clear_authentication();

delete from vault.secrets where name = 'samkrushi_delivery_otp_key';
select tests.put('o4', to_jsonb(tests.place(1, 'online', 'p7-order-key-000004')));
select tests.authenticate_as(tests.uid('ops'));
select public.admin_pack_order((tests.ctx('o4') #>> '{}')::uuid,
  jsonb_build_array(jsonb_build_object('orderItemId', (select id from public.order_items where order_id = (tests.ctx('o4') #>> '{}')::uuid), 'packedQuantity', 1)),
  tests.version((tests.ctx('o4') #>> '{}')::uuid));
select public.admin_assign_delivery((tests.ctx('o4') #>> '{}')::uuid, tests.uid('rider1'));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select throws_ok(format($$select public.customer_get_delivery_otp(%L)$$, tests.ctx('o4') #>> '{}'), 'PT503', 'delivery_code_unavailable',
  'without the Vault key no code is issued (fails closed)');
select tests.clear_authentication();

select * from finish();
rollback;
