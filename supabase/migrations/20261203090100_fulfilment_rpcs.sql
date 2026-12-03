-- =============================================================================
-- Phase 7 write path (ADR-0015): picking queue, packing (stock consumption,
-- short packs), dispatch (assign / reassign / return), rider actions, delivery
-- code (issue / view / verify), customer delivery info.
-- =============================================================================

-- Settings editor knows the delivery-code policy too.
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
    else false
  end, false);
$$;

-- Refunds started by policy (cancellation, short pack, return) may be
-- submitted by operations; finance/super submit any refund.
create or replace function public.admin_refund_for_submission(p_refund_id uuid, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
begin
  v_role := private.begin_admin_action(array['super_admin', 'finance_admin', 'operations_admin', 'dispatch_admin']::public.app_role[], p_request_id);
  select * into v_refund from public.refunds where id = p_refund_id;
  if v_refund.id is null then raise exception 'refund not found' using errcode = 'PT404'; end if;
  if v_role in ('operations_admin', 'dispatch_admin') and v_refund.source not in ('cancellation', 'shortfall', 'return') then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select * into v_payment from public.payments where id = v_refund.payment_id;
  return jsonb_build_object('refundId', v_refund.id, 'status', v_refund.status, 'amountPaise', v_refund.amount_paise,
    'providerPaymentId', v_payment.provider_payment_id, 'providerRefundId', v_refund.provider_refund_id,
    'orderId', v_refund.order_id);
end;
$$;

-- An active staff member holding the rider role.
create function private.is_active_rider(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur join public.staff_profiles sp on sp.user_id = ur.user_id
                 where ur.user_id = p_user_id and ur.role = 'rider' and sp.is_active);
$$;
revoke all on function private.is_active_rider(uuid) from public, anon, authenticated;

create function private.require_rider(p_request_id text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.is_active_rider(v_uid) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  perform set_config('app.actor_role', 'rider', true);
  perform set_config('app.source', 'rider-web', true);
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  return v_uid;
end;
$$;
revoke all on function private.require_rider(text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Picking queue (WEB_ADMIN §13): confirmed / processing orders for a date,
-- with lines and the batch instruction from the order's reservations.
-- -----------------------------------------------------------------------------
create function public.admin_picking_queue(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['super_admin', 'operations_admin', 'viewer']::public.app_role[]) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'orderNumber', o.order_number, 'status', o.status, 'version', o.version,
      'slot', to_char(o.slot_starts_at, 'HH24:MI') || '-' || to_char(o.slot_ends_at, 'HH24:MI'),
      'zone', z.name, 'paymentMethod', o.payment_method, 'paymentStatus', o.payment_status,
      'lines', (select jsonb_agg(jsonb_build_object(
                  'orderItemId', i.id, 'productName', i.product_name_snapshot, 'skuCode', i.sku_code_snapshot,
                  'skuLabel', i.sku_label_snapshot, 'quantity', i.quantity,
                  'batches', coalesce((select jsonb_agg(distinct b.batch_code) from public.inventory_reservations r
                                       join public.product_batches b on b.id = r.batch_id
                                       where r.reference_type = 'order' and r.reference_id = o.id
                                         and r.product_id = i.product_id and r.status = 'active'), '[]'::jsonb),
                  'awaitingReceipt', exists (select 1 from public.inventory_reservations r
                                             where r.reference_type = 'order' and r.reference_id = o.id
                                               and r.product_id = i.product_id and r.status = 'active' and r.batch_id is null))
                order by i.line_number) from public.order_items i where i.order_id = o.id))
      order by o.slot_starts_at, o.placed_at)
    from public.orders o join public.service_zones z on z.id = o.zone_id
    where o.delivery_date = p_date and o.status in ('confirmed', 'processing')
      and not private.has_open_payment_exception(o.id)), '[]'::jsonb);
end;
$$;

