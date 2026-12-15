-- =============================================================================
-- Release m2, M2-5 (ADR-0021): packs.
--   1. The three pack types (decisions 65, 103).
--   2. Daily amounts per age group for pack and milk suggestions (decisions 87, 89, 91).
--   3. The pack settings: coverage meter and "Fill my pack", the reminder (decisions 68, 83, 100, 102).
--   4. Packs on orders; order lines belong to a pack.
--   5. The quote and create-order with packs (decisions 66, 78, 101).
--   6. Staff RPCs for Settings > Packs and Nutrition targets (designs m2-admin 28, 29).
-- In SQL and code the m2 packs are "day packs": m1 already uses "pack" for a
-- size's quantity (pack_quantity, min_order_packs, order_packing_lines).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Pack types
-- -----------------------------------------------------------------------------
create type public.day_pack_code as enum ('three_day', 'five_day', 'one_week');
comment on type public.day_pack_code is
  'The three pack types (decisions 65, 103). A fourth type needs a decision and a migration.';

create table public.day_pack_types (
  code public.day_pack_code primary key,
  name text not null,
  days smallint not null,
  display_order smallint not null,
  is_default boolean not null default false,
  is_visible boolean not null default true,
  suggestions_enabled boolean not null default true,
  version integer not null default 1,
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Names and days come from decision 65 and never change.
  constraint day_pack_types_fixed check (
    (code = 'three_day' and name = '3-day pack' and days = 3 and display_order = 1)
    or (code = 'five_day' and name = '5-day pack' and days = 5 and display_order = 2)
    or (code = 'one_week' and name = '1-week pack' and days = 7 and display_order = 3)
  ),
  constraint day_pack_types_default_shown check (not is_default or is_visible)
);
comment on table public.day_pack_types is
  'Pack types (ADR-0021 §2). Staff choose the default, "Shown in the app" and suggestions; rows are never added or deleted.';
create unique index day_pack_types_one_default on public.day_pack_types (is_default) where is_default;

create trigger day_pack_types_bump_version
  before insert or update on public.day_pack_types
  for each row execute function private.bump_version();
create trigger day_pack_types_immutable_columns
  before update on public.day_pack_types
  for each row execute function private.forbid_column_change('code', 'created_at');
create trigger day_pack_types_audit
  after insert or update or delete on public.day_pack_types
  for each row execute function private.audit_row_change('code');

alter table public.day_pack_types enable row level security;
revoke all on public.day_pack_types from anon, authenticated;
grant select on public.day_pack_types to authenticated;
create policy day_pack_types_select on public.day_pack_types
  for select to authenticated using ((select private.is_dashboard_staff()));

insert into public.day_pack_types (code, name, days, display_order, is_default) values
  ('three_day', '3-day pack', 3, 1, true),
  ('five_day', '5-day pack', 5, 2, false),
  ('one_week', '1-week pack', 7, 3, false);

