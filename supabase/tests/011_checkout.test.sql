-- Phase 6 (ADR-0014): server quote, idempotent create-order with atomic stock
-- and slot reservation, hosted-checkout sessions, payment events (capture,
-- duplicates, mismatches, late capture), expiry, staff cancellation, refunds,
-- payment exceptions, checkout settings, COD flag, jobs. DEV synthetic data.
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
-- Checkout request for the DEV fixture: one 3-day pack of lines [(sku, qty)] (ADR-0021), fixture address + slot.
create function tests.req(p_lines jsonb, p_slot text default 'slot', p_method text default 'online') returns jsonb
language sql stable as $$
  select jsonb_build_object('packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', p_lines)),
                            'addressId', tests.ctx('address') #>> '{}',
                            'slotId', tests.ctx(p_slot) #>> '{}', 'paymentMethod', p_method)
$$;
create function tests.event(p_id text, p_type text, p_order text, p_payment text, p_amount bigint,
                            p_currency text default 'INR', p_refund text default null, p_refund_ref text default null)
returns jsonb language sql stable as $$
  select jsonb_build_object('eventId', p_id, 'eventType', p_type, 'source', 'webhook', 'signatureVerified', true,
                            'providerOrderId', p_order, 'providerPaymentId', p_payment, 'providerRefundId', p_refund,
                            'refundRef', p_refund_ref, 'amountPaise', p_amount, 'currency', p_currency, 'payload', '{}'::jsonb)
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('cust',    tests.create_user('p6-cust', '{customer}', false)),
  ('cust2',   tests.create_user('p6-cust2', '{customer}', false)),
  ('super',   tests.create_user('p6-super', '{super_admin}', true)),
  ('ops',     tests.create_user('p6-ops', '{operations_admin}', true)),
  ('finance', tests.create_user('p6-fin', '{finance_admin}', true)),
  ('support', tests.create_user('p6-sup', '{support_agent}', true)),
  ('viewer',  tests.create_user('p6-view', '{viewer}', true));

-- Zone, PIN, slots (capacity 5 and 1), product with 10 kg confirmed supply.
insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000006a1', 'P6-ZONE', 'DEV P6 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999601', '00000000-0000-0000-0000-0000000006a1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000006b1', '00000000-0000-0000-0000-0000000006a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 5),
  ('00000000-0000-0000-0000-0000000006b2', '00000000-0000-0000-0000-0000000006a1', public.current_business_date() + 1,
   '08:00', '10:00', now() + interval '6 hours', 1);
select tests.put('slot', '"00000000-0000-0000-0000-0000000006b1"');
select tests.put('slot_small', '"00000000-0000-0000-0000-0000000006b2"');

insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000006c1', 'p6-cat', 'DEV P6');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000006d1', 'P6-TOMATO', '00000000-0000-0000-0000-0000000006c1', 'DEV P6 Tomato', 'dev-p6-tomato', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000006e1', '00000000-0000-0000-0000-0000000006d1', 'P6-TOM-1KG', '1 kg', 1, 'pack', 4000),
  ('00000000-0000-0000-0000-0000000006e2', '00000000-0000-0000-0000-0000000006d1', 'P6-TOM-500G', '500 g', 0.5, 'pack', 2200);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000006f1', 'SAM-FRM-960001', 'DEV P6 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('p6_src', 'DEV P6 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000006f1', '00000000-0000-0000-0000-0000000006d1',
        public.current_business_date() + 1, 10, 'kg', 'p6_src', tests.uid('super'), now());

insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000006a9', tests.uid('cust'), 'home', 'DEV P6 Customer', '+919999960001',
        'DEV House 6', 'DEV Locality', 'DEV City', 'DEV State', '999601', 'serviceable',
        '00000000-0000-0000-0000-0000000006a1', true);
select tests.put('address', '"00000000-0000-0000-0000-0000000006a9"');

create function tests.atp() returns numeric language sql stable security definer as $$
  select atp from private.product_availability_core(public.current_business_date() + 1, null,
                                                    array['00000000-0000-0000-0000-0000000006d1'::uuid])
$$;
grant execute on function tests.atp() to authenticated, service_role;