create function public.admin_start_picking(p_order_id uuid, p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if v_order.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if v_order.status <> 'confirmed' then raise exception 'Only confirmed orders can start picking' using errcode = 'PT409'; end if;
  update public.orders set status = 'processing' where id = p_order_id;
  perform private.add_order_history(p_order_id, 'confirmed', 'processing', v_order.payment_status, v_order.payment_status,
                                    'admin', 'picking started');
  return jsonb_build_object('orderId', p_order_id, 'status', 'processing');
end;
$$;

-- Consumes `p_quantity` (base unit) of one product for an order: pool
-- reservations are first moved onto batches with free on-hand (FIFO); batch
-- reservations then become `sale` movements; anything unused is released.
create function private.consume_order_stock(p_order_id uuid, p_product_id uuid, p_quantity numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
  v_batch record;
  v_remaining numeric;
  v_take numeric;
  v_on_hand numeric;
begin
  -- 1. Allocate pool reservations onto batches with free on-hand.
  for v_res in
    select * from public.inventory_reservations
    where reference_type = 'order' and reference_id = p_order_id and product_id = p_product_id
      and status = 'active' and batch_id is null
    order by created_at for update
  loop
    v_remaining := v_res.quantity;
    for v_batch in
      select b.id, bal.on_hand - bal.reserved as free from public.product_batches b
      cross join lateral private.batch_balance(b.id) bal
      where b.product_id = p_product_id and b.status = 'active' order by b.received_at, b.id
    loop
      exit when v_remaining <= 0;
      continue when v_batch.free <= 0;
      v_take := least(v_batch.free, v_remaining);
      insert into public.inventory_reservations (product_id, business_date, zone_id, batch_id, quantity, status,
                                                 expires_at, reference_type, reference_id, status_changed_at)
      values (p_product_id, v_res.business_date, v_res.zone_id, v_batch.id, v_take, 'active', null, 'order', p_order_id, now());
      v_remaining := v_remaining - v_take;
    end loop;
    if v_remaining < v_res.quantity then
      if v_remaining > 0 then
        update public.inventory_reservations set quantity = v_remaining, status_changed_at = now() where id = v_res.id;
      else
        update public.inventory_reservations set status = 'released', status_changed_at = now() where id = v_res.id;
      end if;
    end if;
  end loop;

  -- 2. Consume batch reservations (FIFO by receipt).
  v_remaining := p_quantity;
  for v_res in
    select r.* from public.inventory_reservations r join public.product_batches b on b.id = r.batch_id
    where r.reference_type = 'order' and r.reference_id = p_order_id and r.product_id = p_product_id
      and r.status = 'active' and b.status = 'active'
    order by b.received_at, r.created_at for update of r
  loop
    exit when v_remaining <= 0;
    select on_hand into v_on_hand from private.batch_balance(v_res.batch_id);
    v_take := least(v_res.quantity, v_remaining, greatest(v_on_hand, 0));
    continue when v_take <= 0;
    insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta, reason, reference_type,
                                            reference_id, request_id, created_by)
    values (v_res.batch_id, p_product_id, 'sale', -v_take, 'packed for order', 'order', p_order_id,
            private.current_request_id(), (select auth.uid()));
    if v_take < v_res.quantity then
      insert into public.inventory_reservations (product_id, business_date, zone_id, batch_id, quantity, status,
                                                 expires_at, reference_type, reference_id, status_changed_at)
      values (p_product_id, v_res.business_date, v_res.zone_id, v_res.batch_id, v_res.quantity - v_take, 'released',
              null, 'order', p_order_id, now());
    end if;
    update public.inventory_reservations set quantity = v_take, status = 'consumed', status_changed_at = now() where id = v_res.id;
    v_remaining := v_remaining - v_take;
  end loop;
  if v_remaining > 0 then
    raise exception 'Not enough received stock to pack this quantity. Pack less (the rest is refunded) or wait for the goods receipt.'
      using errcode = 'PT409';
  end if;

  -- 3. Anything still held for this product is no longer needed.
  update public.inventory_reservations set status = 'released', status_changed_at = now()
   where reference_type = 'order' and reference_id = p_order_id and product_id = p_product_id and status = 'active';
end;
$$;
revoke all on function private.consume_order_stock(uuid, uuid, numeric) from public, anon, authenticated;

-- Packing (decision 40). p_lines: [{ orderItemId, packedQuantity }] for every line.
create function public.admin_pack_order(p_order_id uuid, p_lines jsonb, p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_packed integer;
  v_shortfall bigint := 0;
  v_any boolean := false;
  v_product record;
  v_refund jsonb;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if v_order.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if v_order.status not in ('confirmed', 'processing') then
    raise exception 'Only confirmed or picking orders can be packed' using errcode = 'PT409';
  end if;
  if private.has_open_payment_exception(p_order_id) then
    raise exception 'Resolve the open payment exception on this order first' using errcode = 'PT409';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array'
     or jsonb_array_length(p_lines) <> (select count(*) from public.order_items where order_id = p_order_id) then
    raise exception 'Give a packed quantity for every line' using errcode = 'PT422', detail = 'lines';
  end if;

  perform private.lock_products(array(select i.product_id from public.order_items i where i.order_id = p_order_id));

  for v_item in select i.* from public.order_items i where i.order_id = p_order_id order by i.line_number loop
    select (e ->> 'packedQuantity')::integer into v_packed from jsonb_array_elements(p_lines) e
    where e ->> 'orderItemId' = v_item.id::text;
    if v_packed is null or v_packed < 0 or v_packed > v_item.quantity then
      raise exception 'Packed quantity for % must be 0 to %', v_item.product_name_snapshot, v_item.quantity
        using errcode = 'PT422', detail = 'lines';
    end if;
    v_any := v_any or v_packed > 0;
    insert into public.order_packing_lines (order_item_id, order_id, packed_quantity, shortfall_paise, packed_by)
    values (v_item.id, p_order_id, v_packed, (v_item.quantity - v_packed) * v_item.unit_price_paise, (select auth.uid()));
    v_shortfall := v_shortfall + (v_item.quantity - v_packed) * v_item.unit_price_paise;
  end loop;
  if not v_any then
    raise exception 'Nothing was packed. Cancel the order instead.' using errcode = 'PT409';
  end if;

  for v_product in
    select i.product_id, sum(i.pack_quantity_snapshot * pl.packed_quantity) as qty
    from public.order_items i join public.order_packing_lines pl on pl.order_item_id = i.id
    where i.order_id = p_order_id group by i.product_id order by i.product_id
  loop
    perform private.consume_order_stock(p_order_id, v_product.product_id, v_product.qty);
  end loop;

  update public.orders
     set status = 'packed', packed_at = now(), packed_by = (select auth.uid()), fulfilment_adjustment_paise = v_shortfall
   where id = p_order_id;
  perform private.add_order_history(p_order_id, v_order.status, 'packed', v_order.payment_status, v_order.payment_status,
    'admin', case when v_shortfall > 0 then 'packed short: missing items removed' else 'packed' end);

  if v_shortfall > 0 and v_order.payment_status in ('captured', 'partially_refunded') then
    v_refund := private.create_refund(p_order_id, v_shortfall, 'Items not available at packing (no substitution)',
                                      'shortfall:' || p_order_id::text, 'shortfall');
  end if;
  return jsonb_build_object('orderId', p_order_id, 'status', 'packed', 'shortfallPaise', v_shortfall,
                            'refundId', v_refund ->> 'refundId');
end;
$$;

-- -----------------------------------------------------------------------------
-- Dispatch (WEB_ADMIN §14)
-- -----------------------------------------------------------------------------
create function private.revoke_delivery_codes(p_order_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.delivery_otps set status = 'revoked' where order_id = p_order_id and status = 'active';
$$;
revoke all on function private.revoke_delivery_codes(uuid) from public, anon, authenticated;

create function public.admin_dispatch_board(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  -- Customer addresses (PII): no viewer (as for orders).
  if not private.has_any_role(array['super_admin', 'operations_admin', 'dispatch_admin']::public.app_role[]) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  return jsonb_build_object(
    'riders', coalesce((
      select jsonb_agg(jsonb_build_object('userId', sp.user_id, 'name', sp.full_name) order by sp.full_name)
      from public.staff_profiles sp
      where sp.is_active and exists (select 1 from public.user_roles ur where ur.user_id = sp.user_id and ur.role = 'rider')), '[]'::jsonb),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'orderNumber', o.order_number, 'status', o.status, 'version', o.version,
        'slot', to_char(o.slot_starts_at, 'HH24:MI') || '-' || to_char(o.slot_ends_at, 'HH24:MI'),
        'zone', z.name, 'locality', o.shipping_address_snapshot ->> 'locality',
        'line1', o.shipping_address_snapshot ->> 'line1',
        'itemCount', (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id),
        'totalPaise', o.total_paise, 'paymentMethod', o.payment_method,
        'assignment', (select jsonb_build_object('id', a.id, 'status', a.status, 'riderUserId', a.rider_user_id,
                                                 'riderName', sp.full_name, 'failedReason', a.failed_reason,
                                                 'deliveredAt', a.delivered_at, 'failedAt', a.failed_at)
                       from public.delivery_assignments a left join public.staff_profiles sp on sp.user_id = a.rider_user_id
                       where a.order_id = o.id and a.status <> 'reassigned' order by a.assigned_at desc limit 1))
        order by o.slot_starts_at, o.placed_at)
      from public.orders o join public.service_zones z on z.id = o.zone_id
      where o.delivery_date = p_date and o.status in ('packed', 'out_for_delivery', 'delivered', 'delivery_failed', 'returned')), '[]'::jsonb));
