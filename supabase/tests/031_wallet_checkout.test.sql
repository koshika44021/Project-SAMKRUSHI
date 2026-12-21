-- M2-6 step 6.3 part 3 (ADR-0022 §6, decision 106): the wallet at pack checkout. The quote
-- pays from the wallet first when "Use wallet balance" is ticked; create-order debits it and
-- the payment is the online rest; an order the wallet covers is confirmed at once; an unpaid
-- order gives its wallet part back; refunds go to the card or UPI first and the rest to the
-- wallet. Each scenario has its own customer so the balances stay apart. DEV synthetic data.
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
-- A 3-day pack of p_qty × 1 kg for a customer's address, online unless said otherwise;
-- p_use null leaves useWallet out of the request.
create function tests.req(p_who text, p_qty integer, p_use jsonb default null, p_method text default 'online')
returns jsonb language sql stable as $$
  select jsonb_build_object(
           'packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(
             jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000031e1', 'quantity', p_qty)))),
           'addressId', tests.ctx('addr_' || p_who) #>> '{}',
           'slotId', '00000000-0000-0000-0000-0000000031b1', 'paymentMethod', p_method)
         || case when p_use is null then '{}'::jsonb else jsonb_build_object('useWallet', p_use) end
$$;
-- Quote, then create the order, as the customer.
create function tests.place(p_who text, p_qty integer, p_key text, p_use jsonb default 'true') returns jsonb
language plpgsql as $$
declare
  v_req jsonb := tests.req(p_who, p_qty, p_use);
  v_quote jsonb;
  v_order jsonb;
begin
  perform tests.authenticate_as(tests.uid(p_who));
  v_quote := public.customer_get_checkout_quote(v_req);
  v_order := public.customer_create_order(v_req, (v_quote ->> 'quoteId')::uuid, p_key);
  perform tests.clear_authentication();
  return v_order;
end;
$$;
create function tests.oid(p_key text) returns uuid language sql stable as $$ select (tests.ctx(p_key) #>> '{order,id}')::uuid $$;
create function tests.balance(p_who text) returns bigint language sql stable security definer set search_path = '' as
  $$ select coalesce((select w.balance_paise from public.wallets w where w.user_id = tests.uid(p_who)), 0) $$;
create function tests.event(p_id text, p_type text, p_order text, p_payment text, p_amount bigint,
                            p_refund text default null)
returns jsonb language sql stable as $$
  select jsonb_build_object('eventId', p_id, 'eventType', p_type, 'source', 'webhook', 'signatureVerified', true,
                            'providerOrderId', p_order, 'providerPaymentId', p_payment, 'providerRefundId', p_refund,
                            'amountPaise', p_amount, 'currency', 'INR', 'payload', '{}'::jsonb)
$$;
-- The server side of a paid hosted checkout: the provider order for the online part, then its capture.
create function tests.pay(p_key text, p_tag text) returns jsonb language plpgsql as $$
declare
  v_amount bigint := (select p.amount_paise from public.payments p where p.order_id = tests.oid(p_key));
  v_result jsonb;
begin
  perform tests.authenticate_as_service_role();
  perform public.service_attach_provider_order(tests.oid(p_key), 'order_W31' || p_tag, v_amount, 'INR');
  v_result := public.service_record_payment_event(tests.event('evt_w31_' || p_tag, 'payment.captured',
    'order_W31' || p_tag, 'pay_W31' || p_tag, v_amount));
  perform tests.clear_authentication();
  return v_result;
end;
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('a',       tests.create_user('p31-a', '{customer}', false)),
  ('b',       tests.create_user('p31-b', '{customer}', false)),
  ('c',       tests.create_user('p31-c', '{customer}', false)),
  ('d',       tests.create_user('p31-d', '{customer}', false)),
  ('ops',     tests.create_user('p31-ops', '{operations_admin}', true)),
  ('finance', tests.create_user('p31-fin', '{finance_admin}', true));

-- Zone, PIN, slot; one product with 50 kg confirmed supply, 1 kg for ₹40.
insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000031a1', 'P31-ZONE', 'DEV P31 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999311', '00000000-0000-0000-0000-0000000031a1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000031b1', '00000000-0000-0000-0000-0000000031a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 20);
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000031c1', 'p31-cat', 'DEV P31');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000031d1', 'P31-TOMATO', '00000000-0000-0000-0000-0000000031c1', 'DEV P31 Tomato',
   'dev-p31-tomato', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000031e1', '00000000-0000-0000-0000-0000000031d1', 'P31-TOM-1KG', '1 kg', 1, 'pack', 4000);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000031f1', 'SAM-FRM-931001', 'DEV P31 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('p31_src', 'DEV P31 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000031f1', '00000000-0000-0000-0000-0000000031d1',
        public.current_business_date() + 1, 50, 'kg', 'p31_src', tests.uid('ops'), now());
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
select ('00000000-0000-0000-0000-0000000031' || x.tag || '9')::uuid, tests.uid(x.who), 'home', 'DEV P31 ' || x.who,
       '+91999993100' || x.n, 'DEV House 31', 'DEV P31 Locality', 'DEV City', 'DEV State', '999311', 'serviceable',
       '00000000-0000-0000-0000-0000000031a1', true
  from (values ('a', 'a', 1), ('b', 'b', 2), ('c', 'c', 3), ('d', 'd', 4)) x(who, tag, n);