-- -----------------------------------------------------------------------------
-- 2. Daily amounts per age group (M2 spec §5.6, §6.10)
-- -----------------------------------------------------------------------------
create table public.nutrition_targets (
  age_group public.age_group primary key,
  vegetables_g integer not null check (vegetables_g between 0 and 5000),
  fruit_g integer not null check (fruit_g between 0 and 5000),
  milk_ml integer not null check (milk_ml between 0 and 5000),
  version integer not null default 1,
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.nutrition_targets is
  'Per person per day, from the founder''s ICMR–NIN summary (decisions 87, 89, 91). Packs suggest vegetables and fruit; milk bookings suggest milk (M2-6).';

create trigger nutrition_targets_bump_version
  before insert or update on public.nutrition_targets
  for each row execute function private.bump_version();
create trigger nutrition_targets_immutable_columns
  before update on public.nutrition_targets
  for each row execute function private.forbid_column_change('age_group', 'created_at');
create trigger nutrition_targets_audit
  after insert or update or delete on public.nutrition_targets
  for each row execute function private.audit_row_change('age_group');

alter table public.nutrition_targets enable row level security;
revoke all on public.nutrition_targets from anon, authenticated;
grant select on public.nutrition_targets to authenticated;
create policy nutrition_targets_select on public.nutrition_targets
  for select to authenticated using ((select private.is_dashboard_staff()));

insert into public.nutrition_targets (age_group, vegetables_g, fruit_g, milk_ml) values
  ('child', 250, 100, 500),
  ('teen', 400, 100, 500),
  ('adult', 400, 100, 300);

-- -----------------------------------------------------------------------------
-- 3. Pack settings (ADR-0021 §7, §8)
-- -----------------------------------------------------------------------------
-- The category lists name the groups or categories that count as vegetables
-- and as fruit. Empty lists hide the meter; the dev seed sets the DEV groups,
-- production sets them once the launch catalog exists.
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('packs.suggestions',
   '{"meterEnabled": true, "fillEnabled": true, "vegetableCategoryCodes": [], "fruitCategoryCodes": []}',
   'Coverage meter and "Fill my pack" (ADR-0021 §7; decision 100). Set in Settings > Packs.', true),
  ('packs.reminder',
   '{"sendAt": "08:30", "title": "Your {pack} ends today", "body": "Running low on fresh produce? Order your next pack for tomorrow morning."}',
   'Push on the last day of a delivered pack (decisions 68, 83, 102; design 14). {pack} is the pack name. Set in Settings > Packs.', false);

create function private.valid_pack_setting(p_key text, p_value jsonb)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_keys text[];
begin
  if jsonb_typeof(p_value) is distinct from 'object' then return false; end if;
  select array_agg(k order by k) into v_keys from jsonb_object_keys(p_value) k;
  if p_key = 'packs.suggestions' then
    if v_keys is distinct from array['fillEnabled', 'fruitCategoryCodes', 'meterEnabled', 'vegetableCategoryCodes'] then
      return false;
    end if;
    if jsonb_typeof(p_value -> 'meterEnabled') <> 'boolean' or jsonb_typeof(p_value -> 'fillEnabled') <> 'boolean'
       or jsonb_typeof(p_value -> 'vegetableCategoryCodes') <> 'array'
       or jsonb_typeof(p_value -> 'fruitCategoryCodes') <> 'array' then
      return false;
    end if;
    if jsonb_array_length(p_value -> 'vegetableCategoryCodes') > 50
       or jsonb_array_length(p_value -> 'fruitCategoryCodes') > 50 then
      return false;
    end if;
    -- Every code names a category (a group or a leaf), and none is in both lists.
    if exists (select 1
               from jsonb_array_elements((p_value -> 'vegetableCategoryCodes') || (p_value -> 'fruitCategoryCodes')) c
               where jsonb_typeof(c) <> 'string'
                  or not exists (select 1 from public.categories g where g.code = c #>> '{}')) then
      return false;
    end if;
    return not exists (select 1 from jsonb_array_elements_text(p_value -> 'vegetableCategoryCodes') v
                       where v in (select jsonb_array_elements_text(p_value -> 'fruitCategoryCodes')));
  elsif p_key = 'packs.reminder' then
    if v_keys is distinct from array['body', 'sendAt', 'title'] then return false; end if;
    if jsonb_typeof(p_value -> 'sendAt') <> 'string' or jsonb_typeof(p_value -> 'title') <> 'string'
       or jsonb_typeof(p_value -> 'body') <> 'string' then
      return false;
    end if;
    return (p_value ->> 'sendAt') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       and char_length(btrim(p_value ->> 'title')) between 3 and 80
       and char_length(btrim(p_value ->> 'body')) between 3 and 200;
  end if;
  return false;
end;
$$;
revoke all on function private.valid_pack_setting(text, jsonb) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Packs on orders
-- -----------------------------------------------------------------------------
create table public.order_day_packs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  -- Label number on the packing floor: "label 1 of 2" (design m2-admin 08).
  position smallint not null check (position between 1 and 3),
  day_pack_code public.day_pack_code not null references public.day_pack_types (code),
  name_snapshot text not null check (char_length(name_snapshot) between 1 and 40),
  days_snapshot smallint not null check (days_snapshot between 1 and 31),
  item_count integer not null check (item_count between 1 and 50),
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  -- Set when the order is delivered: delivery date + days - 1 (decision 102).
  last_day date,
  reminder_enqueued_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_day_packs_position_unique unique (order_id, position),
  constraint order_day_packs_code_unique unique (order_id, day_pack_code)
);
comment on table public.order_day_packs is
  'The packs of an order (ADR-0021 §4): one delivery, one payment and one fee for all of them (decision 78).';
create index order_day_packs_reminder_idx on public.order_day_packs (last_day) where reminder_enqueued_at is null;

create trigger order_day_packs_set_updated_at
  before update on public.order_day_packs
  for each row execute function private.set_updated_at();
create trigger order_day_packs_immutable_columns
  before update on public.order_day_packs
  for each row execute function private.forbid_column_change(
    'order_id', 'position', 'day_pack_code', 'name_snapshot', 'days_snapshot', 'item_count', 'subtotal_paise', 'created_at');
create trigger order_day_packs_audit
  after insert or update or delete on public.order_day_packs
  for each row execute function private.audit_row_change('id');

alter table public.order_day_packs enable row level security;
revoke all on public.order_day_packs from anon, authenticated;
grant select on public.order_day_packs to authenticated;
create policy order_day_packs_select on public.order_day_packs for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.user_id = (select auth.uid()) or (select private.can_read_orders()))));

-- Order lines belong to a pack. Orders from before M2-5 have no packs (null).
-- A size may be in several packs of one order (decision 101).
alter table public.order_items add column order_day_pack_id uuid references public.order_day_packs (id);
alter table public.order_items drop constraint order_items_sku_unique;
alter table public.order_items
  add constraint order_items_sku_unique unique nulls not distinct (order_id, order_day_pack_id, sku_id);
create index order_items_day_pack_idx on public.order_items (order_day_pack_id);

