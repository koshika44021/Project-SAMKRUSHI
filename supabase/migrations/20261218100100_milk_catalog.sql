-- =============================================================================
-- M2-6 step 6.2 (ADR-0022 §2; design m2-admin 12): the milk catalog.
-- Milk products are catalog products of kind 'milk', in a milk category, with
-- the base unit ml and sizes sold by the bottle. Milk has no farmer supply,
-- purchase orders, batches or order lines: the produce availability and those
-- tables leave it out, so produce screens, search and the pack quote never
-- include it. Each bottle size has a daily limit for all zones together
-- (milk_size_limits) and a count of booked bottles per date
-- (milk_daily_counts); the bookings (steps 6.3–6.5) change the count only
-- through private.milk_count_change, under a row lock, so no date goes over
-- its limit. super_admin and operations change a size's price, photo, limit
-- and listing with a reason, and add sizes or milk products. The app reads
-- the listed sizes and the booking window through get-milk-catalog.
-- Milk types, sizes, prices, limits and the dairy are open (M2 spec §6.1):
-- only the dev seed holds values, labelled DEV.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Units: ml is milk's base unit, litres are for totals, a bottle is sold.
-- -----------------------------------------------------------------------------
insert into public.units (code, display_name, dimension, to_canonical_factor, is_base_unit_allowed, is_sale_unit_allowed) values
  ('ml',     'ml',     'volume', 0.001, true,  false),
  ('l',      'L',      'volume', 1,     false, false),
  ('bottle', 'bottle', 'count',  null,  false, true)
on conflict (code) do nothing;

-- -----------------------------------------------------------------------------
-- 2. Product kind. A product's kind matches its category's and never changes;
-- milk is measured in whole ml and only milk is measured by volume.
-- -----------------------------------------------------------------------------
create type public.product_kind as enum ('produce', 'milk');
comment on type public.product_kind is
  'Catalog product kinds (ADR-0022 §2): produce comes from farmers'' supply; milk is booked by the day.';

alter table public.categories add column kind public.product_kind not null default 'produce';
alter table public.products add column kind public.product_kind not null default 'produce';
comment on column public.categories.kind is 'Which products the category holds; the app''s Categories list shows produce only.';
comment on column public.products.kind is 'produce or milk (ADR-0022 §2); fixed when the product is created.';
create index products_kind_idx on public.products (kind);

create trigger categories_kind_fixed before update on public.categories
  for each row execute function private.forbid_column_change('kind');
create trigger products_kind_fixed before update on public.products
  for each row execute function private.forbid_column_change('kind');

create function private.validate_category_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.parent_id is not null
     and exists (select 1 from public.categories g where g.id = new.parent_id and g.kind <> new.kind) then
    raise exception 'a category and its group hold the same kind of product' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger categories_validate_kind before insert or update of parent_id on public.categories
  for each row execute function private.validate_category_kind();

create function private.validate_product_kind()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_category_kind public.product_kind;
  v_dimension public.unit_dimension;
begin
  select c.kind into v_category_kind from public.categories c where c.id = new.category_id;
  if v_category_kind is distinct from new.kind then
    raise exception 'a % product belongs in a % category', new.kind, new.kind using errcode = '23514';
  end if;
  select u.dimension into v_dimension from public.units u where u.code = new.base_unit;
  if (new.kind = 'milk') is distinct from (v_dimension = 'volume') then
    raise exception 'milk is measured by volume, and only milk is' using errcode = '23514';
  end if;
  if new.kind = 'milk' and (new.base_unit <> 'ml' or new.quantity_precision <> 0) then
    raise exception 'milk sizes are whole millilitres' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger products_validate_kind before insert or update on public.products
  for each row execute function private.validate_product_kind();

-- The category every milk product sits in. The app's Categories list leaves it out.
insert into public.categories (code, name, display_order, kind)
values ('milk', 'Milk', 0, 'milk')
on conflict (code) do nothing;

