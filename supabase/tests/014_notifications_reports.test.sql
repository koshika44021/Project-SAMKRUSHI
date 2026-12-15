-- Phase 9 (ADR-0017, decisions 50–58): notification outbox (enqueue triggers,
-- dedupe, broken settings never block business changes), push tokens,
-- dispatcher claim/finish/backoff, anonymisation, reports (definitions on an
-- isolated past date), expenses, policy publishing, settings validation,
-- rate-limit rows, System health, role visibility. DEV synthetic data.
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
create function tests.oid(p_key text) returns uuid language sql stable as $$ select (val #>> '{}')::uuid from ctx where key = p_key $$;
-- Reports run on an isolated past IST date, so leftover local data never interferes.
create function tests.d() returns date language sql stable as $$ select public.current_business_date() - 200 $$;
create function tests.at_noon() returns timestamptz language sql stable as
  $$ select (tests.d()::timestamp + interval '12 hours') at time zone 'Asia/Kolkata' $$;
create function tests.outbox(p_order uuid) returns text language sql stable security definer as $$
  select coalesce(string_agg(event_type || '/' || channel, ',' order by event_type::text, channel::text), '')
    from public.notification_outbox where order_id = p_order
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('cust',    tests.create_user('p9-cust', '{customer}', false)),
  ('cust2',   tests.create_user('p9-cust2', '{customer}', false)),
  ('super',   tests.create_user('p9-super', '{super_admin}', true)),
  ('ops',     tests.create_user('p9-ops', '{operations_admin}', true)),
  ('finance', tests.create_user('p9-fin', '{finance_admin}', true)),
  ('viewer',  tests.create_user('p9-viewer', '{viewer}', true));
insert into public.profiles (id, full_name, phone_e164) values
  (tests.uid('cust'), 'DEV P9 Customer', '+919999990901'),
  (tests.uid('cust2'), 'DEV P9 Second', '+919999990902')
on conflict (id) do update set full_name = excluded.full_name, phone_e164 = excluded.phone_e164;

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000009a1', 'P9-ZONE', 'DEV P9 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999911', '00000000-0000-0000-0000-0000000009a1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000009b1', '00000000-0000-0000-0000-0000000009a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 50);
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000009c1', 'p9-cat', 'DEV P9');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000009d1', 'P9-BEAN', '00000000-0000-0000-0000-0000000009c1', 'DEV P9 Beans', 'dev-p9-beans', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000009e1', '00000000-0000-0000-0000-0000000009d1', 'P9-BEA-1KG', '1 kg', 1, 'pack', 3000);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000009f1', 'SAM-FRM-990901', 'DEV P9 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('p9_src', 'DEV P9 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000009f1', '00000000-0000-0000-0000-0000000009d1',
        public.current_business_date() + 1, 30, 'kg', 'p9_src', tests.uid('ops'), now());
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000009a9', tests.uid('cust'), 'home', 'DEV P9 Customer', '+919999990901',
        'DEV House 9', 'DEV Locality', 'DEV City', 'DEV State', '999911', 'serviceable',
        '00000000-0000-0000-0000-0000000009a1', true);

-- Places an online order; p_pay captures it through the verified-event path.
create function tests.place(p_qty integer, p_key text, p_pay boolean) returns uuid language plpgsql as $$
declare
  v_req jsonb := jsonb_build_object('packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000009e1', 'quantity', p_qty)))),
                                    'addressId', '00000000-0000-0000-0000-0000000009a9',
                                    'slotId', '00000000-0000-0000-0000-0000000009b1', 'paymentMethod', 'online');
  v_quote jsonb;
  v_order jsonb;
  v_id uuid;
  v_ref text := replace(p_key, '-', '');