end;
$$;

create function public.admin_assign_delivery(p_order_id uuid, p_rider_user_id uuid, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_id uuid;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin', 'dispatch_admin']::public.app_role[], p_request_id);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if v_order.status not in ('packed', 'delivery_failed') then
    raise exception 'Only packed orders (or failed deliveries) can be assigned' using errcode = 'PT409';
  end if;
  if not private.is_active_rider(p_rider_user_id) then
    raise exception 'Choose an active rider' using errcode = 'PT422', detail = 'riderUserId';
  end if;
  if exists (select 1 from public.delivery_assignments where order_id = p_order_id and status = 'out_for_delivery') then
    raise exception 'The order is out for delivery; the rider must finish or fail it first' using errcode = 'PT409';
  end if;
  update public.delivery_assignments set status = 'reassigned', closed_at = now()
   where order_id = p_order_id and status = 'assigned';
  perform private.revoke_delivery_codes(p_order_id);
  insert into public.delivery_assignments (order_id, rider_user_id, cod_due_paise, assigned_by)
  values (p_order_id, p_rider_user_id,
          case when v_order.payment_method = 'cod' and v_order.payment_status = 'cash_due'
               then v_order.total_paise - v_order.fulfilment_adjustment_paise else 0 end,
          (select auth.uid()))
  returning id into v_id;
  perform private.add_order_history(p_order_id, v_order.status, v_order.status, v_order.payment_status, v_order.payment_status,
    'admin', 'assigned to rider');
  return jsonb_build_object('assignmentId', v_id, 'orderId', p_order_id);
end;
$$;

-- Failed delivery → returned: stock back, paid orders refunded (decision 41).
create function public.admin_return_order(p_order_id uuid, p_reason text, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_cfg jsonb := private.checkout_config();
  v_order public.orders%rowtype;
  v_res record;
  v_new public.payment_status;
  v_refund jsonb;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin', 'dispatch_admin']::public.app_role[], p_request_id, v_reason);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if v_order.status <> 'delivery_failed' then
    raise exception 'Only failed deliveries can be returned' using errcode = 'PT409';
  end if;
  update public.delivery_assignments set status = 'reassigned', closed_at = now()
   where order_id = p_order_id and status = 'assigned';
  perform private.revoke_delivery_codes(p_order_id);

  for v_res in
    select r.batch_id, r.product_id, sum(r.quantity) as qty from public.inventory_reservations r
    where r.reference_type = 'order' and r.reference_id = p_order_id and r.status = 'consumed'
    group by r.batch_id, r.product_id
  loop
    insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta, reason, reference_type,
                                            reference_id, request_id, created_by)
    values (v_res.batch_id, v_res.product_id, 'return_to_stock', v_res.qty, left('returned: ' || v_reason, 500), 'order',
            p_order_id, private.current_request_id(), (select auth.uid()));
  end loop;

  v_new := case when v_order.payment_status = 'cash_due' then 'voided' else v_order.payment_status end;
  update public.orders set status = 'returned', returned_at = now(), payment_status = v_new where id = p_order_id;
  perform private.add_order_history(p_order_id, 'delivery_failed', 'returned', v_order.payment_status, v_new, 'admin', v_reason);
  if v_new in ('captured', 'partially_refunded') and (v_cfg #>> '{refund,autoRefundOnCancellation}')::boolean then
    v_refund := private.create_refund(p_order_id, null, 'Order returned: ' || v_reason, 'return:' || p_order_id::text, 'return');
  end if;
  return jsonb_build_object('orderId', p_order_id, 'status', 'returned', 'refundId', v_refund ->> 'refundId');
end;
$$;

-- -----------------------------------------------------------------------------
-- Rider route (ARCH §5.3): own active assignments only.
-- -----------------------------------------------------------------------------
create function public.rider_deliveries()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.is_active_rider(v_uid) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'assignmentId', a.id, 'status', a.status, 'orderId', o.id, 'orderNumber', o.order_number,
      'customerName', o.shipping_address_snapshot ->> 'recipientName',
      'phone', o.shipping_address_snapshot ->> 'contactPhone',
      'address', jsonb_build_object('line1', o.shipping_address_snapshot ->> 'line1', 'line2', o.shipping_address_snapshot ->> 'line2',
                                    'landmark', o.shipping_address_snapshot ->> 'landmark',
                                    'locality', o.shipping_address_snapshot ->> 'locality',
                                    'city', o.shipping_address_snapshot ->> 'city', 'pinCode', o.shipping_address_snapshot ->> 'pinCode'),
      'itemCount', (select coalesce(sum(pl.packed_quantity), 0) from public.order_packing_lines pl where pl.order_id = o.id),
      'deliveryDate', o.delivery_date,
      'slot', to_char(o.slot_starts_at, 'HH24:MI') || '-' || to_char(o.slot_ends_at, 'HH24:MI'),
      'codDuePaise', a.cod_due_paise, 'codCollectedPaise', a.cod_collected_paise, 'failedReason', a.failed_reason,
      'deliveredAt', a.delivered_at)
      order by o.delivery_date, o.slot_starts_at, a.sequence nulls last, a.assigned_at)
    from public.delivery_assignments a join public.orders o on o.id = a.order_id
    where a.rider_user_id = v_uid
      and (a.status in ('assigned', 'out_for_delivery')
           or (a.status in ('delivered', 'failed') and coalesce(a.delivered_at, a.failed_at) >= now() - interval '18 hours'))), '[]'::jsonb);
