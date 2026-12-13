-- M2-2 step 2.5 (ADR-0018 §5): Customers list and detail for staff.
-- Read-only RPCs for the roles in private.can_read_customers() (super_admin,
-- operations_admin, finance_admin, support_agent). A customer is a profile with the customer
-- role. Family members are never returned (M2 spec §3.5, decision 64). Support chats are
-- returned only to the roles that work support (private.can_work_support()).

-- Customer state for staff: deleted (anonymised), deletion requested (an open request) or active.
create function private.customer_status(p_user uuid, p_anonymised_at timestamptz)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_anonymised_at is not null then 'deleted'
    when exists (
      select 1 from public.account_deletion_requests d
       where d.user_id = p_user and d.status in ('requested', 'processing')
    ) then 'deletion_requested'
    else 'active'
  end
$$;

-- Value of a customer's delivered orders, as Reports count net sales: the order total less
-- items not packed, less processed refunds other than shortfall refunds.
create function private.customer_delivered_paise(p_user uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select (
    coalesce((select sum(o.total_paise - o.fulfilment_adjustment_paise)
                from public.orders o
               where o.user_id = p_user and o.status = 'delivered'), 0)
    - coalesce((select sum(r.amount_paise)
                  from public.refunds r
                  join public.orders o on o.id = r.order_id
                 where o.user_id = p_user and o.status = 'delivered'
                   and r.status = 'processed' and r.source <> 'shortfall'), 0)
  )::bigint
$$;

revoke all on function private.customer_status(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.customer_delivered_paise(uuid) from public, anon, authenticated;

create function public.admin_list_customers(
  p_search text default null,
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
  v_search text := nullif(left(btrim(coalesce(p_search, '')), 80), '');
  v_like text;
  v_digits text;
  v_page integer := greatest(1, coalesce(p_page, 1));
  v_size integer := least(100, greatest(1, coalesce(p_page_size, 25)));
  v_result jsonb;
begin
  if not private.can_read_customers() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;

  if v_search is not null then
    -- The caller's text is matched literally: LIKE wildcards are escaped.
    v_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    -- Phone search needs at least 4 digits and nothing but digits, spaces and a leading +.
    v_digits := case
      when v_search ~ '^\+?[0-9 ]+$' and char_length(regexp_replace(v_search, '[^0-9]', '', 'g')) >= 4
        then regexp_replace(v_search, '[^0-9]', '', 'g')
    end;
  end if;

  with customers as (
    select pf.id, pf.full_name, pf.phone_e164, pf.created_at, pf.anonymised_at
      from public.profiles pf
     where exists (select 1 from public.user_roles ur where ur.user_id = pf.id and ur.role = 'customer')
  ),
  matched as (
    select c.*
      from customers c
     where v_search is null
        or coalesce(c.full_name, '') ilike v_like
        or (
          v_digits is not null
          and regexp_replace(coalesce(c.phone_e164, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
        )
  ),
  with_last as (
    select m.*, lo.id as last_order_id, lo.order_number as last_order_number,
           lo.placed_at as last_order_at, lo.status as last_order_status
      from matched m
      left join lateral (
        select o.id, o.order_number, o.placed_at, o.status
          from public.orders o
         where o.user_id = m.id
         order by o.placed_at desc
         limit 1
      ) lo on true
  ),
  page as (
    select w.*
      from with_last w
     order by w.last_order_at desc nulls last, w.created_at desc, w.id
     offset (v_page - 1) * v_size
     limit v_size
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id,
               'name', p.full_name,
               'phone', p.phone_e164,
               'since', p.created_at,
               'area', (
                 select a.locality from public.customer_addresses a
                  where a.user_id = p.id and a.archived_at is null
                  order by a.is_default desc, a.updated_at desc
                  limit 1
               ),
               'orderCount', (select count(*) from public.orders o where o.user_id = p.id),
               'lastOrder', case when p.last_order_id is null then null else jsonb_build_object(
                 'id', p.last_order_id,
                 'orderNumber', p.last_order_number,
                 'placedAt', p.last_order_at,
                 'status', p.last_order_status
               ) end,
               'status', private.customer_status(p.id, p.anonymised_at)
             ) order by p.last_order_at desc nulls last, p.created_at desc, p.id)
        from page p
    ), '[]'::jsonb),
    'pagination', jsonb_build_object(
      'page', v_page,
      'pageSize', v_size,
      'totalItems', (select count(*) from matched),
      'totalPages', ceil((select count(*) from matched)::numeric / v_size)::integer
    ),
    -- Over all customers, whatever the search.
    'summary', jsonb_build_object(
      'total', (select count(*) from customers),
      'newThisWeek', (select count(*) from customers c where c.created_at >= now() - interval '7 days'),
      'orderedLast30Days', (
        select count(distinct o.user_id)
          from public.orders o
          join customers c on c.id = o.user_id
         where o.confirmed_at is not null and o.placed_at >= now() - interval '30 days'
      )
    )
  )
  into v_result;

  return v_result;
end;
$$;

comment on function public.admin_list_customers(text, integer, integer) is
  'Customers for staff, last order first, with order counts (ADR-0018 §5). No family data.';

create function public.admin_get_customer(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
begin
  if not private.can_read_customers() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;

  select pf.* into v_profile
    from public.profiles pf
   where pf.id = p_customer_id
     and exists (select 1 from public.user_roles ur where ur.user_id = pf.id and ur.role = 'customer');
  if not found then
    raise exception 'customer not found' using errcode = 'PT404';
  end if;

  return jsonb_build_object(
    'id', v_profile.id,
    'name', v_profile.full_name,
    'phone', v_profile.phone_e164,
    'since', v_profile.created_at,
    'anonymisedAt', v_profile.anonymised_at,
    'lastSignInAt', (select u.last_sign_in_at from auth.users u where u.id = v_profile.id),
    'status', private.customer_status(v_profile.id, v_profile.anonymised_at),
    'deletion', (
      select jsonb_build_object('status', d.status, 'createdAt', d.created_at, 'completedAt', d.completed_at)
        from public.account_deletion_requests d
       where d.user_id = v_profile.id
       order by d.created_at desc
       limit 1
    ),
    -- Devices with notifications allowed (active push tokens), by platform.
    'pushPlatforms', coalesce((
      select jsonb_agg(distinct t.platform order by t.platform)
        from public.notification_tokens t
       where t.user_id = v_profile.id and t.is_active
    ), '[]'::jsonb),
    'orderStats', (
      select jsonb_build_object(
               'total', count(*),
               'delivered', count(*) filter (where o.status = 'delivered'),
               'cancelled', count(*) filter (where o.status = 'cancelled'),
               'lastPlacedAt', max(o.placed_at),
               'deliveredPaise', private.customer_delivered_paise(v_profile.id)
             )
        from public.orders o
       where o.user_id = v_profile.id
    ),
    'recentOrders', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', o.id,
               'orderNumber', o.order_number,
               'status', o.status,
               'paymentStatus', o.payment_status,
               'totalPaise', o.total_paise,
               'deliveryDate', o.delivery_date,
               'slotStartsAt', o.slot_starts_at,
               'slotEndsAt', o.slot_ends_at,
               'placedAt', o.placed_at
             ) order by o.placed_at desc)
        from (
          select * from public.orders o2
           where o2.user_id = v_profile.id
           order by o2.placed_at desc
           limit 10
        ) o
    ), '[]'::jsonb),
    'addresses', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id,
               'label', a.label,
               'line', concat_ws(', ', a.line1, nullif(a.line2, ''), nullif(a.landmark, '')),
               'locality', a.locality,
               'city', a.city,
               'pinCode', a.pin_code,
               'isDefault', a.is_default
             ) order by a.is_default desc, a.updated_at desc)
        from public.customer_addresses a
       where a.user_id = v_profile.id and a.archived_at is null
    ), '[]'::jsonb),
    -- Support chats only for the roles that work support; null for the others.
    'supportTickets', case when private.can_work_support() then coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id,
               'ticketNumber', t.ticket_number,
               'topic', t.topic,
               'status', t.status,
               'orderNumber', t.order_number,
               'lastMessageAt', t.last_message_at
             ) order by t.last_message_at desc)
        from (
          select st.*, o.order_number
            from public.support_tickets st
            left join public.orders o on o.id = st.order_id
           where st.user_id = v_profile.id
           order by st.last_message_at desc
           limit 10
        ) t
    ), '[]'::jsonb) end
  );
end;
$$;

comment on function public.admin_get_customer(uuid) is
  'One customer for staff: profile, addresses, recent orders, support chats for support roles and deletion state (ADR-0018 §5). No family data.';

revoke all on function public.admin_list_customers(text, integer, integer) from public, anon;
revoke all on function public.admin_get_customer(uuid) from public, anon;
grant execute on function public.admin_list_customers(text, integer, integer) to authenticated;
grant execute on function public.admin_get_customer(uuid) to authenticated;
