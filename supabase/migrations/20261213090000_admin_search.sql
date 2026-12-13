-- M2-2 step 2.3 (ADR-0018 §4): global search for the admin header (Ctrl K).
-- Read-only and role-aware: a group is returned only to roles that may open its pages.
-- Farmer phone numbers follow the Farmers list rules (masked unless the caller reads full
-- supplier contacts; only those callers can search by phone digits). Customers are visible to
-- super_admin, operations_admin, finance_admin and support_agent (ADR-0018 §5).

create function private.can_read_customers()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(
    array['super_admin', 'operations_admin', 'finance_admin', 'support_agent']::public.app_role[]
  );
$$;

revoke all on function private.can_read_customers() from public;
grant execute on function private.can_read_customers() to authenticated, service_role;

create function public.admin_search(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := left(btrim(coalesce(p_query, '')), 80);
  v_like text;
  v_digits text;
  v_full_contacts boolean;
  -- A group the caller may not see stays JSON null, so the UI hides it.
  v_farmers jsonb;
  v_products jsonb;
  v_orders jsonb;
  v_customers jsonb;
begin
  if not private.is_dashboard_staff() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;

  if private.can_read_suppliers() then v_farmers := '[]'::jsonb; end if;
  if private.can_read_catalog() then v_products := '[]'::jsonb; end if;
  if private.can_read_orders() then v_orders := '[]'::jsonb; end if;
  if private.can_read_customers() then v_customers := '[]'::jsonb; end if;

  if char_length(v_query) < 2 then
    return jsonb_build_object(
      'query', v_query, 'farmers', v_farmers, 'products', v_products,
      'orders', v_orders, 'customers', v_customers
    );
  end if;

  -- The caller's text is matched literally: LIKE wildcards are escaped.
  v_like := '%' || replace(replace(replace(v_query, '\', '\\'), '%', '\%'), '_', '\_') || '%';
  -- Phone search needs at least 4 digits and nothing but digits, spaces and a leading +.
  v_digits := case
    when v_query ~ '^\+?[0-9 ]+$' and char_length(regexp_replace(v_query, '[^0-9]', '', 'g')) >= 4
      then regexp_replace(v_query, '[^0-9]', '', 'g')
  end;

  if v_farmers is not null then
    v_full_contacts := private.can_read_supplier_contacts();
    select coalesce(jsonb_agg(f.item order by f.sort_name), '[]'::jsonb)
      into v_farmers
      from (
        select s.name as sort_name,
               jsonb_build_object(
                 'id', s.id,
                 'name', s.name,
                 'code', s.supplier_code,
                 'status', s.status,
                 'location', concat_ws(', ', nullif(s.village_locality, ''), nullif(s.district, '')),
                 'phone', case
                   when v_full_contacts then c.phone_e164
                   else private.mask_phone(c.phone_e164)
                 end
               ) as item
          from public.suppliers s
          left join public.supplier_contacts c
            on c.supplier_id = s.id and c.contact_type = 'primary' and c.is_active
         where s.supplier_type = 'farmer'
           and (
             s.name ilike v_like
             or s.supplier_code ilike v_like
             or (
               v_full_contacts and v_digits is not null
               and regexp_replace(coalesce(c.phone_e164, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
             )
           )
         order by s.name
         limit 5
      ) f;
  end if;

  if v_products is not null then
    select coalesce(jsonb_agg(p.item order by p.sort_name), '[]'::jsonb)
      into v_products
      from (
        select pr.name as sort_name,
               jsonb_build_object(
                 'id', pr.id,
                 'name', pr.name,
                 'code', pr.product_code,
                 'localName', pr.local_name,
                 'baseUnit', pr.base_unit,
                 'isActive', pr.is_active
               ) as item
          from public.products pr
         where pr.name ilike v_like
            or pr.product_code ilike v_like
            or coalesce(pr.local_name, '') ilike v_like
         order by pr.name
         limit 5
      ) p;
  end if;

  if v_orders is not null then
    select coalesce(jsonb_agg(o.item order by o.placed_at desc), '[]'::jsonb)
      into v_orders
      from (
        select od.placed_at,
               jsonb_build_object(
                 'id', od.id,
                 'orderNumber', od.order_number,
                 'status', od.status,
                 'totalPaise', od.total_paise,
                 'deliveryDate', od.delivery_date,
                 'customerName', coalesce(od.shipping_address_snapshot ->> 'recipientName', pf.full_name)
               ) as item
          from public.orders od
          left join public.profiles pf on pf.id = od.user_id
         where od.order_number ilike v_like
            or coalesce(od.shipping_address_snapshot ->> 'recipientName', '') ilike v_like
            or (
              v_digits is not null
              and regexp_replace(coalesce(pf.phone_e164, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
            )
         order by od.placed_at desc
         limit 5
      ) o;
  end if;

  if v_customers is not null then
    select coalesce(jsonb_agg(c.item order by c.sort_name), '[]'::jsonb)
      into v_customers
      from (
        select coalesce(pf.full_name, '') as sort_name,
               jsonb_build_object(
                 'id', pf.id,
                 'name', pf.full_name,
                 'phone', pf.phone_e164
               ) as item
          from public.profiles pf
         where exists (
                 select 1 from public.user_roles ur
                  where ur.user_id = pf.id and ur.role = 'customer'
               )
           and (
             coalesce(pf.full_name, '') ilike v_like
             or (
               v_digits is not null
               and regexp_replace(coalesce(pf.phone_e164, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
             )
           )
         order by pf.full_name nulls last
         limit 5
      ) c;
  end if;

  return jsonb_build_object(
    'query', v_query, 'farmers', v_farmers, 'products', v_products,
    'orders', v_orders, 'customers', v_customers
  );
end;
$$;

comment on function public.admin_search(text) is
  'Global admin search (ADR-0018 §4): up to 5 farmers, products, orders and customers, by role.';

revoke all on function public.admin_search(text) from public, anon;
grant execute on function public.admin_search(text) to authenticated;
