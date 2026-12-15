-- Phase 8 (ADR-0016, decisions 42–49): customer cancellation (instant before
-- picking, request + approval after), the shared cancellation core (stock,
-- slot, rider, refund), support tickets / internal notes / attachments,
-- account deletion (blockers, staff approval, anonymisation), COD
-- reconciliation, role visibility and write denial. DEV synthetic data.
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
grant execute on all functions in schema tests to authenticated, service_role, anon;

insert into actors values
  ('cust',     tests.create_user('p8-cust', '{customer}', false)),
  ('cust2',    tests.create_user('p8-cust2', '{customer}', false)),
  ('ops',      tests.create_user('p8-ops', '{operations_admin}', true)),
  ('support',  tests.create_user('p8-support', '{support_agent}', true)),
  ('finance',  tests.create_user('p8-fin', '{finance_admin}', true)),
  ('dispatch', tests.create_user('p8-disp', '{dispatch_admin}', true)),
  ('viewer',   tests.create_user('p8-viewer', '{viewer}', true)),
  ('rider',    tests.create_user('p8-rider', '{rider}', true));
insert into public.profiles (id, full_name, phone_e164, email) values
  (tests.uid('cust'), 'DEV P8 Customer', '+919999980001', 'p8-cust@test.invalid'),
  (tests.uid('cust2'), 'DEV P8 Second', '+919999980002', null)
on conflict (id) do update set full_name = excluded.full_name, phone_e164 = excluded.phone_e164, email = excluded.email;

insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000008a1', 'P8-ZONE', 'DEV P8 Zone', 'active', true);
insert into public.zone_pin_codes (pin_code, zone_id) values ('999811', '00000000-0000-0000-0000-0000000008a1');
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000008b1', '00000000-0000-0000-0000-0000000008a1', public.current_business_date() + 1,
   '06:00', '08:00', now() + interval '6 hours', 50);
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-0000000008c1', 'p8-cat', 'DEV P8');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-0000000008d1', 'P8-BEAN', '00000000-0000-0000-0000-0000000008c1', 'DEV P8 Beans', 'dev-p8-beans', 'kg', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-0000000008e1', '00000000-0000-0000-0000-0000000008d1', 'P8-BEA-1KG', '1 kg', 1, 'pack', 3000);
insert into public.suppliers (id, supplier_code, name, supplier_type, status)
  values ('00000000-0000-0000-0000-0000000008f1', 'SAM-FRM-970801', 'DEV P8 Farmer', 'farmer', 'active');
insert into public.supply_confirmation_sources (code, label) values ('p8_src', 'DEV P8 source') on conflict do nothing;
insert into public.supply_confirmations
  (supplier_id, product_id, business_date, quantity, unit, confirmation_source, confirmed_by, confirmed_at)
values ('00000000-0000-0000-0000-0000000008f1', '00000000-0000-0000-0000-0000000008d1',
        public.current_business_date() + 1, 30, 'kg', 'p8_src', tests.uid('ops'), now());
insert into public.customer_addresses (id, user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values ('00000000-0000-0000-0000-0000000008a9', tests.uid('cust'), 'home', 'DEV P8 Customer', '+919999980001',
        'DEV House 8', 'DEV Locality', 'DEV City', 'DEV State', '999811', 'serviceable',
        '00000000-0000-0000-0000-0000000008a1', true);

create function tests.atp() returns numeric language sql stable security definer as $$
  select atp from private.product_availability_core(public.current_business_date() + 1, null,
                                                    array['00000000-0000-0000-0000-0000000008d1'::uuid])
$$;
create function tests.place(p_qty integer, p_method text, p_key text) returns uuid language plpgsql as $$
declare
  v_req jsonb := jsonb_build_object('packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000008e1', 'quantity', p_qty)))),
                                    'addressId', '00000000-0000-0000-0000-0000000008a9',
                                    'slotId', '00000000-0000-0000-0000-0000000008b1', 'paymentMethod', p_method);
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
create function tests.status(p_order uuid) returns text language sql stable as $$ select status::text from public.orders where id = p_order $$;
grant execute on all functions in schema tests to authenticated, service_role, anon;
update public.app_settings set value = 'true' where key = 'feature.cod_enabled';

