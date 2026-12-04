-- =============================================================================
-- Phase 8 write and read paths (ADR-0016): one cancellation core for staff,
-- customers and approvals; customer cancellation (instant or request);
-- support tickets, messages, attachments; account deletion (staff-approved
-- anonymisation); COD deposits and day closures; order status additions.
-- =============================================================================

-- Settings editor knows the support rate limits and attachment policy too.
create or replace function private.valid_checkout_setting(p_key text, p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_key
    when 'checkout.delivery_fee' then
      jsonb_typeof(p_value) = 'object' and p_value ->> 'mode' = 'flat'
      and private.is_int_between(p_value -> 'amountPaise', 0, 10000000)
      and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'checkout.minimum_order_paise' then private.is_int_between(p_value, 0, 100000000)
    when 'tax.configuration' then
      jsonb_typeof(p_value) = 'object' and jsonb_typeof(p_value -> 'pricesIncludeTax') = 'boolean'
      and p_value -> 'taxConfigured' = 'false'::jsonb
      and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'checkout.reservation_hold_seconds' then private.is_int_between(p_value, 60, 86400)
    when 'checkout.quote_ttl_seconds' then private.is_int_between(p_value, 30, 3600)
    when 'payment.status_check_min_interval_seconds' then private.is_int_between(p_value, 5, 3600)
    when 'feature.cod_enabled' then jsonb_typeof(p_value) = 'boolean'
    when 'cod.policy' then
      jsonb_typeof(p_value) = 'object'
      and (p_value -> 'maxOrderPaise' = 'null'::jsonb or private.is_int_between(p_value -> 'maxOrderPaise', 1, 100000000))
      and (select count(*) from jsonb_object_keys(p_value)) = 1
    when 'order.cancellation_policy' then
      jsonb_typeof(p_value) = 'object'
      and private.valid_status_list(p_value -> 'customerCancellableStatuses')
      and private.valid_status_list(p_value -> 'approvalRequiredStatuses')
      and private.valid_status_list(p_value -> 'staffCancellableStatuses')
      and (select count(*) from jsonb_object_keys(p_value)) = 3
      -- Never once the order has left (decision 42).
      and not exists (select 1 from jsonb_array_elements_text(p_value -> 'customerCancellableStatuses') s
                      where s in ('out_for_delivery', 'delivered', 'delivery_failed', 'returned', 'cancelled'))
      and not exists (select 1 from jsonb_array_elements_text(p_value -> 'staffCancellableStatuses') s
                      where s in ('out_for_delivery', 'delivered', 'delivery_failed', 'returned', 'cancelled'))
    when 'refund.policy' then
      jsonb_typeof(p_value) = 'object' and jsonb_typeof(p_value -> 'autoRefundOnCancellation') = 'boolean'
      and p_value ->> 'amount' = 'full' and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'payment.checkout_mode' then p_value = '"hosted"'::jsonb
    when 'rate_limit.checkout' then
      jsonb_typeof(p_value) = 'object'
      and (select count(*) from jsonb_object_keys(p_value)) = 4
      and not exists (
        select 1 from unnest(array['quote', 'createOrder', 'resumePayment', 'orderStatus']) k
        where not (private.is_int_between(p_value -> k -> 'limit', 1, 10000)
                   and private.is_int_between(p_value -> k -> 'windowSeconds', 1, 86400)))
    when 'delivery.otp_policy' then
      jsonb_typeof(p_value) = 'object'
      and p_value -> 'length' in ('4'::jsonb, '6'::jsonb)
      and private.is_int_between(p_value -> 'maxAttempts', 1, 10)
      and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'rate_limit.delivery' then
      jsonb_typeof(p_value) = 'object'
      and (select count(*) from jsonb_object_keys(p_value)) = 2
      and not exists (
        select 1 from unnest(array['otpView', 'otpConfirm']) k
        where not (private.is_int_between(p_value -> k -> 'limit', 1, 10000)
                   and private.is_int_between(p_value -> k -> 'windowSeconds', 1, 86400)))
    when 'rate_limit.support' then
      jsonb_typeof(p_value) = 'object'
      and (select count(*) from jsonb_object_keys(p_value)) = 5
      and not exists (
        select 1 from unnest(array['cancelOrder', 'createTicket', 'addMessage', 'uploadUrl', 'accountDeletion']) k
        where not (private.is_int_between(p_value -> k -> 'limit', 1, 10000)
                   and private.is_int_between(p_value -> k -> 'windowSeconds', 1, 86400)))
    when 'support.attachment_policy' then
      jsonb_typeof(p_value) = 'object'
      and private.is_int_between(p_value -> 'maxPerMessage', 0, 5)
      and private.is_int_between(p_value -> 'maxBytes', 1024, 10485760)
      and jsonb_typeof(p_value -> 'contentTypes') = 'array'
      and not exists (select 1 from jsonb_array_elements_text(p_value -> 'contentTypes') t
                      where t not in ('image/jpeg', 'image/png', 'image/webp'))
      and (select count(*) from jsonb_object_keys(p_value)) = 3
    else false
  end, false);
$$;