end;
$$;

create function public.rider_mark_out_for_delivery(p_assignment_id uuid, p_request_id text default null)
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
  update public.delivery_assignments set status = 'out_for_delivery', out_at = now() where id = v_a.id;
  update public.orders set status = 'out_for_delivery' where id = v_order.id;
  perform private.add_order_history(v_order.id, v_order.status, 'out_for_delivery', v_order.payment_status,
                                    v_order.payment_status, 'rider', 'out for delivery');
  return jsonb_build_object('assignmentId', v_a.id, 'status', 'out_for_delivery');
end;
$$;

-- -----------------------------------------------------------------------------
-- Delivery code (ADR-0010/0015)
-- -----------------------------------------------------------------------------
create function private.delivery_otp_key()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_key text := (select decrypted_secret from vault.decrypted_secrets where name = 'samkrushi_delivery_otp_key');
begin
  if v_key is null or char_length(v_key) < 16 then
    raise exception 'delivery_code_unavailable' using errcode = 'PT503';
  end if;
  return v_key;
end;
$$;
revoke all on function private.delivery_otp_key() from public, anon, authenticated;

create function private.delivery_otp_hmac(p_code text, p_order_id uuid, p_key text)
returns text
language sql
immutable
security definer
set search_path = ''
as $$
  select encode(extensions.hmac(p_order_id::text || ':' || p_code, p_key, 'sha256'), 'hex');