-- -----------------------------------------------------------------------------
-- 5. Quote and create-order with packs
-- -----------------------------------------------------------------------------
-- Sorted packs and lines, so equal requests fingerprint equally. A request
-- without packs normalizes to no packs and is refused by the quote.
create or replace function private.normalize_checkout_request(p_request jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'packType', p ->> 'packType',
               'lines', coalesce((
                 select jsonb_agg(jsonb_build_object('skuId', lower(e ->> 'skuId'), 'quantity', e -> 'quantity')
                                  order by lower(e ->> 'skuId'))
                 from jsonb_array_elements(case when jsonb_typeof(p -> 'lines') = 'array'
                                                then p -> 'lines' else '[]'::jsonb end) e), '[]'::jsonb))
             order by p ->> 'packType')
      from jsonb_array_elements(case when jsonb_typeof(p_request -> 'packs') = 'array'
                                     then p_request -> 'packs' else '[]'::jsonb end) p), '[]'::jsonb),
    'addressId', lower(p_request ->> 'addressId'),
    'slotId', lower(p_request ->> 'slotId'),
    'paymentMethod', p_request ->> 'paymentMethod',
    'substitutionPreference', coalesce(p_request ->> 'substitutionPreference', 'no_substitution'));
$$;

-- Pure server computation from the normalized request
--   { packs: [{packType, lines: [{skuId, quantity}]}], addressId, slotId, paymentMethod }.
-- Client prices are never read. Returns { quote, fingerprint, canPlaceOrder,
-- totalPaise, deliveryDate, zoneId, productIds }. Quote lines stay flat, each
-- with its packType; quote.packs sums them per pack.
create or replace function private.compute_quote(p_user_id uuid, p_request jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb := private.checkout_config();
  v_packs jsonb := p_request -> 'packs';
  v_lines jsonb;
  v_method text := p_request ->> 'paymentMethod';
  v_address public.customer_addresses%rowtype;
  v_slot public.delivery_slots%rowtype;
  v_svc record;
  v_zone uuid;
  v_date date;
  v_slot_state text;
  v_issues jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
  v_out_packs jsonb;
  v_fp_lines jsonb := '[]'::jsonb;
  v_product_ids uuid[];
  v_subtotal bigint := 0;
  v_fee bigint := 0;
  v_total bigint;
  v_valid_lines integer := 0;
  v_cod_ok boolean;
  v_cod_reason text;
  v_line record;
  v_line_issues jsonb;
  v_policies jsonb;
  v_tax_mode text;
  v_can boolean;
  v_quote jsonb;
begin
  -- Packs (ADR-0021 §4): 1 to 3, each type once, 1 to 50 lines each, a SKU
  -- once per pack, at most 100 lines in all (the order_items limit).
  if jsonb_typeof(v_packs) is distinct from 'array' or jsonb_array_length(v_packs) not between 1 and 3 then
    raise exception 'Add items to a pack first' using errcode = 'PT422', detail = 'packs';
  end if;
  if exists (select 1 from jsonb_array_elements(v_packs) p
             where jsonb_typeof(p) is distinct from 'object'
                or coalesce(p ->> 'packType', '') not in (select unnest(enum_range(null::public.day_pack_code))::text)) then
    raise exception 'packType must be three_day, five_day or one_week' using errcode = 'PT422', detail = 'packs';
  end if;
  if (select count(distinct p ->> 'packType') from jsonb_array_elements(v_packs) p) <> jsonb_array_length(v_packs) then
    raise exception 'each pack may appear once' using errcode = 'PT422', detail = 'packs';
  end if;
  if exists (select 1 from jsonb_array_elements(v_packs) p
             where jsonb_typeof(p -> 'lines') is distinct from 'array'
                or jsonb_array_length(p -> 'lines') not between 1 and 50) then
    raise exception 'each pack must contain 1 to 50 items' using errcode = 'PT422', detail = 'lines';
  end if;

  -- One flat list in pack order, each line tagged with its pack.
  select jsonb_agg(l.e || jsonb_build_object('packType', p ->> 'packType') order by t.display_order, l.ord)
    into v_lines
  from jsonb_array_elements(v_packs) p
  join public.day_pack_types t on t.code::text = p ->> 'packType'
  cross join lateral jsonb_array_elements(p -> 'lines') with ordinality as l(e, ord);

  if jsonb_array_length(v_lines) > 100 then
    raise exception 'an order may contain at most 100 items' using errcode = 'PT422', detail = 'lines';
  end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e
             where jsonb_typeof(e) is distinct from 'object' or jsonb_typeof(e -> 'skuId') is distinct from 'string') then
    raise exception 'each item needs a skuId' using errcode = 'PT422', detail = 'lines';
  end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e
             group by e ->> 'packType', lower(e ->> 'skuId') having count(*) > 1) then
    raise exception 'each SKU may appear once per pack' using errcode = 'PT422', detail = 'lines';
  end if;
  if exists (select 1 from jsonb_array_elements(v_lines) e
             where not private.is_int_between(e -> 'quantity', 1, 999)) then
    raise exception 'quantity must be a whole number from 1 to 999' using errcode = 'PT422', detail = 'lines';
  end if;
  if v_method is null or v_method not in ('online', 'cod') then
    raise exception 'paymentMethod must be online or cod' using errcode = 'PT422', detail = 'paymentMethod';
  end if;

  -- Address: owned, not archived, serviceability rechecked now (ANDROID §4.11).
  select * into v_address from public.customer_addresses a
  where a.id = (p_request ->> 'addressId')::uuid and a.user_id = p_user_id and a.archived_at is null;
  if v_address.id is null then
    v_issues := v_issues || jsonb_build_object('type', 'address_not_found');
  else
    select * into v_svc from private.pin_serviceability(v_address.pin_code);
    if v_svc.result = 'serviceable' then
      v_zone := v_svc.zone_id;
    else
      v_issues := v_issues || jsonb_build_object('type', 'address_not_serviceable', 'result', v_svc.result,
                                                 'message', v_svc.message);
    end if;
  end if;

  -- Slot: active zone, before cutoff (server time), capacity left.
  select * into v_slot from public.delivery_slots s where s.id = (p_request ->> 'slotId')::uuid;
  if v_slot.id is null then
    v_issues := v_issues || jsonb_build_object('type', 'slot_closed');
  else
    v_slot_state := private.slot_state(v_slot);
    v_date := v_slot.slot_date;
    if v_slot_state = 'closed' then
      v_issues := v_issues || jsonb_build_object('type', 'slot_closed');
    elsif v_slot_state = 'full' then
      v_issues := v_issues || jsonb_build_object('type', 'slot_full');
    end if;
    if v_zone is not null and v_slot.zone_id <> v_zone then
      v_issues := v_issues || jsonb_build_object('type', 'slot_zone_mismatch');
    end if;
  end if;
  v_date := coalesce(v_date, public.current_business_date());

  select array_agg(distinct k.product_id) into v_product_ids
  from jsonb_array_elements(v_lines) e join public.product_skus k on k.id = (e ->> 'skuId')::uuid;

  for v_line in
    with req as (
      select (e ->> 'skuId')::uuid as sku_id, (e ->> 'quantity')::integer as qty, e ->> 'packType' as pack_type, ord
      from jsonb_array_elements(v_lines) with ordinality as t(e, ord)
    ),
    sk as (
      select r.sku_id, r.qty, r.pack_type, r.ord, k.id as found_id, k.product_id, k.sku_code, k.label,
             k.pack_quantity, k.price_paise, k.min_order_packs, k.max_order_packs, k.order_step_packs,
             coalesce(k.is_active and p.is_active and p.is_listable, false) as listable,
             p.name, p.base_unit, p.low_supply_threshold
      from req r
      left join public.product_skus k on k.id = r.sku_id
      left join public.products p on p.id = k.product_id
    ),
    pool as (
      select a.product_id, a.atp
      from private.product_availability_core(v_date, v_zone, v_product_ids) a
    ),
    demand as (
      select sk.product_id, sum(sk.qty * sk.pack_quantity) as base_demand
      from sk where sk.listable group by sk.product_id
    ),
    sku_total as (
      select sk.sku_id, sum(sk.qty) as total_qty from sk group by sk.sku_id
    )
    select sk.*, coalesce(pool.atp, 0) as atp, coalesce(demand.base_demand, 0) as base_demand, sku_total.total_qty,
           case
             when sk.found_id is null or not sk.listable then 0
             else (select case when c.cap < sk.min_order_packs then 0
                               else (sk.min_order_packs + floor((c.cap - sk.min_order_packs) / sk.order_step_packs) * sk.order_step_packs)::integer end
                   from (select least(floor(coalesce(pool.atp, 0) / sk.pack_quantity),
                                      coalesce(sk.max_order_packs, 2147483647)::numeric) as cap) c)
           end as max_orderable
    from sk
    join sku_total on sku_total.sku_id = sk.sku_id
    left join pool on pool.product_id = sk.product_id
    left join demand on demand.product_id = sk.product_id
    order by sk.ord
  loop
    v_line_issues := '[]'::jsonb;
    if v_line.found_id is null or not v_line.listable then
      v_line_issues := v_line_issues || jsonb_build_object('type', 'sku_inactive');
    elsif v_line.max_orderable = 0 then
      v_line_issues := v_line_issues || jsonb_build_object('type', 'unavailable');
    elsif v_line.qty < v_line.min_order_packs or (v_line.qty - v_line.min_order_packs) % v_line.order_step_packs <> 0 then
      -- The size's minimum and step apply to each pack line (decision 101).
      v_line_issues := v_line_issues || jsonb_build_object('type', 'quantity_invalid_step',
        'minOrderPacks', v_line.min_order_packs, 'orderStepPacks', v_line.order_step_packs);
    elsif v_line.total_qty > v_line.max_orderable or v_line.base_demand > v_line.atp then
      -- A size's total across the packs counts against its maximum, and every
      -- size of a product shares the product pool (decision 101).
      v_line_issues := v_line_issues || jsonb_build_object('type', 'quantity_above_max', 'maxOrderable', v_line.max_orderable);
    end if;

    if v_line.found_id is not null and v_line.listable then
      v_subtotal := v_subtotal + v_line.price_paise * v_line.qty;
      v_valid_lines := v_valid_lines + 1;
    end if;

    v_out_lines := v_out_lines || jsonb_build_object(
      'packType', v_line.pack_type,
      'skuId', v_line.sku_id,
      'productId', v_line.product_id,
      'productName', v_line.name,
      'skuCode', v_line.sku_code,
      'skuLabel', v_line.label,
      'packQuantity', case when v_line.pack_quantity is null then null else trim_scale(v_line.pack_quantity)::text end,
      'baseUnit', v_line.base_unit,
      'unitPricePaise', v_line.price_paise,
      'quantity', v_line.qty,
      'lineTotalPaise', case when v_line.listable then v_line.price_paise * v_line.qty else 0 end,
      'maxOrderable', v_line.max_orderable,
      'availabilityStatus', case
        when v_line.max_orderable = 0 then 'unavailable'
        when v_line.low_supply_threshold is not null and v_line.atp <= v_line.low_supply_threshold then 'limited'
        else 'available' end,
      'issues', v_line_issues);
  end loop;

  -- Per pack: name, days, label position, item count, subtotal; a hidden pack
  -- type can't be ordered.
  select coalesce(jsonb_agg(x.pack order by x.display_order), '[]'::jsonb) into v_out_packs
  from (
    select t.display_order, jsonb_build_object(
             'packType', t.code,
             'name', t.name,
             'days', t.days,
             'position', row_number() over (order by t.display_order),
             'itemCount', count(*),
             'subtotalPaise', sum((l ->> 'lineTotalPaise')::bigint),
             'issues', case when t.is_visible then '[]'::jsonb
                            else jsonb_build_array(jsonb_build_object('type', 'pack_type_unavailable')) end) as pack
    from jsonb_array_elements(v_out_lines) l
    join public.day_pack_types t on t.code::text = l ->> 'packType'
    group by t.code, t.name, t.days, t.display_order, t.is_visible
  ) x;

  select coalesce(jsonb_agg(jsonb_build_object('packType', l ->> 'packType', 'skuId', l ->> 'skuId',
                                               'quantity', l -> 'quantity', 'unitPricePaise', l -> 'unitPricePaise')
                            order by l ->> 'packType', l ->> 'skuId'), '[]'::jsonb)
    into v_fp_lines from jsonb_array_elements(v_out_lines) l;

  -- One delivery fee and one minimum for the whole order (decision 78).
  if v_valid_lines > 0 then v_fee := (v_cfg ->> 'deliveryFeePaise')::bigint; end if;
  if v_subtotal < (v_cfg ->> 'minimumOrderPaise')::bigint then
    v_issues := v_issues || jsonb_build_object('type', 'below_minimum_order',
                                               'minimumOrderPaise', (v_cfg ->> 'minimumOrderPaise')::bigint);
  end if;
  v_tax_mode := case when (v_cfg ->> 'pricesIncludeTax')::boolean then 'inclusive' else 'exclusive' end;
  -- Tax is not configured (CA review pending): 0 either way, never inferred.
  v_total := v_subtotal + v_fee;

  v_cod_ok := (v_cfg ->> 'codEnabled')::boolean
              and ((v_cfg ->> 'codMaxOrderPaise') is null or v_total <= (v_cfg ->> 'codMaxOrderPaise')::bigint);
  v_cod_reason := case when not (v_cfg ->> 'codEnabled')::boolean then 'cod_disabled'
                       when not v_cod_ok then 'cod_limit_exceeded' end;
  if v_method = 'cod' and not v_cod_ok then
    v_issues := v_issues || jsonb_build_object('type', 'payment_method_unavailable');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('type', p.policy_type, 'version', p.version_number, 'title', p.title)
                            order by p.policy_type), '[]'::jsonb)
    into v_policies
  from public.policy_versions p
  where p.status = 'published' and p.policy_type in ('cancellation', 'refund', 'delivery');

  v_can := jsonb_array_length(v_issues) = 0
           and not exists (select 1 from jsonb_array_elements(v_out_lines) l where jsonb_array_length(l -> 'issues') > 0)
           and not exists (select 1 from jsonb_array_elements(v_out_packs) pk where jsonb_array_length(pk -> 'issues') > 0);

  v_quote := jsonb_build_object(
    'packs', v_out_packs,
    'lines', v_out_lines,
    'subtotalPaise', v_subtotal,
    'discountPaise', 0,
    'deliveryFeePaise', v_fee,
    'tax', jsonb_build_object('mode', v_tax_mode, 'amountPaise', 0, 'configured', false),
    'totalPaise', v_total,
    'currency', 'INR',
    'minimumOrderPaise', (v_cfg ->> 'minimumOrderPaise')::bigint,
    'delivery', case when v_slot.id is null then null else jsonb_build_object(
      'slotId', v_slot.id, 'date', v_slot.slot_date, 'startsAt', to_char(v_slot.starts_at, 'HH24:MI'),
      'endsAt', to_char(v_slot.ends_at, 'HH24:MI'), 'cutoffAt', v_slot.cutoff_at, 'state', v_slot_state) end,
    'address', case when v_address.id is null then null else jsonb_build_object(
      'id', v_address.id, 'label', v_address.label, 'pinCode', v_address.pin_code,
      'serviceable', v_zone is not null) end,
    'paymentMethod', v_method,
    'paymentMethods', jsonb_build_array(
      jsonb_build_object('method', 'online', 'available', true, 'reason', null),
      jsonb_build_object('method', 'cod', 'available', v_cod_ok, 'reason', v_cod_reason)),
    'substitutionPreference', 'no_substitution',
    'policies', v_policies,
    'issues', v_issues,
    'canPlaceOrder', v_can);

  return jsonb_build_object(
    'quote', v_quote,
    'fingerprint', encode(extensions.digest(jsonb_build_object(
      'lines', v_fp_lines, 'subtotal', v_subtotal, 'fee', v_fee, 'total', v_total, 'taxMode', v_tax_mode,
      'slotId', v_slot.id, 'addressId', v_address.id, 'method', v_method, 'policies', v_policies)::text, 'sha256'), 'hex'),
    'canPlaceOrder', v_can,
    'totalPaise', v_total,
    'deliveryDate', v_date,
    'zoneId', v_zone,
    'productIds', to_jsonb(coalesce(v_product_ids, '{}'::uuid[])),
    'holdSeconds', (v_cfg ->> 'holdSeconds')::integer,
    'quoteTtlSeconds', (v_cfg ->> 'quoteTtlSeconds')::integer);