-- ------------------------------------------------------------------ quote
select tests.authenticate_as(tests.uid('cust'));
select tests.put('q1', public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 2, "unitPricePaise": 1}]'::jsonb)));
select is((tests.ctx('q1') ->> 'subtotalPaise')::bigint, 8000::bigint, 'quote prices from the server (client price ignored)');
select is((tests.ctx('q1') ->> 'deliveryFeePaise')::bigint, 5000::bigint, 'flat prototype delivery fee ₹50');
select is((tests.ctx('q1') ->> 'totalPaise')::bigint, 13000::bigint, 'total = items + delivery fee (tax inclusive)');
select is(tests.ctx('q1') #>> '{tax,mode}', 'inclusive', 'prices are shown inclusive of tax');
select is(tests.ctx('q1') #>> '{tax,configured}', 'false', 'tax is flagged as not configured');
select is(tests.ctx('q1') ->> 'canPlaceOrder', 'true', 'valid quote can be ordered');
select is(tests.ctx('q1') #>> '{paymentMethods,1,available}', 'false', 'COD is unavailable (prototype: disabled)');
select is(tests.ctx('q1') #>> '{paymentMethods,1,reason}', 'cod_disabled', 'COD unavailability reason');
select is(tests.atp(), 10::numeric, 'a quote reserves nothing');

select is(public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 11}]'::jsonb)) #>> '{lines,0,issues,0,type}',
  'quantity_above_max', 'more than ATP is flagged');
select is(public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 8}, {"skuId": "00000000-0000-0000-0000-0000000006e2", "quantity": 6}]'::jsonb))
  ->> 'canPlaceOrder', 'false', 'two packs of one product share the product pool (8 kg + 3 kg > 10 kg)');
select throws_ok($$select public.customer_get_checkout_quote(tests.req('[]'::jsonb))$$, 'PT422', null, 'empty cart is rejected');
select throws_ok($$select public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1.5}]'::jsonb))$$, 'PT422', null,
  'fractional pack quantities are rejected');

-- ------------------------------------------------------------ create order
select tests.put('o1', public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 2}]'::jsonb),
  (tests.ctx('q1') ->> 'quoteId')::uuid, 'idem-key-0000000001'));
select is(tests.ctx('o1') ->> 'outcome', 'created', 'order created from a matching quote');
select is(tests.ctx('o1') #>> '{order,status}', 'pending_payment', 'online order waits for payment');
select ok(tests.ctx('o1') #>> '{order,orderNumber}' ~ '^SAM-ORD-[0-9]{6}$', 'order number format SAM-ORD-######');
select is(tests.atp(), 8::numeric, 'stock is reserved atomically (2 kg)');
select is(public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 2}]'::jsonb),
  (tests.ctx('q1') ->> 'quoteId')::uuid, 'idem-key-0000000001') #>> '{order,id}',
  tests.ctx('o1') #>> '{order,id}', 'a retry with the same idempotency key returns the same order');
select is((select count(*)::int from public.orders where user_id = tests.uid('cust')), 1, 'retry created no second order');
select is(tests.atp(), 8::numeric, 'retry reserved nothing more');
select throws_ok($$select public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 3}]'::jsonb),
  (tests.ctx('q1') ->> 'quoteId')::uuid, 'idem-key-0000000001')$$, 'PT409', 'idempotency_key_reused',
  'the same key with a different request is rejected');
select throws_ok($$select public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 2}]'::jsonb),
  (tests.ctx('q1') ->> 'quoteId')::uuid, 'short')$$, 'PT422', null, 'idempotency key format is enforced');
select tests.clear_authentication();

select is((select booked_count from public.delivery_slots where id = '00000000-0000-0000-0000-0000000006b1'), 1,
  'slot capacity is booked');