-- ===================================================== settings validation
select ok(not private.valid_checkout_setting('order.cancellation_policy',
  '{"customerCancellableStatuses": ["confirmed", "out_for_delivery"], "approvalRequiredStatuses": [], "staffCancellableStatuses": ["confirmed"]}'),
  'the policy can never allow cancelling an order that has left');
select ok(private.valid_checkout_setting('order.cancellation_policy', private.setting_value('order.cancellation_policy')),
  'the approved prototype policy is valid');

-- ========================================== instant customer cancellation
select tests.put('o1', to_jsonb(tests.place(2, 'online', 'p8-order-key-000001')));
select is(tests.atp(), 28::numeric, '2 kg held by the paid order');
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_get_order_status(tests.oid('o1')) #>> '{cancellationEligibility,allowed}', 'true',
  'a confirmed order can be cancelled by the customer');
select is(public.customer_get_order_status(tests.oid('o1')) #>> '{cancellationEligibility,requiresApproval}', 'false',
  'before picking no approval is needed');
select throws_ok(format($$select public.customer_cancel_order(%L, 'because')$$, tests.oid('o1')), 'PT422', null,
  'an unknown reason is refused');
select throws_ok(format($$select public.customer_cancel_order(%L, 'other', ' ')$$, tests.oid('o1')), 'PT422', null,
  '"Other" needs a written reason');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust2'));
select throws_ok(format($$select public.customer_cancel_order(%L, 'ordered_by_mistake')$$, tests.oid('o1')), 'PT404', null,
  'customers cannot cancel someone else''s order');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select tests.put('c1', public.customer_cancel_order(tests.oid('o1'), 'ordered_by_mistake'));
select tests.clear_authentication();
select is(tests.ctx('c1') ->> 'outcome', 'cancelled', 'before picking the order is cancelled at once');
select is(tests.status(tests.oid('o1')), 'cancelled', 'order status is cancelled');
select is(tests.atp(), 30::numeric, 'the held stock is released');
select is((select booked_count from public.delivery_slots where id = '00000000-0000-0000-0000-0000000008b1'), 0,
  'the slot booking is released');
select is((select amount_paise || '/' || source || '/' || status from public.refunds where id = (tests.ctx('c1') ->> 'refundId')::uuid),
  (select total_paise from public.orders where id = tests.oid('o1')) || '/cancellation/requested',
  'a full refund of the paid amount is requested');
select is((select source from public.order_status_history where order_id = tests.oid('o1') and new_status = 'cancelled'),
  'customer', 'history records the customer as the source');
select is((select cancellation_reason from public.orders where id = tests.oid('o1')), 'Ordered by mistake',
  'the reason label is stored');
select is((select (public.service_refund_submission((tests.ctx('c1') ->> 'refundId')::uuid)) ->> 'providerPaymentId'),
  'pay_p8orderkey000001', 'the service can read the refund for submission');

-- ===================================== request once picking has started
select tests.put('o2', to_jsonb(tests.place(3, 'online', 'p8-order-key-000002')));
-- Goods receipt so the order can be packed (Phase 4 flow).
select tests.authenticate_as(tests.uid('ops'));
select tests.put('po', public.admin_create_po_from_supply('00000000-0000-0000-0000-0000000008f1', public.current_business_date() + 1));
select public.admin_set_purchase_order_status((tests.ctx('po') ->> 'id')::uuid, 1, 'send');
select tests.put('grn', public.admin_create_goods_receipt((tests.ctx('po') ->> 'id')::uuid,
  jsonb_build_array(jsonb_build_object('poLineId', (select id from public.purchase_order_lines where purchase_order_id = (tests.ctx('po') ->> 'id')::uuid),
    'received', '30', 'accepted', '30', 'rejected', '0', 'damaged', '0'))));