end;
$$;

-- Order summary for create-order and get-order-status: the packs, and each
-- line's pack (null for orders from before M2-5).
create or replace function private.order_summary(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'orderNumber', o.order_number,
    'status', o.status,
    'paymentStatus', o.payment_status,
    'paymentMethod', o.payment_method,
    'currency', o.currency_code,
    'subtotalPaise', o.subtotal_paise,
    'discountPaise', o.discount_paise,
    'deliveryFeePaise', o.delivery_fee_paise,
    'tax', jsonb_build_object('mode', o.tax_mode, 'amountPaise', o.tax_paise, 'configured', o.tax_configured),
    'totalPaise', o.total_paise,
    'delivery', jsonb_build_object('date', o.delivery_date, 'startsAt', to_char(o.slot_starts_at, 'HH24:MI'),
                                   'endsAt', to_char(o.slot_ends_at, 'HH24:MI')),
    'address', o.shipping_address_snapshot,
    'packs', coalesce((
      select jsonb_agg(jsonb_build_object(
               'packType', dp.day_pack_code, 'name', dp.name_snapshot, 'days', dp.days_snapshot,
               'position', dp.position, 'itemCount', dp.item_count, 'subtotalPaise', dp.subtotal_paise,
               'lastDay', dp.last_day)
             order by dp.position)
      from public.order_day_packs dp where dp.order_id = o.id), '[]'::jsonb),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'packType', dp.day_pack_code,
               'productId', i.product_id, 'skuId', i.sku_id, 'productName', i.product_name_snapshot,
               'skuLabel', i.sku_label_snapshot, 'quantity', i.quantity, 'unitPricePaise', i.unit_price_paise,
               'lineTotalPaise', i.line_total_paise, 'imageKey', private.product_image_key(i.product_id))
             order by i.line_number)
      from public.order_items i
      left join public.order_day_packs dp on dp.id = i.order_day_pack_id
      where i.order_id = o.id), '[]'::jsonb),
    'placedAt', o.placed_at,
    'confirmedAt', o.confirmed_at,
    'cancelledAt', o.cancelled_at,
    'cancellationReason', o.cancellation_reason,
    'reservationExpiresAt', o.reservation_expires_at)
  from public.orders o where o.id = p_order_id;