select is((select count(*)::int from public.inventory_reservations
           where reference_id = (tests.ctx('o1') #>> '{order,id}')::uuid and status = 'active' and batch_id is null
             and expires_at is not null), 1, 'a pool reservation with an expiry holds the stock');
select is((select status::text from public.payments where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid),
  'pending', 'payment row is pending');
select is((select count(*)::int from public.order_status_history
           where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid), 1, 'order placement is in the status history');
select is((select line_total_paise from public.order_items where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid),
  8000::bigint, 'line snapshot keeps the server price');

-- Price change after quoting → quote_changed with a new quote, no order.
select tests.authenticate_as(tests.uid('cust'));
select tests.put('q2', public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e2", "quantity": 2}]'::jsonb)));
select tests.clear_authentication();
update public.product_skus set price_paise = 2400 where id = '00000000-0000-0000-0000-0000000006e2';
select tests.authenticate_as(tests.uid('cust'));
select tests.put('o2', public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e2", "quantity": 2}]'::jsonb),
  (tests.ctx('q2') ->> 'quoteId')::uuid, 'idem-key-0000000002'));
select is(tests.ctx('o2') ->> 'outcome', 'quote_changed', 'a price change after the quote is detected');
select is(tests.ctx('o2') ->> 'reason', 'changed', 'reason: changed');
select is((tests.ctx('o2') #>> '{quote,subtotalPaise}')::bigint, 4800::bigint, 'the new quote carries the new price');
select is((select count(*)::int from public.orders where user_id = tests.uid('cust')), 1, 'no order on a changed quote');
select is(public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e2", "quantity": 2}]'::jsonb),
  (tests.ctx('o2') #>> '{quote,quoteId}')::uuid, 'idem-key-0000000002') ->> 'outcome', 'created',
  'ordering against the new quote succeeds');
select is(tests.atp(), 7::numeric, '1 kg more reserved (2 × 500 g)');
select tests.clear_authentication();

-- Slot capacity: the 1-capacity slot takes one order only.
select tests.authenticate_as(tests.uid('cust'));
select tests.put('q3', public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb, 'slot_small')));
select is(public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb, 'slot_small'),
  (tests.ctx('q3') ->> 'quoteId')::uuid, 'idem-key-0000000003') ->> 'outcome', 'created', 'small slot booked');
select tests.put('o4', public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb, 'slot_small'),
  (tests.ctx('q3') ->> 'quoteId')::uuid, 'idem-key-0000000004'));