begin
  perform tests.authenticate_as(tests.uid('cust'));
  v_quote := public.customer_get_checkout_quote(v_req);
  v_order := public.customer_create_order(v_req, (v_quote ->> 'quoteId')::uuid, p_key);
  perform tests.clear_authentication();
  v_id := (v_order #>> '{order,id}')::uuid;
  perform public.service_attach_provider_order(v_id, 'order_' || v_ref, (v_order #>> '{order,totalPaise}')::bigint, 'INR');
  if p_pay then
    perform public.service_record_payment_event(jsonb_build_object(
      'eventId', 'evt_' || v_ref, 'eventType', 'payment.captured', 'source', 'webhook', 'signatureVerified', true,
      'providerOrderId', 'order_' || v_ref, 'providerPaymentId', 'pay_' || v_ref,
      'amountPaise', (v_order #>> '{order,totalPaise}')::bigint, 'currency', 'INR', 'payload', '{}'::jsonb));
  end if;
  return v_id;
end;
$$;
grant execute on all functions in schema tests to authenticated, service_role, anon;

-- ============================================================ settings
select is((select count(*)::int from public.app_settings
            where key in ('rate_limit.staff_login', 'rate_limit.checkout', 'rate_limit.delivery',
                          'rate_limit.support', 'rate_limit.push')), 5,
  'every rate-limit setting exists (decision 58)');
select ok(private.valid_checkout_setting('notification.policy',
  (select value from public.app_settings where key = 'notification.policy')), 'the prototype channel policy is valid');
select ok(not private.valid_checkout_setting('notification.policy', '{"order_confirmed": {"push": true, "sms": true}}'),
  'a channel policy must cover every event');
select ok(private.valid_checkout_setting('rate_limit.push',
  '{"register": {"limit": 10, "windowSeconds": 300}, "revoke": {"limit": 10, "windowSeconds": 300}}'),
  'push rate limits are editable');
select ok(private.valid_checkout_setting('notification.sms_templates',
  (select value from public.app_settings where key = 'notification.sms_templates')), 'the DEV SMS templates are valid');
select ok(not private.valid_checkout_setting('notification.sms_templates',
  '{"marketing_offer": {"templateId": "X", "text": "Buy now"}}'), 'templates exist only for known events');
select is((select count(*)::int from cron.job where jobname = 'samkrushi-dispatch-outbox'), 1,
  'the dispatcher runs every minute through pg_cron');

-- ===================================================== enqueue triggers
select tests.put('o1', to_jsonb(tests.place(2, 'p9-order-key-000001', true)));
select is(tests.outbox(tests.oid('o1')), 'order_confirmed/push,order_confirmed/sms',
  'a confirmed order queues a push and an SMS (decision 50)');
select is((select payload from public.notification_outbox where order_id = tests.oid('o1') and channel = 'push'),
  jsonb_build_object('orderId', tests.oid('o1'), 'orderNumber', (select order_number from public.orders where id = tests.oid('o1'))),
  'the payload carries the order id and number only');
select is((select count(*)::int from public.notification_outbox where order_id = tests.oid('o1') and status = 'pending'), 2,
  'queued rows are pending');

select private.enqueue_notification('order_confirmed', tests.uid('cust'), tests.oid('o1'),
  (select id::text from public.order_status_history where order_id = tests.oid('o1') and new_status = 'confirmed'));
select is((select count(*)::int from public.notification_outbox where order_id = tests.oid('o1')), 2,
  'enqueueing the same change again adds nothing (dedupe key)');

select tests.put('o2', to_jsonb(tests.place(1, 'p9-order-key-000002', false)));
select is(tests.outbox(tests.oid('o2')), '', 'an order awaiting payment queues nothing');
select is(public.service_record_payment_event(jsonb_build_object(
  'eventId', 'evt_p9fail', 'eventType', 'payment.failed', 'source', 'webhook', 'signatureVerified', true,
  'providerOrderId', 'order_p9orderkey000002', 'providerPaymentId', 'pay_p9fail0002',
  'amountPaise', (select total_paise from public.orders where id = tests.oid('o2')), 'currency', 'INR', 'payload', '{}'::jsonb)) ->> 'result',
  'processed', 'a failed attempt is recorded');
select is(tests.outbox(tests.oid('o2')), 'payment_failed/push', 'a failed payment queues a push only');

select tests.authenticate_as(tests.uid('cust'));
select public.customer_cancel_order(tests.oid('o2'), 'ordered_by_mistake');
select public.customer_cancel_order(tests.oid('o1'), 'slot_not_suitable');
select tests.clear_authentication();
select is(tests.outbox(tests.oid('o2')), 'order_cancelled/push,payment_failed/push', 'a cancellation queues a push');
update public.refunds set status = 'processed', processed_at = now(), provider_refund_id = 'rfnd_P9TEST0001'
 where order_id = tests.oid('o1');
select is(tests.outbox(tests.oid('o1')),
  'order_cancelled/push,order_confirmed/push,order_confirmed/sms,refund_processed/push,refund_processed/sms',
  'a processed refund queues a push and an SMS');

-- A broken setting never blocks an order.
update public.app_settings set value = '"broken"' where key = 'notification.policy';
select tests.put('o3', to_jsonb(tests.place(1, 'p9-order-key-000003', true)));
select is((select status::text from public.orders where id = tests.oid('o3')), 'confirmed',
  'the order is confirmed even when the notification setting is broken');
select is(tests.outbox(tests.oid('o3')), '', 'and nothing is queued');
update public.app_settings set value = '{"order_confirmed": {"push": true, "sms": false}, "out_for_delivery": {"push": true, "sms": true}, "delivered": {"push": true, "sms": true}, "delivery_failed": {"push": true, "sms": false}, "order_cancelled": {"push": true, "sms": false}, "refund_processed": {"push": true, "sms": true}, "payment_failed": {"push": true, "sms": false}}'
 where key = 'notification.policy';

-- ================================================================ tokens
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_register_push_token('ExponentPushToken[p9-device-0001]', 'android') ->> 'registered', 'true',
  'a customer registers a push token');
select throws_ok($$select public.customer_register_push_token('not-a-token', 'android')$$, 'PT422', null,
  'a malformed token is refused');
select throws_ok($$select public.customer_register_push_token('ExponentPushToken[p9-device-0001]', 'web')$$, 'PT422', null,
  'an unknown platform is refused');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select public.customer_register_push_token('ExponentPushToken[p9-device-0002]', 'android')$$, 'PT403', null,
  'staff cannot register customer push tokens');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust2'));
select public.customer_register_push_token('ExponentPushToken[p9-device-0001]', 'android');
select tests.clear_authentication();
select is((select user_id from public.notification_tokens where token = 'ExponentPushToken[p9-device-0001]'), tests.uid('cust2'),
  'a token moves to the account that registered it last');
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_revoke_push_token('ExponentPushToken[p9-device-0001]') ->> 'revoked', 'false',
  'a customer cannot revoke someone else''s token');
select public.customer_register_push_token('ExponentPushToken[p9-device-0003]', 'android');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust2'));
select is(public.customer_revoke_push_token('ExponentPushToken[p9-device-0001]') ->> 'revoked', 'true', 'the owner revokes it');
select tests.clear_authentication();
select is((select is_active::text || '/' || deactivation_reason from public.notification_tokens
            where token = 'ExponentPushToken[p9-device-0001]'), 'false/logout', 'a revoked token is inactive');

-- ======================================================= role visibility
select ok(tests.visible_rows(tests.uid('super'), 'notification_outbox') > 0, 'super_admin reads the outbox');
select is(tests.visible_rows(tests.uid('ops'), 'notification_outbox'), 0::bigint, 'operations cannot read the outbox');
select is(tests.visible_rows(tests.uid('cust'), 'notification_outbox'), 0::bigint, 'customers cannot read the outbox');
select ok(tests.visible_rows(tests.uid('cust'), 'notification_tokens') <= 0, 'customers cannot read tokens');
select ok(tests.visible_rows(tests.uid('super'), 'notification_tokens') <= 0, 'nobody reads tokens from a client');
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$select public.service_claim_notifications(10)$$, '42501', null, 'staff cannot run the dispatcher');
select throws_ok($$update public.notification_outbox set status = 'sent'$$, '42501', null, 'clients cannot write the outbox');
select tests.clear_authentication();

-- ============================================================ dispatcher
select tests.authenticate_as_service_role();
select tests.put('claimed', (select coalesce(jsonb_agg(c.id), '[]') from public.service_claim_notifications(200) c
                              where c.order_id in (tests.oid('o1'), tests.oid('o2'))));
select is(jsonb_array_length(tests.ctx('claimed')), 7, 'the dispatcher claims every due row');
select is((select count(*)::int from public.notification_outbox
            where order_id in (tests.oid('o1'), tests.oid('o2')) and status = 'processing' and attempt_count = 1), 7,
  'claimed rows are processing, first attempt');
select tests.put('push1', to_jsonb((select id from public.notification_outbox where order_id = tests.oid('o1')
                                     and event_type = 'order_confirmed' and channel = 'push')));
select tests.put('sms1', to_jsonb((select id from public.notification_outbox where order_id = tests.oid('o1')
                                    and event_type = 'order_confirmed' and channel = 'sms')));
select is(public.service_finish_notification(tests.oid('push1'), 'retry', 'expo unreachable'), 'pending', 'a retry goes back to pending');
select ok((select next_attempt_at > now() from public.notification_outbox where id = tests.oid('push1')), 'with a backoff');
select is((select count(*)::int from public.service_claim_notifications(200) c where c.id = tests.oid('push1')), 0,
  'a backed-off row is not claimed early');
select is(public.service_finish_notification(tests.oid('sms1'), 'sent', null, 'sms-ref-1'), 'sent', 'a sent row is final');
select is(public.service_finish_notification(tests.oid('sms1'), 'failed', 'late'), 'sent', 'finishing it again changes nothing');
select is((select sent_at is not null and provider_reference = 'sms-ref-1' from public.notification_outbox where id = tests.oid('sms1')),
  true, 'the provider reference is kept');
select tests.clear_authentication();
update public.notification_outbox set status = 'processing', attempt_count = 5, claimed_at = now(), next_attempt_at = now()
 where id = tests.oid('push1');
select tests.authenticate_as_service_role();
select is(public.service_finish_notification(tests.oid('push1'), 'retry', 'expo unreachable'), 'failed',
  'the fifth failed attempt is final');
select throws_ok(format($$select public.service_finish_notification(%L, 'maybe')$$, tests.oid('push1')), 'PT422', null,
  'unknown outcomes are refused');
select is(public.service_notification_recipient(tests.uid('cust')),
  '{"phone": "+919999990901", "tokens": ["ExponentPushToken[p9-device-0003]"]}'::jsonb,
  'the dispatcher reads active tokens and the phone at send time');
select public.service_deactivate_push_token('ExponentPushToken[p9-device-0003]');
select is(public.service_notification_recipient(tests.uid('cust')) -> 'tokens', '[]'::jsonb,
  'a token Expo reports as not registered is deactivated');
select tests.clear_authentication();

-- ======================================================== System health
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.admin_system_health()$$, 'PT403', null, 'customers cannot read System health');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok($$select public.admin_system_health()$$, 'PT403', null, 'viewers cannot read System health');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select tests.put('health', public.admin_system_health());
select tests.clear_authentication();
select is(jsonb_array_length(tests.ctx('health') -> 'checks'), 12, 'System health reports twelve checks');
select is((select c ->> 'severity' from jsonb_array_elements(tests.ctx('health') -> 'checks') c
            where c ->> 'key' = 'notifications_failed'), 'warning', 'a failed notification raises a warning');
select ok((select (c ->> 'count')::int >= 1 from jsonb_array_elements(tests.ctx('health') -> 'checks') c
            where c ->> 'key' = 'notifications_failed'), 'and is counted');
select ok(jsonb_array_length(tests.ctx('health') -> 'recentNotificationFailures') >= 1, 'recent failures are listed');
select ok(not (tests.ctx('health')::text ~ '\+9199999909'), 'System health contains no phone numbers');

-- ===================================================== report fixtures
-- Stock received with a known cost (₹15/kg), one batch without a cost, a
-- delivered order on the isolated date, its sale movements and packing.
insert into public.purchase_orders (id, po_number, supplier_id, status, expected_date)
values ('00000000-0000-0000-0000-000000000901', 'P9-PO-0001', '00000000-0000-0000-0000-0000000009f1', 'draft', tests.d());
insert into public.purchase_order_lines (id, purchase_order_id, line_number, product_id, ordered_quantity, unit, agreed_unit_cost_paise) values
  ('00000000-0000-0000-0000-000000000911', '00000000-0000-0000-0000-000000000901', 1, '00000000-0000-0000-0000-0000000009d1', 10, 'kg', 1500),
  ('00000000-0000-0000-0000-000000000912', '00000000-0000-0000-0000-000000000901', 2, '00000000-0000-0000-0000-0000000009d1', 4, 'kg', null);
update public.purchase_orders set status = 'received', sent_at = tests.at_noon() where id = '00000000-0000-0000-0000-000000000901';
insert into public.goods_receipts (id, receipt_number, purchase_order_id, supplier_id, status, received_at, received_by)
values ('00000000-0000-0000-0000-000000000921', 'P9-GRN-0001', '00000000-0000-0000-0000-000000000901',
        '00000000-0000-0000-0000-0000000009f1', 'draft', tests.at_noon(), tests.uid('ops'));
insert into public.goods_receipt_lines (id, goods_receipt_id, purchase_order_line_id, product_id, received_quantity, accepted_quantity, rejected_quantity) values
  ('00000000-0000-0000-0000-000000000931', '00000000-0000-0000-0000-000000000921', '00000000-0000-0000-0000-000000000911',
   '00000000-0000-0000-0000-0000000009d1', 10, 10, 0),
  ('00000000-0000-0000-0000-000000000932', '00000000-0000-0000-0000-000000000921', '00000000-0000-0000-0000-000000000912',
   '00000000-0000-0000-0000-0000000009d1', 4, 3, 1);
update public.goods_receipts set status = 'posted', posted_at = tests.at_noon(), posted_by = tests.uid('ops')
 where id = '00000000-0000-0000-0000-000000000921';
insert into public.product_batches (id, batch_code, product_id, supplier_id, goods_receipt_line_id, received_at, initial_quantity, unit_cost_paise) values
  ('00000000-0000-0000-0000-000000000941', 'P9-BATCH-COST', '00000000-0000-0000-0000-0000000009d1', '00000000-0000-0000-0000-0000000009f1',
   '00000000-0000-0000-0000-000000000931', tests.at_noon(), 10, 1500),
  ('00000000-0000-0000-0000-000000000942', 'P9-BATCH-NOCOST', '00000000-0000-0000-0000-0000000009d1', '00000000-0000-0000-0000-0000000009f1',
   '00000000-0000-0000-0000-000000000932', tests.at_noon(), 3, null);
insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta, reference_type, created_at) values
  ('00000000-0000-0000-0000-000000000941', '00000000-0000-0000-0000-0000000009d1', 'receipt', 10, 'goods_receipt', tests.at_noon()),
  ('00000000-0000-0000-0000-000000000942', '00000000-0000-0000-0000-0000000009d1', 'receipt', 3, 'goods_receipt', tests.at_noon());