$$;
revoke all on function private.delivery_otp_hmac(text, uuid, text) from public, anon, authenticated;

-- Code expiry: end of the later of the delivery date and today (IST).
create function private.delivery_otp_expiry(p_delivery_date date)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select ((greatest(p_delivery_date, public.current_business_date()) + 1)::timestamp at time zone 'Asia/Kolkata');
$$;
revoke all on function private.delivery_otp_expiry(date) from public, anon, authenticated;

-- get-delivery-otp (customer JWT): the SAME code on every view until used,
-- expired, locked or revoked; then a new one.
create function public.customer_get_delivery_otp(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_order public.orders%rowtype;
  v_a public.delivery_assignments%rowtype;
  v_otp public.delivery_otps%rowtype;
  v_policy jsonb := private.setting_value('delivery.otp_policy');
  v_key text;
  v_len integer;
  v_code text;
begin
  select * into v_order from public.orders where id = p_order_id and user_id = v_uid for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  select * into v_a from public.delivery_assignments
   where order_id = p_order_id and status in ('assigned', 'out_for_delivery');
  if v_a.id is null or v_order.status not in ('packed', 'out_for_delivery', 'delivery_failed') then
    raise exception 'delivery_code_not_available' using errcode = 'PT409';
  end if;
  if v_policy is null or not private.valid_checkout_setting('delivery.otp_policy', v_policy) then
    raise exception 'delivery_code_unavailable' using errcode = 'PT503';
  end if;
  v_key := private.delivery_otp_key();
  v_len := (v_policy ->> 'length')::integer;

  update public.delivery_otps set status = 'expired'
   where order_id = p_order_id and status = 'active' and expires_at <= now();
  select * into v_otp from public.delivery_otps where order_id = p_order_id and status = 'active' for update;
  if v_otp.id is not null and v_otp.assignment_id <> v_a.id then
    update public.delivery_otps set status = 'revoked' where id = v_otp.id;
    v_otp := null;
  end if;

  if v_otp.id is null then
    v_code := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % (10 ^ v_len)::bigint)::text, v_len, '0');
    insert into public.delivery_otps (order_id, assignment_id, code_encrypted, code_hmac, max_attempts, expires_at, view_count, last_viewed_at)
    values (p_order_id, v_a.id, extensions.pgp_sym_encrypt(v_code, v_key), private.delivery_otp_hmac(v_code, p_order_id, v_key),
            (v_policy ->> 'maxAttempts')::integer, private.delivery_otp_expiry(v_order.delivery_date), 1, now())
    returning * into v_otp;
  else
    v_code := extensions.pgp_sym_decrypt(v_otp.code_encrypted, v_key);
    update public.delivery_otps set view_count = view_count + 1, last_viewed_at = now() where id = v_otp.id;
  end if;
  return jsonb_build_object('code', v_code, 'expiresAt', v_otp.expires_at, 'length', v_len);