select public.admin_post_goods_receipt((tests.ctx('grn') ->> 'id')::uuid, 1);
select public.admin_start_picking(tests.oid('o2'), tests.version(tests.oid('o2')));
select tests.clear_authentication();

select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_get_order_status(tests.oid('o2')) #>> '{cancellationEligibility,requiresApproval}', 'true',
  'during picking a cancellation needs approval');
select tests.put('r2', public.customer_cancel_order(tests.oid('o2'), 'slot_not_suitable'));
select is(tests.ctx('r2') ->> 'outcome', 'requested', 'during picking the customer sends a request');
select is(tests.status(tests.oid('o2')), 'processing', 'the order keeps going until operations decide');
select is(public.customer_get_order_status(tests.oid('o2')) #>> '{cancellationEligibility,reason}', 'request_pending',
  'the order shows the pending request');
select is(public.customer_get_order_status(tests.oid('o2')) #>> '{cancellationRequest,status}', 'requested',
  'the request state is returned to the customer');
select throws_ok(format($$select public.customer_cancel_order(%L, 'change_items')$$, tests.oid('o2')), 'PT409', null,
  'one open request per order');
select tests.clear_authentication();

-- Packed and assigned while the request is open: the rider cannot leave.
select tests.authenticate_as(tests.uid('ops'));
select public.admin_pack_order(tests.oid('o2'),
  jsonb_build_array(jsonb_build_object('orderItemId', (select id from public.order_items where order_id = tests.oid('o2')), 'packedQuantity', 3)),
  tests.version(tests.oid('o2')));
select public.admin_assign_delivery(tests.oid('o2'), tests.uid('rider'));
select tests.clear_authentication();
select is(tests.atp(), 27::numeric, '3 kg left stock at packing');
select tests.authenticate_as(tests.uid('rider'));
select throws_ok(format($$select public.rider_mark_out_for_delivery(%L)$$,
  (select id from public.delivery_assignments where order_id = tests.oid('o2') and status = 'assigned')), 'PT409', null,
  'a rider cannot take out an order the customer asked to cancel');
select tests.clear_authentication();

-- Who may decide.
select tests.authenticate_as(tests.uid('support'));
select throws_ok(format($$select public.admin_decide_cancellation_request(%L, 'approve', null, 1)$$, tests.ctx('r2') ->> 'requestId'),
  'PT403', null, 'support cannot decide cancellation requests');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select throws_ok(format($$select public.admin_decide_cancellation_request(%L, 'approve', null, 1)$$, tests.ctx('r2') ->> 'requestId'),
  'PT403', null, 'customers cannot decide their own request');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select ok(jsonb_array_length(public.admin_list_cancellation_requests('requested')) >= 1, 'operations see open requests');
select throws_ok(format($$select public.admin_decide_cancellation_request(%L, 'approve', null, 99)$$, tests.ctx('r2') ->> 'requestId'),
  'PT409', null, 'stale versions are refused');
select tests.put('d2', public.admin_decide_cancellation_request((tests.ctx('r2') ->> 'requestId')::uuid, 'approve', null, 1));
select tests.clear_authentication();
select is(tests.ctx('d2') ->> 'status', 'approved', 'operations approve the request');
select is(tests.status(tests.oid('o2')), 'cancelled', 'approval cancels the packed order');
select is((select sum(quantity_delta) from public.inventory_movements where reference_id = tests.oid('o2')
           and movement_type = 'return_to_stock'), 3::numeric, 'packed stock goes back to its batch');
select is(tests.atp(), 30::numeric, 'all stock is available again');
select is((select status::text from public.delivery_assignments where order_id = tests.oid('o2') order by assigned_at desc limit 1),
  'cancelled', 'the rider assignment is closed as cancelled');
select is((select count(*)::int from public.refunds where order_id = tests.oid('o2') and source = 'cancellation'), 1,
  'the paid order gets its refund request');