$$;

-- create-order (customer JWT), as before with the packs: one order, one
-- payment, one slot and one fee for the ticked packs (decision 78). Stock is
-- reserved per product, so a size in two packs reserves its total.
create or replace function public.customer_create_order(
  p_request jsonb,
  p_quote_id uuid,
  p_idempotency_key text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_request jsonb := private.normalize_checkout_request(p_request);
  v_request_fp text := encode(extensions.digest(v_request::text, 'sha256'), 'hex');
  v_existing public.orders%rowtype;
  v_quote public.checkout_quotes%rowtype;
  v_computed jsonb;
  v_slot public.delivery_slots%rowtype;
  v_address public.customer_addresses%rowtype;
  v_order_id uuid;
  v_method public.payment_method;
  v_expires timestamptz;
  v_reason text;
  v_line jsonb;
  v_pack jsonb;
  v_ord integer := 0;
  v_product record;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'idempotencyKey must be 16 to 64 letters, digits, - or _' using errcode = 'PT422', detail = 'idempotencyKey';
  end if;

  -- Serialize retries of the same checkout request.
  perform pg_advisory_xact_lock(hashtextextended('samkrushi.order-idempotency:' || v_uid::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.orders o where o.user_id = v_uid and o.idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    if v_existing.request_fingerprint <> v_request_fp then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return jsonb_build_object('outcome', 'existing', 'order', private.order_summary(v_existing.id));
  end if;

  select * into v_quote from public.checkout_quotes q where q.id = p_quote_id and q.user_id = v_uid;
  if v_quote.id is null then
    raise exception 'quote not found' using errcode = 'PT404';
  end if;

  -- Locks: products (sorted) then the slot row; ATP is recomputed under them.
  perform private.lock_products(array(
    select k.product_id
    from jsonb_array_elements(v_request -> 'packs') p
    cross join lateral jsonb_array_elements(case when jsonb_typeof(p -> 'lines') = 'array'
                                                 then p -> 'lines' else '[]'::jsonb end) e
    join public.product_skus k on k.id = (e ->> 'skuId')::uuid));
  select * into v_slot from public.delivery_slots s where s.id = (v_request ->> 'slotId')::uuid for update;

  v_computed := private.compute_quote(v_uid, v_request);
  v_reason := case
    when not (v_computed ->> 'canPlaceOrder')::boolean then 'issues'
    when v_computed ->> 'fingerprint' <> v_quote.fingerprint then 'changed'
    when v_quote.expires_at <= now() then 'expired'
  end;
  if v_reason is not null then
    return jsonb_build_object('outcome', 'quote_changed', 'reason', v_reason,
                              'quote', private.store_quote(v_uid, v_request, v_computed));
  end if;

  select * into v_address from public.customer_addresses a where a.id = (v_request ->> 'addressId')::uuid;
  v_method := (v_request ->> 'paymentMethod')::public.payment_method;
  v_expires := case when v_method = 'online'
                    then now() + make_interval(secs => (v_computed ->> 'holdSeconds')::integer) end;

  update public.delivery_slots set booked_count = booked_count + 1 where id = v_slot.id;

  insert into public.orders (
    order_number, user_id, status, payment_status, payment_method, substitution_preference,
    subtotal_paise, discount_paise, delivery_fee_paise, tax_paise, tax_mode, tax_configured, total_paise,
    zone_id, delivery_slot_id, delivery_date, slot_starts_at, slot_ends_at, address_id, shipping_address_snapshot,
    quote_id, idempotency_key, request_fingerprint, policy_versions, reservation_expires_at, confirmed_at
  ) values (
    private.next_document_number('order'), v_uid,
    case when v_method = 'cod' then 'confirmed' else 'pending_payment' end::public.order_status,
    case when v_method = 'cod' then 'cash_due' else 'pending' end::public.payment_status,
    v_method, 'no_substitution',
    (v_computed #>> '{quote,subtotalPaise}')::bigint, 0, (v_computed #>> '{quote,deliveryFeePaise}')::bigint,
    0, v_computed #>> '{quote,tax,mode}', false, (v_computed ->> 'totalPaise')::bigint,
    v_slot.zone_id, v_slot.id, v_slot.slot_date, v_slot.starts_at, v_slot.ends_at, v_address.id,
    jsonb_build_object('label', v_address.label, 'recipientName', v_address.recipient_name,
                       'contactPhone', v_address.contact_phone, 'line1', v_address.line1, 'line2', v_address.line2,
                       'landmark', v_address.landmark, 'locality', v_address.locality, 'city', v_address.city,
                       'state', v_address.state, 'pinCode', v_address.pin_code),
    v_quote.id, p_idempotency_key, v_request_fp, coalesce(v_computed #> '{quote,policies}', '[]'::jsonb),
    v_expires, case when v_method = 'cod' then now() end
  ) returning id into v_order_id;

  for v_pack in select pk from jsonb_array_elements(v_computed #> '{quote,packs}') pk loop
    insert into public.order_day_packs
      (order_id, position, day_pack_code, name_snapshot, days_snapshot, item_count, subtotal_paise)
    values (v_order_id, (v_pack ->> 'position')::smallint, (v_pack ->> 'packType')::public.day_pack_code,
            v_pack ->> 'name', (v_pack ->> 'days')::smallint, (v_pack ->> 'itemCount')::integer,
            (v_pack ->> 'subtotalPaise')::bigint);
  end loop;

  for v_line in select l from jsonb_array_elements(v_computed #> '{quote,lines}') l loop
    v_ord := v_ord + 1;
    insert into public.order_items (
      order_id, order_day_pack_id, line_number, product_id, sku_id, product_name_snapshot, sku_code_snapshot,
      sku_label_snapshot, pack_quantity_snapshot, base_unit_snapshot, sale_unit_snapshot, tax_code_snapshot,
      unit_price_paise, quantity, base_quantity, line_total_paise)
    select v_order_id, dp.id, v_ord, k.product_id, k.id, p.name, k.sku_code, k.label, k.pack_quantity, p.base_unit,
           k.sale_unit, k.tax_code, (v_line ->> 'unitPricePaise')::bigint, (v_line ->> 'quantity')::integer,
           k.pack_quantity * (v_line ->> 'quantity')::integer, (v_line ->> 'lineTotalPaise')::bigint
    from public.product_skus k
    join public.products p on p.id = k.product_id
    join public.order_day_packs dp on dp.order_id = v_order_id
                                  and dp.day_pack_code = (v_line ->> 'packType')::public.day_pack_code
    where k.id = (v_line ->> 'skuId')::uuid;
  end loop;

  for v_product in
    select i.product_id, sum(i.base_quantity) as qty from public.order_items i
    where i.order_id = v_order_id group by i.product_id order by i.product_id
  loop
    perform private.reserve_order_stock(v_order_id, v_product.product_id, v_slot.slot_date, v_slot.zone_id,
                                        v_product.qty, v_expires);
  end loop;

  if v_method = 'online' then
    insert into public.payments (order_id, amount_paise) values (v_order_id, (v_computed ->> 'totalPaise')::bigint);
  end if;

  perform private.add_order_history(v_order_id, null,
    case when v_method = 'cod' then 'confirmed' else 'pending_payment' end::public.order_status, null,
    case when v_method = 'cod' then 'cash_due' else 'pending' end::public.payment_status, 'customer', 'order placed');

  return jsonb_build_object('outcome', 'created', 'order', private.order_summary(v_order_id));
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Staff RPCs (Settings > Packs and Nutrition targets; designs m2-admin 28, 29)
-- -----------------------------------------------------------------------------
-- Default, "Shown in the app" and suggestions of one pack type. Exactly one
-- type is the default, and it is always shown.
create function public.admin_update_day_pack_type(
  p_code text,
  p_expected_version integer,
  p_is_visible boolean,
  p_is_default boolean,
  p_suggestions_enabled boolean,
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
  v_row public.day_pack_types%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  if p_code is null or p_code not in (select unnest(enum_range(null::public.day_pack_code))::text) then
    raise exception 'Unknown pack type' using errcode = 'PT422', detail = 'code';
  end if;
  if p_is_visible is null or p_is_default is null or p_suggestions_enabled is null then
    raise exception 'Give the default, shown and suggestions settings' using errcode = 'PT422';
  end if;
  -- The default moves between rows, so lock all three.
  perform 1 from public.day_pack_types for update;
  select * into v_row from public.day_pack_types where code = p_code::public.day_pack_code;
  if p_expected_version is null or v_row.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  if p_is_default and not p_is_visible then
    raise exception 'The default pack must be shown in the app' using errcode = 'PT422', detail = 'isVisible';
  end if;
  if v_row.is_default and not p_is_default then
    raise exception 'Make another pack the default instead' using errcode = 'PT422', detail = 'isDefault';
  end if;
  if p_is_default and not v_row.is_default then
    update public.day_pack_types set is_default = false, updated_by = (select auth.uid()) where is_default;
  end if;
  update public.day_pack_types
     set is_visible = p_is_visible, is_default = p_is_default, suggestions_enabled = p_suggestions_enabled,
         updated_by = (select auth.uid())
   where code = v_row.code
  returning * into v_row;
  return jsonb_build_object('code', v_row.code, 'version', v_row.version);
end;
$$;

create function public.admin_update_nutrition_target(
  p_age_group text,
  p_expected_version integer,
  p_vegetables_g integer,
  p_fruit_g integer,
  p_milk_ml integer,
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
  v_row public.nutrition_targets%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  if p_age_group is null or p_age_group not in (select unnest(enum_range(null::public.age_group))::text) then
    raise exception 'Unknown age group' using errcode = 'PT422', detail = 'ageGroup';
  end if;
  if p_vegetables_g is null or p_vegetables_g not between 0 and 5000 then
    raise exception 'Vegetables must be 0 to 5,000 g a day' using errcode = 'PT422', detail = 'vegetablesG';
  end if;
  if p_fruit_g is null or p_fruit_g not between 0 and 5000 then
    raise exception 'Fruit must be 0 to 5,000 g a day' using errcode = 'PT422', detail = 'fruitG';
  end if;
  if p_milk_ml is null or p_milk_ml not between 0 and 5000 then
    raise exception 'Milk must be 0 to 5,000 ml a day' using errcode = 'PT422', detail = 'milkMl';
  end if;
  select * into v_row from public.nutrition_targets where age_group = p_age_group::public.age_group for update;
  if p_expected_version is null or v_row.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  update public.nutrition_targets
     set vegetables_g = p_vegetables_g, fruit_g = p_fruit_g, milk_ml = p_milk_ml, updated_by = (select auth.uid())
   where age_group = v_row.age_group
  returning * into v_row;
  return jsonb_build_object('ageGroup', v_row.age_group, 'version', v_row.version);
end;
$$;

-- packs.suggestions and packs.reminder (app_settings rows are super_admin-only
-- through RLS, so operations reads them here).
create function public.admin_update_pack_setting(
  p_key text,
  p_value jsonb,
  p_expected_version integer,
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
  v_row public.app_settings%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  if p_key is null or p_key not in ('packs.suggestions', 'packs.reminder') then
    raise exception 'Unknown pack setting' using errcode = 'PT422', detail = 'key';
  end if;
  if not private.valid_pack_setting(p_key, p_value) then
    raise exception 'Invalid value for %', p_key using errcode = 'PT422', detail = 'value';
  end if;
  select * into v_row from public.app_settings where key = p_key for update;
  if v_row.key is null or p_expected_version is null or v_row.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  update public.app_settings set value = p_value, updated_by = (select auth.uid()) where key = p_key
  returning * into v_row;
  return jsonb_build_object('key', v_row.key, 'version', v_row.version);
end;
$$;

create function public.admin_get_pack_settings()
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
  return (
    select jsonb_object_agg(case s.key when 'packs.suggestions' then 'suggestions' else 'reminder' end,
                            jsonb_build_object('value', s.value, 'version', s.version))
    from public.app_settings s where s.key in ('packs.suggestions', 'packs.reminder'));
end;
$$;

revoke all on function public.admin_update_day_pack_type(text, integer, boolean, boolean, boolean, text, text) from public, anon;
revoke all on function public.admin_update_nutrition_target(text, integer, integer, integer, integer, text, text) from public, anon;
revoke all on function public.admin_update_pack_setting(text, jsonb, integer, text, text) from public, anon;
revoke all on function public.admin_get_pack_settings() from public, anon;
grant execute on function public.admin_update_day_pack_type(text, integer, boolean, boolean, boolean, text, text) to authenticated;
grant execute on function public.admin_update_nutrition_target(text, integer, integer, integer, integer, text, text) to authenticated;
grant execute on function public.admin_update_pack_setting(text, jsonb, integer, text, text) to authenticated;
grant execute on function public.admin_get_pack_settings() to authenticated;