select tests.put('addr_' || x, to_jsonb('00000000-0000-0000-0000-0000000031' || x || '9')) from unnest(array['a', 'b', 'c', 'd']) x;

-- ------------------------------------------------------------------ quote
select private.wallet_post(tests.uid('a'), 'staff_credit', 3000, 'DEV wallet for the quote');
select tests.authenticate_as(tests.uid('a'));
select tests.put('qa_plain', public.customer_get_checkout_quote(tests.req('a', 2)));
select tests.put('qa_false', public.customer_get_checkout_quote(tests.req('a', 2, 'false')));
select tests.put('qa', public.customer_get_checkout_quote(tests.req('a', 2, 'true')));
select is(tests.ctx('qa_plain') ->> 'canPlaceOrder', 'true', 'the pack can be ordered');
select results_eq(
  $$select (tests.ctx('qa_plain') ->> 'walletBalancePaise')::bigint, (tests.ctx('qa_plain') ->> 'useWallet')::boolean,
           (tests.ctx('qa_plain') ->> 'walletPaise')::bigint, (tests.ctx('qa_plain') ->> 'onlinePaise')::bigint$$,
  $$values (3000::bigint, false, 0::bigint, (tests.ctx('qa_plain') ->> 'totalPaise')::bigint)$$,
  'without the box ticked the quote shows the balance and pays it all online');
select results_eq(
  $$select (tests.ctx('qa') ->> 'useWallet')::boolean, (tests.ctx('qa') ->> 'walletPaise')::bigint,
           (tests.ctx('qa') ->> 'onlinePaise')::bigint$$,
  $$values (true, 3000::bigint, (tests.ctx('qa') ->> 'totalPaise')::bigint - 3000)$$,
  'with "Use wallet balance" the wallet pays first and Razorpay the rest (decision 106)');
select is((tests.ctx('qa') ->> 'totalPaise')::bigint, (tests.ctx('qa_plain') ->> 'totalPaise')::bigint,
  'the wallet doesn''t change the order total');
select tests.clear_authentication();
select ok(not (private.normalize_checkout_request(tests.req('a', 2)) ? 'useWallet')
          and private.normalize_checkout_request(tests.req('a', 2, 'false')) = private.normalize_checkout_request(tests.req('a', 2)),
  'a request without the wallet normalizes as before, so m1 clients and retries keep their fingerprint');
select is((select fingerprint from public.checkout_quotes where id = (tests.ctx('qa_false') ->> 'quoteId')::uuid),
  (select fingerprint from public.checkout_quotes where id = (tests.ctx('qa_plain') ->> 'quoteId')::uuid),
  'an unticked box quotes the same fingerprint');
select isnt((select fingerprint from public.checkout_quotes where id = (tests.ctx('qa') ->> 'quoteId')::uuid),
  (select fingerprint from public.checkout_quotes where id = (tests.ctx('qa_plain') ->> 'quoteId')::uuid),
  'the wallet part is part of the fingerprint when the box is ticked');