-- Same rules as before, plus: milk sizes are sold by the bottle and keep their
-- volume (add a size instead), and bottle sizes carry a weight like piece and
-- bunch sizes (decision 97), which scales their nutrient values.
create or replace function private.validate_product_sku()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_precision smallint;
  v_dimension public.unit_dimension;
  v_kind public.product_kind;
begin
  select p.quantity_precision, u.dimension, p.kind into v_precision, v_dimension, v_kind
  from public.products p
  join public.units u on u.code = p.base_unit
  where p.id = new.product_id;
  if new.pack_quantity <> round(new.pack_quantity, v_precision) then
    raise exception 'pack_quantity exceeds product precision (% decimals)', v_precision
      using errcode = '23514';
  end if;
  if not exists (select 1 from public.units u where u.code = new.sale_unit and u.is_sale_unit_allowed) then
    raise exception 'unit % is not allowed as a sale unit', new.sale_unit using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and new.product_id is distinct from old.product_id then
    raise exception 'a SKU cannot move to another product' using errcode = '23514';
  end if;
  if new.approx_net_grams is not null and v_dimension not in ('count', 'volume') then
    raise exception 'only piece, bunch and bottle sizes have an approximate weight' using errcode = '23514';
  end if;
  if (v_kind = 'milk') is distinct from (new.sale_unit = 'bottle') then
    raise exception 'milk sizes are sold by the bottle, and only milk is' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' and v_kind = 'milk' and new.pack_quantity is distinct from old.pack_quantity then
    raise exception 'a bottle keeps its volume; add a size instead' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Milk has no farmer supply, purchase orders, batches or order lines.
-- -----------------------------------------------------------------------------
create function private.require_produce()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.products p where p.id = new.product_id and p.kind <> 'produce') then
    raise exception 'milk has no farmer supply, purchase orders, batches or order lines' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger supply_confirmations_produce_only before insert or update of product_id on public.supply_confirmations
  for each row execute function private.require_produce();
create trigger purchase_order_lines_produce_only before insert or update of product_id on public.purchase_order_lines
  for each row execute function private.require_produce();
create trigger product_batches_produce_only before insert or update of product_id on public.product_batches
  for each row execute function private.require_produce();
create trigger order_items_produce_only before insert or update of product_id on public.order_items
  for each row execute function private.require_produce();