-- Reject with a note (COD order, during picking).
select tests.put('o3', to_jsonb(tests.place(1, 'cod', 'p8-order-key-000003')));
select tests.authenticate_as(tests.uid('ops'));
select public.admin_start_picking(tests.oid('o3'), tests.version(tests.oid('o3')));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select tests.put('r3', public.customer_cancel_order(tests.oid('o3'), 'other', 'DEV changed my mind'));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_decide_cancellation_request(%L, 'reject', '', 1)$$, tests.ctx('r3') ->> 'requestId'),
  'PT422', null, 'a rejection needs a note for the customer');
select lives_ok(format($$select public.admin_decide_cancellation_request(%L, 'reject', 'DEV already packed for you', 1)$$,
  tests.ctx('r3') ->> 'requestId'), 'operations reject with a note');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_get_order_status(tests.oid('o3')) #>> '{cancellationRequest,decisionNote}', 'DEV already packed for you',
  'the customer sees why');
select tests.clear_authentication();
-- Staff cancellation of the COD order voids it (no refund).
select tests.authenticate_as(tests.uid('ops'));
select tests.put('c3', public.admin_cancel_order(tests.oid('o3'), 'DEV staff cancel', tests.version(tests.oid('o3'))));
select tests.clear_authentication();
select is(tests.ctx('c3') ->> 'paymentStatus', 'voided', 'a cancelled COD order is voided');
select ok(tests.ctx('c3') ->> 'refundId' is null, 'and has no refund');

-- Out for delivery: nobody cancels.
select tests.put('o4', to_jsonb(tests.place(1, 'online', 'p8-order-key-000004')));
select tests.authenticate_as(tests.uid('ops'));
select public.admin_pack_order(tests.oid('o4'),
  jsonb_build_array(jsonb_build_object('orderItemId', (select id from public.order_items where order_id = tests.oid('o4')), 'packedQuantity', 1)),
  tests.version(tests.oid('o4')));
select public.admin_assign_delivery(tests.oid('o4'), tests.uid('rider'));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('rider'));
select public.rider_mark_out_for_delivery((select id from public.delivery_assignments where order_id = tests.oid('o4') and status = 'assigned'));
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select is(public.customer_get_order_status(tests.oid('o4')) #>> '{cancellationEligibility,allowed}', 'false',
  'out for delivery cannot be cancelled');
select throws_ok(format($$select public.customer_cancel_order(%L, 'ordered_by_mistake')$$, tests.oid('o4')), 'PT409', null,
  'the customer is refused once the order has left');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_cancel_order(%L, 'DEV too late', %s)$$, tests.oid('o4'), tests.version(tests.oid('o4'))),
  'PT409', null, 'staff are refused too');
select tests.clear_authentication();

-- ========================================================== support tickets
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.customer_create_support_ticket('complaint', null, 'DEV text')$$, 'PT422', null, 'unknown topics are refused');
select throws_ok(format($$select public.customer_create_support_ticket('missing_damaged', %L, '  ')$$, tests.oid('o4')), 'PT422', null,
  'a message is required');
select tests.put('t1', public.customer_create_support_ticket('missing_damaged', tests.oid('o4'), 'DEV one bunch was missing'));
select ok(tests.ctx('t1') ->> 'ticketNumber' ~ '^SAM-TKT-[0-9]{6}$', 'tickets get SAM-TKT- numbers');
select throws_ok($$select public.customer_register_support_upload('application/pdf', 1000)$$, 'PT422', null, 'only photos can be uploaded');
select throws_ok($$select public.customer_register_support_upload('image/jpeg', 6000000)$$, 'PT422', null, 'photos are at most 5 MB');
select tests.put('u1', public.customer_register_support_upload('image/jpeg', 120000));
select ok(tests.ctx('u1') ->> 'path' = tests.uid('cust')::text || '/' || (tests.ctx('u1') ->> 'attachmentId'),
  'uploads go to the customer''s own folder');