select tests.put('o4', to_jsonb(tests.place(2, 'p9-order-key-000004', true)));
insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta, reason, reference_type, reference_id, created_at)
values ('00000000-0000-0000-0000-000000000941', '00000000-0000-0000-0000-0000000009d1', 'sale', -2, 'packed for order', 'order',
        tests.oid('o4'), tests.at_noon());
insert into public.order_packing_lines (order_item_id, order_id, packed_quantity, shortfall_paise)
select id, order_id, quantity, 0 from public.order_items where order_id = tests.oid('o4');
update public.orders set status = 'out_for_delivery' where id = tests.oid('o4');
insert into public.order_status_history (order_id, old_status, new_status, old_payment_status, new_payment_status, source)
values (tests.oid('o4'), 'confirmed', 'out_for_delivery', 'captured', 'captured', 'rider');
update public.orders set status = 'delivered', delivered_at = tests.at_noon() where id = tests.oid('o4');
insert into public.order_status_history (order_id, old_status, new_status, old_payment_status, new_payment_status, source)
values (tests.oid('o4'), 'out_for_delivery', 'delivered', 'captured', 'captured', 'rider');
update public.payments set captured_at = tests.at_noon() where order_id = tests.oid('o4');
select is(tests.outbox(tests.oid('o4')),
  'delivered/push,delivered/sms,order_confirmed/push,out_for_delivery/push,out_for_delivery/sms',
  'out for delivery and delivered queue a push and an SMS');