-- The availability pool (ADR-0007) is produce only: the catalog, the pack
-- quote and Products & availability never see milk. Same body as
-- 20261125100100, with the kind filter.
create or replace function private.product_availability_core(
  p_business_date date,
  p_zone_id uuid default null,
  p_product_ids uuid[] default null
)
returns table (
  product_id uuid,
  base_unit text,
  eligible_on_hand numeric,
  open_confirmed_supply numeric,
  active_reservations numeric,
  atp numeric,
  contributing_supplier_count integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := public.current_business_date();
begin
  if p_business_date is null then
    raise exception 'p_business_date is required' using errcode = '22004';
  end if;
  -- p_zone_id: single pool at launch (zone validation in Phase 5).

  return query
  with received_against as (
    select l.supply_confirmation_id as supply_id, sum(rl.received_quantity) as received
    from public.goods_receipt_lines rl
    join public.goods_receipts r on r.id = rl.goods_receipt_id and r.status = 'posted'
    join public.purchase_order_lines l on l.id = rl.purchase_order_line_id
    where l.supply_confirmation_id is not null
    group by l.supply_confirmation_id
  ),
  supply as (
    -- Open supply: confirmed minus received against each record, floored per record.
    select c.product_id,
           sum(greatest(0, c.quantity - coalesce(ra.received, 0))) as open_qty,
           count(distinct c.supplier_id) filter (where c.quantity - coalesce(ra.received, 0) > 0)::integer as suppliers
    from public.supply_confirmations c
    join public.suppliers s on s.id = c.supplier_id
    left join received_against ra on ra.supply_id = c.id
    where c.business_date = p_business_date
      and c.business_date >= v_today
      and c.status = 'active'
      and c.quantity > 0
      and s.status = 'active'
    group by c.product_id
  ),
  on_hand as (
    select b.product_id, sum(m.quantity_delta) as qty
    from public.product_batches b
    join public.inventory_movements m on m.batch_id = b.id
    where b.status = 'active'
    group by b.product_id
  ),
  reserved as (
    select r.product_id, sum(r.quantity) as qty
    from public.inventory_reservations r
    left join public.product_batches b on b.id = r.batch_id
    where r.status = 'active'
      and ((r.batch_id is null and r.business_date = p_business_date) or (r.batch_id is not null and b.status = 'active'))
    group by r.product_id
  )
  select
    p.id,
    p.base_unit,
    case when p_business_date >= v_today then coalesce(oh.qty, 0) else 0 end::numeric,
    coalesce(su.open_qty, 0)::numeric,
    coalesce(rs.qty, 0)::numeric,
    greatest(0, case when p_business_date >= v_today then coalesce(oh.qty, 0) else 0 end
                + coalesce(su.open_qty, 0) - coalesce(rs.qty, 0))::numeric,
    coalesce(su.suppliers, 0)
  from public.products p
  left join supply su on su.product_id = p.id
  left join on_hand oh on oh.product_id = p.id
  left join reserved rs on rs.product_id = p.id
  where p.is_active
    and p.kind = 'produce'
    and (p_product_ids is null or p.id = any (p_product_ids))
  order by p.display_order, p.name;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Daily limits and booked bottles per size and date
-- -----------------------------------------------------------------------------
create table public.milk_size_limits (
  sku_id uuid primary key references public.product_skus (id),
  daily_limit integer not null check (daily_limit between 0 and 100000),
  version integer not null default 1,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.milk_size_limits is
  'Bottles a milk size can sell per delivery date, for all zones together (ADR-0022 §2). Lowering a limit keeps booked days and refuses new ones.';

create table public.milk_daily_counts (
  id uuid primary key default gen_random_uuid(),
  sku_id uuid not null references public.product_skus (id),
  delivery_date date not null,
  booked_bottles integer not null default 0 check (booked_bottles >= 0),
  updated_at timestamptz not null default now(),
  constraint milk_daily_counts_one_per_date unique (sku_id, delivery_date)
);
comment on table public.milk_daily_counts is
  'Bottles booked per milk size and delivery date (ADR-0022 §2), changed only by private.milk_count_change in the booking''s transaction.';
create index milk_daily_counts_date_idx on public.milk_daily_counts (delivery_date);

create function private.require_milk_size()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.product_skus k join public.products p on p.id = k.product_id
                 where k.id = new.sku_id and p.kind = 'milk') then
    raise exception 'only milk sizes have daily limits and counts' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger milk_size_limits_milk_only before insert on public.milk_size_limits
  for each row execute function private.require_milk_size();
create trigger milk_size_limits_bump_version before insert or update on public.milk_size_limits
  for each row execute function private.bump_version();
create trigger milk_size_limits_immutable before update on public.milk_size_limits
  for each row execute function private.forbid_column_change('sku_id', 'created_at', 'created_by');
create trigger milk_daily_counts_milk_only before insert on public.milk_daily_counts
  for each row execute function private.require_milk_size();
create trigger milk_daily_counts_set_updated_at before update on public.milk_daily_counts
  for each row execute function private.set_updated_at();
create trigger milk_daily_counts_immutable before update on public.milk_daily_counts
  for each row execute function private.forbid_column_change('sku_id', 'delivery_date');
do $$
declare t text;
begin
  foreach t in array array['milk_size_limits', 'milk_daily_counts'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.forbid_delete()',
                   t || '_no_delete', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()',
                   t || '_no_truncate', t);
  end loop;
end;
$$;
create trigger milk_size_limits_audit after insert or update on public.milk_size_limits
  for each row execute function private.audit_row_change('sku_id');
create trigger milk_daily_counts_audit after insert or update on public.milk_daily_counts
  for each row execute function private.audit_row_change('id');

-- The Milk page roles (ADR-0022 §9): super_admin and operations change milk;
-- the viewer reads counts, which hold no customer data.
create function private.can_read_milk()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'operations_admin', 'viewer']::public.app_role[]);
$$;
revoke all on function private.can_read_milk() from public, anon;
grant execute on function private.can_read_milk() to authenticated, service_role;