select throws_ok(format($$select public.customer_add_support_message(%L, 'DEV photo', array[%L]::uuid[])$$,
  tests.ctx('t1') ->> 'ticketId', tests.ctx('u1') ->> 'attachmentId'), 'PT422', null, 'unverified uploads cannot be attached');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust2'));
select throws_ok(format($$select public.customer_create_support_ticket('other', %L, 'DEV not mine')$$, tests.oid('o4')), 'PT404', null,
  'a ticket can only link the customer''s own order');
select throws_ok(format($$select public.customer_add_support_message(%L, 'DEV hi')$$, tests.ctx('t1') ->> 'ticketId'), 'PT404', null,
  'customers cannot write to someone else''s ticket');
select is((select count(*)::int from public.support_tickets where id = (tests.ctx('t1') ->> 'ticketId')::uuid), 0,
  'and cannot read it');
select tests.clear_authentication();
select tests.authenticate_as_service_role();
select lives_ok(format($$select public.service_verify_support_attachment(%L, 118000, 'image/jpeg')$$, tests.ctx('u1') ->> 'attachmentId'),
  'the server marks the checked upload as verified');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select lives_ok(format($$select public.customer_add_support_message(%L, 'DEV photo attached', array[%L]::uuid[])$$,
  tests.ctx('t1') ->> 'ticketId', tests.ctx('u1') ->> 'attachmentId'), 'a verified photo is attached');
select throws_ok(format($$select public.customer_add_support_message(%L, 'DEV again', array[%L]::uuid[])$$,
  tests.ctx('t1') ->> 'ticketId', tests.ctx('u1') ->> 'attachmentId'), 'PT422', null, 'a photo is attached only once');
select throws_ok(format($$select public.customer_add_support_message(%L, 'DEV many', array[%L, %L, %L, %L]::uuid[])$$,
  tests.ctx('t1') ->> 'ticketId', gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), gen_random_uuid()), 'PT422', null,
  'at most 3 photos per message');
select tests.clear_authentication();

-- Staff: reply, internal note, assign, status.
select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_reply_support_ticket(%L, 'DEV hello')$$, tests.ctx('t1') ->> 'ticketId'), 'PT403', null,
  'operations cannot answer tickets');
select is((select count(*)::int from public.support_tickets), 0, 'operations do not read the support inbox');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select is((select count(*)::int from public.support_messages), 0, 'viewers do not read support messages');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('support'));
select lives_ok(format($$select public.admin_reply_support_ticket(%L, 'DEV packing log shows 1 bunch', true)$$, tests.ctx('t1') ->> 'ticketId'),
  'support adds an internal note');
select lives_ok(format($$select public.admin_reply_support_ticket(%L, 'DEV sorry, checking now', false)$$, tests.ctx('t1') ->> 'ticketId'),
  'support replies to the customer');
select is(jsonb_array_length(public.admin_get_support_ticket((tests.ctx('t1') ->> 'ticketId')::uuid) -> 'messages'), 4,
  'staff see every message including internal notes');
select is((select sum(jsonb_array_length(m -> 'attachments'))::int
           from jsonb_array_elements(public.admin_get_support_ticket((tests.ctx('t1') ->> 'ticketId')::uuid) -> 'messages') m), 1,
  'and the attachment');
select throws_ok(format($$select public.admin_update_support_ticket(%L, %s, null, %L)$$, tests.ctx('t1') ->> 'ticketId',
  (select version from public.support_tickets where id = (tests.ctx('t1') ->> 'ticketId')::uuid), tests.uid('ops')), 'PT422', null,
  'tickets are assigned to support staff only');
select lives_ok(format($$select public.admin_update_support_ticket(%L, %s, 'resolved', %L)$$, tests.ctx('t1') ->> 'ticketId',
  (select version from public.support_tickets where id = (tests.ctx('t1') ->> 'ticketId')::uuid), tests.uid('support')),
  'support assigns and resolves');