select is(tests.ctx('o4') ->> 'outcome', 'quote_changed', 'a full slot cannot be overbooked');
select is(tests.ctx('o4') #>> '{quote,issues,0,type}', 'slot_full', 'the new quote says the slot is full');
select tests.clear_authentication();

-- Expired quote.
insert into public.checkout_quotes (user_id, fingerprint, request, quote, total_paise, can_place_order, expires_at)
select user_id, fingerprint, request, quote, total_paise, can_place_order, now() - interval '1 minute'
from public.checkout_quotes where id = (tests.ctx('q1') ->> 'quoteId')::uuid
returning jsonb_build_object('id', id) as r \gset expired_
select tests.put('expired', to_jsonb(:'expired_r'::jsonb ->> 'id'));
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 2}]'::jsonb),
  (tests.ctx('expired') #>> '{}')::uuid, 'idem-key-0000000005') ->> 'reason', 'expired', 'an expired quote must be refreshed');
select tests.clear_authentication();

-- Ownership.
select tests.authenticate_as(tests.uid('cust2'));
select is((select count(*)::int from public.orders), 0, 'customers cannot see other customers'' orders');
select throws_ok(format($$select public.customer_get_order_status(%L)$$, tests.ctx('o1') #>> '{order,id}'),
  'PT404', null, 'get-order-status hides other customers'' orders');
select throws_ok(format($$select public.customer_create_order(tests.req('[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb), %L, 'idem-key-0000000009')$$,
  tests.ctx('q1') ->> 'quoteId'), 'PT404', null, 'another customer''s quote cannot be used');
select tests.clear_authentication();

-- --------------------------------------------------- sessions + payment
select tests.authenticate_as(tests.uid('cust'));
select throws_ok(format($$select public.customer_issue_checkout_session(%L, 'samkrushi-dev://checkout/return')$$,
  tests.ctx('o1') #>> '{order,id}'), 'PT409', 'order_not_payable', 'no session before the provider order exists');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_attach_provider_order(%L, 'order_P6TEST0001', 13000, 'INR')$$,
  tests.ctx('o1') #>> '{order,id}'), 'service attaches the provider order');
select throws_ok(format($$select public.service_attach_provider_order(%L, 'order_P6TEST0001', 12000, 'INR')$$,
  tests.ctx('o1') #>> '{order,id}'), 'PT409', null, 'provider order amount must match the server amount');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select tests.put('session', public.customer_issue_checkout_session((tests.ctx('o1') #>> '{order,id}')::uuid,
                                                                  'samkrushi-dev://checkout/return'));
select ok(tests.ctx('session') ->> 'token' ~ '^[0-9a-f]{64}$', 'an opaque 256-bit session token is issued');
select throws_ok(format($$select public.service_open_checkout_session(%L)$$, tests.ctx('session') ->> 'token'),
  '42501', null, 'customers cannot exchange session tokens');
select tests.clear_authentication();
select is((select count(*)::int from public.checkout_sessions where token_hash = tests.ctx('session') ->> 'token'), 0,
  'the plaintext token is never stored');
insert into public.profiles (id, phone_e164) values (tests.uid('cust'), '+919999960001')
  on conflict (id) do update set phone_e164 = excluded.phone_e164;
select tests.authenticate_as_service_role();
select tests.put('opened', public.service_open_checkout_session(tests.ctx('session') ->> 'token'));
select is(tests.ctx('opened') ->> 'prefillContact', '+919999960001',
  'the page gets the sign-in phone for Razorpay prefill');
select is(tests.ctx('opened') ->> 'state', 'ready', 'the payment page exchanges the token');
select is((tests.ctx('opened') ->> 'amountPaise')::bigint, 13000::bigint, 'the page gets the server amount');
select is(tests.ctx('opened') ->> 'providerOrderId', 'order_P6TEST0001', 'and the server-created provider order');
-- The summary card (ADR-0018 §11): items, delivery date and window, and the order's money lines.
select is((tests.ctx('opened') ->> 'itemCount')::int,
  (select sum(i.quantity)::int from public.order_items i where i.order_id = (tests.ctx('o1') #>> '{order,id}')::uuid),
  'the page gets the item count');
select ok(tests.ctx('opened') ->> 'deliveryDate' = (select o.delivery_date::text from public.orders o
    where o.id = (tests.ctx('o1') #>> '{order,id}')::uuid)
  and tests.ctx('opened') ->> 'slotStartsAt' ~ '^\d{2}:\d{2}$'
  and tests.ctx('opened') ->> 'slotEndsAt' ~ '^\d{2}:\d{2}$',
  'and the delivery date and window');
select is((tests.ctx('opened') ->> 'subtotalPaise')::bigint - (tests.ctx('opened') ->> 'discountPaise')::bigint
          + (tests.ctx('opened') ->> 'deliveryFeePaise')::bigint + (tests.ctx('opened') ->> 'taxPaise')::bigint,
  (tests.ctx('opened') ->> 'amountPaise')::bigint, 'the money lines add up to the amount charged');
select is((tests.ctx('opened') ->> 'deliveryFeePaise')::bigint,
  (select o.delivery_fee_paise from public.orders o where o.id = (tests.ctx('o1') #>> '{order,id}')::uuid),
  'the delivery fee is the order''s');
select ok((tests.ctx('opened') ->> 'holdSeconds')::int between 1
    and ceil(extract(epoch from ((tests.ctx('opened') ->> 'expiresAt')::timestamptz - now())))::int,
  'and the seconds left on the hold, by the database clock');
select is(public.service_open_checkout_session(tests.ctx('session') ->> 'token') ->> 'state', 'used', 'tokens are single-use');
select is(public.service_open_checkout_session(repeat('a', 64)) ->> 'state', 'invalid', 'unknown tokens are invalid');

-- Payment attempt failure keeps the order payable.
select is(public.service_record_payment_event(tests.event('evt_p6_fail', 'payment.failed', 'order_P6TEST0001',
  'pay_P6FAIL0001', 13000)) ->> 'result', 'processed', 'a failed attempt is recorded');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_get_order_status((tests.ctx('o1') #>> '{order,id}')::uuid) #>> '{payment,attempt}', 'failed',
  'order status shows the failed attempt');
select is(public.customer_get_order_status((tests.ctx('o1') #>> '{order,id}')::uuid) #>> '{payment,canResume}', 'true',
  'the customer can retry while the hold lasts');
select tests.clear_authentication();

-- Amount mismatch is quarantined, not confirmed.
select tests.authenticate_as_service_role();
select is(public.service_record_payment_event(tests.event('evt_p6_bad', 'payment.captured', 'order_P6TEST0001',
  'pay_P6BAD00001', 100)) ->> 'result', 'quarantined', 'amount mismatch is quarantined');
select is((select exception_type::text from public.payment_exceptions where provider_order_id = 'order_P6TEST0001'),
  'amount_mismatch', 'and raises a payment exception');
select is((select status::text from public.orders where id = (tests.ctx('o1') #>> '{order,id}')::uuid), 'pending_payment',
  'the order is not confirmed');
select is(public.service_record_payment_event(tests.event('evt_p6_ok_blocked', 'payment.captured', 'order_P6TEST0001',
  'pay_P6GOOD0001', 13000)) ->> 'result', 'quarantined', 'an open exception blocks automatic changes');
select is((select count(*)::int from public.service_expired_pending_orders(500) e
           where e.order_id = (tests.ctx('o1') #>> '{order,id}')::uuid), 0, 'expiry skips orders under review');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select lives_ok($$select public.admin_resolve_payment_exception(
  (select id from public.payment_exceptions where provider_order_id = 'order_P6TEST0001' and status = 'open'),
  'resolve', 'DEV: test mismatch closed')$$, 'finance resolves the exception with a note');
select tests.clear_authentication();

-- Verified capture confirms the order exactly once.
select tests.authenticate_as_service_role();
select is(public.service_record_payment_event(tests.event('evt_p6_ok', 'payment.captured', 'order_P6TEST0001',
  'pay_P6GOOD0001', 13000)) ->> 'result', 'processed', 'verified capture is processed');
select is(public.service_record_payment_event(tests.event('evt_p6_ok', 'payment.captured', 'order_P6TEST0001',
  'pay_P6GOOD0001', 13000)) ->> 'result', 'duplicate', 'the same event id is a duplicate');
select is(public.service_record_payment_event(tests.event('evt_p6_paid', 'order.paid', 'order_P6TEST0001',
  'pay_P6GOOD0001', 13000)) ->> 'result', 'ignored', 'a second event for the same payment changes nothing');
select is(public.service_record_payment_event(tests.event('evt_p6_dup', 'payment.captured', 'order_P6TEST0001',
  'pay_P6OTHER001', 13000)) ->> 'result', 'quarantined', 'a second capture for one order is quarantined');
select is((select count(*)::int from public.payment_exceptions where provider_order_id = 'order_P6TEST0001'
           and exception_type = 'duplicate_capture'), 1, 'duplicate capture exception raised');
select throws_ok($$select public.service_record_payment_event(jsonb_build_object('eventId', 'x', 'eventType', 'payment.captured',
  'source', 'webhook', 'signatureVerified', false))$$, 'PT403', null, 'unverified webhooks are refused');
select is(public.service_record_payment_event(tests.event('evt_p6_unknown', 'payment.captured', 'order_UNKNOWN0001',
  'pay_UNKNOWN001', 500)) ->> 'result', 'quarantined', 'an unknown provider order is quarantined');
select tests.clear_authentication();
select is((select status::text || '/' || payment_status::text from public.orders
           where id = (tests.ctx('o1') #>> '{order,id}')::uuid), 'confirmed/captured', 'order confirmed and paid');
select is((select count(*)::int from public.inventory_reservations
           where reference_id = (tests.ctx('o1') #>> '{order,id}')::uuid and status = 'active' and expires_at is null), 1,
  'reservation no longer expires once paid');
select is(tests.atp(), 6::numeric, 'confirmation does not double-count stock (2 + 1 + 1 kg reserved)');
select is((select count(*)::int from public.order_status_history where order_id = (tests.ctx('o1') #>> '{order,id}')::uuid
           and new_status = 'confirmed'), 1, 'confirmation recorded once in the history');

-- --------------------------------------------------------- expiry + late capture
select tests.authenticate_as(tests.uid('cust'));
select tests.put('q5', public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb)));
select tests.put('o5', public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb),
  (tests.ctx('q5') ->> 'quoteId')::uuid, 'idem-key-0000000006'));
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_attach_provider_order(%L, 'order_P6TEST0005', 9000, 'INR')$$,
  tests.ctx('o5') #>> '{order,id}'), 'provider order for the second order');
select is(public.service_expire_order((tests.ctx('o5') #>> '{order,id}')::uuid) ->> 'expired', 'false',
  'an order inside its hold is not expired');
select tests.clear_authentication();
update public.orders set reservation_expires_at = now() - interval '1 second' where id = (tests.ctx('o5') #>> '{order,id}')::uuid;
select tests.authenticate_as_service_role();
select is((select count(*)::int from public.service_expired_pending_orders(500) e
           where e.order_id = (tests.ctx('o5') #>> '{order,id}')::uuid), 1, 'expired hold is listed for the expiry job');
select is(public.service_expire_order((tests.ctx('o5') #>> '{order,id}')::uuid) ->> 'expired', 'true', 'expired hold is released');
select tests.clear_authentication();
select is((select status::text || '/' || payment_status::text from public.orders
           where id = (tests.ctx('o5') #>> '{order,id}')::uuid), 'cancelled/voided', 'expired order is cancelled and voided');
select is(tests.atp(), 6::numeric, 'released stock is available again');
select is((select count(*)::int from public.inventory_reservations
           where reference_id = (tests.ctx('o5') #>> '{order,id}')::uuid and status = 'expired'), 1, 'reservation marked expired');

select tests.authenticate_as_service_role();
select is(public.service_record_payment_event(tests.event('evt_p6_late', 'payment.captured', 'order_P6TEST0005',
  'pay_P6LATE0001', 9000)) ->> 'result', 'quarantined', 'a capture after release is quarantined');
select tests.clear_authentication();
select is((select exception_type::text from public.payment_exceptions where provider_order_id = 'order_P6TEST0005'),
  'capture_after_release', 'capture after release exception');
select is((select status::text || '/' || payment_status::text from public.orders
           where id = (tests.ctx('o5') #>> '{order,id}')::uuid), 'cancelled/captured',
  'the money is recorded; the order is not silently revived');
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select public.admin_resolve_payment_exception(
  (select id from public.payment_exceptions where provider_order_id = 'order_P6TEST0005'), 're_reserve', 'DEV re-reserve')$$,
  'PT403', null, 'operations cannot resolve payment exceptions');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select is(public.admin_resolve_payment_exception(
  (select id from public.payment_exceptions where provider_order_id = 'order_P6TEST0005'), 're_reserve', 'DEV re-reserve')
  ->> 'action', 're_reserve', 'finance re-reserves when ATP allows');
select tests.clear_authentication();
select is((select status::text from public.orders where id = (tests.ctx('o5') #>> '{order,id}')::uuid), 'confirmed',
  're-reserved order is confirmed');
select is(tests.atp(), 5::numeric, 'and its stock is reserved again');

-- ------------------------------------------------------------------ refunds
-- The duplicate capture (second payment) is refunded in the provider dashboard and closed here.
select tests.authenticate_as(tests.uid('finance'));
select lives_ok($$select public.admin_resolve_payment_exception(
  (select id from public.payment_exceptions where exception_type = 'duplicate_capture' and status = 'open'),
  'resolve', 'DEV: second payment refunded in the provider dashboard')$$, 'finance closes the duplicate capture');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_request_refund(%L, null, 'DEV refund', 'refund-key-000000001')$$,
  tests.ctx('o1') #>> '{order,id}'), 'PT403', null, 'operations cannot request refunds');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select throws_ok(format($$select public.admin_request_refund(%L, 13001, 'DEV refund', 'refund-key-000000001')$$,
  tests.ctx('o1') #>> '{order,id}'), 'PT422', null, 'a refund cannot exceed the captured amount');
select tests.put('r1', public.admin_request_refund((tests.ctx('o1') #>> '{order,id}')::uuid, 3000, 'DEV partial refund',
                                                   'refund-key-000000001'));
select is(tests.ctx('r1') ->> 'status', 'requested', 'partial refund requested');
select is(public.admin_request_refund((tests.ctx('o1') #>> '{order,id}')::uuid, 3000, 'DEV partial refund',
  'refund-key-000000001') ->> 'refundId', tests.ctx('r1') ->> 'refundId', 'refund requests are idempotent');
select throws_ok(format($$select public.admin_request_refund(%L, 10001, 'DEV refund', 'refund-key-000000002')$$,
  tests.ctx('o1') #>> '{order,id}'), 'PT422', null, 'refunds are bounded by captured minus prior refunds');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select is(public.service_update_refund((tests.ctx('r1') ->> 'refundId')::uuid, 'pending', 'rfnd_P6TEST0001') ->> 'status',
  'pending', 'submitted refund is pending');
select is(public.service_record_payment_event(tests.event('evt_p6_rf_bad', 'refund.processed', null, 'pay_P6GOOD0001', 2999,
  'INR', 'rfnd_P6TEST0001')) ->> 'result', 'quarantined', 'refund amount mismatch is quarantined');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select lives_ok($$select public.admin_resolve_payment_exception(
  (select id from public.payment_exceptions where exception_type = 'refund_mismatch' and status = 'open'),
  'resolve', 'DEV: mismatch checked')$$, 'finance closes the refund mismatch');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select is(public.service_record_payment_event(tests.event('evt_p6_rf_ok', 'refund.processed', null, 'pay_P6GOOD0001', 3000,
  'INR', 'rfnd_P6TEST0001')) ->> 'result', 'processed', 'provider-confirmed refund is processed');
select tests.clear_authentication();
select is((select status::text from public.refunds where id = (tests.ctx('r1') ->> 'refundId')::uuid), 'processed',
  'refund processed only after provider confirmation');
select is((select payment_status::text from public.orders where id = (tests.ctx('o1') #>> '{order,id}')::uuid),
  'partially_refunded', 'order shows a partial refund');

-- Refund webhook arriving before the provider id was stored (matched by our id in notes).
select tests.authenticate_as(tests.uid('finance'));
select tests.put('r2', public.admin_request_refund((tests.ctx('o1') #>> '{order,id}')::uuid, 1000, 'DEV second refund',
                                                   'refund-key-000000003'));
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select is(public.service_record_payment_event(tests.event('evt_p6_rf_early', 'refund.processed', null, 'pay_P6GOOD0001', 1000,
  'INR', 'rfnd_P6EARLY001', tests.ctx('r2') ->> 'refundId')) ->> 'result', 'processed',
  'an early refund webhook is matched by the refund reference');
select tests.clear_authentication();
select is((select provider_refund_id from public.refunds where id = (tests.ctx('r2') ->> 'refundId')::uuid), 'rfnd_P6EARLY001',
  'and stores the provider refund id');

-- --------------------------------------------------- staff cancellation
select tests.authenticate_as(tests.uid('support'));
select throws_ok(format($$select public.admin_cancel_order(%L, 'DEV cancel', 1)$$, tests.ctx('o1') #>> '{order,id}'),
  'PT403', null, 'support cannot cancel orders');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select tests.put('c1', public.admin_cancel_order((tests.ctx('o1') #>> '{order,id}')::uuid, 'DEV customer asked to cancel',
  (select version from public.orders where id = (tests.ctx('o1') #>> '{order,id}')::uuid)));
select is(tests.ctx('c1') ->> 'status', 'cancelled', 'operations cancel a confirmed order (before fulfilment)');
select ok(tests.ctx('c1') ->> 'refundId' is not null, 'a paid cancelled order gets an automatic refund request');
select tests.clear_authentication();
select is((select amount_paise from public.refunds where id = (tests.ctx('c1') ->> 'refundId')::uuid), 9000::bigint,
  'the automatic refund is the full remaining captured amount');
select tests.authenticate_as(tests.uid('ops'));
select lives_ok(format($$select public.admin_refund_for_submission(%L)$$, tests.ctx('c1') ->> 'refundId'),
  'operations may submit the policy refund their cancellation created');
select throws_ok(format($$select public.admin_refund_for_submission(%L)$$, tests.ctx('r1') ->> 'refundId'),
  'PT403', null, 'operations cannot submit other refunds');
select tests.clear_authentication();
select is(tests.atp(), 7::numeric, 'cancellation releases the stock');
select is((select booked_count from public.delivery_slots where id = '00000000-0000-0000-0000-0000000006b1'), 2,
  'cancellation frees the slot (o2 and o5 still hold it)');

-- ------------------------------------------------------ customer status
select tests.authenticate_as(tests.uid('cust'));
select tests.put('st', public.customer_get_order_status((tests.ctx('o1') #>> '{order,id}')::uuid));
select is(tests.ctx('st') ->> 'status', 'cancelled', 'status shows the cancellation');
select is(jsonb_path_query_array(tests.ctx('st') -> 'timeline', '$[*].key'),
  '["placed", "payment", "cancelled"]'::jsonb, 'server-derived timeline ends with the cancellation');
select is(tests.ctx('st') #>> '{cancellationEligibility,reason}', 'already_cancelled', 'cancellation eligibility is server-computed');
select is(jsonb_array_length(tests.ctx('st') -> 'refunds'), 3, 'refund states are reported separately');
select tests.clear_authentication();

-- -------------------------------------------------------------- settings
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select public.admin_update_checkout_setting('checkout.delivery_fee', '{"mode": "flat", "amountPaise": 0}',
  (select version from public.app_settings where key = 'checkout.delivery_fee'), 'DEV change')$$, 'PT403', null,
  'only super_admin edits checkout settings');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$select public.admin_update_checkout_setting('checkout.delivery_fee', '{"mode": "flat", "amountPaise": -1}',
  (select version from public.app_settings where key = 'checkout.delivery_fee'), 'DEV change')$$, 'PT422', null,
  'invalid setting values are rejected');
select throws_ok($$select public.admin_update_checkout_setting('tax.configuration', '{"pricesIncludeTax": true, "taxConfigured": true}',
  (select version from public.app_settings where key = 'tax.configuration'), 'DEV change')$$, 'PT422', null,
  'taxes cannot be switched on without a CA-approved configuration');
select throws_ok($$select public.admin_update_checkout_setting('store.display_name', '"x"', 1, 'DEV change')$$, 'PT422', null,
  'only checkout keys are editable here');
select lives_ok($$select public.admin_update_checkout_setting('checkout.delivery_fee', '{"mode": "flat", "amountPaise": 2000}',
  (select version from public.app_settings where key = 'checkout.delivery_fee'), 'DEV fee change')$$, 'super_admin changes the fee');
select lives_ok($$select public.admin_update_checkout_setting('feature.cod_enabled', 'true',
  (select version from public.app_settings where key = 'feature.cod_enabled'), 'DEV COD on')$$, 'super_admin enables COD');
select tests.clear_authentication();
select is((select count(*)::int from public.audit_logs where entity_type = 'app_settings' and entity_id = 'checkout.delivery_fee'
           and reason = 'DEV fee change'), 1, 'setting changes are audited with the reason');

select tests.authenticate_as(tests.uid('cust'));
select tests.put('q6', public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb, 'slot', 'cod')));
select is((tests.ctx('q6') ->> 'deliveryFeePaise')::bigint, 2000::bigint, 'the quote uses the edited delivery fee');
select is(tests.ctx('q6') ->> 'canPlaceOrder', 'true', 'COD orders are allowed once enabled');
select tests.put('o6', public.customer_create_order(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb, 'slot', 'cod'),
  (tests.ctx('q6') ->> 'quoteId')::uuid, 'idem-key-0000000007'));
select is(tests.ctx('o6') #>> '{order,status}' || '/' || (tests.ctx('o6') #>> '{order,paymentStatus}'), 'confirmed/cash_due',
  'COD orders are confirmed with cash due');
select tests.clear_authentication();
select is((select count(*)::int from public.inventory_reservations where reference_id = (tests.ctx('o6') #>> '{order,id}')::uuid
           and expires_at is null), 1, 'COD reservations do not expire');

delete from public.app_settings where key = 'checkout.delivery_fee';
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.customer_get_checkout_quote(tests.req(
  '[{"skuId": "00000000-0000-0000-0000-0000000006e1", "quantity": 1}]'::jsonb))$$, 'PT503', 'checkout_not_configured',
  'checkout fails closed when a required setting is missing');
select tests.clear_authentication();

-- ------------------------------------------------------------- privileges
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.service_record_payment_event('{}'::jsonb)$$, '42501', null, 'customers cannot record payment events');
select throws_ok($$select public.service_expire_order(gen_random_uuid())$$, '42501', null, 'customers cannot expire orders');
select is((select count(*)::int from public.payments), 0, 'customers cannot read payment rows');
select is((select count(*)::int from public.payment_exceptions), 0, 'customers cannot read payment exceptions');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select throws_ok($$select public.customer_get_checkout_quote('{}'::jsonb)$$, '42501', null, 'anon cannot quote');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select is((select count(*)::int from public.orders), 0, 'viewers cannot read orders (customer PII)');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('support'));
select ok((select count(*)::int from public.orders) >= 3, 'support reads orders');
select is((select count(*)::int from public.payments), 0, 'support cannot read payments');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select ok((select count(*)::int from public.payment_events) >= 5, 'finance reads payment events');
select tests.clear_authentication();
select throws_ok($$update public.payment_events set status = 'ignored'$$, '42501', null, 'payment events are append-only');
select throws_ok($$delete from public.orders$$, '42501', null, 'orders cannot be deleted');

-- ------------------------------------------------------- locks + jobs
select is((select count(*)::int from pg_trigger where tgname in ('inventory_movements_availability_lock',
  'product_batches_availability_lock', 'supply_confirmations_availability_lock')), 3,
  'stock writes take the same availability lock as checkout');
select is((select count(*)::int from cron.job where jobname in ('samkrushi-expire-reservations', 'samkrushi-reconcile-payments',
  'samkrushi-expire-checkout-sessions')), 3, 'expiry, reconciliation and session jobs are scheduled');
select tests.authenticate_as_service_role();
select ok(public.service_start_job('p6-test-job', 'test') is not null, 'a job run starts');
select ok(public.service_start_job('p6-test-job', 'test') is null, 'a second concurrent run is refused (single flight)');
select tests.clear_authentication();

select * from finish();
rollback;