alter table public.milk_size_limits enable row level security;
alter table public.milk_daily_counts enable row level security;
revoke all on public.milk_size_limits, public.milk_daily_counts from anon, authenticated, service_role;
grant select on public.milk_size_limits, public.milk_daily_counts to authenticated, service_role;
create policy milk_size_limits_select on public.milk_size_limits for select to authenticated
  using ((select private.can_read_milk()));
create policy milk_daily_counts_select on public.milk_daily_counts for select to authenticated
  using ((select private.can_read_milk()));

-- Takes (p_delta > 0) or gives back (p_delta < 0) bottles of a size on a date,
-- in the caller's transaction. The count row is locked, so concurrent
-- bookings queue; taking more than the limit leaves raises milk_limit_reached
-- (PT409, detail: the bottles left). Callers check roles and context.
create function private.milk_count_change(p_sku_id uuid, p_date date, p_delta integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count public.milk_daily_counts%rowtype;
  v_limit integer;
begin
  if p_sku_id is null or p_date is null or p_delta is null or p_delta = 0 then
    raise exception 'a count change needs a size, a date and bottles' using errcode = '22023';
  end if;
  insert into public.milk_daily_counts (sku_id, delivery_date) values (p_sku_id, p_date)
  on conflict on constraint milk_daily_counts_one_per_date do nothing;
  select * into v_count from public.milk_daily_counts
   where sku_id = p_sku_id and delivery_date = p_date for update;
  if p_delta > 0 then
    select l.daily_limit into v_limit from public.milk_size_limits l where l.sku_id = p_sku_id;
    if v_count.booked_bottles + p_delta > coalesce(v_limit, 0) then
      raise exception 'milk_limit_reached' using errcode = 'PT409',
        detail = jsonb_build_object('skuId', p_sku_id, 'date', p_date,
                                    'bottlesLeft', greatest(0, coalesce(v_limit, 0) - v_count.booked_bottles))::text;
    end if;
  elsif v_count.booked_bottles + p_delta < 0 then
    raise exception 'a milk count cannot go below zero' using errcode = '23514';
  end if;
  update public.milk_daily_counts set booked_bottles = booked_bottles + p_delta
   where id = v_count.id
  returning booked_bottles into v_count.booked_bottles;
  return v_count.booked_bottles;
end;
$$;
revoke all on function private.milk_count_change(uuid, date, integer) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. The booking window and cutoff (decisions 73, 74, 83), by server time:
-- from tomorrow, the first date whose cutoff hasn't passed, up to today's
-- date next month, or the last day of a shorter month. A date closes at
-- 00:00 IST at its start (11:59 PM the night before).
-- -----------------------------------------------------------------------------
create function private.milk_booking_window(p_today date default null, out first_date date, out last_date date)
language sql
stable
security definer
set search_path = ''
as $$
  select t.today + 1, (t.today + interval '1 month')::date
  from (select coalesce(p_today, public.current_business_date()) as today) t;
$$;
revoke all on function private.milk_booking_window(date) from public, anon, authenticated;

create function private.milk_cutoff_at(p_date date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select p_date::timestamp at time zone 'Asia/Kolkata';
$$;
revoke all on function private.milk_cutoff_at(date) from public, anon, authenticated;

-- The most bottles one booking can take: at most the bottles left and the
-- size's maximum, at least its minimum, in its steps; 0 when none fit.
create function private.milk_max_bottles(p_min integer, p_step integer, p_max integer, p_left integer)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case when c.cap < p_min then 0 else p_min + ((c.cap - p_min) / p_step) * p_step end
  from (select least(greatest(coalesce(p_left, 0), 0), coalesce(p_max, 2147483647)) as cap) c;
$$;
revoke all on function private.milk_max_bottles(integer, integer, integer, integer) from public, anon, authenticated;

-- "500 ml", "1 L", "1.5 L".
create function private.milk_size_label(p_ml integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_ml < 1000 then p_ml::text || ' ml'
    else rtrim(rtrim(to_char(p_ml / 1000.0, 'FM9990.000'), '0'), '.') || ' L'
  end;
$$;
revoke all on function private.milk_size_label(integer) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6. The app's milk catalog (get-milk-catalog, service role): the window, the
-- first date's cutoff, and per listed size the most bottles bookable on each
-- date of the window. Product, size and nutrition rows come from the tables.
-- -----------------------------------------------------------------------------
create function public.service_milk_availability()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_first date;
  v_last date;
begin
  select w.first_date, w.last_date into v_first, v_last from private.milk_booking_window() w;
  return jsonb_build_object(
    'businessDate', public.current_business_date(),
    'firstDate', v_first,
    'lastDate', v_last,
    'firstCutoffAt', private.milk_cutoff_at(v_first),
    'sizes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'skuId', k.id,
        'days', (
          select jsonb_agg(jsonb_build_object(
                   'date', v_first + g,
                   'maxBottles', private.milk_max_bottles(k.min_order_packs, k.order_step_packs, k.max_order_packs,
                                                          coalesce(l.daily_limit, 0) - coalesce(c.booked_bottles, 0)))
                 order by g)
          from generate_series(0, v_last - v_first) g
          left join public.milk_daily_counts c on c.sku_id = k.id and c.delivery_date = v_first + g)
      ) order by p.display_order, p.name, k.pack_quantity)
      from public.product_skus k
      join public.products p on p.id = k.product_id
      left join public.milk_size_limits l on l.sku_id = k.id
      where p.kind = 'milk' and p.is_active and p.is_listable and k.is_active
    ), '[]'::jsonb));
