-- =============================================================================
-- Phase 6 — checkout write path (ADR-0014): settings validation, server quote,
-- idempotent create-order with atomic stock + slot reservation, order status,
-- hosted-checkout sessions. Payment events, expiry, refunds, exceptions and
-- jobs are in 20261202090200_payment_rpcs.sql.
--
-- Errors: PT403 forbidden, PT404 not found, PT409 conflict, PT422 validation,
-- PT503 "checkout_not_configured" (a required setting is missing/invalid).
-- =============================================================================

-- --------------------------------------------------------------- settings
create function private.setting_value(p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select s.value from public.app_settings s where s.key = p_key;
$$;
revoke all on function private.setting_value(text) from public, anon, authenticated;

create function private.is_int_between(p_value jsonb, p_min numeric, p_max numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(p_value) = 'number'
         and (p_value #>> '{}')::numeric = trunc((p_value #>> '{}')::numeric)
         and (p_value #>> '{}')::numeric between p_min and p_max, false);
$$;
revoke all on function private.is_int_between(jsonb, numeric, numeric) from public, anon;

create function private.valid_status_list(p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_typeof(p_value) = 'array'
         and not exists (select 1 from jsonb_array_elements(p_value) e
                         where jsonb_typeof(e) <> 'string'
                            or e #>> '{}' not in ('pending_payment', 'confirmed', 'processing', 'packed')), false);
$$;
revoke all on function private.valid_status_list(jsonb) from public, anon;

-- Shape check for every setting the checkout reads (mirrors the shared Zod
-- schemas in packages/shared/src/checkout.ts). Unknown keys are not editable.
create function private.valid_checkout_setting(p_key text, p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_key
    when 'checkout.delivery_fee' then
      jsonb_typeof(p_value) = 'object' and p_value ->> 'mode' = 'flat'
      and private.is_int_between(p_value -> 'amountPaise', 0, 10000000)
      and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'checkout.minimum_order_paise' then private.is_int_between(p_value, 0, 100000000)
    when 'tax.configuration' then
      jsonb_typeof(p_value) = 'object' and jsonb_typeof(p_value -> 'pricesIncludeTax') = 'boolean'
      -- No GST rates exist until a CA-approved configuration does (ADR-0014).
      and p_value -> 'taxConfigured' = 'false'::jsonb
      and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'checkout.reservation_hold_seconds' then private.is_int_between(p_value, 60, 86400)
    when 'checkout.quote_ttl_seconds' then private.is_int_between(p_value, 30, 3600)
    when 'payment.status_check_min_interval_seconds' then private.is_int_between(p_value, 5, 3600)
    when 'feature.cod_enabled' then jsonb_typeof(p_value) = 'boolean'
    when 'cod.policy' then
      jsonb_typeof(p_value) = 'object'
      and (p_value -> 'maxOrderPaise' = 'null'::jsonb or private.is_int_between(p_value -> 'maxOrderPaise', 1, 100000000))
      and (select count(*) from jsonb_object_keys(p_value)) = 1
    when 'order.cancellation_policy' then
      jsonb_typeof(p_value) = 'object'
      and private.valid_status_list(p_value -> 'customerCancellableStatuses')
      and private.valid_status_list(p_value -> 'approvalRequiredStatuses')
      and private.valid_status_list(p_value -> 'staffCancellableStatuses')
      and (select count(*) from jsonb_object_keys(p_value)) = 3
    when 'refund.policy' then
      jsonb_typeof(p_value) = 'object' and jsonb_typeof(p_value -> 'autoRefundOnCancellation') = 'boolean'
      and p_value ->> 'amount' = 'full' and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'payment.checkout_mode' then p_value = '"hosted"'::jsonb
    when 'rate_limit.checkout' then
      jsonb_typeof(p_value) = 'object'
      and (select count(*) from jsonb_object_keys(p_value)) = 4
      and not exists (
        select 1 from unnest(array['quote', 'createOrder', 'resumePayment', 'orderStatus']) k
        where not (private.is_int_between(p_value -> k -> 'limit', 1, 10000)
                   and private.is_int_between(p_value -> k -> 'windowSeconds', 1, 86400)))
    else false
  end, false);
$$;
revoke all on function private.valid_checkout_setting(text, jsonb) from public, anon;

-- Typed checkout configuration; fails closed when anything is missing/invalid.
create function private.checkout_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_key text;
  v_values jsonb := '{}'::jsonb;
  v_value jsonb;
begin
  foreach v_key in array array['checkout.delivery_fee', 'checkout.minimum_order_paise', 'tax.configuration',
                               'checkout.reservation_hold_seconds', 'checkout.quote_ttl_seconds',
                               'feature.cod_enabled', 'cod.policy', 'order.cancellation_policy', 'refund.policy',
                               'payment.status_check_min_interval_seconds'] loop
    v_value := private.setting_value(v_key);
    if v_value is null or not private.valid_checkout_setting(v_key, v_value) then
      raise exception 'checkout_not_configured' using errcode = 'PT503', detail = v_key;
    end if;
    v_values := v_values || jsonb_build_object(v_key, v_value);
  end loop;
  return jsonb_build_object(
    'deliveryFeePaise', (v_values #>> '{checkout.delivery_fee,amountPaise}')::bigint,
    'minimumOrderPaise', (v_values ->> 'checkout.minimum_order_paise')::bigint,
    'pricesIncludeTax', (v_values #>> '{tax.configuration,pricesIncludeTax}')::boolean,
    'holdSeconds', (v_values ->> 'checkout.reservation_hold_seconds')::integer,
    'quoteTtlSeconds', (v_values ->> 'checkout.quote_ttl_seconds')::integer,
    'codEnabled', (v_values ->> 'feature.cod_enabled')::boolean,
    'codMaxOrderPaise', (v_values #>> '{cod.policy,maxOrderPaise}')::bigint,
    'cancellation', v_values -> 'order.cancellation_policy',
    'refund', v_values -> 'refund.policy',
    'statusCheckSeconds', (v_values ->> 'payment.status_check_min_interval_seconds')::integer);
end;
$$;
revoke all on function private.checkout_config() from public, anon, authenticated;

-- Order numbers: SAM-ORD- + 6 digits (prototype format, business decision 37).
create or replace function private.next_document_number(p_kind text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  return case p_kind
    when 'po' then 'SAM-PO-' || lpad(nextval('private.po_number_seq')::text, 6, '0')
    when 'grn' then 'SAM-GRN-' || lpad(nextval('private.grn_number_seq')::text, 6, '0')
    when 'batch' then 'SAM-B-' || lpad(nextval('private.batch_number_seq')::text, 6, '0')
    when 'recall' then 'SAM-RC-' || lpad(nextval('private.recall_number_seq')::text, 6, '0')
    when 'order' then 'SAM-ORD-' || lpad(nextval('private.order_number_seq')::text, 6, '0')
  end;
end;
$$;

-- Slot state (shared by the quote and get-delivery-slots): server time only.
create function private.slot_state(p_slot public.delivery_slots)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_slot.status = 'closed' or p_slot.cutoff_at <= now() or p_slot.slot_date < public.current_business_date()
         or not exists (select 1 from public.service_zones z where z.id = p_slot.zone_id and z.status = 'active') then 'closed'
    when p_slot.booked_count >= p_slot.capacity then 'full'
    else 'available'
  end;
$$;
revoke all on function private.slot_state(public.delivery_slots) from public, anon, authenticated;

-- Phase 5 slot listing now counts booked orders.
create or replace function private.zone_slots(p_zone_id uuid, p_from date, p_days integer)
returns table (slot_id uuid, slot_date date, starts_at time, ends_at time, cutoff_at timestamptz, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.slot_date, s.starts_at, s.ends_at, s.cutoff_at, private.slot_state(s)
  from public.delivery_slots s
  join public.service_zones z on z.id = s.zone_id and z.status = 'active'
  where s.zone_id = p_zone_id
    and s.slot_date >= greatest(p_from, public.current_business_date())
    and s.slot_date < greatest(p_from, public.current_business_date()) + least(greatest(coalesce(p_days, 7), 1), 31)
  order by s.slot_date, s.starts_at;
$$;

-- ------------------------------------------------------------------ quote
-- Pure server computation from the normalized request
--   { lines: [{skuId, quantity}], addressId, slotId, paymentMethod }.
-- Client prices are never read. Returns { quote, fingerprint, canPlaceOrder,
-- totalPaise, deliveryDate, zoneId, productIds }.
create function private.compute_quote(p_user_id uuid, p_request jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb := private.checkout_config();
  v_lines jsonb := p_request -> 'lines';
  v_method text := p_request ->> 'paymentMethod';
  v_address public.customer_addresses%rowtype;
  v_slot public.delivery_slots%rowtype;
  v_svc record;
  v_zone uuid;
  v_date date;
  v_slot_state text;
  v_issues jsonb := '[]'::jsonb;
  v_out_lines jsonb := '[]'::jsonb;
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
  if jsonb_typeof(v_lines) is distinct from 'array' or jsonb_array_length(v_lines) not between 1 and 50 then
    raise exception 'lines must contain 1 to 50 items' using errcode = 'PT422', detail = 'lines';
  end if;
  if (select count(distinct e ->> 'skuId') from jsonb_array_elements(v_lines) e) <> jsonb_array_length(v_lines) then
    raise exception 'each SKU may appear once' using errcode = 'PT422', detail = 'lines';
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
      select (e ->> 'skuId')::uuid as sku_id, (e ->> 'quantity')::integer as qty, ord
      from jsonb_array_elements(v_lines) with ordinality as t(e, ord)
    ),
    sk as (
      select r.sku_id, r.qty, r.ord, k.id as found_id, k.product_id, k.sku_code, k.label, k.pack_quantity,
             k.price_paise, k.min_order_packs, k.max_order_packs, k.order_step_packs,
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
    )
    select sk.*, coalesce(pool.atp, 0) as atp, coalesce(demand.base_demand, 0) as base_demand,
           case
             when sk.found_id is null or not sk.listable then 0
             else (select case when c.cap < sk.min_order_packs then 0
                               else (sk.min_order_packs + floor((c.cap - sk.min_order_packs) / sk.order_step_packs) * sk.order_step_packs)::integer end
                   from (select least(floor(coalesce(pool.atp, 0) / sk.pack_quantity),
                                      coalesce(sk.max_order_packs, 2147483647)::numeric) as cap) c)
           end as max_orderable
    from sk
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
      v_line_issues := v_line_issues || jsonb_build_object('type', 'quantity_invalid_step',
        'minOrderPacks', v_line.min_order_packs, 'orderStepPacks', v_line.order_step_packs);
    elsif v_line.qty > v_line.max_orderable or v_line.base_demand > v_line.atp then
      -- Several packs of one product share the product pool.
      v_line_issues := v_line_issues || jsonb_build_object('type', 'quantity_above_max', 'maxOrderable', v_line.max_orderable);
    end if;

    if v_line.found_id is not null and v_line.listable then
      v_subtotal := v_subtotal + v_line.price_paise * v_line.qty;
      v_valid_lines := v_valid_lines + 1;
    end if;

    v_out_lines := v_out_lines || jsonb_build_object(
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

  select coalesce(jsonb_agg(jsonb_build_object('skuId', l ->> 'skuId', 'quantity', l -> 'quantity',
                                               'unitPricePaise', l -> 'unitPricePaise') order by l ->> 'skuId'), '[]'::jsonb)
    into v_fp_lines from jsonb_array_elements(v_out_lines) l;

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
           and not exists (select 1 from jsonb_array_elements(v_out_lines) l where jsonb_array_length(l -> 'issues') > 0);

  v_quote := jsonb_build_object(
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
revoke all on function private.compute_quote(uuid, jsonb) from public, anon, authenticated;

create function private.store_quote(p_user_id uuid, p_request jsonb, p_computed jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_expires timestamptz := now() + make_interval(secs => (p_computed ->> 'quoteTtlSeconds')::integer);
begin
  insert into public.checkout_quotes (user_id, fingerprint, request, quote, total_paise, can_place_order, expires_at)
  values (p_user_id, p_computed ->> 'fingerprint', p_request, p_computed -> 'quote',
          (p_computed ->> 'totalPaise')::bigint, (p_computed ->> 'canPlaceOrder')::boolean, v_expires)
  returning id into v_id;
  return (p_computed -> 'quote') || jsonb_build_object('quoteId', v_id, 'expiresAt', v_expires);
end;
$$;
revoke all on function private.store_quote(uuid, jsonb, jsonb) from public, anon, authenticated;

-- Normalizes the request (sorted lines) so equal requests fingerprint equally.
create function private.normalize_checkout_request(p_request jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_build_object('skuId', lower(e ->> 'skuId'), 'quantity', e -> 'quantity')
                                        order by lower(e ->> 'skuId'))
                       from jsonb_array_elements(case when jsonb_typeof(p_request -> 'lines') = 'array'
                                                      then p_request -> 'lines' else '[]'::jsonb end) e), '[]'::jsonb),
    'addressId', lower(p_request ->> 'addressId'),
    'slotId', lower(p_request ->> 'slotId'),
    'paymentMethod', p_request ->> 'paymentMethod',
    'substitutionPreference', coalesce(p_request ->> 'substitutionPreference', 'no_substitution'));
$$;
revoke all on function private.normalize_checkout_request(jsonb) from public, anon;

-- get-checkout-quote (customer JWT). Non-binding; reserves nothing.
create function public.customer_get_checkout_quote(p_request jsonb, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_request jsonb := private.normalize_checkout_request(p_request);
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  return private.store_quote(v_uid, v_request, private.compute_quote(v_uid, v_request));
end;
$$;

-- ------------------------------------------------------------- history
create function private.add_order_history(
  p_order_id uuid,
  p_old_status public.order_status,
  p_new_status public.order_status,
  p_old_payment public.payment_status,
  p_new_payment public.payment_status,
  p_source text,
  p_reason text default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.order_status_history
    (order_id, old_status, new_status, old_payment_status, new_payment_status, source, reason, changed_by, request_id)
  values (p_order_id, p_old_status, p_new_status, p_old_payment, p_new_payment, p_source, left(p_reason, 500),
          (select auth.uid()), private.current_request_id());
$$;
revoke all on function private.add_order_history(uuid, public.order_status, public.order_status, public.payment_status,
  public.payment_status, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------- reservations
-- Reserve base-unit stock for one product of an order: eligible on-hand
-- batches first (FIFO by receipt), then the business date's supply pool,
-- never above ATP (ADR-0007). The caller holds private.lock_products().
create function private.reserve_order_stock(
  p_order_id uuid,
  p_product_id uuid,
  p_business_date date,
  p_zone_id uuid,
  p_quantity numeric,
  p_expires_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_atp numeric;
  v_remaining numeric := p_quantity;
  v_batch record;
  v_take numeric;
begin
  select a.atp into v_atp from private.product_availability_core(p_business_date, p_zone_id, array[p_product_id]) a;
  if coalesce(v_atp, 0) < p_quantity then
    raise exception 'insufficient_stock' using errcode = 'PT409';
  end if;

  for v_batch in
    select b.id, bal.on_hand - bal.reserved as free
    from public.product_batches b
    cross join lateral private.batch_balance(b.id) bal
    where b.product_id = p_product_id and b.status = 'active'
    order by b.received_at, b.id
  loop
    exit when v_remaining <= 0;
    continue when v_batch.free <= 0;
    v_take := least(v_batch.free, v_remaining);
    insert into public.inventory_reservations
      (product_id, business_date, zone_id, batch_id, quantity, status, expires_at, reference_type, reference_id)
    values (p_product_id, p_business_date, p_zone_id, v_batch.id, v_take, 'active', p_expires_at, 'order', p_order_id);
    v_remaining := v_remaining - v_take;
  end loop;

  if v_remaining > 0 then
    insert into public.inventory_reservations
      (product_id, business_date, zone_id, batch_id, quantity, status, expires_at, reference_type, reference_id)
    values (p_product_id, p_business_date, p_zone_id, null, v_remaining, 'active', p_expires_at, 'order', p_order_id);
  end if;
end;
$$;
revoke all on function private.reserve_order_stock(uuid, uuid, date, uuid, numeric, timestamptz) from public, anon, authenticated;

-- Release an order's stock and slot holds (cancel / expiry).
create function private.release_order_holds(p_order_id uuid, p_reservation_status public.reservation_status)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_released integer;
begin
  with released as (
    update public.inventory_reservations
       set status = p_reservation_status, status_changed_at = now()
     where reference_type = 'order' and reference_id = p_order_id and status = 'active'
     returning id
  )
  select count(*) into v_released from released;

  update public.delivery_slots s
     set booked_count = greatest(0, s.booked_count - 1)
    from public.orders o
   where o.id = p_order_id and o.slot_booked and s.id = o.delivery_slot_id;
  update public.orders set slot_booked = false where id = p_order_id and slot_booked;

  update public.checkout_sessions set revoked_at = now()
   where order_id = p_order_id and opened_at is null and revoked_at is null;
  return v_released;
end;
$$;
revoke all on function private.release_order_holds(uuid, public.reservation_status) from public, anon, authenticated;

create function private.has_open_payment_exception(p_order_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.payment_exceptions e where e.order_id = p_order_id and e.status = 'open');
$$;
revoke all on function private.has_open_payment_exception(uuid) from public, anon, authenticated;

-- --------------------------------------------------------- order summary
-- Primary public product image (product-images bucket key) for order display.
create function private.product_image_key(p_product_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select pi.storage_key from public.product_images pi
  where pi.product_id = p_product_id
  order by pi.is_primary desc, pi.display_order, pi.created_at
  limit 1;
$$;
revoke all on function private.product_image_key(uuid) from public, anon, authenticated;

create function private.order_summary(p_order_id uuid)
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
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'productId', i.product_id, 'skuId', i.sku_id, 'productName', i.product_name_snapshot,
               'skuLabel', i.sku_label_snapshot, 'quantity', i.quantity, 'unitPricePaise', i.unit_price_paise,
               'lineTotalPaise', i.line_total_paise, 'imageKey', private.product_image_key(i.product_id))
             order by i.line_number)
      from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'placedAt', o.placed_at,
    'confirmedAt', o.confirmed_at,
    'cancelledAt', o.cancelled_at,
    'cancellationReason', o.cancellation_reason,
    'reservationExpiresAt', o.reservation_expires_at)
  from public.orders o where o.id = p_order_id;
$$;
revoke all on function private.order_summary(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------- create order
-- create-order (customer JWT). Outcomes:
--   created        new order (+ reservations, slot booking, payment row)
--   existing       same idempotency key + same request → the same order
--   quote_changed  prices/availability/slot/fees differ from the quote, the
--                  quote expired, or it has issues → a NEW quote, no order
create function public.customer_create_order(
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
    select k.product_id from jsonb_array_elements(v_request -> 'lines') e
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

  for v_line in select l from jsonb_array_elements(v_computed #> '{quote,lines}') l loop
    v_ord := v_ord + 1;
    insert into public.order_items (
      order_id, line_number, product_id, sku_id, product_name_snapshot, sku_code_snapshot, sku_label_snapshot,
      pack_quantity_snapshot, base_unit_snapshot, sale_unit_snapshot, tax_code_snapshot,
      unit_price_paise, quantity, base_quantity, line_total_paise)
    select v_order_id, v_ord, k.product_id, k.id, p.name, k.sku_code, k.label, k.pack_quantity, p.base_unit,
           k.sale_unit, k.tax_code, (v_line ->> 'unitPricePaise')::bigint, (v_line ->> 'quantity')::integer,
           k.pack_quantity * (v_line ->> 'quantity')::integer, (v_line ->> 'lineTotalPaise')::bigint
    from public.product_skus k join public.products p on p.id = k.product_id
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

-- ---------------------------------------------------------- order status
-- get-order-status (customer JWT): safe summary, server-derived timeline,
-- payment state, refunds and cancellation eligibility.
create function private.order_status_payload(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_policy jsonb := private.setting_value('order.cancellation_policy');
  v_steps text[] := array['placed', 'payment', 'processing', 'packed', 'out_for_delivery', 'delivered'];
  v_reached integer;
  v_timeline jsonb := '[]'::jsonb;
  v_last_open timestamptz;
  v_exception boolean;
  v_allowed boolean;
  v_approval boolean;
begin
  select * into v_order from public.orders where id = p_order_id;
  select * into v_payment from public.payments where order_id = p_order_id;
  v_exception := private.has_open_payment_exception(p_order_id);

  -- Furthest milestone reached (fulfilment statuses arrive in Phase 7).
  v_reached := case v_order.status
    when 'pending_payment' then 1
    when 'confirmed' then 2
    when 'processing' then 3
    when 'packed' then 4
    when 'out_for_delivery' then 5
    when 'delivered' then 6
    when 'delivery_failed' then 5
    when 'returned' then 5
    else (case when v_order.confirmed_at is not null then 2 else 1 end)
  end;
  for i in 1 .. array_length(v_steps, 1) loop
    exit when v_order.status in ('cancelled', 'delivery_failed', 'returned') and i > v_reached;
    v_timeline := v_timeline || jsonb_build_object(
      'key', v_steps[i],
      'state', case when i < v_reached or (i = v_reached and v_order.status = 'delivered') then 'done'
                    when i = v_reached then (case when v_order.status in ('cancelled', 'delivery_failed', 'returned') then 'done' else 'current' end)
                    else 'upcoming' end,
      'at', case v_steps[i]
              when 'placed' then to_jsonb(v_order.placed_at)
              when 'payment' then to_jsonb(v_order.confirmed_at)
              else coalesce((select to_jsonb(min(h.created_at)) from public.order_status_history h
                             where h.order_id = p_order_id and h.new_status::text = v_steps[i]), 'null'::jsonb)
            end);
  end loop;
  if v_order.status in ('cancelled', 'delivery_failed', 'returned') then
    v_timeline := v_timeline || jsonb_build_object('key', v_order.status, 'state', 'done',
      'at', coalesce(to_jsonb(v_order.cancelled_at),
                     (select to_jsonb(max(h.created_at)) from public.order_status_history h
                      where h.order_id = p_order_id and h.new_status = v_order.status)));
  end if;

  v_allowed := coalesce(v_policy -> 'customerCancellableStatuses' ? v_order.status::text, false) and not v_exception;
  v_approval := coalesce(v_policy -> 'approvalRequiredStatuses' ? v_order.status::text, false);

  select max(s.opened_at) into v_last_open from public.checkout_sessions s where s.order_id = p_order_id;

  return private.order_summary(p_order_id) || jsonb_build_object(
    'payment', jsonb_build_object(
      'status', v_order.payment_status,
      'method', v_order.payment_method,
      'attempt', case when v_payment.last_attempt_failed_at is not null
                           and v_payment.last_attempt_failed_at >= coalesce(v_last_open, '-infinity'::timestamptz)
                           and v_payment.status = 'pending' then 'failed' else 'none' end,
      'underReview', v_exception,
      'canResume', v_order.status = 'pending_payment' and v_order.payment_method = 'online'
                   and v_payment.status = 'pending' and v_order.reservation_expires_at > now() and not v_exception,
      'reservationExpiresAt', v_order.reservation_expires_at),
    'timeline', v_timeline,
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'amountPaise', r.amount_paise, 'status', r.status,
                                          'createdAt', r.created_at, 'processedAt', r.processed_at) order by r.created_at)
      from public.refunds r where r.order_id = p_order_id), '[]'::jsonb),
    'cancellationEligibility', jsonb_build_object(
      'allowed', v_allowed,
      'requiresApproval', v_allowed and v_approval,
      'reason', case when v_allowed then null
                     when v_order.status = 'cancelled' then 'already_cancelled'
                     when v_exception then 'payment_under_review'
                     else 'status_not_cancellable' end));
end;
$$;
revoke all on function private.order_status_payload(uuid) from public, anon, authenticated;

create function public.customer_get_order_status(p_order_id uuid)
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
  if not exists (select 1 from public.orders o where o.id = p_order_id and o.user_id = v_uid) then
    raise exception 'order not found' using errcode = 'PT404';
  end if;
  return private.order_status_payload(p_order_id);
end;
$$;

-- Customer order list (Orders tab, ANDROID §4.16): the caller's own orders
-- only (auth.uid()), newest first, with item count, up to four image keys and
-- the latest refund state. Served by a definer function because product
-- images are not directly readable by customers.
create function public.customer_order_list(p_group text default 'all', p_limit integer default 30, p_offset integer default 0)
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
        'placedAt', o.placed_at, 'cancelledAt', o.cancelled_at,
        'itemCount', (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id),
        'imageKeys', coalesce((select jsonb_agg(k) from (
            select private.product_image_key(i.product_id) as k from public.order_items i
            where i.order_id = o.id order by i.line_number limit 4) keys where k is not null), '[]'::jsonb),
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

-- ------------------------------------------------------ checkout sessions
-- Payable check for create-order / resume-payment (customer JWT). Returns the
-- server amount and the provider order id (null → the Edge Function creates it).
create function public.customer_payable_order(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
begin
  if v_uid is null or not private.has_role('customer') then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select * into v_order from public.orders o where o.id = p_order_id and o.user_id = v_uid;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  select * into v_payment from public.payments where order_id = p_order_id;
  if v_order.payment_method <> 'online' or v_payment.id is null then
    raise exception 'order_not_payable' using errcode = 'PT409', detail = 'not_online';
  elsif v_payment.status <> 'pending' then
    raise exception 'order_not_payable' using errcode = 'PT409', detail = 'already_paid';
  elsif v_order.status <> 'pending_payment' then
    raise exception 'order_not_payable' using errcode = 'PT409', detail = 'order_closed';
  elsif v_order.reservation_expires_at <= now() + interval '30 seconds' then
    raise exception 'order_not_payable' using errcode = 'PT409', detail = 'hold_expired';
  elsif private.has_open_payment_exception(p_order_id) then
    raise exception 'order_not_payable' using errcode = 'PT409', detail = 'under_review';
  end if;
  return jsonb_build_object('orderId', v_order.id, 'orderNumber', v_order.order_number,
    'amountPaise', v_payment.amount_paise, 'currency', v_payment.currency_code,
    'providerOrderId', v_payment.provider_order_id, 'reservationExpiresAt', v_order.reservation_expires_at);
end;
$$;

-- Edge Functions (service role) attach the provider order created on the server.
create function public.service_attach_provider_order(p_order_id uuid, p_provider_order_id text, p_amount_paise bigint, p_currency text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
begin
  select * into v_payment from public.payments where order_id = p_order_id for update;
  if v_payment.id is null then raise exception 'payment not found' using errcode = 'PT404'; end if;
  if v_payment.amount_paise <> p_amount_paise or p_currency <> v_payment.currency_code then
    raise exception 'provider order amount mismatch' using errcode = 'PT409';
  end if;
  if v_payment.provider_order_id is not null then
    if v_payment.provider_order_id <> p_provider_order_id then
      raise exception 'provider order already attached' using errcode = 'PT409';
    end if;
    return;
  end if;
  perform set_config('app.actor_role', 'system', true);
  perform set_config('app.source', 'payments', true);
  update public.payments set provider_order_id = p_provider_order_id where id = v_payment.id;
end;
$$;

-- Issues a single-use hosted-checkout session (customer JWT). The plaintext
-- token is returned once; only its SHA-256 is stored. Older unopened sessions
-- are revoked. Expires with the reservation hold.
create function public.customer_issue_checkout_session(p_order_id uuid, p_return_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payable jsonb := public.customer_payable_order(p_order_id);
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires timestamptz := (v_payable ->> 'reservationExpiresAt')::timestamptz;
begin
  if v_payable ->> 'providerOrderId' is null then
    raise exception 'order_not_payable' using errcode = 'PT409', detail = 'provider_order_missing';
  end if;
  if p_return_url is null or p_return_url !~ '^[a-z][a-z0-9+.-]*://[A-Za-z0-9/._~:?&=%-]*$' or char_length(p_return_url) > 300 then
    raise exception 'invalid return url' using errcode = 'PT422', detail = 'returnUrl';
  end if;
  update public.checkout_sessions set revoked_at = now()
   where order_id = p_order_id and opened_at is null and revoked_at is null;
  insert into public.checkout_sessions (order_id, token_hash, return_url, expires_at)
  values (p_order_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_return_url, v_expires);
  return jsonb_build_object('token', v_token, 'expiresAt', v_expires);
end;
$$;

-- Hosted payment page (admin-web server, service role): exchanges the token
-- ONCE for what Standard Checkout needs. No PII beyond the order number.
create function public.service_open_checkout_session(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.checkout_sessions%rowtype;
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_state text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'invalid');
  end if;
  select * into v_session from public.checkout_sessions s
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') for update;
  if v_session.id is null then return jsonb_build_object('state', 'invalid'); end if;
  select * into v_order from public.orders where id = v_session.order_id;
  select * into v_payment from public.payments where order_id = v_session.order_id;

  v_state := case
    when v_payment.status <> 'pending' then 'paid_or_closed'
    when v_order.status <> 'pending_payment' then 'paid_or_closed'
    when v_session.opened_at is not null then 'used'
    when v_session.revoked_at is not null or v_session.expires_at <= now() then 'expired'
    when private.has_open_payment_exception(v_order.id) or v_payment.provider_order_id is null then 'unavailable'
    else 'ready'
  end;
  if v_state <> 'ready' then
    return jsonb_build_object('state', v_state, 'returnUrl', v_session.return_url, 'orderId', v_order.id);
  end if;

  update public.checkout_sessions set opened_at = now() where id = v_session.id;
  return jsonb_build_object(
    'state', 'ready',
    'orderId', v_order.id,
    'orderNumber', v_order.order_number,
    'amountPaise', v_payment.amount_paise,
    'currency', v_payment.currency_code,
    'providerOrderId', v_payment.provider_order_id,
    'expiresAt', v_session.expires_at,
    'returnUrl', v_session.return_url,
    'storeName', private.setting_value('store.display_name') #>> '{}');
end;
$$;

-- ------------------------------------------------------------------ grants
revoke all on function public.customer_get_checkout_quote(jsonb, text) from public, anon;
revoke all on function public.customer_create_order(jsonb, uuid, text, text) from public, anon;
revoke all on function public.customer_get_order_status(uuid) from public, anon;
revoke all on function public.customer_order_list(text, integer, integer) from public, anon;
grant execute on function public.customer_order_list(text, integer, integer) to authenticated;
revoke all on function public.customer_payable_order(uuid) from public, anon;
revoke all on function public.customer_issue_checkout_session(uuid, text) from public, anon;
grant execute on function public.customer_get_checkout_quote(jsonb, text), public.customer_create_order(jsonb, uuid, text, text),
  public.customer_get_order_status(uuid), public.customer_payable_order(uuid),
  public.customer_issue_checkout_session(uuid, text) to authenticated;

revoke all on function public.service_attach_provider_order(uuid, text, bigint, text) from public, anon, authenticated;
revoke all on function public.service_open_checkout_session(text) from public, anon, authenticated;
grant execute on function public.service_attach_provider_order(uuid, text, bigint, text),
  public.service_open_checkout_session(text) to service_role;