select tests.authenticate_as(tests.uid('a'));
select throws_ok($$select public.customer_get_checkout_quote(tests.req('a', 2, '"yes"'))$$, 'PT422', null,
  'useWallet must be true or false');
select results_eq(
  $$select (q ->> 'walletPaise')::bigint, (q ->> 'onlinePaise')::bigint
      from (select public.customer_get_checkout_quote(tests.req('a', 2, 'true', 'cod')) as q) x$$,
  $$values (0::bigint, 0::bigint)$$,
  'cash on delivery never uses the wallet');
select tests.clear_authentication();

-- ------------------------------------------------- paid partly from the wallet
select tests.authenticate_as(tests.uid('a'));
select tests.put('oa', public.customer_create_order(tests.req('a', 2, 'true'), (tests.ctx('qa') ->> 'quoteId')::uuid,
                                                    'p31-key-a-000000001'));
select tests.clear_authentication();
select is(tests.ctx('oa') ->> 'outcome', 'created', 'the order is created');
select results_eq(
  $$select status::text, payment_status::text, wallet_paise, reservation_expires_at is not null
      from public.orders where id = tests.oid('oa')$$,
  $$values ('pending_payment', 'pending', 3000::bigint, true)$$,
  'it waits for the online payment with its wallet part kept on the order');
select is((select amount_paise from public.payments where order_id = tests.oid('oa')),
  (tests.ctx('qa') ->> 'onlinePaise')::bigint, 'the payment is the online rest');
select results_eq(
  $$select kind::text, amount_paise from public.wallet_entries where order_id = tests.oid('oa')$$,
  $$values ('order_payment', -3000::bigint)$$,
  'the wallet part is debited in the same transaction');
select is(tests.balance('a'), 0::bigint, 'the balance is spent');
select results_eq(
  $$select (tests.ctx('oa') #>> '{order,walletPaise}')::bigint, (tests.ctx('oa') #>> '{order,onlinePaise}')::bigint$$,
  $$values (3000::bigint, (tests.ctx('qa') ->> 'onlinePaise')::bigint)$$,
  'the order summary has the wallet and online parts');
select tests.authenticate_as(tests.uid('a'));
select is(public.customer_create_order(tests.req('a', 2, 'true'), (tests.ctx('qa') ->> 'quoteId')::uuid,
  'p31-key-a-000000001') ->> 'outcome', 'existing', 'a retry returns the same order and debits nothing more');
select tests.clear_authentication();
select is(tests.balance('a'), 0::bigint, 'the retry took nothing from the wallet');
select throws_ok($$update public.orders set wallet_paise = 0 where id = tests.oid('oa')$$, '23514', null,
  'an order''s wallet part never changes');

-- The hosted page charges the online part and shows the wallet line.
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_attach_provider_order(%L, 'order_W31A0001', %s, 'INR')$$,
  tests.oid('oa'), tests.ctx('qa') ->> 'onlinePaise'), 'the provider order is for the online part');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('a'));
select tests.put('session', public.customer_issue_checkout_session(tests.oid('oa'), 'samkrushi-dev://checkout/return'));
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select tests.put('page', public.service_open_checkout_session(tests.ctx('session') ->> 'token'));
select tests.clear_authentication();
select results_eq(
  $$select (tests.ctx('page') ->> 'amountPaise')::bigint, (tests.ctx('page') ->> 'walletPaise')::bigint$$,
  $$values ((tests.ctx('qa') ->> 'onlinePaise')::bigint, 3000::bigint)$$,
  'the payment page charges the online part and shows the wallet part');
select is((tests.ctx('page') ->> 'subtotalPaise')::bigint + (tests.ctx('page') ->> 'deliveryFeePaise')::bigint
          - (tests.ctx('page') ->> 'walletPaise')::bigint, (tests.ctx('page') ->> 'amountPaise')::bigint,
  'its money lines add up to the amount charged');
select is(tests.pay('oa', 'A0001') ->> 'result', 'processed', 'the capture of the online part is processed');
select is((select status::text || '/' || payment_status::text from public.orders where id = tests.oid('oa')),
  'confirmed/captured', 'and confirms the order');