-- Write-offs: 1 kg costed (₹15) and 1 kg without a cost.
insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta, reason, created_at) values
  ('00000000-0000-0000-0000-000000000941', '00000000-0000-0000-0000-0000000009d1', 'wastage', -1, 'DEV spoiled', tests.at_noon()),
  ('00000000-0000-0000-0000-000000000942', '00000000-0000-0000-0000-0000000009d1', 'damage', -1, 'DEV crushed', tests.at_noon());

-- ===================================================== expenses (decision 54)
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_record_expense(%L, 'packaging', 500)$$, tests.d()), 'PT403', null,
  'operations cannot record expenses');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select ok(public.admin_record_expense(tests.d(), 'packaging', 500, 'DEV boxes') ? 'id', 'finance records an expense');
select throws_ok(format($$select public.admin_record_expense(%L, 'packaging', -100)$$, tests.d()), 'PT422', null,
  'a correction needs a note');
select ok(public.admin_record_expense(tests.d(), 'packaging', -100, 'DEV duplicate entry') ? 'id', 'a correction with a note is recorded');
select throws_ok(format($$select public.admin_record_expense(%L, 'packaging', 100)$$, public.current_business_date() + 1), 'PT422', null,
  'future dates are refused');
select throws_ok(format($$select public.admin_record_expense(%L, 'rent', 100)$$, tests.d()), 'PT422', null,
  'unknown categories are refused');
