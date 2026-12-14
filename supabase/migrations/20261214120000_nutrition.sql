-- Nutrient values (ADR-0020, M2 spec §4): IFCT 2017 reference foods, product
-- nutrition per 100 g of edible portion with draft and approval, and the
-- approximate weight of piece and bunch sizes (decision 97).
--
-- Only the dev script `pnpm dev:ifct` loads ifct_foods: storing IFCT data for a
-- product needs NIN's written permission, so hosted projects stay empty until
-- it is recorded (decision 69). Values for customers come only from approved
-- rows, through the catalog functions (service role).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. IFCT reference foods (values per 100 g of edible portion)
-- -----------------------------------------------------------------------------
create table public.ifct_foods (
  code text primary key check (code ~ '^[A-Z][0-9]{3}$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  scientific_name text check (scientific_name is null or char_length(scientific_name) <= 120),
  local_names text check (local_names is null or char_length(local_names) <= 2000),
  food_group text not null check (char_length(btrim(food_group)) between 1 and 80),
  energy_kj numeric(7, 1) not null check (energy_kj between 0 and 5000),
  -- IFCT rounds a few oils to 100.01 g of fat per 100 g, hence 101.
  protein_g numeric(6, 2) not null check (protein_g between 0 and 101),
  fat_g numeric(6, 2) not null check (fat_g between 0 and 101),
  carbohydrate_g numeric(6, 2) not null check (carbohydrate_g between 0 and 101),
  fibre_g numeric(6, 2) not null check (fibre_g between 0 and 101),
  calcium_mg numeric(8, 2) not null check (calcium_mg between 0 and 5000),
  iron_mg numeric(7, 2) not null check (iron_mg between 0 and 500),
  magnesium_mg numeric(7, 2) not null check (magnesium_mg between 0 and 2000),
  potassium_mg numeric(8, 2) not null check (potassium_mg between 0 and 10000),
  vitamin_c_mg numeric(7, 2) not null check (vitamin_c_mg between 0 and 3000),
  folate_ug numeric(8, 1) not null check (folate_ug between 0 and 10000),
  beta_carotene_ug numeric(9, 1) not null check (beta_carotene_ug between 0 and 100000),
  data_version text not null check (char_length(btrim(data_version)) between 1 and 80),
  loaded_at timestamptz not null default now()
);
comment on table public.ifct_foods is
  'IFCT 2017 (ICMR–NIN) foods, per 100 g of edible portion. Loaded by pnpm dev:ifct in dev and test only (decision 69). '
  'Not audited: reference data replaced only by the import script, which records data_version and loaded_at on each row.';

create index ifct_foods_name_trgm_idx on public.ifct_foods using gin (name extensions.gin_trgm_ops);

alter table public.ifct_foods enable row level security;
revoke all on public.ifct_foods from anon, authenticated;
grant select on public.ifct_foods to authenticated;
create policy ifct_foods_select on public.ifct_foods
  for select to authenticated using ((select private.can_read_catalog()));

-- -----------------------------------------------------------------------------
-- 2. Product nutrition
-- -----------------------------------------------------------------------------
create type public.nutrition_source as enum ('ifct_2017', 'supplier_label');
create type public.nutrition_status as enum ('draft', 'approved');

create table public.product_nutrition (
  product_id uuid primary key references public.products (id),
  source public.nutrition_source not null,
  ifct_code text references public.ifct_foods (code),
  -- Per 100 g of edible portion. NULL means "not reported" (for example vitamin B12 in IFCT).
  energy_kcal numeric(6, 1) check (energy_kcal between 0 and 1000),
  protein_g numeric(6, 2) check (protein_g between 0 and 101),
  fat_g numeric(6, 2) check (fat_g between 0 and 101),
  carbohydrate_g numeric(6, 2) check (carbohydrate_g between 0 and 101),
  fibre_g numeric(6, 2) check (fibre_g between 0 and 101),
  calcium_mg numeric(8, 2) check (calcium_mg between 0 and 5000),
  iron_mg numeric(7, 2) check (iron_mg between 0 and 500),
  magnesium_mg numeric(7, 2) check (magnesium_mg between 0 and 2000),
  potassium_mg numeric(8, 2) check (potassium_mg between 0 and 10000),
  vitamin_c_mg numeric(7, 2) check (vitamin_c_mg between 0 and 3000),
  folate_ug numeric(8, 1) check (folate_ug between 0 and 10000),
  beta_carotene_ug numeric(9, 1) check (beta_carotene_ug between 0 and 100000),
  vitamin_b12_ug numeric(6, 2) check (vitamin_b12_ug between 0 and 1000),
  data_version text not null check (char_length(btrim(data_version)) between 1 and 80),
  status public.nutrition_status not null default 'draft',
  -- NULL approver: approved by a dev script (service role); the audit log has the actor.
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  approval_reason text check (approval_reason is null or char_length(approval_reason) between 3 and 500),
  version integer not null default 1,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_nutrition_ifct_code check ((source = 'ifct_2017') = (ifct_code is not null)),
  constraint product_nutrition_approval check (
    (status = 'approved') = (approved_at is not null and approval_reason is not null)
  )
);
comment on table public.product_nutrition is
  'Nutrient values per product, per 100 g of edible portion (ADR-0020 §2). Customers see approved rows only, through the catalog functions.';

create index product_nutrition_ifct_code_idx on public.product_nutrition (ifct_code);

create trigger product_nutrition_set_updated_at
  before update on public.product_nutrition
  for each row execute function private.set_updated_at();

create trigger product_nutrition_bump_version
  before insert or update on public.product_nutrition
  for each row execute function private.bump_version();

create trigger product_nutrition_immutable_columns
  before update on public.product_nutrition
  for each row execute function private.forbid_column_change('product_id', 'created_at', 'created_by');

create trigger product_nutrition_audit
  after insert or update or delete on public.product_nutrition
  for each row execute function private.audit_row_change('product_id');

alter table public.product_nutrition enable row level security;
revoke all on public.product_nutrition from anon, authenticated;
grant select on public.product_nutrition to authenticated;
create policy product_nutrition_select on public.product_nutrition
  for select to authenticated using ((select private.can_read_catalog()));

-- -----------------------------------------------------------------------------
-- 3. Weight of piece and bunch sizes (decision 97)
-- -----------------------------------------------------------------------------
alter table public.product_skus
  add column approx_net_grams numeric(8, 1)
    check (approx_net_grams is null or (approx_net_grams > 0 and approx_net_grams <= 100000));
comment on column public.product_skus.approx_net_grams is
  'Approximate weight in grams of a piece or bunch size, entered by staff (decision 97). Mass sizes convert their quantity exactly.';

-- Same rules as before, plus: only piece and bunch sizes carry an approximate weight.
create or replace function private.validate_product_sku()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_precision smallint;
  v_dimension public.unit_dimension;
begin
  select p.quantity_precision, u.dimension into v_precision, v_dimension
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
  if new.approx_net_grams is not null and v_dimension is distinct from 'count' then
    raise exception 'only piece and bunch sizes have an approximate weight' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Staff RPCs (super_admin, operations_admin)
-- -----------------------------------------------------------------------------

-- One value from the label form: a JSON number or decimal string, or null.
create function private.nutrition_value(
  p_values jsonb,
  p_key text,
  p_max numeric,
  p_scale integer,
  p_label text,
  p_required boolean default false
)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_raw jsonb := p_values -> p_key;
  v_text text;
  v_value numeric;
begin
  if v_raw is null or v_raw = 'null'::jsonb or (jsonb_typeof(v_raw) = 'string' and btrim(v_raw #>> '{}') = '') then
    if p_required then
      raise exception 'Enter the % from the label', p_label using errcode = 'PT422', detail = p_key;
    end if;
    return null;
  end if;
  if jsonb_typeof(v_raw) not in ('number', 'string') then
    raise exception 'The % value must be a number', p_label using errcode = 'PT422', detail = p_key;
  end if;
  v_text := btrim(v_raw #>> '{}');
  if v_text !~ '^[0-9]+(\.[0-9]+)?$' then
    raise exception 'The % value must be a number', p_label using errcode = 'PT422', detail = p_key;
  end if;
  v_value := v_text::numeric;
  if v_value > p_max then
    raise exception 'The % value can be at most %', p_label, p_max using errcode = 'PT422', detail = p_key;
  end if;
  if v_value <> round(v_value, p_scale) then
    raise exception 'The % value has too many decimals', p_label using errcode = 'PT422', detail = p_key;
  end if;
  return v_value;
end;
$$;
revoke all on function private.nutrition_value(jsonb, text, numeric, integer, text, boolean) from public, anon;
grant execute on function private.nutrition_value(jsonb, text, numeric, integer, text, boolean) to authenticated, service_role;

-- Saves a draft: from an IFCT food (values copied here, never typed) or from a supplier label.
-- A draft over approved values takes them out of the app until they are approved again.
create function public.admin_save_product_nutrition(
  p_product_id uuid,
  p_expected_version integer,
  p_source text,
  p_ifct_code text,
  p_values jsonb,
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
  v_row public.product_nutrition%rowtype;
  v_exists boolean;
  v_food public.ifct_foods%rowtype;
  v_new public.product_nutrition%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);

  if not exists (select 1 from public.products p where p.id = p_product_id) then
    raise exception 'product not found' using errcode = 'PT404';
  end if;
  if p_source is null or p_source not in ('ifct_2017', 'supplier_label') then
    raise exception 'Choose IFCT 2017 or the supplier label' using errcode = 'PT422', detail = 'source';
  end if;

  select * into v_row from public.product_nutrition where product_id = p_product_id for update;
  v_exists := found;
  if v_exists and (p_expected_version is null or v_row.version <> p_expected_version) then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  if not v_exists and p_expected_version is not null then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;

  v_new.product_id := p_product_id;
  v_new.source := p_source::public.nutrition_source;
  if p_source = 'ifct_2017' then
    select * into v_food from public.ifct_foods f where f.code = btrim(coalesce(p_ifct_code, ''));
    if not found then
      raise exception 'Choose an IFCT food' using errcode = 'PT422', detail = 'ifctCode';
    end if;
    v_new.ifct_code := v_food.code;
    v_new.energy_kcal := round(v_food.energy_kj / 4.184, 1);
    v_new.protein_g := v_food.protein_g;
    v_new.fat_g := v_food.fat_g;
    v_new.carbohydrate_g := v_food.carbohydrate_g;
    v_new.fibre_g := v_food.fibre_g;
    v_new.calcium_mg := v_food.calcium_mg;
    v_new.iron_mg := v_food.iron_mg;
    v_new.magnesium_mg := v_food.magnesium_mg;
    v_new.potassium_mg := v_food.potassium_mg;
    v_new.vitamin_c_mg := v_food.vitamin_c_mg;
    v_new.folate_ug := v_food.folate_ug;
    v_new.beta_carotene_ug := v_food.beta_carotene_ug;
    v_new.vitamin_b12_ug := null; -- not in IFCT 2017
    v_new.data_version := v_food.data_version;
  else
    if p_values is null or jsonb_typeof(p_values) <> 'object' then
      raise exception 'Enter the values from the label' using errcode = 'PT422', detail = 'values';
    end if;
    v_new.ifct_code := null;
    v_new.energy_kcal := private.nutrition_value(p_values, 'energyKcal', 1000, 1, 'energy', true);
    v_new.protein_g := private.nutrition_value(p_values, 'proteinG', 100, 2, 'protein', true);
    v_new.fat_g := private.nutrition_value(p_values, 'fatG', 100, 2, 'fat', true);
    v_new.carbohydrate_g := private.nutrition_value(p_values, 'carbohydrateG', 100, 2, 'carbohydrate', true);
    v_new.fibre_g := private.nutrition_value(p_values, 'fibreG', 100, 2, 'dietary fibre');
    v_new.calcium_mg := private.nutrition_value(p_values, 'calciumMg', 5000, 2, 'calcium');
    v_new.iron_mg := private.nutrition_value(p_values, 'ironMg', 500, 2, 'iron');
    v_new.magnesium_mg := private.nutrition_value(p_values, 'magnesiumMg', 2000, 2, 'magnesium');
    v_new.potassium_mg := private.nutrition_value(p_values, 'potassiumMg', 10000, 2, 'potassium');
    v_new.vitamin_c_mg := private.nutrition_value(p_values, 'vitaminCMg', 3000, 2, 'vitamin C');
    v_new.folate_ug := private.nutrition_value(p_values, 'folateUg', 10000, 1, 'folate');
    v_new.beta_carotene_ug := private.nutrition_value(p_values, 'betaCaroteneUg', 100000, 1, 'β-carotene');
    v_new.vitamin_b12_ug := private.nutrition_value(p_values, 'vitaminB12Ug', 1000, 2, 'vitamin B12');
    v_new.data_version := 'Supplier label';
  end if;

  if v_exists then
    update public.product_nutrition
       set source = v_new.source, ifct_code = v_new.ifct_code,
           energy_kcal = v_new.energy_kcal, protein_g = v_new.protein_g, fat_g = v_new.fat_g,
           carbohydrate_g = v_new.carbohydrate_g, fibre_g = v_new.fibre_g, calcium_mg = v_new.calcium_mg,
           iron_mg = v_new.iron_mg, magnesium_mg = v_new.magnesium_mg, potassium_mg = v_new.potassium_mg,
           vitamin_c_mg = v_new.vitamin_c_mg, folate_ug = v_new.folate_ug,
           beta_carotene_ug = v_new.beta_carotene_ug, vitamin_b12_ug = v_new.vitamin_b12_ug,
           data_version = v_new.data_version,
           status = 'draft', approved_by = null, approved_at = null, approval_reason = null,
           updated_by = (select auth.uid())
     where product_id = p_product_id
    returning * into v_row;
  else
    insert into public.product_nutrition (
      product_id, source, ifct_code, energy_kcal, protein_g, fat_g, carbohydrate_g, fibre_g, calcium_mg,
      iron_mg, magnesium_mg, potassium_mg, vitamin_c_mg, folate_ug, beta_carotene_ug, vitamin_b12_ug,
      data_version, status, created_by, updated_by
    ) values (
      v_new.product_id, v_new.source, v_new.ifct_code, v_new.energy_kcal, v_new.protein_g, v_new.fat_g,
      v_new.carbohydrate_g, v_new.fibre_g, v_new.calcium_mg, v_new.iron_mg, v_new.magnesium_mg,
      v_new.potassium_mg, v_new.vitamin_c_mg, v_new.folate_ug, v_new.beta_carotene_ug, v_new.vitamin_b12_ug,
      v_new.data_version, 'draft', (select auth.uid()), (select auth.uid())
    )
    returning * into v_row;
  end if;

  return jsonb_build_object('productId', v_row.product_id, 'status', v_row.status, 'version', v_row.version);
end;
$$;

comment on function public.admin_save_product_nutrition(uuid, integer, text, text, jsonb, text, text) is
  'Saves a product''s nutrient values as a draft (ADR-0020 §2): copied from an IFCT food, or typed from a supplier label.';

create function public.admin_approve_product_nutrition(
  p_product_id uuid,
  p_expected_version integer,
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
  v_row public.product_nutrition%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);

  select * into v_row from public.product_nutrition where product_id = p_product_id for update;
  if not found then
    raise exception 'nutrition not found' using errcode = 'PT404';
  end if;
  if p_expected_version is null or v_row.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  if v_row.status = 'approved' then
    raise exception 'These values are already approved' using errcode = 'PT409';
  end if;

  update public.product_nutrition
     set status = 'approved', approved_by = (select auth.uid()), approved_at = now(),
         approval_reason = v_reason, updated_by = (select auth.uid())
   where product_id = p_product_id
  returning * into v_row;

  return jsonb_build_object('productId', v_row.product_id, 'status', v_row.status, 'version', v_row.version);
end;
$$;

comment on function public.admin_approve_product_nutrition(uuid, integer, text, text) is
  'Approves a product''s draft nutrient values with a reason, so the app shows them (ADR-0020 §2).';

-- Sets or clears (p_grams null) the approximate weight of a piece or bunch size.
create function public.admin_set_sku_net_weight(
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
  if v_dimension is distinct from 'count' then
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
  'Sets the approximate weight of a piece or bunch size, with a reason (decision 97, ADR-0020 §3).';

revoke all on function public.admin_save_product_nutrition(uuid, integer, text, text, jsonb, text, text) from public, anon;
revoke all on function public.admin_approve_product_nutrition(uuid, integer, text, text) from public, anon;
revoke all on function public.admin_set_sku_net_weight(uuid, integer, numeric, text, text) from public, anon;
grant execute on function public.admin_save_product_nutrition(uuid, integer, text, text, jsonb, text, text) to authenticated;
grant execute on function public.admin_approve_product_nutrition(uuid, integer, text, text) to authenticated;
grant execute on function public.admin_set_sku_net_weight(uuid, integer, numeric, text, text) to authenticated;