select throws_ok(format($$select public.admin_update_support_ticket(%L, 1, 'open')$$, tests.ctx('t1') ->> 'ticketId'), 'PT409', null,
  'stale ticket versions are refused');
select ok((public.admin_list_support_tickets('all', 'me') ->> 'total')::int >= 1, 'the inbox filters by assignee');
select tests.clear_authentication();

select tests.authenticate_as(tests.uid('cust'));
select is((select count(*)::int from public.support_messages where ticket_id = (tests.ctx('t1') ->> 'ticketId')::uuid), 3,
  'customers never see internal notes');
select is((select count(*)::int from public.support_attachments), 1, 'customers see their attached photo');
select is((public.customer_add_support_message((tests.ctx('t1') ->> 'ticketId')::uuid, 'DEV still missing')) ->> 'status', 'open',
  'a customer reply reopens a resolved ticket');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('support'));
select public.admin_update_support_ticket((tests.ctx('t1') ->> 'ticketId')::uuid,
  (select version from public.support_tickets where id = (tests.ctx('t1') ->> 'ticketId')::uuid), 'closed');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select throws_ok(format($$select public.customer_add_support_message(%L, 'DEV after close')$$, tests.ctx('t1') ->> 'ticketId'),
  'PT409', null, 'closed tickets take no replies');
select throws_ok($$insert into public.support_tickets (ticket_number, user_id, topic) values ('SAM-TKT-999999', auth.uid(), 'other')$$,
  '42501', null, 'customers cannot write tickets directly');
select throws_ok($$update public.support_messages set body = 'x'$$, '42501', null, 'or edit messages');
select tests.clear_authentication();

-- ========================================================== account deletion
create function tests.authenticate_with_otp(p_user_id uuid, p_age interval) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_user_id, 'role', 'authenticated',
    'amr', json_build_array(json_build_object('method', 'otp', 'timestamp', extract(epoch from now() - p_age)::bigint)))::text, true);
  execute 'set local role authenticated';
end;
$$;
grant execute on function tests.authenticate_with_otp(uuid, interval) to authenticated, service_role;

select tests.authenticate_as(tests.uid('cust2'));
select is(public.customer_account_deletion_status() -> 'blockers', '[]'::jsonb, 'a customer without orders has no blockers');
select throws_ok($$select public.customer_request_account_deletion()$$, 'PT409', null,
  'deletion needs a fresh phone verification');
select tests.clear_authentication();
select tests.authenticate_with_otp(tests.uid('cust2'), interval '20 minutes');
select throws_ok($$select public.customer_request_account_deletion()$$, 'PT409', null,
  'an OTP older than 10 minutes is not enough');
select tests.clear_authentication();
select tests.authenticate_with_otp(tests.uid('cust2'), interval '1 minute');
select tests.put('del', public.customer_request_account_deletion('DEV no longer needed'));
select is(tests.ctx('del') ->> 'outcome', 'requested', 'the request is recorded');
select is(public.customer_request_account_deletion() ->> 'outcome', 'existing', 'a second request returns the open one');
select lives_ok($$select public.customer_withdraw_account_deletion()$$, 'the customer can withdraw while it waits');
select tests.put('del', public.customer_request_account_deletion());
select tests.clear_authentication();

-- Blocked while an order is active (cust has o4 out for delivery and pending refunds).
select tests.authenticate_with_otp(tests.uid('cust'), interval '1 minute');
select is(public.customer_request_account_deletion() ->> 'outcome', 'blocked', 'an active order blocks deletion');
select ok(public.customer_account_deletion_status() -> 'blockers' ? 'active_order', 'the blocker is named');
select tests.clear_authentication();

-- cust2: a ticket and an address to anonymise.
select tests.authenticate_as(tests.uid('cust2'));
select tests.put('t2', public.customer_create_support_ticket('account_addresses', null, 'DEV my number is +919999980002'));
select tests.clear_authentication();
insert into public.customer_addresses (user_id, label, recipient_name, contact_phone, line1, locality, city, state,
                                       pin_code, serviceability, zone_id, is_default)