select tests.clear_authentication();
select throws_ok($$update public.operating_expenses set amount_paise = 1$$, '42501', null, 'expenses are append-only');
select ok(tests.visible_rows(tests.uid('finance'), 'operating_expenses') > 0, 'finance reads expenses');
select is(tests.visible_rows(tests.uid('ops'), 'operating_expenses'), 0::bigint, 'operations cannot read expenses');

-- ============================================================== reports
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_report_daily_sales(%L, %L)$$, tests.d(), tests.d()), 'PT403', null,
  'operations cannot read finance reports');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok(format($$select public.admin_report_product_sales(%L, %L)$$, tests.d(), tests.d()), 'PT403', null,
  'viewers cannot read finance reports');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select throws_ok(format($$select public.admin_report_daily_sales(%L, %L)$$, tests.d(), tests.d() - 1), 'PT422', null,
  'an inverted range is refused');
select throws_ok(format($$select public.admin_report_daily_sales(%L, %L)$$, tests.d() - 400, tests.d()), 'PT422', null,
  'ranges longer than a year are refused');

select tests.put('sales', public.admin_report_daily_sales(tests.d(), tests.d()));
select is(tests.ctx('sales') -> 'rows' -> 0 ->> 'date', tests.d()::text, 'a sale counts on its IST delivery date');
select is(tests.ctx('sales') -> 'totals',
  '{"deliveredOrders": 1, "itemsPaise": 6000, "discountsPaise": 0, "deliveryFeesPaise": 5000, "taxPaise": 0, "refundsPaise": 0, "netSalesPaise": 11000, "productCostPaise": 3000, "costMissingLines": 0, "expensesPaise": 400, "contributionPaise": 7600, "averageOrderPaise": 11000}'::jsonb,
  'daily sales: items, fees, net, FIFO batch cost, expenses and estimated contribution');
