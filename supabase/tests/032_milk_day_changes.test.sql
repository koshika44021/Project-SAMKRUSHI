-- M2-6 step 6.4 (ADR-0022 §5, §10; decisions 74, 75, 107, 108, 109): cancelling and changing
-- paid milk days, the change booking that pays for more milk and its summary, the milk
-- notifications and the midnight list. DEV synthetic data.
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
create function tests.size(p text) returns uuid language sql immutable as $$
  select case p when '500' then '00000000-0000-0000-0000-0000000032b1'::uuid
                when '1000' then '00000000-0000-0000-0000-0000000032b2'::uuid
                else '00000000-0000-0000-0000-0000000032b3'::uuid end
$$;
create function tests.day(p_offset int) returns date language sql stable as
  $$ select public.current_business_date() + p_offset $$;
-- A booking request: days as [date offset, size, bottles].
create function tests.req(p_days jsonb, p_wallet boolean default true) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'productId', '00000000-0000-0000-0000-0000000032a1', 'addressId', '00000000-0000-0000-0000-0000000032e1',
    'useWallet', p_wallet,
    'days', (select jsonb_agg(jsonb_build_object('date', tests.day((d ->> 0)::int)::text, 'skuId', tests.size(d ->> 1),
                                                 'bottles', (d ->> 2)::int))
             from jsonb_array_elements(p_days) d))
$$;
-- A change request: the line (date offset and size) to a size and bottles.
create function tests.chg(p_offset int, p_from text, p_to text, p_bottles int, p_wallet boolean default true)
returns jsonb language sql stable as $$
  select jsonb_build_object('productId', '00000000-0000-0000-0000-0000000032a1', 'date', tests.day(p_offset)::text,
                            'skuId', tests.size(p_from), 'newSkuId', tests.size(p_to), 'bottles', p_bottles,
                            'useWallet', p_wallet)
$$;
create function tests.book(p_request jsonb, p_idem text) returns jsonb language plpgsql as $$
declare v_quote jsonb; v jsonb;
begin
  perform tests.authenticate_as(tests.uid('cust'));
  v_quote := public.customer_milk_quote(p_request);
  v := public.customer_create_milk_booking(p_request, (v_quote ->> 'quoteId')::uuid, p_idem);
  perform tests.clear_authentication();
  return v;
end;
$$;
create function tests.cquote(p_request jsonb) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform tests.authenticate_as(tests.uid('cust'));
  v := public.customer_milk_change_quote(p_request);
  perform tests.clear_authentication();
  return v;
end;
$$;
-- Quote, then change with what the quote showed.
create function tests.change(p_request jsonb, p_idem text, p_expected bigint default null) returns jsonb language plpgsql as $$
declare v_quote jsonb; v jsonb;
begin
  perform tests.authenticate_as(tests.uid('cust'));
  v_quote := public.customer_milk_change_quote(p_request);
  v := public.customer_change_milk_day(p_request || jsonb_build_object('expectedDifferencePaise',
         coalesce(p_expected, (v_quote ->> 'differencePaise')::bigint)), p_idem);
  perform tests.clear_authentication();
  return v;