end;
$$;
comment on function public.service_milk_availability() is
  'The milk booking window and the bottles bookable per listed size and date (ADR-0022 §2–§3), for get-milk-catalog.';
revoke all on function public.service_milk_availability() from public, anon, authenticated;
grant execute on function public.service_milk_availability() to service_role;

-- -----------------------------------------------------------------------------
-- 7. Milk › Products & limits (design 12): the sizes with their limit and the
-- bottles booked for a date (the first bookable date by default).
-- -----------------------------------------------------------------------------
create function public.admin_list_milk_sizes(p_date date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_first date;
  v_last date;
  v_date date;
begin
  if not private.can_read_milk() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select w.first_date, w.last_date into v_first, v_last from private.milk_booking_window() w;
  v_date := coalesce(p_date, v_first);
  return jsonb_build_object(
    'date', v_date,
    'firstDate', v_first,
    'lastDate', v_last,
    'products', coalesce((
      select jsonb_agg(jsonb_build_object(
        'productId', p.id,
        'productCode', p.product_code,
        'name', p.name,
        'description', p.description,
        'listed', p.is_listable,
        'imageKey', private.product_image_key(p.id),
        'nutrition', (
          select jsonb_build_object('status', n.status, 'source', n.source, 'ifctName', f.name)
          from public.product_nutrition n
          left join public.ifct_foods f on f.code = n.ifct_code
          where n.product_id = p.id),
        'sizes', coalesce((
          select jsonb_agg(jsonb_build_object(
            'skuId', k.id,
            'skuCode', k.sku_code,
            'label', k.label,
            'volumeMl', k.pack_quantity::integer,
            'pricePaise', k.price_paise,
            'listed', k.is_active,
            'version', k.version,
            'dailyLimit', l.daily_limit,
            'booked', coalesce(c.booked_bottles, 0),
            'approxNetGrams', k.approx_net_grams::text
          ) order by k.pack_quantity)
          from public.product_skus k
          left join public.milk_size_limits l on l.sku_id = k.id
          left join public.milk_daily_counts c on c.sku_id = k.id and c.delivery_date = v_date
          where k.product_id = p.id), '[]'::jsonb)
      ) order by p.display_order, p.name)
      from public.products p
      where p.kind = 'milk' and p.is_active
    ), '[]'::jsonb));
end;
$$;
comment on function public.admin_list_milk_sizes(date) is
  'Milk products and sizes with price, listing, daily limit and the bottles booked for a date (ADR-0022 §2, design m2-admin 12).';

-- Price, daily limit and "Listed in the app" of one size, with a reason. The
-- size's version guards the edit. Hiding a size stops new bookings; booked
-- days keep their price and still go out.
create function public.admin_update_milk_size(
  p_sku_id uuid,
  p_expected_version integer,
  p_price_paise bigint,
  p_daily_limit integer,
  p_listed boolean,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_sku public.product_skus%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  select k.* into v_sku
    from public.product_skus k
    join public.products p on p.id = k.product_id
   where k.id = p_sku_id and p.kind = 'milk'
     for update of k;
  if not found then
    raise exception 'milk size not found' using errcode = 'PT404';
  end if;
  if p_expected_version is null or v_sku.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  if p_price_paise is null or p_price_paise not between 1 and 10000000 then
    raise exception 'Enter a price from ₹0.01 to ₹1,00,000' using errcode = 'PT422', detail = 'pricePaise';
  end if;
  if p_daily_limit is null or p_daily_limit not between 0 and 100000 then
    raise exception 'Enter a daily limit from 0 to 1,00,000 bottles' using errcode = 'PT422', detail = 'dailyLimit';
  end if;
  if p_listed is null then
    raise exception 'Choose whether the size is listed in the app' using errcode = 'PT422', detail = 'listed';
  end if;
  -- Always touched, so the version moves even when only the limit changes.
  update public.product_skus
     set price_paise = p_price_paise, is_active = p_listed, updated_by = (select auth.uid())
   where id = p_sku_id
  returning * into v_sku;
  insert into public.milk_size_limits (sku_id, daily_limit, created_by, updated_by)
  values (p_sku_id, p_daily_limit, (select auth.uid()), (select auth.uid()))
  on conflict (sku_id) do update
    set daily_limit = excluded.daily_limit, updated_by = excluded.updated_by
    where public.milk_size_limits.daily_limit is distinct from excluded.daily_limit;
  return jsonb_build_object('skuId', v_sku.id, 'version', v_sku.version, 'pricePaise', v_sku.price_paise,
                            'listed', v_sku.is_active, 'dailyLimit', p_daily_limit);
end;
$$;
comment on function public.admin_update_milk_size(uuid, integer, bigint, integer, boolean, text, text) is
  'Changes a milk size''s price, daily limit and listing with a reason (ADR-0022 §2, design m2-admin 12); audited.';

-- Adds a bottle size to a milk product, or creates a milk product with its
-- first size (exactly one of p_product_id and p_product_name). Bottles are
-- 500 ml to 2 L (decision 72); a product has one size per volume.
create function public.admin_add_milk_size(
  p_product_id uuid,
  p_product_name text,
  p_volume_ml integer,
  p_price_paise bigint,
  p_daily_limit integer,
  p_listed boolean,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_actor uuid := (select auth.uid());
  v_product public.products%rowtype;
  v_sku public.product_skus%rowtype;
  v_name text;
  v_base text;
  v_code text;
  v_n integer := 1;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  if (p_product_id is null) = (nullif(btrim(coalesce(p_product_name, '')), '') is null) then
    raise exception 'Choose a milk product or name a new one' using errcode = 'PT422', detail = 'productId';
  end if;
  if p_volume_ml is null or p_volume_ml not between 500 and 2000 then
    raise exception 'Bottles are 500 ml to 2 L (decision 72)' using errcode = 'PT422', detail = 'volumeMl';
  end if;
  if p_price_paise is null or p_price_paise not between 1 and 10000000 then
    raise exception 'Enter a price from ₹0.01 to ₹1,00,000' using errcode = 'PT422', detail = 'pricePaise';
  end if;
  if p_daily_limit is null or p_daily_limit not between 0 and 100000 then
    raise exception 'Enter a daily limit from 0 to 1,00,000 bottles' using errcode = 'PT422', detail = 'dailyLimit';
  end if;
  if p_listed is null then
    raise exception 'Choose whether the size is listed in the app' using errcode = 'PT422', detail = 'listed';
  end if;

  if p_product_id is not null then
    select * into v_product from public.products where id = p_product_id and kind = 'milk' for update;
    if not found then
      raise exception 'milk product not found' using errcode = 'PT404';
    end if;
    if exists (select 1 from public.product_skus k where k.product_id = p_product_id and k.pack_quantity = p_volume_ml) then
      raise exception 'This product already has a % bottle', private.milk_size_label(p_volume_ml)
        using errcode = 'PT409', detail = 'volumeMl';
    end if;
  else
    v_name := private.clean_text(p_product_name, 'productName', 2, 120, true);
    if exists (select 1 from public.products p where lower(p.name) = lower(v_name)) then
      raise exception 'A product with this name exists' using errcode = 'PT409', detail = 'productName';
    end if;
    -- MILK-<NAME>, made unique with a number; the slug follows the code.
    v_base := left('MILK-' || coalesce(nullif(btrim(regexp_replace(upper(v_name), '[^A-Z0-9]+', '-', 'g'), '-'), ''), 'PRODUCT'), 40);
    v_base := rtrim(v_base, '-');
    v_code := v_base;
    while exists (select 1 from public.products p where p.product_code = v_code or p.slug = lower(v_code)) loop
      v_n := v_n + 1;
      v_code := v_base || '-' || v_n;
    end loop;
    insert into public.products (product_code, category_id, name, slug, base_unit, quantity_precision, kind,
                                 is_listable, display_order, created_by, updated_by)
    values (v_code, (select c.id from public.categories c where c.code = 'milk'), v_name, lower(v_code), 'ml', 0, 'milk',
            true, coalesce((select max(p.display_order) + 10 from public.products p where p.kind = 'milk'), 10),
            v_actor, v_actor)
    returning * into v_product;
  end if;

  insert into public.product_skus (product_id, sku_code, label, pack_quantity, sale_unit, price_paise,
                                   min_order_packs, max_order_packs, order_step_packs, is_active, display_order,
                                   created_by, updated_by)
  values (v_product.id, rtrim(left(v_product.product_code, 44), '-') || '-' || p_volume_ml, private.milk_size_label(p_volume_ml),
          p_volume_ml, 'bottle', p_price_paise, 1, null, 1, p_listed, p_volume_ml, v_actor, v_actor)
  returning * into v_sku;
  insert into public.milk_size_limits (sku_id, daily_limit, created_by, updated_by)
  values (v_sku.id, p_daily_limit, v_actor, v_actor);
  return jsonb_build_object('productId', v_product.id, 'skuId', v_sku.id, 'label', v_sku.label, 'version', v_sku.version);
end;
$$;
comment on function public.admin_add_milk_size(uuid, text, integer, bigint, integer, boolean, text, text) is
  'Adds a bottle size to a milk product, or a milk product with its first size, with a reason (ADR-0022 §2); audited.';

-- The product photo (design 12 › Replace): the server stores the processed
-- image at products/<product id>/<uuid>.webp, then points the product at it.
-- Returns the previous key, which the caller deletes when it is one of these.
create function public.admin_set_milk_photo(
  p_product_id uuid,
  p_storage_key text,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_product public.products%rowtype;
  v_previous text;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  select * into v_product from public.products where id = p_product_id and kind = 'milk' for update;
  if not found then
    raise exception 'milk product not found' using errcode = 'PT404';
  end if;
  if p_storage_key is null
     or p_storage_key !~ ('^products/' || p_product_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$') then
    raise exception 'The photo could not be stored' using errcode = 'PT422', detail = 'photo';
  end if;
  select i.storage_key into v_previous from public.product_images i
   where i.product_id = p_product_id and i.is_primary;
  if found then
    update public.product_images set storage_key = p_storage_key, alt_text = left(v_product.name, 200)
     where product_id = p_product_id and is_primary;
  else
    insert into public.product_images (product_id, storage_key, alt_text, is_primary, display_order)
    values (p_product_id, p_storage_key, left(v_product.name, 200), true, 1);
  end if;
  return jsonb_build_object('productId', p_product_id, 'storageKey', p_storage_key, 'previousKey', v_previous);
end;
$$;
comment on function public.admin_set_milk_photo(uuid, text, text, text) is
  'Points a milk product at a new photo, with a reason (ADR-0022 §2, design m2-admin 12); audited.';

revoke all on function public.admin_list_milk_sizes(date) from public, anon;
revoke all on function public.admin_update_milk_size(uuid, integer, bigint, integer, boolean, text, text) from public, anon;
revoke all on function public.admin_add_milk_size(uuid, text, integer, bigint, integer, boolean, text, text) from public, anon;
revoke all on function public.admin_set_milk_photo(uuid, text, text, text) from public, anon;
grant execute on function public.admin_list_milk_sizes(date) to authenticated;
grant execute on function public.admin_update_milk_size(uuid, integer, bigint, integer, boolean, text, text) to authenticated;
grant execute on function public.admin_add_milk_size(uuid, text, integer, bigint, integer, boolean, text, text) to authenticated;
grant execute on function public.admin_set_milk_photo(uuid, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 8. A bottle's weight scales its nutrient values (ADR-0022 §2): staff enter
-- it like a piece or bunch weight (decision 97). Same as 20261214120000,
-- with volume sizes allowed.
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_sku_net_weight(
  p_sku_id uuid,
  p_expected_version integer,
  p_grams numeric,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_sku public.product_skus%rowtype;
  v_dimension public.unit_dimension;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);

  select * into v_sku from public.product_skus where id = p_sku_id for update;
  if not found then
    raise exception 'size not found' using errcode = 'PT404';
  end if;
  if p_expected_version is null or v_sku.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  select u.dimension into v_dimension
  from public.products p join public.units u on u.code = p.base_unit
  where p.id = v_sku.product_id;
  if v_dimension is null or v_dimension not in ('count', 'volume') then
    raise exception 'This size is sold by weight, so its weight is already known'
      using errcode = 'PT422', detail = 'grams';
  end if;
  if p_grams is not null and (p_grams <= 0 or p_grams > 100000 or p_grams <> round(p_grams, 1)) then
    raise exception 'Enter a weight from 0.1 to 100,000 g, with at most one decimal'
      using errcode = 'PT422', detail = 'grams';
  end if;

  update public.product_skus
     set approx_net_grams = p_grams, updated_by = (select auth.uid())
   where id = p_sku_id
  returning * into v_sku;

  return jsonb_build_object('id', v_sku.id, 'version', v_sku.version, 'approxNetGrams', v_sku.approx_net_grams);
end;
$$;
comment on function public.admin_set_sku_net_weight(uuid, integer, numeric, text, text) is
  'Sets the approximate weight of a piece, bunch or bottle size, with a reason (decision 97, ADR-0020 §3, ADR-0022 §2).';