-- The customer cancels: the card or UPI gets its part back, the wallet its part at once.
select tests.authenticate_as(tests.uid('a'));
select tests.put('ca', public.customer_cancel_order(tests.oid('oa'), 'ordered_by_mistake'));
select tests.clear_authentication();
select results_eq(
  $$select tests.ctx('ca') ->> 'outcome', (tests.ctx('ca') ->> 'walletPaise')::bigint, tests.ctx('ca') ->> 'paymentStatus'$$,
  $$values ('cancelled', 3000::bigint, 'partially_refunded')$$,
  'the cancellation gives the wallet part back now; the order is partly refunded until Razorpay confirms');
select is((select amount_paise || '/' || source from public.refunds where id = (tests.ctx('ca') ->> 'refundId')::uuid),
  (tests.ctx('qa') ->> 'onlinePaise') || '/cancellation', 'the card or UPI is refunded the online part');
select results_eq(
  $$select kind::text, amount_paise, idempotency_key from public.wallet_entries
     where order_id = tests.oid('oa') and kind = 'order_refund'$$,
  $$values ('order_refund', 3000::bigint, 'cancel:' || tests.oid('oa')::text)$$,
  'the wallet part is an order refund with the cancellation''s key');
select is(tests.balance('a'), 3000::bigint, 'the balance is back');
select tests.authenticate_as(tests.uid('a'));
select results_eq(
  $$select c ->> 'kind', (c ->> 'amountPaise')::bigint
      from jsonb_array_elements(public.customer_get_order_status(tests.oid('oa')) -> 'walletCredits') c$$,
  $$values ('order_refund', 3000::bigint)$$,
  'the order status lists what went back to the wallet');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select is(public.service_update_refund((tests.ctx('ca') ->> 'refundId')::uuid, 'pending', 'rfnd_W31A0001') ->> 'status',
  'pending', 'the online refund is submitted');
select is(public.service_record_payment_event(tests.event('evt_w31_a_rf', 'refund.processed', null, 'pay_W31A0001',
  (tests.ctx('qa') ->> 'onlinePaise')::bigint, 'rfnd_W31A0001')) ->> 'result', 'processed', 'Razorpay confirms it');
select tests.clear_authentication();
select is((select payment_status::text from public.orders where id = tests.oid('oa')), 'refunded',
  'with both parts back the order is refunded');

