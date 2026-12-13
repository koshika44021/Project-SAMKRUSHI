-- M2-2 step 2.8 (ADR-0018 §9): the Payments and Refunds tabs of Payments & refunds.
-- Read-only lists for super_admin and finance_admin (private.can_read_payments()), with
-- status filters, counts per status, a summary for the KPI cards and links to the orders.
-- Actions stay where they are: payment exceptions, and refunds from the order page.

create function public.admin_list_payments(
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
               'status', x.status,
               'amountPaise', x.amount_paise,
               'capturedPaise', x.captured_amount_paise,
               'refundedPaise', x.refunded_amount_paise,
               'providerPaymentId', x.provider_payment_id,
               'capturedAt', x.captured_at,
               'createdAt', x.created_at
             ) order by x.created_at desc, x.id)
        from (
          select p.*, o.order_number
            from public.payments p
            join public.orders o on o.id = p.order_id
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

comment on function public.admin_list_payments(text, integer, integer) is
  'Online payments for the Payments tab, newest first, with counts and a 7-day summary (ADR-0018 §9).';

create function public.admin_list_refunds(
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
          select r.*, o.order_number, sp.full_name as requested_by_name
            from public.refunds r
            join public.orders o on o.id = r.order_id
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

comment on function public.admin_list_refunds(text, integer, integer) is
  'Refunds for the Refunds tab, newest first, with counts and the open total (ADR-0018 §9).';

revoke all on function public.admin_list_payments(text, integer, integer) from public, anon;
revoke all on function public.admin_list_refunds(text, integer, integer) from public, anon;
grant execute on function public.admin_list_payments(text, integer, integer) to authenticated;
grant execute on function public.admin_list_refunds(text, integer, integer) to authenticated;