-- -----------------------------------------------------------------------------
-- Cancellation core (decision 42). The caller has checked the role, the policy
-- and the order state, and holds the order row lock.
-- -----------------------------------------------------------------------------
create function private.cancel_order_core(p_order_id uuid, p_reason text, p_source text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb := private.checkout_config();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_new_payment public.payment_status;
  v_res record;
  v_refund jsonb;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  select * into v_payment from public.payments where order_id = p_order_id for update;

  perform private.lock_products(array(select i.product_id from public.order_items i where i.order_id = p_order_id));
  perform private.release_order_holds(p_order_id, 'released');
  -- Packed stock goes back to its batches (decision 42).
  for v_res in
    select r.batch_id, r.product_id, sum(r.quantity) as qty from public.inventory_reservations r
    where r.reference_type = 'order' and r.reference_id = p_order_id and r.status = 'consumed'
    group by r.batch_id, r.product_id
  loop
    insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta, reason, reference_type,
                                            reference_id, request_id, created_by)
    values (v_res.batch_id, v_res.product_id, 'return_to_stock', v_res.qty, left('cancelled: ' || p_reason, 500), 'order',
            p_order_id, private.current_request_id(), (select auth.uid()));
  end loop;
  update public.delivery_assignments set status = 'cancelled', closed_at = now()
   where order_id = p_order_id and status = 'assigned';
  perform private.revoke_delivery_codes(p_order_id);

  v_new_payment := case
    when v_order.payment_status in ('pending', 'cash_due') then 'voided'
    else v_order.payment_status end;
  if v_payment.id is not null and v_payment.status = 'pending' then
    update public.payments set status = 'voided' where id = v_payment.id;
  end if;
  update public.orders
     set status = 'cancelled', payment_status = v_new_payment, cancelled_at = now(), cancelled_by = (select auth.uid()),
         cancellation_reason = left(p_reason, 500), reservation_expires_at = null
   where id = p_order_id;
  perform private.add_order_history(p_order_id, v_order.status, 'cancelled', v_order.payment_status, v_new_payment,
                                    p_source, p_reason);

  if v_new_payment in ('captured', 'partially_refunded')
     and (v_cfg #>> '{refund,autoRefundOnCancellation}')::boolean then
    v_refund := private.create_refund(p_order_id, null, left('Order cancelled: ' || p_reason, 500),
                                      'cancel:' || p_order_id::text, 'cancellation');
  end if;
  return jsonb_build_object('orderId', p_order_id, 'status', 'cancelled', 'paymentStatus', v_new_payment,
                            'refundId', v_refund ->> 'refundId');
end;
$$;
revoke all on function private.cancel_order_core(uuid, text, text) from public, anon, authenticated;

create function private.cancellation_reason_label(p_code text, p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_code
    when 'ordered_by_mistake' then 'Ordered by mistake'
    when 'slot_not_suitable' then 'Delivery slot doesn''t work'
    when 'change_items' then 'Wants to change items'
    else 'Other' end
    || case when p_text is not null then ': ' || p_text else '' end;
$$;

-- Staff cancellation now shares the core (and closes an open customer request).
create or replace function public.admin_cancel_order(p_order_id uuid, p_reason text, p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_cfg jsonb := private.checkout_config();
  v_order public.orders%rowtype;
  v_result jsonb;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if v_order.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if not coalesce(v_cfg #> '{cancellation,staffCancellableStatuses}' ? v_order.status::text, false) then
    raise exception 'This order can no longer be cancelled (status: %)', v_order.status using errcode = 'PT409';
  end if;
  if private.has_open_payment_exception(p_order_id) then
    raise exception 'Resolve the open payment exception on this order first' using errcode = 'PT409';
  end if;
  v_result := private.cancel_order_core(p_order_id, v_reason, 'admin');
  update public.order_cancellation_requests
     set status = 'approved', decided_by = (select auth.uid()), decided_at = now(),
         decision_note = left('Cancelled by staff: ' || v_reason, 300)
   where order_id = p_order_id and status = 'requested';
  return v_result;
end;
$$;

-- -----------------------------------------------------------------------------
-- Customer cancellation (cancel-order Edge Function, customer JWT).
-- -----------------------------------------------------------------------------
create function public.customer_cancel_order(p_order_id uuid, p_reason_code text, p_reason_text text default null,
                                             p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_policy jsonb := private.setting_value('order.cancellation_policy');
  v_order public.orders%rowtype;
  v_text text := nullif(btrim(coalesce(p_reason_text, '')), '');
  v_request_id uuid;
  v_result jsonb;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if p_reason_code is null or p_reason_code not in ('ordered_by_mistake', 'slot_not_suitable', 'change_items', 'other') then
    raise exception 'Choose a reason' using errcode = 'PT422', detail = 'reasonCode';
  end if;
  if p_reason_code = 'other' and (v_text is null or char_length(v_text) < 3) then
    raise exception 'Tell us why (at least 3 characters)' using errcode = 'PT422', detail = 'reasonText';
  end if;
  if v_text is not null and char_length(v_text) > 300 then
    raise exception 'Keep the reason under 300 characters' using errcode = 'PT422', detail = 'reasonText';
  end if;
  if v_policy is null then raise exception 'cancellation_policy_missing' using errcode = 'PT503'; end if;

  select * into v_order from public.orders where id = p_order_id and user_id = v_uid for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if not coalesce(v_policy -> 'customerCancellableStatuses' ? v_order.status::text, false) then
    raise exception 'This order can no longer be cancelled' using errcode = 'PT409';
  end if;
  if private.has_open_payment_exception(p_order_id) then
    raise exception 'Your payment is being checked. Contact support to cancel.' using errcode = 'PT409';
  end if;

  if coalesce(v_policy -> 'approvalRequiredStatuses' ? v_order.status::text, false) then
    if exists (select 1 from public.order_cancellation_requests where order_id = p_order_id and status = 'requested') then
      raise exception 'You have already asked to cancel this order' using errcode = 'PT409';
    end if;
    insert into public.order_cancellation_requests (order_id, user_id, reason_code, reason_text)
    values (p_order_id, v_uid, p_reason_code, v_text)
    returning id into v_request_id;
    return jsonb_build_object('outcome', 'requested', 'orderId', p_order_id, 'requestId', v_request_id);
  end if;

  v_result := private.cancel_order_core(p_order_id, private.cancellation_reason_label(p_reason_code, v_text), 'customer');
  return jsonb_build_object('outcome', 'cancelled', 'orderId', p_order_id, 'paymentStatus', v_result ->> 'paymentStatus',
                            'refundId', v_result ->> 'refundId');
end;
$$;

-- Refund created by a customer cancellation: submitted by the Edge Function.
create function public.service_refund_submission(p_refund_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
begin
  select * into v_refund from public.refunds where id = p_refund_id;
  if v_refund.id is null then raise exception 'refund not found' using errcode = 'PT404'; end if;
  select * into v_payment from public.payments where id = v_refund.payment_id;
  return jsonb_build_object('refundId', v_refund.id, 'status', v_refund.status, 'amountPaise', v_refund.amount_paise,
    'providerPaymentId', v_payment.provider_payment_id, 'providerRefundId', v_refund.provider_refund_id,
    'orderId', v_refund.order_id);
end;
$$;

-- Operations decide requests (approve → core cancellation; reject → keeps going).
create function public.admin_decide_cancellation_request(p_cancellation_id uuid, p_decision text, p_note text,
                                                         p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb := private.checkout_config();
  v_req public.order_cancellation_requests%rowtype;
  v_order public.orders%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_result jsonb;
begin
  if p_decision not in ('approve', 'reject') then
    raise exception 'decision must be approve or reject' using errcode = 'PT422', detail = 'decision';
  end if;
  if p_decision = 'reject' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Tell the customer why (at least 3 characters)' using errcode = 'PT422', detail = 'note';
  end if;
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id,
                                     coalesce(v_note, 'cancellation request ' || p_decision));
  select * into v_req from public.order_cancellation_requests where id = p_cancellation_id for update;
  if v_req.id is null then raise exception 'request not found' using errcode = 'PT404'; end if;
  if v_req.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if v_req.status <> 'requested' then raise exception 'This request was already decided' using errcode = 'PT409'; end if;
  select * into v_order from public.orders where id = v_req.order_id for update;

  if p_decision = 'approve' then
    if not coalesce(v_cfg #> '{cancellation,staffCancellableStatuses}' ? v_order.status::text, false) then
      raise exception 'The order can no longer be cancelled (status: %)', v_order.status using errcode = 'PT409';
    end if;
    if private.has_open_payment_exception(v_order.id) then
      raise exception 'Resolve the open payment exception on this order first' using errcode = 'PT409';
    end if;
    v_result := private.cancel_order_core(v_order.id,
      'Customer request: ' || private.cancellation_reason_label(v_req.reason_code, v_req.reason_text), 'admin');
  end if;
  update public.order_cancellation_requests
     set status = case when p_decision = 'approve' then 'approved' else 'rejected' end::public.cancellation_request_status,
         decided_by = (select auth.uid()), decided_at = now(), decision_note = left(v_note, 300)
   where id = v_req.id;
  return jsonb_build_object('cancellationId', v_req.id, 'status', case when p_decision = 'approve' then 'approved' else 'rejected' end,
                            'orderId', v_order.id, 'refundId', v_result ->> 'refundId');
end;
$$;

create function public.admin_list_cancellation_requests(p_status text default 'requested')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_read_orders() then raise exception 'not authorized' using errcode = 'PT403'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'version', r.version, 'status', r.status, 'reasonCode', r.reason_code, 'reasonText', r.reason_text,
      'createdAt', r.created_at, 'decidedAt', r.decided_at, 'decisionNote', r.decision_note,
      'orderId', o.id, 'orderNumber', o.order_number, 'orderStatus', o.status, 'totalPaise', o.total_paise,
      'paymentStatus', o.payment_status, 'deliveryDate', o.delivery_date,
      'customerName', o.shipping_address_snapshot ->> 'recipientName') order by r.created_at)
    from public.order_cancellation_requests r join public.orders o on o.id = r.order_id
    where p_status = 'all' or r.status::text = p_status), '[]'::jsonb);
end;
$$;

-- An order with an open cancellation request does not leave (rider route).
create or replace function public.rider_mark_out_for_delivery(p_assignment_id uuid, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_rider(p_request_id);
  v_a public.delivery_assignments%rowtype;
  v_order public.orders%rowtype;
begin
  select * into v_a from public.delivery_assignments where id = p_assignment_id and rider_user_id = v_uid for update;
  if v_a.id is null then raise exception 'delivery not found' using errcode = 'PT404'; end if;
  if v_a.status <> 'assigned' then raise exception 'This delivery is not waiting to start' using errcode = 'PT409'; end if;
  select * into v_order from public.orders where id = v_a.order_id for update;
  if v_order.status not in ('packed', 'delivery_failed') then
    raise exception 'This order cannot go out for delivery' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.order_cancellation_requests where order_id = v_order.id and status = 'requested') then
    raise exception 'The customer asked to cancel this order. Check with dispatch before leaving.' using errcode = 'PT409';
  end if;
  update public.delivery_assignments set status = 'out_for_delivery', out_at = now() where id = v_a.id;
  update public.orders set status = 'out_for_delivery' where id = v_order.id;
  perform private.add_order_history(v_order.id, v_order.status, 'out_for_delivery', v_order.payment_status,
                                    v_order.payment_status, 'rider', 'out for delivery');
  return jsonb_build_object('assignmentId', v_a.id, 'status', 'out_for_delivery');
end;
$$;

-- Customer order status: fulfilment info (Phase 7) + the cancellation request.
create or replace function public.customer_get_order_status(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_a public.delivery_assignments%rowtype;
  v_status public.order_status;
  v_rider text;
  v_req public.order_cancellation_requests%rowtype;
  v_payload jsonb;
begin
  if v_uid is null or not private.has_role('customer') then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select o.status into v_status from public.orders o where o.id = p_order_id and o.user_id = v_uid;
  if v_status is null then
    raise exception 'order not found' using errcode = 'PT404';
  end if;
  select * into v_a from public.delivery_assignments
   where order_id = p_order_id and status in ('assigned', 'out_for_delivery');
  if v_a.id is not null then
    select split_part(sp.full_name, ' ', 1) into v_rider from public.staff_profiles sp where sp.user_id = v_a.rider_user_id;
  end if;
  select * into v_req from public.order_cancellation_requests
   where order_id = p_order_id order by created_at desc limit 1;

  v_payload := private.order_status_payload(p_order_id) || jsonb_build_object(
    'fulfilment', jsonb_build_object(
      'riderName', v_rider,
      'assignmentStatus', v_a.status,
      'codeAvailable', v_a.id is not null and v_status in ('packed', 'out_for_delivery', 'delivery_failed'),
      'adjustmentPaise', (select fulfilment_adjustment_paise from public.orders where id = p_order_id)),
    'cancellationRequest', case when v_req.id is null then null else jsonb_build_object(
      'status', v_req.status, 'reasonCode', v_req.reason_code, 'createdAt', v_req.created_at,
      'decidedAt', v_req.decided_at, 'decisionNote', v_req.decision_note) end);
  if v_req.status = 'requested' then
    v_payload := jsonb_set(v_payload, '{cancellationEligibility}',
      jsonb_build_object('allowed', false, 'requiresApproval', true, 'reason', 'request_pending'));
  end if;
  return v_payload;
end;
$$;

-- -----------------------------------------------------------------------------
-- Support tickets (decisions 43–45)
-- -----------------------------------------------------------------------------
create function private.next_ticket_number()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select 'SAM-TKT-' || lpad(nextval('private.support_ticket_number_seq')::text, 6, '0');
$$;
revoke all on function private.next_ticket_number() from public, anon, authenticated;

-- Attach verified pending uploads of the caller to a new message.
create function private.attach_support_files(p_user uuid, p_ticket uuid, p_message uuid, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_policy jsonb := private.setting_value('support.attachment_policy');
  v_count integer := coalesce(cardinality(p_ids), 0);
  v_ok integer;
begin
  if v_count = 0 then return 0; end if;
  if v_policy is null then raise exception 'attachment_policy_missing' using errcode = 'PT503'; end if;
  if v_count > (v_policy ->> 'maxPerMessage')::integer then
    raise exception 'Attach at most % photos', v_policy ->> 'maxPerMessage' using errcode = 'PT422', detail = 'attachmentIds';
  end if;
  if (select count(distinct x) from unnest(p_ids) x) <> v_count then
    raise exception 'Each photo can be attached once' using errcode = 'PT422', detail = 'attachmentIds';
  end if;
  update public.support_attachments
     set status = 'attached', ticket_id = p_ticket, message_id = p_message, attached_at = now()
   where id = any (p_ids) and user_id = p_user and status = 'pending' and verified_at is not null;
  get diagnostics v_ok = row_count;
  if v_ok <> v_count then
    raise exception 'A photo is missing or still uploading. Try again.' using errcode = 'PT422', detail = 'attachmentIds';
  end if;
  return v_ok;
end;
$$;
revoke all on function private.attach_support_files(uuid, uuid, uuid, uuid[]) from public, anon, authenticated;

create function private.require_message_body(p_body text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(coalesce(p_body, ''));
begin
  if char_length(v) < 1 then raise exception 'Write a message' using errcode = 'PT422', detail = 'body'; end if;
  if char_length(v) > 2000 then raise exception 'Keep the message under 2000 characters' using errcode = 'PT422', detail = 'body'; end if;
  return v;
end;
$$;

create function public.customer_create_support_ticket(p_topic text, p_order_id uuid, p_body text,
                                                      p_attachment_ids uuid[] default '{}', p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_body text := private.require_message_body(p_body);
  v_ticket public.support_tickets%rowtype;
  v_message_id uuid;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if p_topic is null or p_topic not in ('missing_damaged', 'delivery_slots', 'payments_refunds', 'account_addresses', 'other') then
    raise exception 'Choose a topic' using errcode = 'PT422', detail = 'topic';
  end if;
  if p_order_id is not null and not exists (select 1 from public.orders where id = p_order_id and user_id = v_uid) then
    raise exception 'order not found' using errcode = 'PT404';
  end if;
  insert into public.support_tickets (ticket_number, user_id, order_id, topic, last_customer_message_at)
  values (private.next_ticket_number(), v_uid, p_order_id, p_topic::public.support_ticket_topic, now())
  returning * into v_ticket;
  insert into public.support_messages (ticket_id, author_user_id, author_kind, body)
  values (v_ticket.id, v_uid, 'customer', v_body) returning id into v_message_id;
  perform private.attach_support_files(v_uid, v_ticket.id, v_message_id, p_attachment_ids);
  return jsonb_build_object('ticketId', v_ticket.id, 'ticketNumber', v_ticket.ticket_number, 'messageId', v_message_id,
                            'status', v_ticket.status);
end;
$$;

create function public.customer_add_support_message(p_ticket_id uuid, p_body text, p_attachment_ids uuid[] default '{}',
                                                    p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_body text := private.require_message_body(p_body);
  v_ticket public.support_tickets%rowtype;
  v_message_id uuid;
  v_status public.support_ticket_status;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  select * into v_ticket from public.support_tickets where id = p_ticket_id and user_id = v_uid for update;
  if v_ticket.id is null then raise exception 'ticket not found' using errcode = 'PT404'; end if;
  if v_ticket.status = 'closed' then
    raise exception 'This ticket is closed. Start a new one if you still need help.' using errcode = 'PT409';
  end if;
  insert into public.support_messages (ticket_id, author_user_id, author_kind, body)
  values (v_ticket.id, v_uid, 'customer', v_body) returning id into v_message_id;
  perform private.attach_support_files(v_uid, v_ticket.id, v_message_id, p_attachment_ids);
  -- A customer reply reopens a resolved ticket and answers a waiting one.
  v_status := 'open';
  update public.support_tickets
     set status = v_status, resolved_at = null, last_message_at = now(), last_customer_message_at = now()
   where id = v_ticket.id;
  return jsonb_build_object('ticketId', v_ticket.id, 'messageId', v_message_id, 'status', v_status);
end;
$$;

-- create-upload-url: registers a pending upload slot (path = <uid>/<id>).
create function public.customer_register_support_upload(p_content_type text, p_size_bytes integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_policy jsonb := private.setting_value('support.attachment_policy');
  v_id uuid := gen_random_uuid();
begin
  if v_policy is null then raise exception 'attachment_policy_missing' using errcode = 'PT503'; end if;
  if p_content_type is null or not (v_policy -> 'contentTypes' ? p_content_type) then
    raise exception 'Use a JPEG, PNG or WebP photo' using errcode = 'PT422', detail = 'contentType';
  end if;
  if p_size_bytes is null or p_size_bytes < 1 or p_size_bytes > (v_policy ->> 'maxBytes')::integer then
    raise exception 'Photos can be up to % MB', round((v_policy ->> 'maxBytes')::numeric / 1048576, 1)
      using errcode = 'PT422', detail = 'sizeBytes';
  end if;
  if (select count(*) from public.support_attachments
       where user_id = v_uid and status = 'pending' and created_at > now() - interval '1 day') >= 20 then
    raise exception 'Too many photos waiting to be sent. Send your message first.' using errcode = 'PT409';
  end if;
  insert into public.support_attachments (id, user_id, storage_path, content_type, size_bytes)
  values (v_id, v_uid, v_uid::text || '/' || v_id::text, p_content_type, p_size_bytes);
  return jsonb_build_object('attachmentId', v_id, 'path', v_uid::text || '/' || v_id::text, 'bucket', 'support-attachments');
end;
$$;

-- After the server checked and cleaned the uploaded bytes (service role).
create function public.service_verify_support_attachment(p_attachment_id uuid, p_size_bytes integer, p_content_type text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.support_attachments
     set verified_at = now(), size_bytes = p_size_bytes
   where id = p_attachment_id and status = 'pending' and content_type = p_content_type;
  if not found then raise exception 'attachment not pending' using errcode = 'PT409'; end if;
  return jsonb_build_object('attachmentId', p_attachment_id, 'verified', true);
end;
$$;

-- ---- staff (support_agent, super_admin)
create function public.admin_list_support_tickets(p_status text default 'active', p_assigned text default 'all',
                                                  p_search text default null, p_page integer default 1,
                                                  p_page_size integer default 25)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_size integer := least(greatest(coalesce(p_page_size, 25), 1), 100);
  v_offset integer := (greatest(coalesce(p_page, 1), 1) - 1) * least(greatest(coalesce(p_page_size, 25), 1), 100);
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
  if not private.can_work_support() then raise exception 'not authorized' using errcode = 'PT403'; end if;
  return (
    with filtered as (
      select t.*, p.full_name as customer_name, o.order_number
      from public.support_tickets t
      left join public.profiles p on p.id = t.user_id
      left join public.orders o on o.id = t.order_id
      where (p_status = 'all' or (p_status = 'active' and t.status in ('open', 'waiting_on_customer'))
             or t.status::text = p_status)
        and (p_assigned = 'all' or (p_assigned = 'me' and t.assigned_to = v_uid)
             or (p_assigned = 'unassigned' and t.assigned_to is null))
        and (v_q is null or t.ticket_number ilike '%' || v_q || '%' or o.order_number ilike '%' || v_q || '%'
             or p.full_name ilike '%' || v_q || '%')
    )
    select jsonb_build_object(
      'total', (select count(*) from filtered),
      'counts', jsonb_build_object(
        'open', (select count(*) from public.support_tickets where status = 'open'),
        'waitingOnCustomer', (select count(*) from public.support_tickets where status = 'waiting_on_customer')),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'ticketNumber', f.ticket_number, 'topic', f.topic, 'status', f.status, 'version', f.version,
        'customerName', f.customer_name, 'orderNumber', f.order_number, 'assignedTo', f.assigned_to,
        'lastMessageAt', f.last_message_at, 'createdAt', f.created_at,
        'preview', (select left(m.body, 120) from public.support_messages m where m.ticket_id = f.id and not m.is_internal
                    order by m.created_at limit 1)) order by f.last_message_at desc)
        from (select * from filtered order by last_message_at desc limit v_size offset v_offset) f), '[]'::jsonb)));
end;
$$;

create function public.admin_get_support_ticket(p_ticket_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets%rowtype;
begin
  if not private.can_work_support() then raise exception 'not authorized' using errcode = 'PT403'; end if;
  select * into v_t from public.support_tickets where id = p_ticket_id;
  if v_t.id is null then raise exception 'ticket not found' using errcode = 'PT404'; end if;
  return jsonb_build_object(
    'id', v_t.id, 'ticketNumber', v_t.ticket_number, 'topic', v_t.topic, 'status', v_t.status, 'version', v_t.version,
    'assignedTo', v_t.assigned_to, 'createdAt', v_t.created_at, 'resolvedAt', v_t.resolved_at,
    'customer', (select jsonb_build_object('userId', p.id, 'name', p.full_name, 'phone', p.phone_e164,
                                           'anonymised', p.anonymised_at is not null,
                                           'orderCount', (select count(*) from public.orders o where o.user_id = p.id),
                                           'since', p.created_at)
                 from public.profiles p where p.id = v_t.user_id),
    'order', (select jsonb_build_object('id', o.id, 'orderNumber', o.order_number, 'status', o.status,
                                        'totalPaise', o.total_paise, 'paymentStatus', o.payment_status,
                                        'paymentMethod', o.payment_method, 'deliveryDate', o.delivery_date,
                                        'deliveredAt', o.delivered_at,
                                        'items', (select jsonb_agg(jsonb_build_object('name', i.product_name_snapshot,
                                                    'label', i.sku_label_snapshot, 'quantity', i.quantity) order by i.line_number)
                                                  from public.order_items i where i.order_id = o.id))
              from public.orders o where o.id = v_t.order_id),
    'messages', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'authorKind', m.author_kind, 'isInternal', m.is_internal, 'body', m.body, 'createdAt', m.created_at,
        'authorName', case when m.author_kind = 'staff' then (select sp.full_name from public.staff_profiles sp where sp.user_id = m.author_user_id) end,
        'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'path', a.storage_path, 'contentType', a.content_type))
                                 from public.support_attachments a where a.message_id = m.id and a.status = 'attached'), '[]'::jsonb))
        order by m.created_at) from public.support_messages m where m.ticket_id = v_t.id), '[]'::jsonb),
    'agents', coalesce((select jsonb_agg(jsonb_build_object('userId', sp.user_id, 'name', sp.full_name) order by sp.full_name)
                        from public.staff_profiles sp
                        where sp.is_active and exists (select 1 from public.user_roles ur where ur.user_id = sp.user_id
                                                         and ur.role in ('support_agent', 'super_admin'))), '[]'::jsonb));
end;
$$;

create function public.admin_reply_support_ticket(p_ticket_id uuid, p_body text, p_internal boolean default false,
                                                  p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := private.require_message_body(p_body);
  v_t public.support_tickets%rowtype;
  v_id uuid;
begin
  perform private.begin_admin_action(array['super_admin', 'support_agent']::public.app_role[], p_request_id);
  select * into v_t from public.support_tickets where id = p_ticket_id for update;
  if v_t.id is null then raise exception 'ticket not found' using errcode = 'PT404'; end if;
  if v_t.status = 'closed' and not coalesce(p_internal, false) then
    raise exception 'This ticket is closed' using errcode = 'PT409';
  end if;
  insert into public.support_messages (ticket_id, author_user_id, author_kind, body, is_internal)
  values (v_t.id, (select auth.uid()), 'staff', v_body, coalesce(p_internal, false)) returning id into v_id;
  if not coalesce(p_internal, false) then
    update public.support_tickets set last_message_at = now(), last_staff_message_at = now() where id = v_t.id;
  end if;
  return jsonb_build_object('messageId', v_id, 'ticketId', v_t.id);
end;
$$;

create function public.admin_update_support_ticket(p_ticket_id uuid, p_expected_version integer, p_status text default null,
                                                   p_assignee uuid default null, p_unassign boolean default false,
                                                   p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.support_tickets%rowtype;
  v_status public.support_ticket_status;
begin
  perform private.begin_admin_action(array['super_admin', 'support_agent']::public.app_role[], p_request_id);
  select * into v_t from public.support_tickets where id = p_ticket_id for update;
  if v_t.id is null then raise exception 'ticket not found' using errcode = 'PT404'; end if;
  if v_t.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if p_status is not null and p_status not in ('open', 'waiting_on_customer', 'resolved', 'closed') then
    raise exception 'unknown status' using errcode = 'PT422', detail = 'status';
  end if;
  if p_assignee is not null and not exists (
       select 1 from public.staff_profiles sp join public.user_roles ur on ur.user_id = sp.user_id
       where sp.user_id = p_assignee and sp.is_active and ur.role in ('support_agent', 'super_admin')) then
    raise exception 'Choose an active support agent' using errcode = 'PT422', detail = 'assignee';
  end if;
  v_status := coalesce(p_status, v_t.status::text)::public.support_ticket_status;
  update public.support_tickets
     set status = v_status,
         assigned_to = case when p_unassign then null else coalesce(p_assignee, assigned_to) end,
         resolved_at = case when v_status = 'resolved' then coalesce(resolved_at, now())
                            when v_status in ('open', 'waiting_on_customer') then null else resolved_at end,
         closed_at = case when v_status = 'closed' then coalesce(closed_at, now()) else null end
   where id = v_t.id;
  return jsonb_build_object('ticketId', v_t.id, 'status', v_status);
end;
$$;

-- -----------------------------------------------------------------------------
-- Account deletion (decision 46)
-- -----------------------------------------------------------------------------
create function private.deletion_blockers(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(array_remove(array[
    case when exists (select 1 from public.orders o where o.user_id = p_user
                      and o.status in ('pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery', 'delivery_failed'))
         then 'active_order' end,
    case when exists (select 1 from public.refunds r join public.orders o on o.id = r.order_id
                      where o.user_id = p_user and r.status in ('requested', 'pending', 'manual_review'))
         then 'pending_refund' end
  ], null));
$$;
revoke all on function private.deletion_blockers(uuid) from public, anon, authenticated;

create function public.customer_account_deletion_status()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_r public.account_deletion_requests%rowtype;
begin
  select * into v_r from public.account_deletion_requests where user_id = v_uid order by created_at desc limit 1;
  return jsonb_build_object(
    'blockers', private.deletion_blockers(v_uid),
    'request', case when v_r.id is null then null else jsonb_build_object(
      'id', v_r.id, 'status', v_r.status, 'createdAt', v_r.created_at, 'decidedAt', v_r.decided_at,
      'decisionNote', v_r.decision_note, 'completedAt', v_r.completed_at) end);
end;
$$;

-- Step-up: the session must come from a phone OTP verified in the last
-- p_minutes (JWT `amr`). The app re-verifies right before asking.
create function private.recent_otp_verification(p_minutes integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' in ('otp', 'sms')
      and (a ->> 'timestamp') ~ '^[0-9]{9,11}$'
      and to_timestamp((a ->> 'timestamp')::bigint) > now() - make_interval(mins => p_minutes));
$$;
revoke all on function private.recent_otp_verification(integer) from public, anon, authenticated;

create function public.customer_request_account_deletion(p_reason text default null, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_blockers jsonb;
  v_r public.account_deletion_requests%rowtype;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if not private.recent_otp_verification(10) then
    raise exception 'Verify your phone number again to continue.' using errcode = 'PT409', detail = 'reauth';
  end if;
  select * into v_r from public.account_deletion_requests
   where user_id = v_uid and status in ('requested', 'processing') for update;
  if v_r.id is not null then
    return jsonb_build_object('outcome', 'existing', 'requestId', v_r.id, 'status', v_r.status, 'blockers', '[]'::jsonb);
  end if;
  v_blockers := private.deletion_blockers(v_uid);
  if jsonb_array_length(v_blockers) > 0 then
    return jsonb_build_object('outcome', 'blocked', 'blockers', v_blockers);
  end if;
  insert into public.account_deletion_requests (user_id, reason_text)
  values (v_uid, nullif(left(btrim(coalesce(p_reason, '')), 300), ''))
  returning * into v_r;
  return jsonb_build_object('outcome', 'requested', 'requestId', v_r.id, 'status', v_r.status, 'blockers', '[]'::jsonb);
end;
$$;

create function public.customer_withdraw_account_deletion(p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  update public.account_deletion_requests set status = 'withdrawn'
   where user_id = v_uid and status = 'requested';
  if not found then raise exception 'No deletion request is waiting' using errcode = 'PT409'; end if;
  return jsonb_build_object('status', 'withdrawn');
end;
$$;

-- Removes personal data; keeps orders/payments/refunds (anonymised).
create function private.anonymise_customer(p_user uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paths jsonb;
begin
  perform set_config('app.anonymising', 'on', true);
  update public.profiles set full_name = null, email = null, phone_e164 = null, anonymised_at = now() where id = p_user;
  update public.customer_addresses
     set recipient_name = 'Removed', contact_phone = '+916000000000', line1 = 'Removed', line2 = null, landmark = null,
         latitude = null, longitude = null, is_default = false, archived_at = coalesce(archived_at, now())
   where user_id = p_user;
  update public.orders
     set shipping_address_snapshot = (shipping_address_snapshot - array['recipientName', 'contactPhone', 'line1', 'line2', 'landmark'])
                                     || jsonb_build_object('anonymised', true)
   where user_id = p_user;
  update public.support_messages m
     set body = 'Removed at the customer''s request.', redacted_at = now()
    from public.support_tickets t
   where t.id = m.ticket_id and t.user_id = p_user and m.author_kind = 'customer' and m.redacted_at is null;
  update public.support_tickets set status = 'closed', closed_at = coalesce(closed_at, now())
   where user_id = p_user and status <> 'closed';
  select coalesce(jsonb_agg(a.storage_path), '[]'::jsonb) into v_paths
    from public.support_attachments a where a.user_id = p_user and a.status <> 'deleted';
  update public.support_attachments set status = 'deleted', deleted_at = now(),
         message_id = null, attached_at = null
   where user_id = p_user and status <> 'deleted';
  perform set_config('app.anonymising', 'off', true);
  return v_paths;
end;
$$;
revoke all on function private.anonymise_customer(uuid) from public, anon, authenticated;

create function public.admin_list_deletion_requests(p_status text default 'open')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_work_support() then raise exception 'not authorized' using errcode = 'PT403'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'version', r.version, 'status', r.status, 'reasonText', r.reason_text, 'createdAt', r.created_at,
      'decidedAt', r.decided_at, 'decisionNote', r.decision_note, 'completedAt', r.completed_at, 'userId', r.user_id,
      'customerName', p.full_name, 'phone', p.phone_e164,
      'orderCount', (select count(*) from public.orders o where o.user_id = r.user_id),
      'blockers', private.deletion_blockers(r.user_id)) order by r.created_at)
    from public.account_deletion_requests r left join public.profiles p on p.id = r.user_id
    where p_status = 'all' or (p_status = 'open' and r.status in ('requested', 'processing')) or r.status::text = p_status), '[]'::jsonb);
end;
$$;

create function public.admin_decide_deletion_request(p_deletion_id uuid, p_decision text, p_note text,
                                                     p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.account_deletion_requests%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_blockers jsonb;
  v_paths jsonb := '[]'::jsonb;
begin
  if p_decision not in ('approve', 'reject') then
    raise exception 'decision must be approve or reject' using errcode = 'PT422', detail = 'decision';
  end if;
  if p_decision = 'reject' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Tell the customer why (at least 3 characters)' using errcode = 'PT422', detail = 'note';
  end if;
  perform private.begin_admin_action(array['super_admin', 'support_agent']::public.app_role[], p_request_id,
                                     coalesce(v_note, 'account deletion ' || p_decision));
  select * into v_r from public.account_deletion_requests where id = p_deletion_id for update;
  if v_r.id is null then raise exception 'request not found' using errcode = 'PT404'; end if;
  if v_r.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if v_r.status <> 'requested' then raise exception 'This request was already decided' using errcode = 'PT409'; end if;

  if p_decision = 'reject' then
    update public.account_deletion_requests
       set status = 'rejected', decided_by = (select auth.uid()), decided_at = now(), decision_note = left(v_note, 300)
     where id = v_r.id;
    return jsonb_build_object('deletionId', v_r.id, 'status', 'rejected');
  end if;

  v_blockers := private.deletion_blockers(v_r.user_id);
  if jsonb_array_length(v_blockers) > 0 then
    raise exception 'The customer still has an active order or a pending refund' using errcode = 'PT409';
  end if;
  v_paths := private.anonymise_customer(v_r.user_id);
  update public.account_deletion_requests
     set status = 'processing', decided_by = (select auth.uid()), decided_at = now(), decision_note = left(v_note, 300)
   where id = v_r.id;
  return jsonb_build_object('deletionId', v_r.id, 'status', 'processing', 'userId', v_r.user_id, 'storagePaths', v_paths);
end;
$$;

-- After admin-web removed the storage objects and the Auth identity.
create function public.admin_complete_deletion_request(p_deletion_id uuid, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r public.account_deletion_requests%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'support_agent']::public.app_role[], p_request_id);
  select * into v_r from public.account_deletion_requests where id = p_deletion_id for update;
  if v_r.id is null then raise exception 'request not found' using errcode = 'PT404'; end if;
  if v_r.status <> 'processing' then raise exception 'This request is not being processed' using errcode = 'PT409'; end if;
  update public.account_deletion_requests set status = 'completed', completed_at = now() where id = v_r.id;
  return jsonb_build_object('deletionId', v_r.id, 'status', 'completed', 'userId', v_r.user_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- COD reconciliation (decision 47). Delivery day = IST date of delivered_at.
-- -----------------------------------------------------------------------------
create function private.cod_collected(p_rider uuid, p_date date)
returns table (deliveries integer, collected bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer, coalesce(sum(a.cod_collected_paise), 0)::bigint
  from public.delivery_assignments a
  where a.rider_user_id = p_rider and a.status = 'delivered' and a.cod_collected_paise is not null
    and (a.delivered_at at time zone 'Asia/Kolkata')::date = p_date;
$$;
revoke all on function private.cod_collected(uuid, date) from public, anon, authenticated;

create function public.admin_cod_reconciliation(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_read_cod() then raise exception 'not authorized' using errcode = 'PT403'; end if;
  return jsonb_build_object('date', p_date, 'riders', coalesce((
    select jsonb_agg(row_data order by row_data ->> 'name')
    from (
      select jsonb_build_object(
        'riderUserId', r.rider,
        'name', (select sp.full_name from public.staff_profiles sp where sp.user_id = r.rider),
        'deliveries', c.deliveries, 'collectedPaise', c.collected,
        'depositedPaise', coalesce((select sum(d.amount_paise) from public.cod_deposits d
                                    where d.rider_user_id = r.rider and d.business_date = p_date), 0),
        'variancePaise', coalesce((select sum(d.amount_paise) from public.cod_deposits d
                                   where d.rider_user_id = r.rider and d.business_date = p_date), 0) - c.collected,
        'deposits', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'amountPaise', d.amount_paise, 'note', d.note,
                                                                  'createdAt', d.created_at) order by d.created_at)
                              from public.cod_deposits d where d.rider_user_id = r.rider and d.business_date = p_date), '[]'::jsonb),
        'closure', (select jsonb_build_object('collectedPaise', k.collected_paise, 'depositedPaise', k.deposited_paise,
                                              'variancePaise', k.variance_paise, 'varianceReason', k.variance_reason,
                                              'closedAt', k.closed_at)
                    from public.cod_day_closures k where k.rider_user_id = r.rider and k.business_date = p_date)) as row_data
      from (
        select a.rider_user_id as rider from public.delivery_assignments a
        where a.status = 'delivered' and a.cod_collected_paise is not null
          and (a.delivered_at at time zone 'Asia/Kolkata')::date = p_date
        union
        select d.rider_user_id from public.cod_deposits d where d.business_date = p_date
      ) r
      cross join lateral private.cod_collected(r.rider, p_date) c
    ) x), '[]'::jsonb));
end;
$$;

create function public.admin_record_cod_deposit(p_rider_user_id uuid, p_date date, p_amount_paise bigint, p_note text default null,
                                                p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_id uuid;
begin
  perform private.begin_admin_action(array['super_admin', 'finance_admin']::public.app_role[], p_request_id, v_note);
  if not exists (select 1 from public.user_roles where user_id = p_rider_user_id and role = 'rider') then
    raise exception 'Choose a rider' using errcode = 'PT422', detail = 'riderUserId';
  end if;
  if p_date is null or p_date > public.current_business_date() then
    raise exception 'Choose today or an earlier day' using errcode = 'PT422', detail = 'date';
  end if;
  if p_amount_paise is null or p_amount_paise = 0 then
    raise exception 'Enter the amount received' using errcode = 'PT422', detail = 'amountPaise';
  end if;
  if p_amount_paise < 0 and v_note is null then
    raise exception 'A correction needs a note' using errcode = 'PT422', detail = 'note';
  end if;
  if exists (select 1 from public.cod_day_closures where rider_user_id = p_rider_user_id and business_date = p_date) then
    raise exception 'This day is already closed for the rider' using errcode = 'PT409';
  end if;
  insert into public.cod_deposits (rider_user_id, business_date, amount_paise, note, received_by)
  values (p_rider_user_id, p_date, p_amount_paise, v_note, (select auth.uid())) returning id into v_id;
  return jsonb_build_object('depositId', v_id);
end;
$$;

create function public.admin_close_cod_day(p_rider_user_id uuid, p_date date, p_reason text default null,
                                           p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_collected bigint;
  v_deposited bigint;
begin
  perform private.begin_admin_action(array['super_admin', 'finance_admin']::public.app_role[], p_request_id, v_reason);
  if p_date is null or p_date > public.current_business_date() then
    raise exception 'Choose today or an earlier day' using errcode = 'PT422', detail = 'date';
  end if;
  select c.collected into v_collected from private.cod_collected(p_rider_user_id, p_date) c;
  select coalesce(sum(amount_paise), 0) into v_deposited from public.cod_deposits
   where rider_user_id = p_rider_user_id and business_date = p_date;
  if v_deposited <> v_collected and (v_reason is null or char_length(v_reason) < 3) then
    raise exception 'The cash does not match. Give the reason for the difference.' using errcode = 'PT422', detail = 'reason';
  end if;
  if exists (select 1 from public.cod_day_closures where rider_user_id = p_rider_user_id and business_date = p_date) then
    raise exception 'This day is already closed for the rider' using errcode = 'PT409';
  end if;
  insert into public.cod_day_closures (rider_user_id, business_date, collected_paise, deposited_paise, variance_paise,
                                       variance_reason, closed_by)
  values (p_rider_user_id, p_date, v_collected, v_deposited, v_deposited - v_collected,
          case when v_deposited <> v_collected then left(v_reason, 300) end, (select auth.uid()));
  return jsonb_build_object('collectedPaise', v_collected, 'depositedPaise', v_deposited,
                            'variancePaise', v_deposited - v_collected);
end;
$$;

-- ------------------------------------------------------------------ grants
revoke all on function public.customer_cancel_order(uuid, text, text, text), public.admin_decide_cancellation_request(uuid, text, text, integer, text),
  public.admin_list_cancellation_requests(text), public.customer_create_support_ticket(text, uuid, text, uuid[], text),
  public.customer_add_support_message(uuid, text, uuid[], text), public.customer_register_support_upload(text, integer),
  public.admin_list_support_tickets(text, text, text, integer, integer), public.admin_get_support_ticket(uuid),
  public.admin_reply_support_ticket(uuid, text, boolean, text), public.admin_update_support_ticket(uuid, integer, text, uuid, boolean, text),
  public.customer_account_deletion_status(), public.customer_request_account_deletion(text, text),
  public.customer_withdraw_account_deletion(text), public.admin_list_deletion_requests(text),
  public.admin_decide_deletion_request(uuid, text, text, integer, text), public.admin_complete_deletion_request(uuid, text),
  public.admin_cod_reconciliation(date), public.admin_record_cod_deposit(uuid, date, bigint, text, text),
  public.admin_close_cod_day(uuid, date, text, text)
  from public, anon;
grant execute on function public.customer_cancel_order(uuid, text, text, text), public.admin_decide_cancellation_request(uuid, text, text, integer, text),
  public.admin_list_cancellation_requests(text), public.customer_create_support_ticket(text, uuid, text, uuid[], text),
  public.customer_add_support_message(uuid, text, uuid[], text), public.customer_register_support_upload(text, integer),
  public.admin_list_support_tickets(text, text, text, integer, integer), public.admin_get_support_ticket(uuid),
  public.admin_reply_support_ticket(uuid, text, boolean, text), public.admin_update_support_ticket(uuid, integer, text, uuid, boolean, text),
  public.customer_account_deletion_status(), public.customer_request_account_deletion(text, text),
  public.customer_withdraw_account_deletion(text), public.admin_list_deletion_requests(text),
  public.admin_decide_deletion_request(uuid, text, text, integer, text), public.admin_complete_deletion_request(uuid, text),
  public.admin_cod_reconciliation(date), public.admin_record_cod_deposit(uuid, date, bigint, text, text),
  public.admin_close_cod_day(uuid, date, text, text)
  to authenticated;
revoke all on function public.service_refund_submission(uuid), public.service_verify_support_attachment(uuid, integer, text)
  from public, anon, authenticated;
grant execute on function public.service_refund_submission(uuid), public.service_verify_support_attachment(uuid, integer, text)
  to service_role;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