end;
$$;
create function tests.cancel(p_offset int, p_size text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform tests.authenticate_as(tests.uid('cust'));
  v := public.customer_cancel_milk_day('00000000-0000-0000-0000-0000000032a1', tests.day(p_offset), tests.size(p_size));
  perform tests.clear_authentication();
  return v;
end;
$$;
create function tests.balance() returns bigint language sql stable security definer set search_path = '' as
  $$ select coalesce((select balance_paise from public.wallets where user_id = tests.uid('cust')), 0) $$;
create function tests.booked(p_size text, p_offset int) returns integer language sql stable security definer set search_path = '' as
  $$ select coalesce((select c.booked_bottles from public.milk_daily_counts c
                      where c.sku_id = tests.size(p_size) and c.delivery_date = tests.day(p_offset)), 0) $$;
-- The customer's active milk of a date and size: bottles and amount.
create function tests.line(p_offset int, p_size text) returns text language sql stable security definer set search_path = '' as $$
  select coalesce(sum(d.bottles), 0) || ' / ' || coalesce(sum(d.amount_paise), 0)
    from public.milk_booking_days d join public.milk_bookings b on b.id = d.booking_id
   where d.user_id = tests.uid('cust') and d.delivery_date = tests.day(p_offset) and d.sku_id = tests.size(p_size)
     and d.status = 'booked' and b.status = 'confirmed'
$$;
-- The server side of a paid hosted checkout for a change booking.
create function tests.pay(p_booking uuid, p_tag text) returns jsonb language plpgsql as $$
declare v_amount bigint := (select amount_paise from public.payments where milk_booking_id = p_booking); v jsonb;
begin
  perform tests.authenticate_as_service_role();
  perform public.service_attach_milk_provider_order(p_booking, 'order_C32' || p_tag, v_amount, 'INR');
  v := public.service_record_payment_event(jsonb_build_object('eventId', 'evt_c32_' || p_tag, 'eventType', 'payment.captured',
         'source', 'webhook', 'signatureVerified', true, 'providerOrderId', 'order_C32' || p_tag,
         'providerPaymentId', 'pay_C32' || p_tag, 'amountPaise', v_amount, 'currency', 'INR', 'payload', '{}'::jsonb));
  perform tests.clear_authentication();
  return v;
end;
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

select tests.put('cust', to_jsonb(tests.create_user('c32-cust', '{customer}', false)));
select tests.put('cust2', to_jsonb(tests.create_user('c32-cust2', '{customer}', false)));
select tests.put('fin', to_jsonb(tests.create_user('c32-fin', '{finance_admin}', true)));
select tests.put('ops', to_jsonb(tests.create_user('c32-ops', '{operations_admin}', true)));
select tests.put('viewer', to_jsonb(tests.create_user('c32-viewer', '{viewer}', true)));

-- Milk: 500 ml at ₹34 (at most 4 a customer a day), 1 L at ₹64, a hidden 2 L; limits of 10.
insert into public.products (id, product_code, category_id, name, slug, base_unit, quantity_precision, kind, is_listable)
select '00000000-0000-0000-0000-0000000032a1', 'C32-MILK', c.id, 'C32 Milk (DEV)', 'c32-milk', 'ml', 0, 'milk', true
from public.categories c where c.code = 'milk';
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise,
                                 min_order_packs, max_order_packs, order_step_packs, is_active) values
  ('00000000-0000-0000-0000-0000000032b1', '00000000-0000-0000-0000-0000000032a1', 'C32-MILK-500', '500 ml', 500, 'bottle', 3400, 1, 4, 1, true),
  ('00000000-0000-0000-0000-0000000032b2', '00000000-0000-0000-0000-0000000032a1', 'C32-MILK-1000', '1 L', 1000, 'bottle', 6400, 1, null, 1, true),
  ('00000000-0000-0000-0000-0000000032b3', '00000000-0000-0000-0000-0000000032a1', 'C32-MILK-2000', '2 L', 2000, 'bottle', 12400, 1, null, 1, false);
insert into public.milk_size_limits (sku_id, daily_limit) values
  ('00000000-0000-0000-0000-0000000032b1', 10), ('00000000-0000-0000-0000-0000000032b2', 10),
  ('00000000-0000-0000-0000-0000000032b3', 10);
insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000032d1', 'C32-ZONE', 'DEV C32 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999321', '00000000-0000-0000-0000-0000000032d1');
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default) values
  ('00000000-0000-0000-0000-0000000032e1', tests.uid('cust'), 'home', 'DEV C32 Customer', '+919999932001',
   'DEV House 32', 'DEV Locality', 'DEV City', 'DEV State', '999321', 'serviceable', '00000000-0000-0000-0000-0000000032d1', true);
-- Enough in the wallet for bookings it pays in full; the tests read the balance before each step.
select private.wallet_post(tests.uid('cust'), 'staff_credit', 100000, 'DEV wallet for the C32 bookings');
select is((select count(*)::int from public.notification_outbox where user_id = tests.uid('cust') and event_type = 'wallet_credited'),
  1, 'a staff credit tells the customer about the money in the wallet (decision 108)');