-- --------------------------------- a refund larger than the online payment
select private.wallet_post(tests.uid('b'), 'staff_credit', 6000, 'DEV wallet for B');
select tests.put('ob', tests.place('b', 1, 'p31-key-b-000000001'));
select results_eq(
  $$select (tests.ctx('ob') #>> '{order,walletPaise}')::bigint, (tests.ctx('ob') #>> '{order,onlinePaise}')::bigint$$,
  $$values (6000::bigint, (tests.ctx('ob') #>> '{order,totalPaise}')::bigint - 6000)$$,
  'a second order pays 6,000 paise from the wallet');
select tests.put('online_b', to_jsonb((tests.ctx('ob') #>> '{order,onlinePaise}')::bigint));
select is(tests.pay('ob', 'B0001') ->> 'result', 'processed', 'its online part is captured');
select tests.authenticate_as(tests.uid('finance'));
select tests.put('rb', public.admin_request_refund(tests.oid('ob'), (tests.ctx('online_b') #>> '{}')::bigint + 1000,
  'DEV goodwill refund', 'p31-refund-b-000001'));
select results_eq(
  $$select (tests.ctx('rb') ->> 'onlinePaise')::bigint, (tests.ctx('rb') ->> 'walletPaise')::bigint, tests.ctx('rb') ->> 'status'$$,
  $$values ((tests.ctx('online_b') #>> '{}')::bigint, 1000::bigint, 'requested')$$,
  'a refund goes to the card or UPI first, up to the online payment, and the rest to the wallet');
select is(public.admin_request_refund(tests.oid('ob'), (tests.ctx('online_b') #>> '{}')::bigint + 1000,
  'DEV goodwill refund', 'p31-refund-b-000001') ->> 'existing', 'true', 'the same key returns the same refund');
select throws_ok(format($$select public.admin_request_refund(%L, 6000, 'DEV too much', 'p31-refund-b-000002')$$,
  tests.oid('ob')), 'PT422', null, 'a refund can''t exceed what is left in both parts');
select tests.clear_authentication();
select is(tests.balance('b'), 1000::bigint, 'the retry credited nothing more');
select is((select payment_status::text from public.orders where id = tests.oid('ob')), 'partially_refunded',
  'the wallet part counts as refunded at once');

select tests.authenticate_as(tests.uid('ops'));
select tests.put('cb', public.admin_cancel_order(tests.oid('ob'), 'DEV customer called to cancel',
  (select version from public.orders where id = tests.oid('ob'))));
select tests.clear_authentication();
select results_eq(
  $$select tests.ctx('cb') ->> 'refundId', (tests.ctx('cb') ->> 'walletPaise')::bigint$$,
  $$values (null::text, 5000::bigint)$$,
  'cancelling it refunds the rest to the wallet: the online payment is already being refunded');
select is(tests.balance('b'), 6000::bigint, 'the whole wallet part is back');
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_update_refund(%L, 'pending', 'rfnd_W31B0001')$$, tests.ctx('rb') ->> 'refundId'),
  'the online refund is submitted');
select is(public.service_record_payment_event(tests.event('evt_w31_b_rf', 'refund.processed', null, 'pay_W31B0001',
  (tests.ctx('online_b') #>> '{}')::bigint, 'rfnd_W31B0001')) ->> 'result', 'processed', 'and processed');
select tests.clear_authentication();
select is((select payment_status::text from public.orders where id = tests.oid('ob')), 'refunded',
  'then the order is refunded');

-- ------------------------------------------------ paid only from the wallet
select private.wallet_post(tests.uid('c'), 'staff_credit', 20000, 'DEV wallet for C');
select tests.put('oc', tests.place('c', 2, 'p31-key-c-000000001'));
select results_eq(
  $$select status::text, payment_status::text, wallet_paise = total_paise, confirmed_at is not null,
           reservation_expires_at is null
      from public.orders where id = tests.oid('oc')$$,
  $$values ('confirmed', 'captured', true, true, true)$$,
  'an order the wallet covers is confirmed and paid at once (decision 106)');
select is((select count(*)::int from public.payments where order_id = tests.oid('oc')), 0, 'without an online payment');
select is((tests.ctx('oc') #>> '{order,onlinePaise}')::bigint, 0::bigint, 'its online part is 0');
select is((select count(*)::int from public.inventory_reservations
           where reference_type = 'order' and reference_id = tests.oid('oc') and status = 'active' and expires_at is null),
  1, 'its stock is held without expiry');
select results_eq(
  $$select new_status::text, new_payment_status::text, reason from public.order_status_history where order_id = tests.oid('oc')$$,
  $$values ('confirmed', 'captured', 'order placed')$$,
  'the history has the placed and paid order');
select is(tests.balance('c'), 20000::bigint - (tests.ctx('oc') #>> '{order,totalPaise}')::bigint,
  'the wallet paid the whole total');
select tests.authenticate_as(tests.uid('c'));
select throws_ok(format($$select public.customer_payable_order(%L)$$, tests.oid('oc')), 'PT409', 'order_not_payable',
  'there is nothing to pay online');
select tests.clear_authentication();

-- Packed short: the missing kilo goes back to the wallet (no card or UPI part).
select tests.authenticate_as(tests.uid('ops'));
select tests.put('po', public.admin_create_po_from_supply('00000000-0000-0000-0000-0000000031f1', public.current_business_date() + 1));
select public.admin_set_purchase_order_status((tests.ctx('po') ->> 'id')::uuid, 1, 'send');
select tests.put('grn', public.admin_create_goods_receipt((tests.ctx('po') ->> 'id')::uuid,
  jsonb_build_array(jsonb_build_object('poLineId', (select id from public.purchase_order_lines where purchase_order_id = (tests.ctx('po') ->> 'id')::uuid),
    'received', '50', 'accepted', '50', 'rejected', '0', 'damaged', '0'))));
select public.admin_post_goods_receipt((tests.ctx('grn') ->> 'id')::uuid, 1);
select tests.put('pc', public.admin_pack_order(tests.oid('oc'),
  (select jsonb_agg(jsonb_build_object('orderItemId', i.id, 'packedQuantity', i.quantity - 1))
     from public.order_items i where i.order_id = tests.oid('oc')),
  (select version from public.orders where id = tests.oid('oc'))));
select tests.clear_authentication();
select results_eq(
  $$select (tests.ctx('pc') ->> 'shortfallPaise')::bigint, tests.ctx('pc') ->> 'refundId'$$,
  $$values (4000::bigint, null::text)$$,
  'a short pack of a wallet order needs no provider refund');
select results_eq(
  $$select amount_paise, idempotency_key from public.wallet_entries where order_id = tests.oid('oc') and kind = 'order_refund'$$,
  $$values (4000::bigint, 'shortfall:' || tests.oid('oc')::text)$$,
  'the shortfall is refunded to the wallet');
select is((select payment_status::text from public.orders where id = tests.oid('oc')), 'partially_refunded',
  'the order is partly refunded');
select results_eq(
  $$select old_payment_status::text, new_payment_status::text from public.order_status_history
     where order_id = tests.oid('oc') and reason = 'refunded to the wallet'$$,
  $$values ('captured', 'partially_refunded')$$,
  'the history records the wallet refund');

select tests.authenticate_as(tests.uid('finance'));
select tests.put('rc', public.admin_request_refund(tests.oid('oc'), null, 'DEV goodwill refund', 'p31-refund-c-000001'));
select results_eq(
  $$select tests.ctx('rc') ->> 'refundId', (tests.ctx('rc') ->> 'walletPaise')::bigint, (tests.ctx('rc') ->> 'onlinePaise')::bigint$$,
  $$values (null::text, (tests.ctx('oc') #>> '{order,totalPaise}')::bigint - 4000, 0::bigint)$$,
  'a refund of an order paid only from the wallet goes to the wallet');
select is(public.admin_request_refund(tests.oid('oc'), null, 'DEV goodwill refund', 'p31-refund-c-000001') ->> 'existing',
  'true', 'the same key returns the wallet refund');
select throws_ok(format($$select public.admin_request_refund(%L, null, 'DEV again', 'p31-refund-c-000002')$$, tests.oid('oc')),
  'PT409', null, 'a refunded order has nothing left to refund');
select tests.clear_authentication();
select is(tests.balance('c'), 20000::bigint, 'the whole total is back, credited once');
select is((select payment_status::text from public.orders where id = tests.oid('oc')), 'refunded', 'the order is refunded');

-- -------------------------------------------------- unpaid: the part comes back
select private.wallet_post(tests.uid('d'), 'staff_credit', 2000, 'DEV wallet for D');
select tests.put('od1', tests.place('d', 1, 'p31-key-d-000000001'));
select is(tests.balance('d'), 0::bigint, 'the third order takes the 2,000 paise');
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_attach_provider_order(%L, 'order_W31D0001', %s, 'INR')$$,
  tests.oid('od1'), tests.ctx('od1') #>> '{order,onlinePaise}'), 'its provider order is created');
select tests.clear_authentication();
update public.orders set reservation_expires_at = now() - interval '1 second' where id = tests.oid('od1');
select tests.authenticate_as_service_role();
select is(public.service_expire_order(tests.oid('od1')) ->> 'expired', 'true', 'the unpaid hold lapses');
select tests.clear_authentication();
select results_eq(
  $$select kind::text, amount_paise, idempotency_key from public.wallet_entries
     where order_id = tests.oid('od1') and kind = 'payment_returned'$$,
  $$values ('payment_returned', 2000::bigint, 'returned:' || tests.oid('od1')::text)$$,
  'the wallet part is given back (payment returned)');
select is(tests.balance('d'), 2000::bigint, 'the balance is back');
select is(private.return_order_wallet(tests.oid('od1')), 0::bigint, 'it is given back once');

-- A capture after the hold lapsed: the provider's money is refunded; no re-reserve with a wallet part.
select tests.authenticate_as_service_role();
select is(public.service_record_payment_event(tests.event('evt_w31_d1_late', 'payment.captured', 'order_W31D0001',
  'pay_W31D0001', (tests.ctx('od1') #>> '{order,onlinePaise}')::bigint)) ->> 'result', 'quarantined',
  'a late capture is quarantined');
select tests.clear_authentication();
select tests.put('exc', to_jsonb((select id from public.payment_exceptions where provider_order_id = 'order_W31D0001')));
select tests.authenticate_as(tests.uid('finance'));
select throws_ok(format($$select public.admin_resolve_payment_exception(%L, 're_reserve', 'DEV re-reserve')$$,
  tests.ctx('exc') #>> '{}'), 'PT409', 'This order was paid partly from the wallet; refund it instead',
  'an order with a wallet part isn''t re-reserved');
select tests.put('xr', public.admin_resolve_payment_exception((tests.ctx('exc') #>> '{}')::uuid, 'refund', 'DEV refund the late capture'));
select tests.clear_authentication();
select is((select amount_paise || '/' || source from public.refunds where id = (tests.ctx('xr') ->> 'refundId')::uuid),
  (tests.ctx('od1') #>> '{order,onlinePaise}') || '/payment_exception', 'the exception refunds the captured online amount');
select is((select count(*)::int from public.wallet_entries where order_id = tests.oid('od1') and kind = 'order_refund'), 0,
  'and nothing to the wallet: its part already came back');
select is(tests.balance('d'), 2000::bigint, 'the balance is unchanged');

select tests.put('od2', tests.place('d', 1, 'p31-key-d-000000002'));
select tests.authenticate_as(tests.uid('d'));
select tests.put('cd2', public.customer_cancel_order(tests.oid('od2'), 'change_items'));
select tests.clear_authentication();
select results_eq(
  $$select tests.ctx('cd2') ->> 'paymentStatus', tests.ctx('cd2') ->> 'refundId', (tests.ctx('cd2') ->> 'walletPaise')::bigint$$,
  $$values ('voided', null::text, 2000::bigint)$$,
  'cancelling an unpaid order voids the payment and gives the wallet part back');
select is(tests.balance('d'), 2000::bigint, 'the balance is back after the cancellation');

select tests.put('od3', tests.place('d', 1, 'p31-key-d-000000003'));
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_cancel_unpaid_order(%L, 'Payment could not be started')$$, tests.oid('od3')),
  'a payment that couldn''t start cancels the new order');
select tests.clear_authentication();
select is(tests.balance('d'), 2000::bigint, 'and gives its wallet part back');

-- The balance changes between the quote and the order.
select tests.authenticate_as(tests.uid('d'));
select tests.put('qd4', public.customer_get_checkout_quote(tests.req('d', 1, 'true')));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select lives_ok(format($$select public.admin_adjust_wallet(%L, 'payout', 1000, %s, 'DEV payout')$$, tests.uid('d'),
  (select version from public.wallets where user_id = tests.uid('d'))), 'finance records a payout');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('d'));
select tests.put('od4', public.customer_create_order(tests.req('d', 1, 'true'), (tests.ctx('qd4') ->> 'quoteId')::uuid,
                                                     'p31-key-d-000000004'));
select tests.clear_authentication();
select results_eq(
  $$select tests.ctx('od4') ->> 'outcome', tests.ctx('od4') ->> 'reason', (tests.ctx('od4') #>> '{quote,walletPaise}')::bigint$$,
  $$values ('quote_changed', 'changed', 1000::bigint)$$,
  'a balance that changed answers quote_changed with the new wallet part');

-- ---------------------------------------------- the ledger key is idempotent
select tests.put('keyed', to_jsonb((private.wallet_post(tests.uid('d'), 'staff_credit', 100, 'DEV keyed credit', null, null,
  'p31-wallet-key-0001')).id));
select is((private.wallet_post(tests.uid('d'), 'staff_credit', 100, 'DEV keyed credit', null, null, 'p31-wallet-key-0001')).id,
  (tests.ctx('keyed') #>> '{}')::uuid, 'the same key returns the entry it wrote');
select is(tests.balance('d'), 1100::bigint, 'and credits once');
select is(tests.sqlstate_of($$select private.wallet_post(tests.uid('d'), 'staff_credit', 200, 'DEV other amount', null, null,
  'p31-wallet-key-0001')$$), 'PT409', 'a key reused for another entry is refused');

select * from finish();
rollback;