values (tests.uid('cust2'), 'home', 'DEV P8 Second', '+919999980002', 'DEV Flat 2', 'DEV Locality', 'DEV City', 'DEV State',
        '999811', 'serviceable', '00000000-0000-0000-0000-0000000008a1', true);

select tests.authenticate_as(tests.uid('ops'));
select throws_ok(format($$select public.admin_decide_deletion_request(%L, 'approve', null, 1)$$, tests.ctx('del') ->> 'requestId'),
  'PT403', null, 'operations cannot approve deletions');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('support'));
select throws_ok(format($$select public.admin_decide_deletion_request(%L, 'reject', null, 1)$$, tests.ctx('del') ->> 'requestId'),
  'PT422', null, 'a rejection needs a note');
select tests.put('dd', public.admin_decide_deletion_request((tests.ctx('del') ->> 'requestId')::uuid, 'approve', null, 1));
select is(tests.ctx('dd') ->> 'status', 'processing', 'approval anonymises and waits for the Auth step');
select throws_ok(format($$select public.admin_decide_deletion_request(%L, 'approve', null, 2)$$, tests.ctx('del') ->> 'requestId'),
  'PT409', null, 'a decided request cannot be decided again');
select is(public.admin_complete_deletion_request((tests.ctx('del') ->> 'requestId')::uuid) ->> 'status', 'completed',
  'completed after the Auth identity is removed');
select tests.clear_authentication();
select is((select coalesce(full_name, '') || coalesce(phone_e164, '') || coalesce(email, '') from public.profiles where id = tests.uid('cust2')),
  '', 'name, phone and email are removed');
select ok((select anonymised_at is not null from public.profiles where id = tests.uid('cust2')), 'the profile is marked anonymised');
select is((select count(*)::int from public.customer_addresses where user_id = tests.uid('cust2')
           and (recipient_name <> 'Removed' or line1 <> 'Removed' or archived_at is null)), 0, 'addresses are scrubbed and archived');
select is((select body from public.support_messages where ticket_id = (tests.ctx('t2') ->> 'ticketId')::uuid),
  'Removed at the customer''s request.', 'the customer''s message text is removed');
select is((select status::text from public.support_tickets where id = (tests.ctx('t2') ->> 'ticketId')::uuid), 'closed',
  'their tickets are closed');

-- Order snapshots of an anonymised customer keep PIN and city only.
select tests.authenticate_as(tests.uid('cust'));
select tests.put('o5', to_jsonb((public.customer_create_order(
  jsonb_build_object('packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000008e1', 'quantity', 1)))),
                     'addressId', '00000000-0000-0000-0000-0000000008a9', 'slotId', '00000000-0000-0000-0000-0000000008b1', 'paymentMethod', 'cod'),
  (public.customer_get_checkout_quote(jsonb_build_object('packs', jsonb_build_array(jsonb_build_object('packType', 'three_day', 'lines', jsonb_build_array(jsonb_build_object('skuId', '00000000-0000-0000-0000-0000000008e1', 'quantity', 1)))),
                     'addressId', '00000000-0000-0000-0000-0000000008a9', 'slotId', '00000000-0000-0000-0000-0000000008b1', 'paymentMethod', 'cod')) ->> 'quoteId')::uuid,
  'p8-order-key-000005')) #>> '{order,id}'));
select tests.clear_authentication();
select private.anonymise_customer(tests.uid('cust'));
select is((select (shipping_address_snapshot ? 'recipientName') or (shipping_address_snapshot ? 'line1') from public.orders where id = tests.oid('o5')),
  false, 'anonymisation removes the name and street from order snapshots');
select is((select shipping_address_snapshot ->> 'pinCode' from public.orders where id = tests.oid('o5')), '999811', 'the PIN stays for reporting');
select throws_ok(format($$update public.orders set shipping_address_snapshot = '{}' where id = %L$$, tests.oid('o5')), '23514', null,
  'outside anonymisation the snapshot stays immutable');

