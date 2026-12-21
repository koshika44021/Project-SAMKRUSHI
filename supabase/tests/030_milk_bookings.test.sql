-- M2-6 step 6.3 part 1 (ADR-0022 §3, §4, §6): milk bookings. The quote's rules (window and
-- cutoff, sizes, the maximum across the customer's rows, the daily limit, the address), the
-- wallet first (decision 106), create with idempotency, a booking the wallet covers, the hosted
-- payment (session, page, capture), expiry giving back bottles and the wallet part, a capture
-- after the hold lapsed and its refund, reconciliation, the deletion blocker and RLS.
-- DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table ctx (key text primary key, val jsonb);
grant select, insert, update on ctx to authenticated, service_role;
create function tests.uid(p_key text) returns uuid language sql stable as
  $$ select (val #>> '{}')::uuid from ctx where key = p_key $$;
create function tests.ctx(p_key text) returns jsonb language sql stable as $$ select val from ctx where key = p_key $$;
create function tests.put(p_key text, p_val jsonb) returns void language sql as
  $$ insert into ctx values (p_key, p_val) on conflict (key) do update set val = excluded.val $$;
create function tests.state_as(p_key text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(tests.uid(p_key));
  v := tests.sqlstate_of(p_sql);
  perform tests.clear_authentication();
  return v;
end;
$$;
-- A request for the fixture product and the customer's address: days as [date offset, size, bottles].
create function tests.req(p_days jsonb, p_wallet boolean default true, p_address text default 'addr') returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'productId', '00000000-0000-0000-0000-0000000030a1', 'addressId', tests.ctx(p_address) #>> '{}',
    'useWallet', p_wallet,
    'days', (select jsonb_agg(jsonb_build_object(
               'date', (public.current_business_date() + (d ->> 0)::int)::text,
               'skuId', case d ->> 1 when '500' then '00000000-0000-0000-0000-0000000030b1'
                                     when '1000' then '00000000-0000-0000-0000-0000000030b2'
                                     else '00000000-0000-0000-0000-0000000030b3' end,
               'bottles', (d ->> 2)::int))
             from jsonb_array_elements(p_days) d))
$$;
create function tests.balance(p_key text) returns bigint language sql stable security definer set search_path = '' as
  $$ select coalesce((select balance_paise from public.wallets where user_id = tests.uid(p_key)), 0) $$;
create function tests.booked(p_size text, p_offset int) returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select c.booked_bottles from public.milk_daily_counts c
                   where c.sku_id = case p_size when '500' then '00000000-0000-0000-0000-0000000030b1'::uuid
                                                else '00000000-0000-0000-0000-0000000030b2'::uuid end
                     and c.delivery_date = public.current_business_date() + p_offset), 0)
$$;
-- Quote, then create as the customer; returns the create result.
create function tests.book(p_key text, p_request jsonb, p_idem text) returns jsonb language plpgsql as $$
declare v_quote jsonb; v jsonb;
begin
  perform tests.authenticate_as(tests.uid(p_key));
  v_quote := public.customer_milk_quote(p_request);
  v := public.customer_create_milk_booking(p_request, (v_quote ->> 'quoteId')::uuid, p_idem);
  perform tests.clear_authentication();
  return v;
end;
$$;
create function tests.quote(p_key text, p_request jsonb) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform tests.authenticate_as(tests.uid(p_key));
  v := public.customer_milk_quote(p_request);
  perform tests.clear_authentication();
  return v;
end;
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

select tests.put('cust', to_jsonb(tests.create_user('b30-cust', '{customer}', false)));
select tests.put('cust2', to_jsonb(tests.create_user('b30-cust2', '{customer}', false)));
select tests.put('fin', to_jsonb(tests.create_user('b30-fin', '{finance_admin}', true)));
select tests.put('ops', to_jsonb(tests.create_user('b30-ops', '{operations_admin}', true)));
select tests.put('viewer', to_jsonb(tests.create_user('b30-viewer', '{viewer}', true)));
insert into public.profiles (id, full_name, phone_e164) values
  (tests.uid('cust'), 'B30 Customer (DEV)', '+919900003001'),
  (tests.uid('cust2'), 'B30 Other (DEV)', '+919900003002');

