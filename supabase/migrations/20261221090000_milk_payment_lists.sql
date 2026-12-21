-- =============================================================================
-- M2-6 step 6.3 part 2 (ADR-0022 §4, §9): the Payments and Refunds tabs list
-- milk bookings' payments and refunds next to orders'. Same as
-- 20261213160000, with the booking a row belongs to (exactly one of the order
-- and the booking is set). Read-only, super_admin and finance_admin.
-- =============================================================================

-- Trusted server code may end a booking's hold early, as it may an order's
-- (the integration tests make a hold lapse this way); every other change goes
-- through the booking functions.
grant update (hold_expires_at) on public.milk_bookings to service_role;
create or replace function public.admin_list_payments(
  p_status text default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_size integer := least(100, greatest(1, coalesce(p_page_size, 25)));
  v_status public.payment_status;
  v_total integer;
begin
  if not private.can_read_payments() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  if p_status is not null then
    if p_status not in ('pending', 'captured', 'voided', 'partially_refunded', 'refunded') then
      raise exception 'Choose a payment status' using errcode = 'PT422', detail = 'status';
    end if;
    v_status := p_status::public.payment_status;
  end if;
  select count(*) into v_total from public.payments p where v_status is null or p.status = v_status;
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id,
               'orderId', x.order_id,
               'orderNumber', x.order_number,
               'bookingId', x.milk_booking_id,
               'bookingNumber', x.booking_number,
               'status', x.status,
               'amountPaise', x.amount_paise,
               'capturedPaise', x.captured_amount_paise,
               'refundedPaise', x.refunded_amount_paise,
               'providerPaymentId', x.provider_payment_id,
               'capturedAt', x.captured_at,
               'createdAt', x.created_at
             ) order by x.created_at desc, x.id)
        from (
          select p.*, o.order_number, b.booking_number
            from public.payments p
            left join public.orders o on o.id = p.order_id
            left join public.milk_bookings b on b.id = p.milk_booking_id
           where v_status is null or p.status = v_status
           order by p.created_at desc, p.id
           offset (v_page - 1) * v_size
           limit v_size
        ) x
    ), '[]'::jsonb),
    'pagination', jsonb_build_object(
      'page', v_page, 'pageSize', v_size, 'totalItems', v_total,
      'totalPages', ceil(v_total::numeric / v_size)::integer
    ),
    'counts', coalesce((
      select jsonb_object_agg(c.status, c.n)
        from (select p.status, count(*) as n from public.payments p group by p.status) c
    ), '{}'::jsonb),
    -- Captured in the last 7 days, whatever the filter.
    'summary', (
      select jsonb_build_object(
               'capturedPaise7d', coalesce(sum(p.captured_amount_paise), 0),
               'captured7d', count(*)
             )
        from public.payments p
       where p.captured_at >= now() - interval '7 days'
    )
  );
end;
$$;

create or replace function public.admin_list_refunds(
  p_status text default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_size integer := least(100, greatest(1, coalesce(p_page_size, 25)));
  v_statuses public.refund_status[];
  v_total integer;
begin
  if not private.can_read_payments() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  -- 'open' = still with the provider or staff: requested, pending or manual review.
  v_statuses := case
    when p_status is null then null
    when p_status = 'open' then array['requested', 'pending', 'manual_review']::public.refund_status[]
    when p_status in ('requested', 'pending', 'processed', 'failed', 'cancelled', 'manual_review')
      then array[p_status::public.refund_status]
  end;
  if p_status is not null and v_statuses is null then
    raise exception 'Choose a refund status' using errcode = 'PT422', detail = 'status';
  end if;
  select count(*) into v_total from public.refunds r where v_statuses is null or r.status = any (v_statuses);
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', x.id,
               'orderId', x.order_id,
               'orderNumber', x.order_number,
               'bookingId', x.milk_booking_id,
               'bookingNumber', x.booking_number,
               'amountPaise', x.amount_paise,
               'reason', x.reason,
               'status', x.status,
               'source', x.source,
               'requestedBy', x.requested_by_name,
               'failureReason', x.failure_reason,
               'createdAt', x.created_at,
               'processedAt', x.processed_at
             ) order by x.created_at desc, x.id)
        from (
          select r.*, o.order_number, b.booking_number, sp.full_name as requested_by_name
            from public.refunds r
            left join public.orders o on o.id = r.order_id
            left join public.milk_bookings b on b.id = r.milk_booking_id
            left join public.staff_profiles sp on sp.user_id = r.requested_by
           where v_statuses is null or r.status = any (v_statuses)
           order by r.created_at desc, r.id
           offset (v_page - 1) * v_size
           limit v_size
        ) x
    ), '[]'::jsonb),
    'pagination', jsonb_build_object(
      'page', v_page, 'pageSize', v_size, 'totalItems', v_total,
      'totalPages', ceil(v_total::numeric / v_size)::integer
    ),
    'counts', coalesce((
      select jsonb_object_agg(c.status, c.n)
        from (select r.status, count(*) as n from public.refunds r group by r.status) c
    ), '{}'::jsonb),
    'summary', (
      select jsonb_build_object('open', count(*), 'openPaise', coalesce(sum(r.amount_paise), 0))
        from public.refunds r
       where r.status in ('requested', 'pending', 'manual_review')
    )
  );
end;
$$;