-- ============================================================ COD reconciliation
insert into public.delivery_assignments (order_id, rider_user_id, status, cod_due_paise, cod_collected_paise, delivered_at, proof_type, closed_at)
values (tests.oid('o5'), tests.uid('rider'), 'delivered', 5000, 5000, now(), 'otp', now());
select tests.authenticate_as(tests.uid('dispatch'));
select is((select (r ->> 'collectedPaise')::bigint from jsonb_array_elements(public.admin_cod_reconciliation(public.current_business_date()) -> 'riders') r
           where r ->> 'riderUserId' = tests.uid('rider')::text), 5000::bigint, 'dispatch sees cash collected per rider');
select throws_ok(format($$select public.admin_record_cod_deposit(%L, %L, 3000)$$, tests.uid('rider'), public.current_business_date()),
  'PT403', null, 'dispatch cannot record deposits');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok(format($$select public.admin_cod_reconciliation(%L)$$, public.current_business_date()), 'PT403', null,
  'viewers do not see COD cash');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select throws_ok(format($$select public.admin_record_cod_deposit(%L, %L, 3000)$$, tests.uid('ops'), public.current_business_date()),
  'PT422', null, 'deposits are recorded for riders only');
select throws_ok(format($$select public.admin_record_cod_deposit(%L, %L, -100)$$, tests.uid('rider'), public.current_business_date()),
  'PT422', null, 'a correction needs a note');
select lives_ok(format($$select public.admin_record_cod_deposit(%L, %L, 3000)$$, tests.uid('rider'), public.current_business_date()),
  'finance records a deposit');
select is((select (r ->> 'variancePaise')::bigint from jsonb_array_elements(public.admin_cod_reconciliation(public.current_business_date()) -> 'riders') r
           where r ->> 'riderUserId' = tests.uid('rider')::text), -2000::bigint, 'the variance is deposited minus collected');
select throws_ok(format($$select public.admin_close_cod_day(%L, %L)$$, tests.uid('rider'), public.current_business_date()),
  'PT422', null, 'a day with a variance needs a reason to close');
select lives_ok(format($$select public.admin_close_cod_day(%L, %L, 'DEV rider pays tomorrow')$$, tests.uid('rider'), public.current_business_date()),
  'finance closes the day with a reason');
select throws_ok(format($$select public.admin_record_cod_deposit(%L, %L, 2000)$$, tests.uid('rider'), public.current_business_date()),
  'PT409', null, 'a closed day takes no deposits');
select is((select variance_paise from public.cod_day_closures where rider_user_id = tests.uid('rider')), -2000::bigint,
  'the closure keeps the variance');
select throws_ok($$delete from public.cod_deposits$$, '42501', null, 'deposits cannot be deleted by clients');
select tests.clear_authentication();
select throws_ok($$update public.cod_deposits set amount_paise = 1$$, null, null, 'deposits are append-only');

-- ======================================================== read visibility
select tests.authenticate_as(tests.uid('cust'));
select is((select count(*)::int from public.cod_deposits), 0, 'customers do not see COD deposits');
select is((select count(*)::int from public.order_cancellation_requests where user_id <> auth.uid()), 0,
  'customers see only their own cancellation requests');
select ok((select count(*)::int from public.order_cancellation_requests) >= 2, 'and do see their own');
select is((select count(*)::int from public.account_deletion_requests where user_id <> auth.uid()), 0,
  'customers see only their own deletion requests');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('finance'));
select ok((select count(*)::int from public.order_cancellation_requests) >= 2, 'finance reads cancellation requests (order readers)');
select is((select count(*)::int from public.account_deletion_requests), 0, 'finance does not read deletion requests');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('support'));
select ok((select count(*)::int from public.account_deletion_requests) >= 1, 'support reads deletion requests');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('rider'));
select is((select count(*)::int from public.cod_day_closures), 0, 'riders do not read COD closures');
select tests.clear_authentication();

select * from finish();
rollback;