-- Milk: 500 ml at ₹34 (limit 5, at most 3 a customer a day), 1 L at ₹64 (limit 10), a hidden 2 L.
insert into public.products (id, product_code, category_id, name, slug, base_unit, quantity_precision, kind, is_listable)
select '00000000-0000-0000-0000-0000000030a1', 'B30-MILK', c.id, 'B30 Milk (DEV)', 'b30-milk', 'ml', 0, 'milk', true
from public.categories c where c.code = 'milk';
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise,
                                 min_order_packs, max_order_packs, order_step_packs, is_active) values
  ('00000000-0000-0000-0000-0000000030b1', '00000000-0000-0000-0000-0000000030a1', 'B30-MILK-500', '500 ml', 500, 'bottle', 3400, 1, 3, 1, true),
  ('00000000-0000-0000-0000-0000000030b2', '00000000-0000-0000-0000-0000000030a1', 'B30-MILK-1000', '1 L', 1000, 'bottle', 6400, 1, null, 1, true),
  ('00000000-0000-0000-0000-0000000030b3', '00000000-0000-0000-0000-0000000030a1', 'B30-MILK-2000', '2 L', 2000, 'bottle', 12400, 1, null, 1, false);
insert into public.milk_size_limits (sku_id, daily_limit) values
  ('00000000-0000-0000-0000-0000000030b1', 5), ('00000000-0000-0000-0000-0000000030b2', 10),
  ('00000000-0000-0000-0000-0000000030b3', 10);

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000030d1', 'B30-ZONE', 'DEV B30 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999301', '00000000-0000-0000-0000-0000000030d1');
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default) values
  ('00000000-0000-0000-0000-0000000030e1', tests.uid('cust'), 'home', 'DEV B30 Customer', '+919999930001',
   'DEV House 30', 'DEV Locality', 'DEV City', 'DEV State', '999301', 'serviceable', '00000000-0000-0000-0000-0000000030d1', true),
  ('00000000-0000-0000-0000-0000000030e2', tests.uid('cust2'), 'home', 'DEV B30 Other', '+919999930002',
   'DEV House 31', 'DEV Locality', 'DEV City', 'DEV State', '999301', 'serviceable', '00000000-0000-0000-0000-0000000030d1', true);
select tests.put('addr', '"00000000-0000-0000-0000-0000000030e1"');
select tests.put('addr2', '"00000000-0000-0000-0000-0000000030e2"');
-- ₹50 in the wallet.
select private.wallet_post(tests.uid('cust'), 'milk_day_cancelled', 5000);

-- ----------------------------------------------------------------- quote
select tests.put('q', tests.quote('cust', tests.req('[[1, "1000", 1], [2, "500", 2]]')));
select is(tests.ctx('q') ->> 'canBook', 'true', 'a quote for 1 L tomorrow and 2 × 500 ml the day after');
select results_eq(
  $$select (tests.ctx('q') ->> 'subtotalPaise')::bigint, (tests.ctx('q') ->> 'deliveryFeePaise')::bigint,
           (tests.ctx('q') ->> 'walletPaise')::bigint, (tests.ctx('q') ->> 'onlinePaise')::bigint,
           (tests.ctx('q') ->> 'daysCount')::int, (tests.ctx('q') ->> 'bottlesCount')::int$$,
  $$values (13200::bigint, 0::bigint, 5000::bigint, 8200::bigint, 2, 3)$$,
  'no delivery fee (decision 105); the wallet pays first and the rest is online (decision 106)');
select is((tests.quote('cust', tests.req('[[1, "1000", 1]]', false)) ->> 'walletPaise')::bigint, 0::bigint,
  'unticking "Use wallet balance" pays it all online');
select is(tests.quote('cust', tests.req('[[0, "1000", 1]]')) #>> '{days,0,issues,0,type}', 'date_closed',
  'today is past its cutoff (decision 74)');