select is((public.admin_report_daily_sales(tests.d() - 1, tests.d() - 1) -> 'totals' ->> 'deliveredOrders')::int, 0,
  'the day before has no sales');

select tests.put('products', public.admin_report_product_sales(tests.d(), tests.d()));
select is(tests.ctx('products') -> 'rows',
  jsonb_build_array(jsonb_build_object('productId', '00000000-0000-0000-0000-0000000009d1', 'productName', 'DEV P9 Beans',
    'baseUnit', 'kg', 'quantity', '2', 'salesPaise', 6000, 'productCostPaise', 3000, 'costMissingLines', 0,
    'grossMarginPaise', 3000, 'grossMarginPercent', 50.0,
    'skus', jsonb_build_array(jsonb_build_object('skuCode', 'P9-BEA-1KG', 'label', '1 kg', 'packs', 2, 'salesPaise', 6000)))),
  'product sales with cost and gross margin, SKU detail');

select is(public.admin_report_wastage(tests.d(), tests.d()) -> 'totals', '{"costPaise": 1500, "costMissingLines": 1}'::jsonb,
  'write-offs are costed from the batch; a batch without cost is flagged, never guessed');

select is(public.admin_report_supplier_purchases(tests.d(), tests.d()) -> 'rows' -> 0,
  '{"supplierId": "00000000-0000-0000-0000-0000000009f1", "supplierCode": "SAM-FRM-990901", "supplierName": "DEV P9 Farmer", "purchaseOrders": 1, "orderedValuePaise": 15000, "receipts": 1, "acceptedValuePaise": 15000, "linesWithRejects": 1, "costMissingLines": 2}'::jsonb,
  'supplier purchases: ordered and accepted value, rejects, lines without a cost');

