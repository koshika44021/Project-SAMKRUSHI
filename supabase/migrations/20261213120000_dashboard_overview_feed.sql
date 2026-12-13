-- M2-2 step 2.6 (ADR-0018 §7): the Overview supply chart and the Recent updates feed.
-- Both are read-only and role-aware. The feed is the explicit, scoped delegation of audit
-- visibility that ADR-0005 rule 6 asks for: time, actor, entity type, action and a label,
-- only for entity types the caller's roles can view, and never the before or after values.
-- The full Audit history stays super_admin-only.

-- Farmer-confirmed supply per business date. Mass units are added up in kilograms; count
-- units (piece, bunch) can't be added to weights, so each one is totalled on its own.
create function public.dashboard_supply_series(p_end_date date, p_days integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start date;
begin
  if not private.is_dashboard_staff() or not private.can_read_supply() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  if p_end_date is null then
    raise exception 'Choose a business date' using errcode = 'PT422', detail = 'endDate';
  end if;
  if p_days is null or p_days not in (8, 30) then
    raise exception 'Choose 8 or 30 days' using errcode = 'PT422', detail = 'days';
  end if;
  v_start := p_end_date - (p_days - 1);

  return (
    with days as (
      select v_start + g.i as day from generate_series(0, p_days - 1) as g (i)
    ),
    records as (
      select c.business_date, c.quantity, c.unit, u.dimension, u.to_canonical_factor
        from public.supply_confirmations c
        join public.units u on u.code = c.unit
       where c.business_date between v_start and p_end_date
         and c.status = 'active'
         and c.quantity > 0
    ),
    mass as (
      select r.business_date, sum(r.quantity * r.to_canonical_factor) as kg
        from records r
       where r.dimension = 'mass'
       group by r.business_date
    ),
    counted as (
      select r.business_date, r.unit, sum(r.quantity) as quantity
        from records r
       where r.dimension = 'count'
       group by r.business_date, r.unit
    ),
    other as (
      select c.business_date,
             jsonb_agg(jsonb_build_object('unit', c.unit, 'quantity', trim_scale(round(c.quantity, 3))::text)
                       order by c.unit) as items
        from counted c
       group by c.business_date
    )
    select jsonb_build_object(
      'endDate', p_end_date,
      'days', p_days,
      'points', jsonb_agg(jsonb_build_object(
                  'date', d.day,
                  'kg', trim_scale(round(coalesce(m.kg, 0), 3))::text,
                  'other', coalesce(o.items, '[]'::jsonb)
                ) order by d.day)
    )
      from days d
      left join mass m on m.business_date = d.day
      left join other o on o.business_date = d.day
  );
end;
$$;

comment on function public.dashboard_supply_series(date, integer) is
  'Farmer-confirmed supply per business date for the Overview chart: kg, and count units separately (ADR-0018 §7).';

-- A short, safe label for an audited row: its name or number as it is now. No PII beyond
-- what the matching page shows; never quantities, amounts or other values.
create function private.audit_entity_label(p_entity_type text, p_entity_id text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_label text;
begin
  if p_entity_type = 'app_settings' then
    return p_entity_id;
  end if;
  begin
    v_id := p_entity_id::uuid;
  exception when invalid_text_representation then
    return null;
  end;

  if p_entity_type = 'supply_confirmations' then
    select concat_ws(' · ', p.name, s.name, to_char(c.business_date, 'FMDD Mon')) into v_label
      from public.supply_confirmations c
      join public.products p on p.id = c.product_id
      join public.suppliers s on s.id = c.supplier_id
     where c.id = v_id;
  elsif p_entity_type = 'suppliers' then
    select s.name || ' (' || s.supplier_code || ')' into v_label from public.suppliers s where s.id = v_id;
  elsif p_entity_type = 'products' then
    select p.name into v_label from public.products p where p.id = v_id;
  elsif p_entity_type = 'purchase_orders' then
    select po.po_number into v_label from public.purchase_orders po where po.id = v_id;
  elsif p_entity_type = 'goods_receipts' then
    select g.receipt_number into v_label from public.goods_receipts g where g.id = v_id;
  elsif p_entity_type = 'operations_exceptions' then
    select concat_ws(' · ', replace(x.exception_type::text, '_', ' '), p.name) into v_label
      from public.operations_exceptions x
      left join public.products p on p.id = x.product_id
     where x.id = v_id;
  elsif p_entity_type = 'orders' then
    select o.order_number into v_label from public.orders o where o.id = v_id;
  elsif p_entity_type = 'payment_exceptions' then
    select concat_ws(' · ', replace(e.exception_type::text, '_', ' '), o.order_number) into v_label
      from public.payment_exceptions e
      left join public.orders o on o.id = e.order_id
     where e.id = v_id;
  elsif p_entity_type = 'refunds' then
    select o.order_number into v_label
      from public.refunds r
      join public.orders o on o.id = r.order_id
     where r.id = v_id;
  elsif p_entity_type = 'support_tickets' then
    select t.ticket_number into v_label from public.support_tickets t where t.id = v_id;
  elsif p_entity_type = 'staff_profiles' then
    select sp.full_name into v_label from public.staff_profiles sp where sp.user_id = v_id;
  elsif p_entity_type = 'policy_versions' then
    select pv.policy_type::text || ' v' || pv.version_number into v_label
      from public.policy_versions pv
     where pv.id = v_id;
  end if;
  return v_label;
end;
$$;

revoke all on function private.audit_entity_label(text, text) from public, anon, authenticated;

-- Recent changes by staff, newest first, for the entity types the caller's roles can view.
create function public.dashboard_recent_updates(p_limit integer default 10)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(50, greatest(1, coalesce(p_limit, 10)));
  v_types text[] := '{}'::text[];
begin
  if not private.is_dashboard_staff() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;

  -- The same rules as the pages that show these records.
  if private.can_read_supply() then
    v_types := v_types || array['supply_confirmations'];
  end if;
  if private.can_read_suppliers() then
    v_types := v_types || array['suppliers'];
  end if;
  if private.can_read_catalog() then
    v_types := v_types || array['products'];
  end if;
  if private.can_read_inventory() then
    v_types := v_types || array['purchase_orders', 'goods_receipts', 'operations_exceptions'];
  end if;
  if private.can_read_orders() then
    v_types := v_types || array['orders'];
  end if;
  if private.can_read_payments() then
    v_types := v_types || array['payment_exceptions', 'refunds'];
  end if;
  if private.can_work_support() then
    v_types := v_types || array['support_tickets', 'account_deletion_requests'];
  end if;
  if private.has_any_role(array['super_admin']::public.app_role[]) then
    v_types := v_types || array['staff_profiles', 'app_settings', 'policy_versions'];
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id,
             'at', x.occurred_at,
             'actorName', x.actor_name,
             'entityType', x.entity_type,
             'entityId', x.entity_id,
             'action', x.op,
             'label', private.audit_entity_label(x.entity_type, x.entity_id)
           ) order by x.occurred_at desc, x.id)
      from (
        select a.id, a.occurred_at, a.entity_type, a.entity_id,
               split_part(a.action, '.', 2) as op,
               sp.full_name as actor_name
          from public.audit_logs a
          join public.staff_profiles sp on sp.user_id = a.actor_user_id
         where a.entity_type = any (v_types)
           -- Signing in stamps last_login_at; that is not a change anyone needs to see.
           and not (
             a.action = 'staff_profiles.update'
             and (a.before_data - array['last_login_at', 'updated_at', 'version'])
                 is not distinct from (a.after_data - array['last_login_at', 'updated_at', 'version'])
           )
         order by a.occurred_at desc, a.id
         limit v_limit
      ) x
  ), '[]'::jsonb);
end;
$$;

comment on function public.dashboard_recent_updates(integer) is
  'Recent staff changes for the Overview feed: who, what and when, by role; never old or new values (ADR-0018 §7).';

revoke all on function public.dashboard_supply_series(date, integer) from public, anon;
revoke all on function public.dashboard_recent_updates(integer) from public, anon;
grant execute on function public.dashboard_supply_series(date, integer) to authenticated;
grant execute on function public.dashboard_recent_updates(integer) to authenticated;