select is(tests.quote('cust', tests.req(format('[[%s, "1000", 1]]',
            ((public.current_business_date() + interval '1 month')::date - public.current_business_date() + 1))::jsonb))
          #>> '{days,0,issues,0,type}', 'date_closed', 'the window ends on today''s date next month (decision 73)');
select is(tests.quote('cust', tests.req('[[1, "2000", 1]]')) #>> '{days,0,issues,0,type}', 'size_unavailable',
  'a hidden size cannot be booked');
select is(tests.quote('cust', tests.req('[[1, "500", 4]]')) #> '{days,0,issues,0}',
  '{"type": "quantity_above_max", "maxBottles": 3}'::jsonb, 'a size''s maximum a day applies');
select is(tests.quote('cust', tests.req('[[3, "500", 3]]', true, 'addr2')) #>> '{issues,0,type}', 'address_not_found',
  'only the customer''s own address');
select is(tests.state_as('cust', $$select public.customer_milk_quote(jsonb_build_object('productId', '00000000-0000-0000-0000-0000000030a1',
  'addressId', '00000000-0000-0000-0000-0000000030e1', 'useWallet', true, 'days', '[]'::jsonb))$$), 'PT422', 'a quote needs days');
select is(tests.state_as('cust', $$select public.customer_milk_quote(tests.req('[[1, "1000", 1], [1, "500", 1]]'))$$), 'PT422',
  'a date appears once');
select is(tests.state_as('ops', $$select public.customer_milk_quote(tests.req('[[1, "1000", 1]]'))$$), 'PT403',
  'only customers book');

-- ---------------------------------------------------------------- create
select tests.put('b1', tests.book('cust', tests.req('[[1, "1000", 1], [2, "500", 2]]'), 'b30-booking-one-0001'));
select tests.put('b1id', tests.ctx('b1') #> '{booking,id}');
select is(tests.ctx('b1') ->> 'outcome', 'created', 'the booking is created');
select ok(tests.ctx('b1') #>> '{booking,bookingNumber}' ~ '^SAM-MLK-[0-9]{6}$', 'its number is SAM-MLK- and 6 digits');
select results_eq(
  $$select status::text, wallet_paise, online_paise, hold_expires_at <= private.milk_cutoff_at(first_date),
           hold_expires_at > now()
    from public.milk_bookings where id = tests.uid('b1id')$$,
  $$values ('pending_payment', 5000::bigint, 8200::bigint, true, true)$$,
  'it waits for the online part, held no later than the first day''s cutoff');
select is(tests.balance('cust'), 0::bigint, 'the wallet paid ₹50');
select ok(exists (select 1 from public.wallet_entries e where e.user_id = tests.uid('cust') and e.kind = 'milk_payment'
                   and e.amount_paise = -5000 and e.milk_booking_id = tests.uid('b1id')), 'the wallet entry names the booking');
select is(tests.booked('1000', 1) + tests.booked('500', 2), 3, 'the bottles are taken from the daily counts');
select results_eq($$select status::text, amount_paise from public.payments where milk_booking_id = tests.uid('b1id')$$,
  $$values ('pending', 8200::bigint)$$, 'one pending payment for the online part');
select is(tests.book('cust', tests.req('[[1, "1000", 1], [2, "500", 2]]'), 'b30-booking-one-0001') #>> '{booking,id}',
  tests.ctx('b1id') #>> '{}', 'retrying with the same key returns the same booking');
select is(tests.state_as('cust', $$select public.customer_create_milk_booking(tests.req('[[3, "1000", 1]]'),
  (public.customer_milk_quote(tests.req('[[3, "1000", 1]]')) ->> 'quoteId')::uuid, 'b30-booking-one-0001')$$), 'PT409',
  'the same key for another request is refused');
select is(tests.quote('cust', tests.req('[[2, "500", 2]]')) #> '{days,0,issues,0}',
  '{"type": "quantity_above_max", "maxBottles": 1}'::jsonb, 'the maximum counts the customer''s other bookings');
select is(tests.quote('cust2', tests.req('[[2, "500", 3]]', true, 'addr2')) ->> 'canBook', 'true',
  'another customer books the last 3 bottles of the date');
select tests.put('b5', tests.book('cust2', tests.req('[[2, "500", 3]]', true, 'addr2'), 'b30-booking-last-001'));
select is(tests.quote('cust', tests.req('[[2, "500", 1]]')) #> '{days,0,issues,0}',
  '{"type": "sold_out", "bottlesLeft": 0}'::jsonb, 'no date goes over its daily limit');
select tests.authenticate_as_service_role();
select public.service_cancel_unpaid_milk_booking((tests.ctx('b5') #>> '{booking,id}')::uuid, 'B30 not paid');
select tests.clear_authentication();
select is(tests.booked('500', 2), 2, 'a released booking gives its bottles back');

-- A changed price after the quote: create returns the new quote.
select tests.authenticate_as(tests.uid('cust'));
select tests.put('q3', public.customer_milk_quote(tests.req('[[3, "1000", 1]]')));
select tests.clear_authentication();
update public.product_skus set price_paise = 6600 where id = '00000000-0000-0000-0000-0000000030b2';
select tests.authenticate_as(tests.uid('cust'));
select tests.put('c3', public.customer_create_milk_booking(tests.req('[[3, "1000", 1]]'), (tests.ctx('q3') ->> 'quoteId')::uuid,
  'b30-booking-changed-01'));
select tests.clear_authentication();
select results_eq($$select tests.ctx('c3') ->> 'outcome', tests.ctx('c3') ->> 'reason', (tests.ctx('c3') #>> '{quote,subtotalPaise}')::bigint$$,
  $$values ('quote_changed', 'changed', 6600::bigint)$$, 'a price change since the quote returns the new quote');
update public.product_skus set price_paise = 6400 where id = '00000000-0000-0000-0000-0000000030b2';

-- A booking the wallet covers is confirmed without an online payment.
select private.wallet_post(tests.uid('cust'), 'milk_day_cancelled', 6400);
select tests.put('b2', tests.book('cust', tests.req('[[4, "1000", 1]]'), 'b30-booking-wallet-01'));
select results_eq(
  $$select b.status::text, b.wallet_paise, b.online_paise, b.confirmed_at is not null, b.hold_expires_at is null,
           exists (select 1 from public.payments p where p.milk_booking_id = b.id)
    from public.milk_bookings b where b.id = (tests.ctx('b2') #>> '{booking,id}')::uuid$$,
  $$values ('confirmed', 6400::bigint, 0::bigint, true, true, false)$$,
  'a booking the wallet covers is confirmed at once (decision 106)');
select is(tests.ctx('b2') #>> '{booking,paymentStatus}', 'not_required', 'and needs no payment');

-- Reads
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_get_milk_booking(tests.uid('b1id')) ->> 'bookingNumber', tests.ctx('b1') #>> '{booking,bookingNumber}',
  'the customer reads the booking');
select is(jsonb_array_length(public.customer_milk_days() -> 'days'), 3, 'My milk lists the days of every booking');
select tests.clear_authentication();
select is(tests.state_as('cust2', $$select public.customer_get_milk_booking(tests.uid('b1id'))$$), 'PT404',
  'another customer cannot read it');

-- ---------------------------------------------------- the hosted payment
select tests.authenticate_as_service_role();
select lives_ok($$select public.service_attach_milk_provider_order(tests.uid('b1id'), 'order_B30PAYONE', 8200, 'INR')$$,
  'the server attaches the provider order for the online part');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_payable_milk_booking(tests.uid('b1id')) ->> 'amountPaise', '8200', 'the booking is payable');
select tests.put('session', public.customer_issue_milk_checkout_session(tests.uid('b1id'), 'samkrushi://milk/payment'));
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select tests.put('page', public.service_open_checkout_session(tests.ctx('session') ->> 'token'));
select results_eq(
  $$select tests.ctx('page') ->> 'state', tests.ctx('page') ->> 'kind', (tests.ctx('page') ->> 'amountPaise')::bigint,
           (tests.ctx('page') ->> 'walletPaise')::bigint, (tests.ctx('page') ->> 'daysCount')::int$$,
  $$values ('ready', 'milk', 8200::bigint, 5000::bigint, 2)$$, 'the hosted page shows the booking');
select is(public.service_open_checkout_session(tests.ctx('session') ->> 'token') ->> 'state', 'used', 'a session opens once');
select ok(exists (select 1 from jsonb_array_elements(public.service_reconciliation_candidates(10, 0) -> 'payments') x
                   where x ->> 'bookingId' = tests.ctx('b1id') #>> '{}'), 'reconciliation checks the booking''s payment');
select is(public.service_record_payment_event(jsonb_build_object('eventId', 'evt_b30_capture_1', 'eventType', 'payment.captured',
  'source', 'webhook', 'signatureVerified', true, 'providerOrderId', 'order_B30PAYONE', 'providerPaymentId', 'pay_B30PAYONE',
  'amountPaise', 8200, 'currency', 'INR')) ->> 'result', 'processed', 'the capture is recorded');
select tests.clear_authentication();
select results_eq(
  $$select b.status::text, b.hold_expires_at is null, p.status::text, p.captured_amount_paise
    from public.milk_bookings b join public.payments p on p.milk_booking_id = b.id where b.id = tests.uid('b1id')$$,
  $$values ('confirmed', true, 'captured', 8200::bigint)$$, 'a capture confirms the booking');

-- ----------------------------------------------------- expiry and late capture
select private.wallet_post(tests.uid('cust'), 'milk_day_cancelled', 2000);
select tests.put('b3', tests.book('cust', tests.req('[[5, "1000", 2]]'), 'b30-booking-lapse-01'));
select tests.put('b3id', tests.ctx('b3') #> '{booking,id}');
select is((tests.ctx('b3') #>> '{booking,walletPaise}')::bigint, 2000::bigint, 'a booking paid ₹20 from the wallet');
update public.milk_bookings set hold_expires_at = now() - interval '1 minute' where id = tests.uid('b3id');
select tests.authenticate_as_service_role();
select ok(exists (select 1 from public.service_expired_pending_milk_bookings(100) x where x.booking_id = tests.uid('b3id')),
  'a lapsed hold is listed for expiry');
select is(public.service_expire_milk_booking(tests.uid('b3id')) ->> 'expired', 'true', 'the booking expires');
select tests.clear_authentication();
select results_eq(
  $$select b.status::text, b.cancellation_reason, (select string_agg(d.status::text, ',') from public.milk_booking_days d where d.booking_id = b.id),
           (select p.status::text from public.payments p where p.milk_booking_id = b.id)
    from public.milk_bookings b where b.id = tests.uid('b3id')$$,
  $$values ('cancelled', 'Payment was not completed in time', 'cancelled', 'voided')$$,
  'it is cancelled, its days too, and the payment voided');
select is(tests.booked('1000', 5), 0, 'its bottles go back to the count');
select is(tests.balance('cust'), 2000::bigint, 'the wallet part comes back');
select ok(exists (select 1 from public.wallet_entries e where e.milk_booking_id = tests.uid('b3id') and e.kind = 'payment_returned'
                   and e.amount_paise = 2000), 'as "payment returned"');

select tests.authenticate_as_service_role();
select lives_ok($$select public.service_attach_milk_provider_order(tests.uid('b3id'), 'order_B30LATE01', 10800, 'INR')$$,
  'a provider order of the lapsed booking');
select is(public.service_record_payment_event(jsonb_build_object('eventId', 'evt_b30_late_1', 'eventType', 'payment.captured',
  'source', 'webhook', 'signatureVerified', true, 'providerOrderId', 'order_B30LATE01', 'providerPaymentId', 'pay_B30LATE01',
  'amountPaise', 10800, 'currency', 'INR')) ->> 'result', 'quarantined', 'a capture after the hold lapsed is quarantined');
select tests.clear_authentication();
select tests.put('exc', to_jsonb((select e.id from public.payment_exceptions e
  where e.milk_booking_id = tests.uid('b3id') and e.exception_type = 'capture_after_release' and e.status = 'open')));
select ok(tests.ctx('exc') <> 'null'::jsonb, 'it opens a payment exception on the booking');
select is(tests.state_as('fin', format($$select public.admin_resolve_payment_exception(%L, 're_reserve', 'B30 try again')$$,
  tests.ctx('exc') #>> '{}')), 'PT409', 'a booking is not re-reserved');
select tests.authenticate_as(tests.uid('fin'));
select tests.put('res', public.admin_resolve_payment_exception(tests.uid('exc'), 'refund', 'B30 paid after the hold'));
select tests.clear_authentication();
select results_eq(
  $$select r.milk_booking_id, r.order_id, r.amount_paise, r.source, r.status::text
    from public.refunds r where r.id = (tests.ctx('res') ->> 'refundId')::uuid$$,
  $$values (tests.uid('b3id'), null::uuid, 10800::bigint, 'payment_exception', 'requested')$$,
  'finance refunds the late payment to the card or UPI');

-- A provider order that couldn't be created: the booking is released at once.
select tests.put('b4', tests.book('cust2', tests.req('[[6, "1000", 1]]', true, 'addr2'), 'b30-booking-start-01'));
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_cancel_unpaid_milk_booking(%L, 'Payment could not be started')$$,
  tests.ctx('b4') #>> '{booking,id}'), 'a booking whose payment couldn''t start is released');
select tests.clear_authentication();
select is((select status::text from public.milk_bookings where id = (tests.ctx('b4') #>> '{booking,id}')::uuid), 'cancelled',
  'and cancelled');

-- --------------------------------------------------- deletion and access
select ok(private.deletion_blockers(tests.uid('cust')) ? 'milk_booked', 'milk booked ahead blocks a deletion (decision 82)');
select ok(not (private.deletion_blockers(tests.uid('cust2')) ? 'milk_booked'), 'a cancelled booking does not');
select ok(tests.visible_rows(tests.uid('cust'), 'milk_bookings') >= 3, 'the customer reads their bookings');
select is(tests.visible_rows(tests.uid('cust2'), 'milk_booking_days'), 2::bigint, 'another customer reads only their own');
select ok(tests.visible_rows(tests.uid('fin'), 'milk_bookings') >= 4, 'the order roles read bookings');
select is(tests.visible_rows(tests.uid('viewer'), 'milk_bookings'), 0::bigint, 'the viewer reads none (addresses)');
select is(tests.state_as('cust', $$update public.milk_bookings set status = 'confirmed'$$), '42501', 'clients cannot change bookings');
select is(tests.state_as('cust', $$update public.milk_booking_days set bottles = 9$$), '42501', 'nor days');

-- -------------------------------------------- Payments & refunds (step 6.3 part 2)
select tests.authenticate_as(tests.uid('fin'));
select ok(exists (select 1 from jsonb_array_elements(public.admin_list_payments(null, 1, 100) -> 'items') x
                   where x ->> 'bookingId' = tests.ctx('b1id') #>> '{}'
                     and x ->> 'bookingNumber' = tests.ctx('b1') #>> '{booking,bookingNumber}'
                     and x -> 'orderId' = 'null'::jsonb),
  'the Payments tab lists a booking''s payment with its number');
select ok(exists (select 1 from jsonb_array_elements(public.admin_list_refunds(null, 1, 100) -> 'items') x
                   where x ->> 'bookingId' = tests.ctx('b3id') #>> '{}' and x -> 'orderNumber' = 'null'::jsonb),
  'and the Refunds tab a booking''s refund');
select tests.clear_authentication();
select is(tests.state_as('cust', $$update public.milk_bookings set hold_expires_at = now()$$), '42501',
  'only trusted server code may end a hold early');

select * from finish();
rollback;