-- Paid from the wallet: day 1 2 × 1 L, day 3 3 × 500 ml, day 4 1 × 1 L, day 5 1 × 500 ml,
-- day 6 1 × 1 L, day 7 1 × 500 ml.
select tests.put('b1', tests.book(tests.req('[[1, "1000", 2], [3, "500", 3], [4, "1000", 1], [5, "500", 1], [6, "1000", 1], [7, "500", 1]]'),
  'c32-booking-one-0001'));
select is(tests.ctx('b1') #>> '{booking,status}', 'confirmed', 'the wallet pays for the booking');
select results_eq(
  $$select event_type::text, channel::text, payload ->> 'bookingNumber' from public.notification_outbox
     where user_id = tests.uid('cust') and event_type = 'milk_booking_confirmed'$$,
  $$values ('milk_booking_confirmed', 'push', tests.ctx('b1') #>> '{booking,bookingNumber}')$$,
  'a confirmed booking sends one push (decision 108)');

-- --------------------------------------------------------------- cancel a day
select tests.put('bal', to_jsonb(tests.balance()));
select tests.put('c1', tests.cancel(1, '1000'));
select results_eq(
  $$select tests.ctx('c1') ->> 'outcome', (tests.ctx('c1') ->> 'creditedPaise')::bigint, (tests.ctx('c1') ->> 'bottles')::int$$,
  $$values ('cancelled', 12800::bigint, 2)$$,
  'cancelling a paid day credits its amount (decision 75)');
select is(tests.balance(), (tests.ctx('bal') #>> '{}')::bigint + 12800, 'at once, to the wallet');
select is(tests.booked('1000', 1), 0, 'and its bottles go back');
select results_eq(
  $$select e.kind::text, d.delivery_date, d.status::text from public.wallet_entries e
      join public.milk_booking_days d on d.id = e.milk_booking_day_id
     where e.user_id = tests.uid('cust') and e.kind = 'milk_day_cancelled'$$,
  $$values ('milk_day_cancelled', tests.day(1), 'cancelled')$$,
  'the wallet entry names the cancelled day');
select is((select payload ->> 'date' from public.notification_outbox
           where user_id = tests.uid('cust') and event_type = 'wallet_credited' and payload ->> 'kind' = 'milk_day_cancelled'),
  tests.day(1)::text, 'the push names the day, not the amount');
select is(tests.cancel(1, '1000') ->> 'outcome', 'already_cancelled', 'cancelling it again changes nothing');
select is(tests.state_as('cust', format($$select public.customer_cancel_milk_day('00000000-0000-0000-0000-0000000032a1', %L,
  '00000000-0000-0000-0000-0000000032b2')$$, tests.day(0))), 'PT409', 'a day past its cutoff can''t be cancelled (decision 74)');
select is(tests.state_as('cust', format($$select public.customer_cancel_milk_day('00000000-0000-0000-0000-0000000032a1', %L,
  '00000000-0000-0000-0000-0000000032b1')$$, tests.day(2))), 'PT404', 'a day without milk is not found');
select is(tests.state_as('ops', format($$select public.customer_cancel_milk_day('00000000-0000-0000-0000-0000000032a1', %L,
  '00000000-0000-0000-0000-0000000032b1')$$, tests.day(3))), 'PT403', 'only the customer cancels');

-- --------------------------------------------------- fewer bottles, same size
select tests.put('q3', tests.cquote(tests.chg(3, '500', '500', 1)));
select results_eq(
  $$select (tests.ctx('q3') ->> 'creditPaise')::bigint, (tests.ctx('q3') ->> 'payablePaise')::bigint,
           (tests.ctx('q3') ->> 'differencePaise')::bigint, tests.ctx('q3') ->> 'canChange'$$,
  $$values (6800::bigint, 0::bigint, -6800::bigint, 'true')$$,
  'two bottles fewer are credited at the price paid (decision 109)');
select tests.put('bal', to_jsonb(tests.balance()));
select is(tests.change(tests.chg(3, '500', '500', 1), 'c32-change-three-01', 0) ->> 'reason', 'changed',
  'a result other than the one shown answers quote_changed');
select tests.put('ch3', tests.change(tests.chg(3, '500', '500', 1), 'c32-change-three-02'));
select is(tests.ctx('ch3') ->> 'outcome', 'applied', 'less milk is applied at once');
select is(tests.line(3, '500'), '1 / 3400', 'the day keeps one bottle');
select is(tests.booked('500', 3), 1, 'two bottles go back to the count');
select is(tests.balance(), (tests.ctx('bal') #>> '{}')::bigint + 6800, 'and their price to the wallet');
select is(tests.change(tests.chg(3, '500', '500', 1), 'c32-change-three-02') ->> 'outcome', 'existing',
  'the same key returns the same change');
select is(tests.balance(), (tests.ctx('bal') #>> '{}')::bigint + 6800, 'and credits once');

-- ---------------------------------- more bottles after a price rise, paid online
update public.product_skus set price_paise = 7000 where id = '00000000-0000-0000-0000-0000000032b2';
select tests.put('q4', tests.cquote(tests.chg(4, '1000', '1000', 2, false)));
select results_eq(
  $$select (tests.ctx('q4') ->> 'payablePaise')::bigint, (tests.ctx('q4') ->> 'onlinePaise')::bigint,
           (tests.ctx('q4') #>> '{to,amountPaise}')::bigint$$,
  $$values (7000::bigint, 7000::bigint, 13400::bigint)$$,
  'the added bottle costs today''s ₹70; the booked one keeps ₹64 (decision 109)');
select tests.put('ch4', tests.change(tests.chg(4, '1000', '1000', 2, false), 'c32-change-four-001'));
select is(tests.ctx('ch4') ->> 'outcome', 'pending_payment', 'more milk waits for its payment');
select tests.put('cb4', tests.ctx('ch4') #> '{change,bookingId}');
select results_eq(
  $$select kind, status::text, subtotal_paise, online_paise, credit_paise, hold_expires_at <= private.milk_cutoff_at(tests.day(4))
      from public.milk_bookings where id = tests.uid('cb4')$$,
  $$values ('change', 'pending_payment', 7000::bigint, 7000::bigint, 0::bigint, true)$$,
  'a change booking of its own pays for it, held until the day''s cutoff at the latest');
select is(tests.line(4, '1000'), '1 / 6400', 'until then the day keeps its old milk (decision 107)');
select is(tests.booked('1000', 4), 2, 'the added bottle is taken from the daily limit');
select is(tests.state_as('cust', format($$select public.customer_cancel_milk_day('00000000-0000-0000-0000-0000000032a1', %L,
  '00000000-0000-0000-0000-0000000032b2')$$, tests.day(4))), 'PT409', 'a day with a change waiting for payment can''t be cancelled');
select is(tests.cquote(tests.chg(4, '1000', '1000', 3)) #>> '{issues,0,type}', 'change_pending', 'or changed again');
select is(tests.pay(tests.uid('cb4'), 'A0001') ->> 'result', 'processed', 'the change booking''s payment is captured');
select is((select status from public.milk_day_changes where change_booking_id = tests.uid('cb4')), 'applied',
  'the capture applies the change');
select is(tests.line(4, '1000'), '2 / 13400', 'the day has 2 × 1 L, each at the price paid for it');
select is((select payload ->> 'change' from public.notification_outbox
           where event_type = 'milk_booking_confirmed' and payload ->> 'bookingId' = tests.uid('cb4')::text), 'true',
  'the push says the change is confirmed');
select tests.put('bal', to_jsonb(tests.balance()));
select is(tests.change(tests.chg(4, '1000', '1000', 1), 'c32-change-four-002') ->> 'outcome', 'applied',
  'back to one bottle');
select is(tests.balance(), (tests.ctx('bal') #>> '{}')::bigint + 7000, 'the bottle added last goes back at ₹70, the price paid');
select is(tests.line(4, '1000'), '1 / 6400', 'the bottle booked first stays at ₹64');
update public.product_skus set price_paise = 6400 where id = '00000000-0000-0000-0000-0000000032b2';

-- ------------------------------------------- more bottles the wallet pays for
select tests.put('bal', to_jsonb(tests.balance()));
select tests.put('ch5', tests.change(tests.chg(5, '500', '500', 2), 'c32-change-five-001'));
select is(tests.ctx('ch5') ->> 'outcome', 'applied', 'more milk the wallet covers is applied at once');
select results_eq(
  $$select (tests.ctx('ch5') #>> '{change,walletPaise}')::bigint, (tests.ctx('ch5') #>> '{change,onlinePaise}')::bigint$$,
  $$values (3400::bigint, 0::bigint)$$, 'paid from the wallet first (decision 106)');
select is(tests.balance(), (tests.ctx('bal') #>> '{}')::bigint - 3400, 'the wallet pays for the added bottle');
select is(tests.line(5, '500'), '2 / 6800', 'the day has two bottles');

-- --------------------------------------------------- another size, cheaper
select tests.put('bal', to_jsonb(tests.balance()));
select tests.put('ch6', tests.change(tests.chg(6, '1000', '500', 1), 'c32-change-six-0001'));
select results_eq(
  $$select tests.ctx('ch6') ->> 'outcome', (tests.ctx('ch6') #>> '{change,creditPaise}')::bigint$$,
  $$values ('applied', 3000::bigint)$$,
  '1 L to 500 ml is applied at once and the ₹30 difference credited');
select results_eq(
  $$select tests.line(6, '1000'), tests.line(6, '500'), tests.booked('1000', 6), tests.booked('500', 6)$$,
  $$values ('0 / 0', '1 / 3400', 0, 1)$$,
  'the old size goes back and the new one is taken');
select is(tests.balance(), (tests.ctx('bal') #>> '{}')::bigint + 3000, 'the difference reaches the wallet');

-- ---------------------------------- another size, dearer: lapses, then is paid
select tests.put('ch7', tests.change(tests.chg(7, '500', '1000', 1, false), 'c32-change-seven-01'));
select tests.put('cb7', tests.ctx('ch7') #> '{change,bookingId}');
select results_eq(
  $$select status::text, subtotal_paise, credit_paise, online_paise from public.milk_bookings where id = tests.uid('cb7')$$,
  $$values ('pending_payment', 6400::bigint, 3400::bigint, 3000::bigint)$$,
  'the old milk pays ₹34 of the new; ₹30 is paid online');
-- Part 2 (20261221170000): the summary the API and the hosted page read names the kind and the credit.
select results_eq(
  $$select s ->> 'kind', (s ->> 'creditPaise')::bigint,
           (s ->> 'walletPaise')::bigint + (s ->> 'onlinePaise')::bigint + (s ->> 'creditPaise')::bigint
             = (s ->> 'totalPaise')::bigint
      from (values (1, private.milk_booking_summary(tests.uid('cb7'))),
                   (2, private.milk_booking_summary((tests.ctx('b1') #>> '{booking,id}')::uuid))) x (n, s)
     order by n$$,
  $$values ('change', 3400::bigint, true), ('booking', 0::bigint, true)$$,
  'a booking''s summary names a change booking and the part its old milk pays');
select results_eq($$select tests.booked('500', 7), tests.booked('1000', 7)$$, $$values (1, 1)$$,
  'both sizes are held until the payment');
update public.milk_bookings set hold_expires_at = now() - interval '1 second' where id = tests.uid('cb7');
select tests.authenticate_as_service_role();
select is(public.service_expire_milk_booking(tests.uid('cb7')) ->> 'expired', 'true', 'the unpaid change lapses');
select tests.clear_authentication();
select results_eq(
  $$select (select status from public.milk_day_changes where change_booking_id = tests.uid('cb7')), tests.line(7, '500'),
           tests.booked('500', 7), tests.booked('1000', 7)$$,
  $$values ('cancelled', '1 / 3400', 1, 0)$$,
  'the day keeps its 500 ml and the 1 L goes back');
select tests.put('ch7b', tests.change(tests.chg(7, '500', '1000', 1, false), 'c32-change-seven-02'));
select is(tests.pay((tests.ctx('ch7b') #>> '{change,bookingId}')::uuid, 'B0001') ->> 'result', 'processed',
  'a second try is paid');
select results_eq($$select tests.line(7, '500'), tests.line(7, '1000'), tests.booked('500', 7), tests.booked('1000', 7)$$,
  $$values ('0 / 0', '1 / 6400', 0, 1)$$,
  'the capture replaces the 500 ml with the 1 L');

-- ---------------------------------------------------------------- the issues
select is(tests.cquote(tests.chg(2, '500', '500', 1)) #>> '{issues,0,type}', 'day_not_found', 'a day without milk');
select is(tests.cquote(tests.chg(5, '500', '500', 2)) #>> '{issues,0,type}', 'unchanged', 'the same milk is no change');
select is(tests.cquote(tests.chg(5, '500', '2000', 1)) #>> '{issues,0,type}', 'size_unavailable', 'a hidden size');
select is(tests.cquote(tests.chg(5, '500', '500', 5)) #> '{issues,0}', '{"type": "quantity_above_max", "maxBottles": 4}'::jsonb,
  'the size''s maximum a day applies');
update public.milk_size_limits set daily_limit = 1 where sku_id = '00000000-0000-0000-0000-0000000032b2';
select is(tests.cquote(tests.chg(5, '500', '1000', 2)) #> '{issues,0}', '{"type": "sold_out", "bottlesLeft": 1}'::jsonb,
  'the daily limit applies to the new milk');
update public.milk_size_limits set daily_limit = 10 where sku_id = '00000000-0000-0000-0000-0000000032b2';
select is(tests.cquote(tests.chg(0, '1000', '1000', 2)) #>> '{issues,0,type}', 'date_closed', 'today is past its cutoff');
select is(tests.state_as('cust', $$select public.customer_change_milk_day(tests.chg(5, '500', '500', 3), 'c32-change-no-expected')$$),
  'PT422', 'a change says what it expects to pay or get back');
-- A booking that waits for its payment has no paid days to change.
select tests.put('b8', tests.book(tests.req('[[8, "500", 1]]', false), 'c32-booking-eight-01'));
select is(tests.cquote(tests.chg(8, '500', '500', 2)) #>> '{issues,0,type}', 'day_not_found',
  'the days of a booking waiting for payment can''t change');

-- ------------------------------------------------ notifications and the policy
select ok(not private.valid_checkout_setting('notification.policy',
  (select value || '{"wallet_credited": {"push": true, "sms": true}}'::jsonb from public.app_settings where key = 'notification.policy')),
  'the milk events can''t send an SMS (decision 108)');
select ok(private.valid_checkout_setting('notification.policy',
  (select value from public.app_settings where key = 'notification.policy')), 'the policy names every event');
update public.app_settings set value = value || '{"wallet_credited": {"push": true, "sms": true}}'::jsonb
 where key = 'notification.policy';
select private.wallet_post(tests.uid('cust'), 'staff_credit', 100, 'DEV credit with an SMS switch');
select is((select count(*)::int from public.notification_outbox where user_id = tests.uid('cust') and channel = 'sms'), 0,
  'and even a switched-on SMS sends none');
select is((select count(*)::int from public.notification_outbox
           where user_id = tests.uid('cust') and event_type = 'wallet_credited' and payload ? 'amountPaise'), 0,
  'no push carries an amount');

-- ------------------------------------------------------- the midnight list
select tests.put('close', private.close_milk_bookings(tests.day(3)));
select results_eq(
  $$select bottles, days from public.milk_day_totals where delivery_date = tests.day(3) and sku_id = tests.size('500')$$,
  $$values (1, 1)$$, 'the job records the date''s bottles per size and zone');
select tests.cancel(3, '500');
select tests.put('close', private.close_milk_bookings(tests.day(3)));
select results_eq(
  $$select bottles, days from public.milk_day_totals where delivery_date = tests.day(3) and sku_id = tests.size('500')$$,
  $$values (0, 0)$$, 'a run again shows the milk cancelled since');

-- -------------------------------------------------------------------- RLS
select tests.authenticate_as(tests.uid('cust'));
select ok((select count(*) from public.milk_day_changes) >= 6, 'the customer reads their changes');
select is((select count(*)::int from public.milk_day_totals), 0, 'but not the dairy list');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust2'));
select is((select count(*)::int from public.milk_day_changes), 0, 'another customer reads none of them');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select ok((select count(*) from public.milk_day_totals) > 0, 'the viewer reads the dairy list (counts only)');
select is((select count(*)::int from public.milk_day_changes), 0, 'but no customer''s changes');
select tests.clear_authentication();
select is(tests.state_as('cust', $$update public.milk_day_changes set status = 'cancelled'$$), '42501',
  'changes change only through the functions');

select * from finish();
rollback;
