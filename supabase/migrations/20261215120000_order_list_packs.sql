-- M2-5 step 5.4 (ADR-0021 §5; design m2-app 13): My orders shows each order's
-- packs. Replaces public.customer_order_list (20261202090100_checkout_rpcs.sql)
-- to add `packs` (type, name and item count, in label order; empty for orders
-- from before packs) and `deliveredAt`. Same signature, grants and rules: the
-- caller's own orders only, newest first.
create or replace function public.customer_order_list(p_group text default 'all', p_limit integer default 30, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.has_role('customer') then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  if p_group not in ('all', 'active', 'delivered', 'cancelled') then
    raise exception 'group must be all, active, delivered or cancelled' using errcode = 'PT422';
  end if;
  return coalesce((
    select jsonb_agg(x.row order by x.placed_at desc)
    from (
      select o.placed_at, jsonb_build_object(
        'id', o.id, 'orderNumber', o.order_number, 'status', o.status, 'paymentStatus', o.payment_status,
        'paymentMethod', o.payment_method, 'totalPaise', o.total_paise,
        'delivery', jsonb_build_object('date', o.delivery_date, 'startsAt', to_char(o.slot_starts_at, 'HH24:MI'),
                                       'endsAt', to_char(o.slot_ends_at, 'HH24:MI')),
        'placedAt', o.placed_at, 'cancelledAt', o.cancelled_at, 'deliveredAt', o.delivered_at,
        'itemCount', (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id),
        'imageKeys', coalesce((select jsonb_agg(k) from (
            select private.product_image_key(i.product_id) as k from public.order_items i
            where i.order_id = o.id order by i.line_number limit 4) keys where k is not null), '[]'::jsonb),
        'packs', coalesce((select jsonb_agg(jsonb_build_object(
            'packType', dp.day_pack_code, 'name', dp.name_snapshot, 'itemCount', dp.item_count)
            order by dp.position)
          from public.order_day_packs dp where dp.order_id = o.id), '[]'::jsonb),
        'refundStatus', (select r.status from public.refunds r where r.order_id = o.id order by r.created_at desc limit 1)
      ) as row
      from public.orders o
      where o.user_id = v_uid
        and (p_group = 'all'
             or (p_group = 'active' and o.status not in ('delivered', 'cancelled', 'returned'))
             or (p_group = 'delivered' and o.status = 'delivered')
             or (p_group = 'cancelled' and o.status in ('cancelled', 'returned')))
      order by o.placed_at desc
      limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)
    ) x), '[]'::jsonb);
end;
$$;