select is((public.admin_report_payments(tests.d(), tests.d()) -> 'rows' -> 0) - 'date',
  '{"capturedPayments": 1, "capturedPaise": 11000, "refundedPaise": 0, "netOnlinePaise": 11000, "codCollectedPaise": 0, "gatewayFeesPaise": 0}'::jsonb,
  'online payments captured on the date');

select is(public.admin_report_repeat_customers(tests.d(), tests.d()),
  '{"customers": 1, "repeatCustomers": 0, "repeatRatePercent": 0.0, "newCustomers": 1, "returningCustomers": 0, "distribution": {"oneOrder": 1, "twoOrders": 0, "threePlusOrders": 0}}'::jsonb,
  'repeat customers: counts only');

select tests.put('refunds', public.admin_report_refunds_cancellations(public.current_business_date(), public.current_business_date()));
select ok((tests.ctx('refunds') -> 'rows' -> 0 ->> 'cancelledByCustomer')::int >= 2, 'today''s customer cancellations are counted');
select ok((tests.ctx('refunds') -> 'rows' -> 0 ->> 'refundsProcessed')::int >= 1, 'today''s processed refunds are counted');
select ok(tests.ctx('refunds') -> 'bySource' ? 'cancellation', 'refunds are grouped by source');
select tests.clear_authentication();

-- ===================================================== policies (decision 55)
select tests.authenticate_as(tests.uid('ops'));
select throws_ok($$select public.admin_publish_policy('privacy', 'DEV Privacy', 'DEV approved privacy text for tests.', 'DEV test')$$,
  'PT403', null, 'only super_admin publishes policies');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$select public.admin_publish_policy('privacy', 'DEV Privacy', 'too short', 'DEV test')$$, 'PT422', null,
  'the policy text cannot be a stub');
select throws_ok($$select public.admin_publish_policy('cookies', 'DEV Cookies', 'DEV approved cookie text for tests.', 'DEV test')$$,
  'PT422', null, 'unknown policy types are refused');
select tests.put('p1', public.admin_publish_policy('privacy', 'DEV Privacy v1', 'DEV approved privacy text, first version.', 'DEV test'));
select tests.put('p2', public.admin_publish_policy('privacy', 'DEV Privacy v2', 'DEV approved privacy text, second version.', 'DEV test'));
select is((tests.ctx('p2') ->> 'version')::int, (tests.ctx('p1') ->> 'version')::int + 1, 'a new version is numbered next');
select is((select status::text from public.policy_versions where id = (tests.ctx('p1') ->> 'id')::uuid), 'retired',
  'the previous version is retired');
select throws_ok($$select public.service_published_policies()$$, '42501', null, 'staff cannot call the public-page read');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select is((select p ->> 'title' from jsonb_array_elements(public.service_published_policies()) p where p ->> 'type' = 'privacy'),
  'DEV Privacy v2', 'the public pages read the published version');
select tests.clear_authentication();

-- ====================================================== account deletion
update public.profiles set anonymised_at = now(), phone_e164 = null, full_name = null where id = tests.uid('cust');
select is((select count(*)::int from public.notification_tokens where user_id = tests.uid('cust') and is_active), 0,
  'deleting an account ends its push tokens');
select is((select count(*)::int from public.notification_outbox where user_id = tests.uid('cust') and status = 'pending'), 0,
  'and nothing more is sent to it');
select tests.authenticate_as_service_role();
select is(public.service_notification_recipient(tests.uid('cust')) ->> 'phone', null, 'no phone is read for a deleted account');
select tests.clear_authentication();

select * from finish();
rollback;
