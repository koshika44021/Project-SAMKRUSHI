-- =============================================================================
-- Release m2, M2-5 step 5.5 (ADR-0021 §6; designs m2-admin 06, 08, 09, 10):
-- packs in picking, packing, labels, dispatch and the rider route.
--   1. admin_picking_queue: each order's packs and each line's pack; the
--      customer and area for the staff who pack (not for the viewer).
--   2. admin_packing_progress: per slot, the packs to pack, packed and short,
--      and the pick list (totals per product, with how much is packed).
--   3. admin_pack_labels: one label per pack ("label n of N").
--   4. admin_dispatch_board and rider_deliveries: each order's packs.
-- Packing itself is unchanged: admin_pack_order works per order item.
-- Orders from before packs have no day packs; they count as one pack here.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Picking queue (replaces 20261203090100_fulfilment_rpcs.sql)
-- -----------------------------------------------------------------------------
create or replace function public.admin_picking_queue(p_date date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  -- Customer name and area (PII) for the packing panel and labels only.
  v_packer boolean := private.has_any_role(array['super_admin', 'operations_admin']::public.app_role[]);
begin
  if not private.has_any_role(array['super_admin', 'operations_admin', 'viewer']::public.app_role[]) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'orderNumber', o.order_number, 'status', o.status, 'version', o.version,
      'slot', to_char(o.slot_starts_at, 'HH24:MI') || '-' || to_char(o.slot_ends_at, 'HH24:MI'),
      'zone', z.name, 'paymentMethod', o.payment_method, 'paymentStatus', o.payment_status,
      'customerName', case when v_packer then o.shipping_address_snapshot ->> 'recipientName' end,
      'locality', case when v_packer then o.shipping_address_snapshot ->> 'locality' end,
      'packs', coalesce((select jsonb_agg(jsonb_build_object(
                           'packType', dp.day_pack_code, 'name', dp.name_snapshot,
                           'position', dp.position, 'itemCount', dp.item_count) order by dp.position)
                         from public.order_day_packs dp where dp.order_id = o.id), '[]'::jsonb),
      'lines', (select jsonb_agg(jsonb_build_object(
                  'orderItemId', i.id, 'productId', i.product_id, 'productName', i.product_name_snapshot,
                  'skuCode', i.sku_code_snapshot, 'skuLabel', i.sku_label_snapshot, 'quantity', i.quantity,
                  'unitPricePaise', i.unit_price_paise, 'packType', dp.day_pack_code,
                  'imageKey', private.product_image_key(i.product_id),
                  'batches', coalesce((select jsonb_agg(distinct b.batch_code) from public.inventory_reservations r
                                       join public.product_batches b on b.id = r.batch_id
                                       where r.reference_type = 'order' and r.reference_id = o.id
                                         and r.product_id = i.product_id and r.status = 'active'), '[]'::jsonb),
                  'awaitingReceipt', exists (select 1 from public.inventory_reservations r
                                             where r.reference_type = 'order' and r.reference_id = o.id
                                               and r.product_id = i.product_id and r.status = 'active' and r.batch_id is null))
                order by dp.position nulls first, i.line_number)
                from public.order_items i left join public.order_day_packs dp on dp.id = i.order_day_pack_id
                where i.order_id = o.id))
      order by o.slot_starts_at, o.placed_at)
    from public.orders o join public.service_zones z on z.id = o.zone_id
    where o.delivery_date = p_date and o.status in ('confirmed', 'processing')
      and not private.has_open_payment_exception(o.id)), '[]'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Packing progress and the pick list per slot (design 08)