end;
$$;

-- Rider confirms delivery with the code (and COD). Wrong codes are counted
-- and committed (no exception), so the lockout cannot be bypassed.
create function public.rider_confirm_delivery(p_assignment_id uuid, p_code text, p_cod_collected_paise bigint default null,
                                              p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_rider(p_request_id);
  v_a public.delivery_assignments%rowtype;
  v_order public.orders%rowtype;
  v_otp public.delivery_otps%rowtype;
  v_key text := private.delivery_otp_key();
  v_new public.payment_status;
begin
  select * into v_a from public.delivery_assignments where id = p_assignment_id and rider_user_id = v_uid for update;
  if v_a.id is null then raise exception 'delivery not found' using errcode = 'PT404'; end if;
  if v_a.status <> 'out_for_delivery' then raise exception 'Mark the order out for delivery first' using errcode = 'PT409'; end if;
  select * into v_order from public.orders where id = v_a.order_id for update;

  update public.delivery_otps set status = 'expired' where order_id = v_order.id and status = 'active' and expires_at <= now();
  select * into v_otp from public.delivery_otps
   where order_id = v_order.id and assignment_id = v_a.id and status = 'active' for update;
  if v_otp.id is null then
    return jsonb_build_object('result', 'no_code');
  end if;
  if p_code is null or p_code !~ '^[0-9]{4,6}$'
     or private.delivery_otp_hmac(p_code, v_order.id, v_key) <> v_otp.code_hmac then
    update public.delivery_otps
       set attempts = attempts + 1,
           status = case when attempts + 1 >= max_attempts then 'locked'::public.delivery_otp_status else status end
     where id = v_otp.id;
    return jsonb_build_object('result', case when v_otp.attempts + 1 >= v_otp.max_attempts then 'locked' else 'wrong_code' end,
                              'attemptsLeft', greatest(0, v_otp.max_attempts - v_otp.attempts - 1));
  end if;
  if v_a.cod_due_paise > 0 and p_cod_collected_paise is distinct from v_a.cod_due_paise then
    return jsonb_build_object('result', 'cod_mismatch', 'codDuePaise', v_a.cod_due_paise);
  end if;

  update public.delivery_otps set status = 'used', used_at = now() where id = v_otp.id;
  update public.delivery_assignments
     set status = 'delivered', delivered_at = now(), proof_type = 'otp', closed_at = now(),
         cod_collected_paise = case when v_a.cod_due_paise > 0 then p_cod_collected_paise end
   where id = v_a.id;
  v_new := case when v_order.payment_status = 'cash_due' then 'cash_collected' else v_order.payment_status end;
  update public.orders set status = 'delivered', delivered_at = now(), payment_status = v_new where id = v_order.id;
  perform private.add_order_history(v_order.id, v_order.status, 'delivered', v_order.payment_status, v_new, 'rider',
                                    'delivered (code verified)');
  return jsonb_build_object('result', 'delivered', 'orderId', v_order.id);
end;
$$;

create function public.rider_mark_failed(p_assignment_id uuid, p_reason text, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_rider(p_request_id);
  v_reason text := private.require_reason(p_reason);
  v_a public.delivery_assignments%rowtype;
  v_order public.orders%rowtype;
begin
  select * into v_a from public.delivery_assignments where id = p_assignment_id and rider_user_id = v_uid for update;
  if v_a.id is null then raise exception 'delivery not found' using errcode = 'PT404'; end if;
  if v_a.status <> 'out_for_delivery' then raise exception 'Only a delivery in progress can fail' using errcode = 'PT409'; end if;
  select * into v_order from public.orders where id = v_a.order_id for update;
  update public.delivery_assignments set status = 'failed', failed_at = now(), failed_reason = left(v_reason, 300), closed_at = now()
   where id = v_a.id;
  perform private.revoke_delivery_codes(v_order.id);
  update public.orders set status = 'delivery_failed' where id = v_order.id;
  perform private.add_order_history(v_order.id, v_order.status, 'delivery_failed', v_order.payment_status,
                                    v_order.payment_status, 'rider', v_reason);
  return jsonb_build_object('assignmentId', v_a.id, 'status', 'failed');
end;
$$;

-- Customer order status gains fulfilment info (rider first name, code availability).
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
  return private.order_status_payload(p_order_id) || jsonb_build_object('fulfilment', jsonb_build_object(
    'riderName', v_rider,
    'assignmentStatus', v_a.status,
    'codeAvailable', v_a.id is not null and v_status in ('packed', 'out_for_delivery', 'delivery_failed'),
    'adjustmentPaise', (select fulfilment_adjustment_paise from public.orders where id = p_order_id)));
end;
$$;

-- ------------------------------------------------------------------ grants
revoke all on function public.admin_picking_queue(date), public.admin_start_picking(uuid, integer, text),
  public.admin_pack_order(uuid, jsonb, integer, text), public.admin_dispatch_board(date),
  public.admin_assign_delivery(uuid, uuid, text), public.admin_return_order(uuid, text, text),
  public.rider_deliveries(), public.rider_mark_out_for_delivery(uuid, text),
  public.rider_confirm_delivery(uuid, text, bigint, text), public.rider_mark_failed(uuid, text, text),
  public.customer_get_delivery_otp(uuid) from public, anon;
grant execute on function public.admin_picking_queue(date), public.admin_start_picking(uuid, integer, text),
  public.admin_pack_order(uuid, jsonb, integer, text), public.admin_dispatch_board(date),
  public.admin_assign_delivery(uuid, uuid, text), public.admin_return_order(uuid, text, text),
  public.rider_deliveries(), public.rider_mark_out_for_delivery(uuid, text),
  public.rider_confirm_delivery(uuid, text, bigint, text), public.rider_mark_failed(uuid, text, text),
  public.customer_get_delivery_otp(uuid) to authenticated;

revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
revoke truncate on all tables in schema public from anon, authenticated, service_role;