-- -----------------------------------------------------------------------------
-- Every order of the date that was paid or confirmed for cash (not pending
-- payment, not cancelled). Packed = packed or later. A pack is short when one
-- of its lines was packed below the ordered quantity. Quantities are decimal
-- strings in the size's base unit.
create function public.admin_packing_progress(p_date date)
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
    with o as (
      select o.id, o.packed_at, o.slot_starts_at,
             to_char(o.slot_starts_at, 'HH24:MI') || '-' || to_char(o.slot_ends_at, 'HH24:MI') as slot,
             o.status not in ('confirmed', 'processing') as packed
        from public.orders o
       where o.delivery_date = p_date
         and o.status in ('confirmed', 'processing', 'packed', 'out_for_delivery', 'delivered', 'delivery_failed', 'returned')
    ),
    l as (
      select o.slot, o.packed, o.id as order_id, coalesce(i.order_day_pack_id, o.id) as unit_id,
             i.product_id, i.product_name_snapshot, i.base_unit_snapshot, i.pack_quantity_snapshot,
             i.quantity, i.base_quantity, pl.packed_quantity
        from o join public.order_items i on i.order_id = o.id
        left join public.order_packing_lines pl on pl.order_item_id = i.id
    ),
    s as (
      select o.slot, min(o.slot_starts_at) as starts_at, count(*) as orders,
             count(*) filter (where not o.packed) as to_pack_orders, min(o.packed_at) as started_at
        from o group by o.slot
    )
    select jsonb_agg(jsonb_build_object(
      'slot', s.slot, 'orders', s.orders, 'toPackOrders', s.to_pack_orders, 'startedAt', s.started_at,
      'packs', (select count(distinct l.unit_id) from l where l.slot = s.slot),
      'packedPacks', (select count(distinct l.unit_id) from l where l.slot = s.slot and l.packed),
      'shortPacks', (select count(distinct l.unit_id) from l
                     where l.slot = s.slot and l.packed and coalesce(l.packed_quantity, 0) < l.quantity),
      'products', (select coalesce(jsonb_agg(p.row order by p.name, p.product_id), '[]'::jsonb) from (
          select l.product_id, max(l.product_name_snapshot) as name, jsonb_build_object(
            'productId', l.product_id, 'productName', max(l.product_name_snapshot),
            'imageKey', private.product_image_key(l.product_id), 'baseUnit', max(l.base_unit_snapshot),
            'packs', count(distinct l.unit_id),
            'neededBase', trim_scale(sum(l.base_quantity))::text,
            'packedBase', trim_scale(coalesce(sum(l.packed_quantity * l.pack_quantity_snapshot) filter (where l.packed), 0))::text,
            'sizes', (select jsonb_agg(jsonb_build_object('packQuantity', trim_scale(z.pack_quantity)::text, 'quantity', z.quantity)
                                       order by z.pack_quantity)
                        from (select l2.pack_quantity_snapshot as pack_quantity, sum(l2.quantity) as quantity
                                from l l2 where l2.slot = s.slot and l2.product_id = l.product_id
                               group by l2.pack_quantity_snapshot) z),
            'batches', coalesce((select jsonb_agg(distinct b.batch_code)
                                   from public.inventory_reservations r
                                   join public.product_batches b on b.id = r.batch_id
                                  where r.reference_type = 'order' and r.status = 'active' and r.product_id = l.product_id
                                    and r.reference_id in (select o2.id from o o2 where o2.slot = s.slot and not o2.packed)),
                                '[]'::jsonb)) as row
            from l where l.slot = s.slot group by l.product_id) p))
      order by s.starts_at)
    from s), '[]'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Pack labels (ADR-0021 §6): order number, customer, area, pack, n of N, items
-- -----------------------------------------------------------------------------
-- For a delivery date (orders to pack and packed, optionally one slot) or for
-- one order. Staff who pack only: the labels carry the customer's name.
create function public.admin_pack_labels(p_date date default null, p_slot text default null, p_order_id uuid default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_any_role(array['super_admin', 'operations_admin']::public.app_role[]) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  if p_order_id is null and p_date is null then
    raise exception 'Give a delivery date or an order' using errcode = 'PT422';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'orderId', o.id, 'orderNumber', o.order_number,
      'customerName', o.shipping_address_snapshot ->> 'recipientName',
      'locality', o.shipping_address_snapshot ->> 'locality',
      'deliveryDate', o.delivery_date,
      'slot', to_char(o.slot_starts_at, 'HH24:MI') || '-' || to_char(o.slot_ends_at, 'HH24:MI'),
      'packType', dp.day_pack_code, 'packName', dp.name_snapshot,
      'position', coalesce(dp.position, 1),
      'packCount', greatest((select count(*) from public.order_day_packs x where x.order_id = o.id), 1),
      'itemCount', coalesce(dp.item_count, (select count(*) from public.order_items i where i.order_id = o.id)))
      order by o.slot_starts_at, o.placed_at, o.id, dp.position)
    from public.orders o left join public.order_day_packs dp on dp.order_id = o.id
    where (p_order_id is not null and o.id = p_order_id)
       or (p_order_id is null and o.delivery_date = p_date
           and o.status in ('confirmed', 'processing', 'packed')
           and not private.has_open_payment_exception(o.id)
           and (p_slot is null
                or to_char(o.slot_starts_at, 'HH24:MI') || '-' || to_char(o.slot_ends_at, 'HH24:MI') = p_slot))), '[]'::jsonb);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Dispatch board and rider route with packs (replace 20261203090100)
-- -----------------------------------------------------------------------------
create or replace function public.admin_dispatch_board(p_date date)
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
        'packs', coalesce((select jsonb_agg(jsonb_build_object(
                             'packType', dp.day_pack_code, 'name', dp.name_snapshot, 'itemCount', dp.item_count)
                             order by dp.position)
                           from public.order_day_packs dp where dp.order_id = o.id), '[]'::jsonb),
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

create or replace function public.rider_deliveries()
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
      'packs', coalesce((select jsonb_agg(jsonb_build_object(
                           'packType', dp.day_pack_code, 'name', dp.name_snapshot, 'itemCount', dp.item_count)
                           order by dp.position)
                         from public.order_day_packs dp where dp.order_id = o.id), '[]'::jsonb),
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

revoke all on function public.admin_packing_progress(date) from public, anon;
revoke all on function public.admin_pack_labels(date, text, uuid) from public, anon;
grant execute on function public.admin_packing_progress(date) to authenticated;
grant execute on function public.admin_pack_labels(date, text, uuid) to authenticated;
