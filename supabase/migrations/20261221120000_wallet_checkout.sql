-- M2-6 step 6.3 part 3 (ADR-0022 §6, decision 106): the wallet at pack checkout.
--
-- "Use wallet balance" (useWallet) is part of the pack request. The quote pays from the wallet
-- first, up to the balance and the total, and Razorpay takes the rest. An order keeps its wallet
-- part in orders.wallet_paise (fixed once placed); creating it debits the wallet (order_payment)
-- in the same transaction, and the payment row is for the online part only. An order the wallet
-- covers has no payment row: it is confirmed at once with payment status `captured`, its method
-- stays `online` (nothing is collected online) and its stock is held without expiry.
--
-- An unpaid order that lapses or is cancelled gives its wallet part back (payment_returned). A
-- refund of a paid order goes to the card or UPI first, up to what the online payment can still
-- refund, and the rest back to the wallet at once (order_refund); an order paid only from the
-- wallet is refunded to the wallet. A payment exception's refund stays with the provider. The
-- order's payment status then counts both parts.
--
-- A request without the wallet normalizes and fingerprints as before, so m1 clients and retries
-- keep working; COD never uses the wallet.

-- -----------------------------------------------------------------------------
-- 1. Columns
-- -----------------------------------------------------------------------------
alter table public.orders add column wallet_paise bigint not null default 0;
alter table public.orders add constraint orders_wallet_bounded check (wallet_paise >= 0 and wallet_paise <= total_paise);
alter table public.orders add constraint orders_wallet_online check (wallet_paise = 0 or payment_method = 'online');
comment on column public.orders.wallet_paise is
  'Paid from the SAMKRUSHI wallet when the order was placed (decision 106); the payment row is the online rest.';
create trigger orders_wallet_fixed before update on public.orders
  for each row execute function private.forbid_column_change('wallet_paise');

-- One key per refund or return: the wallet part of a refund carries the refund's key, so a retry
-- never credits twice.
alter table public.wallet_entries add column idempotency_key text unique
  check (idempotency_key is null or idempotency_key ~ '^[A-Za-z0-9_:-]{16,100}$');

-- Same as 20261218120000, with an idempotency key: the same key returns the entry it wrote.
drop function private.wallet_post(uuid, public.wallet_entry_kind, bigint, text, uuid, uuid);
create function private.wallet_post(
  p_user uuid,
  p_kind public.wallet_entry_kind,
  p_amount_paise bigint,
  p_reason text default null,
  p_order_id uuid default null,
  p_milk_booking_id uuid default null,
  p_idempotency_key text default null
)
returns public.wallet_entries
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance bigint;
  v_entry public.wallet_entries%rowtype;
begin
  if p_user is null or p_kind is null or p_amount_paise is null or p_amount_paise = 0 then
    raise exception 'A wallet entry needs a customer, a kind and an amount' using errcode = 'PT422', detail = 'amountPaise';
  end if;
  insert into public.wallets (user_id) values (p_user) on conflict (user_id) do nothing;
  select balance_paise into v_balance from public.wallets where user_id = p_user for update;
  -- Checked under the wallet lock, so a concurrent retry sees the first entry.
  if p_idempotency_key is not null then
    select * into v_entry from public.wallet_entries e where e.idempotency_key = p_idempotency_key;
    if v_entry.id is not null then
      if v_entry.user_id <> p_user or v_entry.kind <> p_kind or v_entry.amount_paise <> p_amount_paise
         or v_entry.order_id is distinct from p_order_id or v_entry.milk_booking_id is distinct from p_milk_booking_id then
        raise exception 'idempotency_key_reused' using errcode = 'PT409';
      end if;
      return v_entry;
    end if;
  end if;
  if v_balance + p_amount_paise < 0 then
    raise exception 'wallet_insufficient' using errcode = 'PT409', detail = 'amountPaise';
  end if;
  update public.wallets set balance_paise = v_balance + p_amount_paise where user_id = p_user;
  insert into public.wallet_entries (user_id, kind, amount_paise, balance_after_paise, order_id, milk_booking_id,
                                     reason, created_by, request_id, idempotency_key)
  values (p_user, p_kind, p_amount_paise, v_balance + p_amount_paise, p_order_id, p_milk_booking_id,
          nullif(btrim(p_reason), ''), (select auth.uid()), private.current_request_id(), p_idempotency_key)
  returning * into v_entry;
  return v_entry;
end;
$$;
revoke all on function private.wallet_post(uuid, public.wallet_entry_kind, bigint, text, uuid, uuid, text)
  from public, anon, authenticated;

-- What an order's wallet part still holds: paid from the wallet, less what came back.
create function private.order_wallet_left(p_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(0, o.wallet_paise - coalesce((
           select sum(e.amount_paise) from public.wallet_entries e
            where e.order_id = o.id and e.kind in ('payment_returned', 'order_refund')), 0))::bigint
    from public.orders o
   where o.id = p_order_id;
$$;
revoke all on function private.order_wallet_left(uuid) from public, anon, authenticated;

-- Gives an unpaid order's wallet part back (decision 106: the hold lapsed or the order was
-- cancelled before payment). The caller holds the order row lock.
create function private.return_order_wallet(p_order_id uuid)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_left bigint := private.order_wallet_left(p_order_id);
begin
  if coalesce(v_left, 0) <= 0 then return 0; end if;
  select o.user_id into v_user from public.orders o where o.id = p_order_id;
  perform private.wallet_post(v_user, 'payment_returned', v_left, null, p_order_id, null, 'returned:' || p_order_id::text);
  return v_left;
end;
$$;
revoke all on function private.return_order_wallet(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Quote (20261215090000) with "Use wallet balance"
-- -----------------------------------------------------------------------------
-- useWallet is part of the request only when it isn't false, so a request without the wallet
-- normalizes (and fingerprints) exactly as before; any other value is refused by the quote.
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
    'substitutionPreference', coalesce(p_request ->> 'substitutionPreference', 'no_substitution'))
  || case when p_request -> 'useWallet' is null or p_request -> 'useWallet' = 'false'::jsonb then '{}'::jsonb
          else jsonb_build_object('useWallet', p_request -> 'useWallet') end;
$$;

-- As 20261215090000, and: with useWallet an online order pays from the wallet first, up to the
-- balance and the total (decision 106). The quote adds walletBalancePaise, useWallet, walletPaise
-- and onlinePaise (what the online payment takes; 0 for COD). The wallet part joins the
-- fingerprint only when the box is ticked, so a balance that changes before create-order
-- answers quote_changed.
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
  v_use_wallet boolean;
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
  v_balance bigint;
  v_wallet bigint := 0;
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
  if p_request ? 'useWallet' and jsonb_typeof(p_request -> 'useWallet') is distinct from 'boolean' then
    raise exception 'useWallet must be true or false' using errcode = 'PT422', detail = 'useWallet';
  end if;
  v_use_wallet := coalesce((p_request ->> 'useWallet')::boolean, false);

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

  -- The wallet pays first for an online order (decision 106); COD never uses it.
  v_balance := coalesce((select w.balance_paise from public.wallets w where w.user_id = p_user_id), 0);
  if v_use_wallet and v_method = 'online' then
    v_wallet := least(v_balance, v_total);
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
    'walletBalancePaise', v_balance,
    'useWallet', v_use_wallet,
    'walletPaise', v_wallet,
    'onlinePaise', case when v_method = 'online' then v_total - v_wallet else 0 end,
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
    'fingerprint', encode(extensions.digest((jsonb_build_object(
      'lines', v_fp_lines, 'subtotal', v_subtotal, 'fee', v_fee, 'total', v_total, 'taxMode', v_tax_mode,
      'slotId', v_slot.id, 'addressId', v_address.id, 'method', v_method, 'policies', v_policies)
      || case when v_use_wallet then jsonb_build_object('wallet', v_wallet) else '{}'::jsonb end)::text, 'sha256'), 'hex'),
    'canPlaceOrder', v_can,
    'totalPaise', v_total,
    'deliveryDate', v_date,
    'zoneId', v_zone,
    'productIds', to_jsonb(coalesce(v_product_ids, '{}'::uuid[])),
    'holdSeconds', (v_cfg ->> 'holdSeconds')::integer,
    'quoteTtlSeconds', (v_cfg ->> 'quoteTtlSeconds')::integer);
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Orders: the summary and create-order
-- -----------------------------------------------------------------------------
-- As 20261215090000, with the wallet part and the online part (0 for COD).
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
    'walletPaise', o.wallet_paise,
    'onlinePaise', case when o.payment_method = 'online' then o.total_paise - o.wallet_paise else 0 end,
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

-- create-order (customer JWT), as 20261215090000 with the wallet (decision 106): the wallet row
-- is locked after the products and the slot (cancellations and expiry release the slot before
-- they give the wallet part back), the quote is recomputed under all three, the wallet part is
-- debited (order_payment) and the payment row is the online rest. An order the wallet covers is
-- confirmed at once, paid (`captured`) without a payment row, and holds its stock without expiry.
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
  v_wallet bigint;
  v_online bigint;
  v_wallet_paid boolean;
  v_status public.order_status;
  v_payment_status public.payment_status;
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

  -- Locks: products (sorted), the slot row, then the wallet; ATP and the balance are recomputed under them.
  perform private.lock_products(array(
    select k.product_id
    from jsonb_array_elements(v_request -> 'packs') p
    cross join lateral jsonb_array_elements(case when jsonb_typeof(p -> 'lines') = 'array'
                                                 then p -> 'lines' else '[]'::jsonb end) e
    join public.product_skus k on k.id = (e ->> 'skuId')::uuid));
  select * into v_slot from public.delivery_slots s where s.id = (v_request ->> 'slotId')::uuid for update;
  perform 1 from public.wallets w where w.user_id = v_uid for update;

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
  v_wallet := coalesce((v_computed #>> '{quote,walletPaise}')::bigint, 0);
  v_online := case when v_method = 'online' then (v_computed ->> 'totalPaise')::bigint - v_wallet else 0 end;
  v_wallet_paid := v_method = 'online' and v_wallet > 0 and v_online = 0;
  v_status := case when v_method = 'cod' or v_wallet_paid then 'confirmed' else 'pending_payment' end::public.order_status;
  v_payment_status := case when v_method = 'cod' then 'cash_due' when v_wallet_paid then 'captured'
                           else 'pending' end::public.payment_status;
  v_expires := case when v_method = 'online' and not v_wallet_paid
                    then now() + make_interval(secs => (v_computed ->> 'holdSeconds')::integer) end;

  update public.delivery_slots set booked_count = booked_count + 1 where id = v_slot.id;

  insert into public.orders (
    order_number, user_id, status, payment_status, payment_method, substitution_preference,
    subtotal_paise, discount_paise, delivery_fee_paise, tax_paise, tax_mode, tax_configured, total_paise, wallet_paise,
    zone_id, delivery_slot_id, delivery_date, slot_starts_at, slot_ends_at, address_id, shipping_address_snapshot,
    quote_id, idempotency_key, request_fingerprint, policy_versions, reservation_expires_at, confirmed_at
  ) values (
    private.next_document_number('order'), v_uid, v_status, v_payment_status, v_method, 'no_substitution',
    (v_computed #>> '{quote,subtotalPaise}')::bigint, 0, (v_computed #>> '{quote,deliveryFeePaise}')::bigint,
    0, v_computed #>> '{quote,tax,mode}', false, (v_computed ->> 'totalPaise')::bigint, v_wallet,
    v_slot.zone_id, v_slot.id, v_slot.slot_date, v_slot.starts_at, v_slot.ends_at, v_address.id,
    jsonb_build_object('label', v_address.label, 'recipientName', v_address.recipient_name,
                       'contactPhone', v_address.contact_phone, 'line1', v_address.line1, 'line2', v_address.line2,
                       'landmark', v_address.landmark, 'locality', v_address.locality, 'city', v_address.city,
                       'state', v_address.state, 'pinCode', v_address.pin_code),
    v_quote.id, p_idempotency_key, v_request_fp, coalesce(v_computed #> '{quote,policies}', '[]'::jsonb),
    v_expires, case when v_status = 'confirmed' then now() end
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

  if v_wallet > 0 then
    perform private.wallet_post(v_uid, 'order_payment', -v_wallet, null, v_order_id);
  end if;
  if v_online > 0 then
    insert into public.payments (order_id, amount_paise) values (v_order_id, v_online);
  end if;

  perform private.add_order_history(v_order_id, null, v_status, null, v_payment_status, 'customer', 'order placed');

  return jsonb_build_object('outcome', 'created', 'order', private.order_summary(v_order_id));
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. An unpaid order gives its wallet part back (20261202090200 + payment_returned)
-- -----------------------------------------------------------------------------
create or replace function public.service_expire_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform private.payment_context('system');
  select * into v_order from public.orders where id = p_order_id for update;
  perform 1 from public.payments where order_id = p_order_id for update;
  if v_order.id is null or v_order.status <> 'pending_payment' or v_order.reservation_expires_at > now()
     or private.has_open_payment_exception(p_order_id)
     or exists (select 1 from public.payments p where p.order_id = p_order_id and p.status <> 'pending') then
    return jsonb_build_object('expired', false);
  end if;
  perform private.release_order_holds(p_order_id, 'expired');
  update public.payments set status = 'voided' where order_id = p_order_id;
  update public.orders
     set status = 'cancelled', payment_status = 'voided', cancelled_at = now(),
         cancellation_reason = 'Payment was not completed in time', reservation_expires_at = null
   where id = p_order_id;
  perform private.add_order_history(p_order_id, 'pending_payment', 'cancelled', v_order.payment_status, 'voided',
                                    'system', 'payment not completed before the hold expired');
  perform private.return_order_wallet(p_order_id);
  return jsonb_build_object('expired', true);
end;
$$;

-- create-order compensation: the provider order could not be created → cancel, release, give the wallet part back.
create or replace function public.service_cancel_unpaid_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform private.payment_context('system');
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.status <> 'pending_payment'
     or exists (select 1 from public.payments p where p.order_id = p_order_id and (p.status <> 'pending' or p.provider_order_id is not null)) then
    return;
  end if;
  perform private.release_order_holds(p_order_id, 'released');
  update public.payments set status = 'voided' where order_id = p_order_id;
  update public.orders
     set status = 'cancelled', payment_status = 'voided', cancelled_at = now(),
         cancellation_reason = left(p_reason, 500), reservation_expires_at = null
   where id = p_order_id;
  perform private.add_order_history(p_order_id, 'pending_payment', 'cancelled', 'pending', 'voided', 'system', p_reason);
  perform private.return_order_wallet(p_order_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Refunds: the card or UPI first, the rest to the wallet (decision 106)
-- -----------------------------------------------------------------------------
-- An order's payment status after refunds, counting both parts: refunded when everything paid
-- (online captures plus the wallet part that wasn't given back) has come back, otherwise
-- partially refunded once anything has. For an order without a wallet part this is the online
-- payment's status, as before.
create function private.order_refund_status(p_order_id uuid)
returns public.payment_status
language sql
stable
security definer
set search_path = ''
as $$
  with o as (select o.id, o.wallet_paise from public.orders o where o.id = p_order_id),
  w as (select coalesce(sum(e.amount_paise) filter (where e.kind = 'payment_returned'), 0) as returned,
               coalesce(sum(e.amount_paise) filter (where e.kind = 'order_refund'), 0) as refunded
          from public.wallet_entries e where e.order_id = p_order_id),
  p as (select coalesce(sum(p.captured_amount_paise), 0) as captured, coalesce(sum(p.refunded_amount_paise), 0) as refunded
          from public.payments p where p.order_id = p_order_id)
  select case
           when p.refunded + w.refunded = 0 then 'captured'
           when p.refunded + w.refunded >= p.captured + o.wallet_paise - w.returned then 'refunded'
           else 'partially_refunded'
         end::public.payment_status
    from o, w, p;
$$;
revoke all on function private.order_refund_status(uuid) from public, anon, authenticated;

-- The provider part of a refund (20261202090200 create_refund): a refunds row for the online
-- payment, bounded by captured minus earlier refunds, that create-refund submits. Also used
-- alone for a payment exception, whose money is the provider's.
create function private.create_provider_refund(
  p_order_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_idempotency_key text,
  p_source text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_existing public.refunds%rowtype;
  v_refundable bigint;
  v_amount bigint;
  v_id uuid;
begin
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_:-]{16,100}$' then
    raise exception 'idempotencyKey is invalid' using errcode = 'PT422', detail = 'idempotencyKey';
  end if;
  select * into v_existing from public.refunds where idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    if v_existing.order_id is distinct from p_order_id then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return jsonb_build_object('refundId', v_existing.id, 'amountPaise', v_existing.amount_paise,
                              'status', v_existing.status, 'existing', true);
  end if;
  select * into v_payment from public.payments where order_id = p_order_id for update;
  if v_payment.id is null or v_payment.status not in ('captured', 'partially_refunded') then
    raise exception 'nothing to refund: no captured online payment' using errcode = 'PT409';
  end if;
  select v_payment.captured_amount_paise - coalesce(sum(r.amount_paise), 0) into v_refundable
  from public.refunds r where r.payment_id = v_payment.id and r.status not in ('failed', 'cancelled');
  v_amount := coalesce(p_amount_paise, v_refundable);
  if v_amount <= 0 or v_amount > v_refundable then
    raise exception 'refund amount must be between ₹0.01 and the refundable balance (% paise)', v_refundable
      using errcode = 'PT422', detail = 'amountPaise';
  end if;
  insert into public.refunds (order_id, payment_id, amount_paise, reason, source, idempotency_key, requested_by)
  values (p_order_id, v_payment.id, v_amount, private.require_reason(p_reason), p_source, p_idempotency_key, (select auth.uid()))
  returning id into v_id;
  return jsonb_build_object('refundId', v_id, 'amountPaise', v_amount, 'status', 'requested', 'existing', false);
end;
$$;
revoke all on function private.create_provider_refund(uuid, bigint, text, text, text) from public, anon, authenticated;

-- A refund of an order (admin, cancellation, short pack, return): to the card or UPI first, up to
-- what the online payment can still refund, and the rest back to the wallet at once, with the
-- same idempotency key. p_amount_paise null = everything refundable. Returns { refundId (the
-- provider part, null when there is none), status (its status), amountPaise, onlinePaise,
-- walletPaise, existing }.
create or replace function private.create_refund(
  p_order_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_idempotency_key text,
  p_source text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_refund public.refunds%rowtype;
  v_entry public.wallet_entries%rowtype;
  v_online_left bigint := 0;
  v_wallet_left bigint;
  v_amount bigint;
  v_online bigint;
  v_wallet bigint;
  v_provider jsonb;
  v_new public.payment_status;
begin
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_:-]{16,100}$' then
    raise exception 'idempotencyKey is invalid' using errcode = 'PT422', detail = 'idempotencyKey';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;

  -- The same key returns what it did the first time (both parts are written together).
  select * into v_refund from public.refunds where idempotency_key = p_idempotency_key;
  select * into v_entry from public.wallet_entries where idempotency_key = p_idempotency_key;
  if v_refund.id is not null or v_entry.id is not null then
    if (v_refund.id is not null and v_refund.order_id is distinct from p_order_id)
       or (v_entry.id is not null and (v_entry.order_id is distinct from p_order_id or v_entry.kind <> 'order_refund')) then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return jsonb_build_object(
      'refundId', v_refund.id, 'status', v_refund.status,
      'amountPaise', coalesce(v_refund.amount_paise, 0) + coalesce(v_entry.amount_paise, 0),
      'onlinePaise', coalesce(v_refund.amount_paise, 0), 'walletPaise', coalesce(v_entry.amount_paise, 0),
      'existing', true);
  end if;

  if v_order.payment_status not in ('captured', 'partially_refunded') then
    raise exception 'nothing to refund: no captured online payment' using errcode = 'PT409';
  end if;
  select * into v_payment from public.payments where order_id = p_order_id for update;
  if v_payment.status in ('captured', 'partially_refunded') then
    select v_payment.captured_amount_paise - coalesce(sum(r.amount_paise), 0) into v_online_left
      from public.refunds r where r.payment_id = v_payment.id and r.status not in ('failed', 'cancelled');
  end if;
  v_wallet_left := coalesce(private.order_wallet_left(p_order_id), 0);
  v_amount := coalesce(p_amount_paise, v_online_left + v_wallet_left);
  if v_amount <= 0 or v_amount > v_online_left + v_wallet_left then
    raise exception 'refund amount must be between ₹0.01 and the refundable balance (% paise)', v_online_left + v_wallet_left
      using errcode = 'PT422', detail = 'amountPaise';
  end if;
  v_online := least(v_amount, v_online_left);
  v_wallet := v_amount - v_online;

  if v_online > 0 then
    v_provider := private.create_provider_refund(p_order_id, v_online, v_reason, p_idempotency_key, p_source);
  end if;
  if v_wallet > 0 then
    perform private.wallet_post(v_order.user_id, 'order_refund', v_wallet, v_reason, p_order_id, null, p_idempotency_key);
    -- The wallet part is refunded now; the provider part when Razorpay confirms it.
    v_new := private.order_refund_status(p_order_id);
    if v_new is distinct from v_order.payment_status then
      update public.orders set payment_status = v_new where id = p_order_id;
      perform private.add_order_history(p_order_id, v_order.status, v_order.status, v_order.payment_status, v_new,
        case when (select auth.uid()) = v_order.user_id then 'customer'
             when (select auth.uid()) is null then 'system' else 'admin' end,
        'refunded to the wallet');
    end if;
  end if;
  return jsonb_build_object(
    'refundId', v_provider ->> 'refundId', 'status', v_provider ->> 'status',
    'amountPaise', v_amount, 'onlinePaise', v_online, 'walletPaise', v_wallet, 'existing', false);
end;
$$;

-- Applies a processed provider refund (20261218120000); an order's status counts its wallet part too.
create or replace function private.apply_refund_processed(p_refund_id uuid, p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_new public.payment_status;
  v_order_new public.payment_status;
begin
  select * into v_refund from public.refunds where id = p_refund_id for update;
  if v_refund.status = 'processed' then return; end if;
  select * into v_payment from public.payments where id = v_refund.payment_id for update;
  update public.refunds set status = 'processed', processed_at = now(), failure_reason = null where id = p_refund_id;
  v_new := case when v_payment.refunded_amount_paise + v_refund.amount_paise >= v_payment.captured_amount_paise
                then 'refunded' else 'partially_refunded' end::public.payment_status;
  update public.payments
     set refunded_amount_paise = least(captured_amount_paise, refunded_amount_paise + v_refund.amount_paise), status = v_new
   where id = v_payment.id;
  if v_refund.order_id is not null then
    select * into v_order from public.orders where id = v_refund.order_id for update;
    v_order_new := private.order_refund_status(v_order.id);
    update public.orders set payment_status = v_order_new where id = v_order.id;
    perform private.add_order_history(v_order.id, v_order.status, v_order.status, v_order.payment_status, v_order_new,
                                      p_source, 'refund processed');
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Cancellation (20261204090300): an unpaid order's wallet part comes back; a
-- paid order's refund is split. The results add walletPaise, what went back to
-- the wallet.
-- -----------------------------------------------------------------------------
create or replace function private.cancel_order_core(p_order_id uuid, p_reason text, p_source text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb := private.checkout_config();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_new_payment public.payment_status;
  v_res record;
  v_refund jsonb;
  v_returned bigint := 0;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  select * into v_payment from public.payments where order_id = p_order_id for update;

  perform private.lock_products(array(select i.product_id from public.order_items i where i.order_id = p_order_id));
  perform private.release_order_holds(p_order_id, 'released');
  -- Packed stock goes back to its batches (decision 42).
  for v_res in
    select r.batch_id, r.product_id, sum(r.quantity) as qty from public.inventory_reservations r
    where r.reference_type = 'order' and r.reference_id = p_order_id and r.status = 'consumed'
    group by r.batch_id, r.product_id
  loop
    insert into public.inventory_movements (batch_id, product_id, movement_type, quantity_delta, reason, reference_type,
                                            reference_id, request_id, created_by)
    values (v_res.batch_id, v_res.product_id, 'return_to_stock', v_res.qty, left('cancelled: ' || p_reason, 500), 'order',
            p_order_id, private.current_request_id(), (select auth.uid()));
  end loop;
  update public.delivery_assignments set status = 'cancelled', closed_at = now()
   where order_id = p_order_id and status = 'assigned';
  perform private.revoke_delivery_codes(p_order_id);

  v_new_payment := case
    when v_order.payment_status in ('pending', 'cash_due') then 'voided'
    else v_order.payment_status end;
  if v_payment.id is not null and v_payment.status = 'pending' then
    update public.payments set status = 'voided' where id = v_payment.id;
  end if;
  update public.orders
     set status = 'cancelled', payment_status = v_new_payment, cancelled_at = now(), cancelled_by = (select auth.uid()),
         cancellation_reason = left(p_reason, 500), reservation_expires_at = null
   where id = p_order_id;
  perform private.add_order_history(p_order_id, v_order.status, 'cancelled', v_order.payment_status, v_new_payment,
                                    p_source, p_reason);

  if v_new_payment = 'voided' then
    v_returned := private.return_order_wallet(p_order_id);
  elsif v_new_payment in ('captured', 'partially_refunded')
        and (v_cfg #>> '{refund,autoRefundOnCancellation}')::boolean then
    v_refund := private.create_refund(p_order_id, null, left('Order cancelled: ' || p_reason, 500),
                                      'cancel:' || p_order_id::text, 'cancellation');
  end if;
  return jsonb_build_object('orderId', p_order_id, 'status', 'cancelled',
                            'paymentStatus', (select o.payment_status from public.orders o where o.id = p_order_id),
                            'refundId', v_refund ->> 'refundId',
                            'walletPaise', v_returned + coalesce((v_refund ->> 'walletPaise')::bigint, 0));
end;
$$;

-- Customer cancellation (20261204090300) with the wallet part in the result.
create or replace function public.customer_cancel_order(p_order_id uuid, p_reason_code text, p_reason_text text default null,
                                                        p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_policy jsonb := private.setting_value('order.cancellation_policy');
  v_order public.orders%rowtype;
  v_text text := nullif(btrim(coalesce(p_reason_text, '')), '');
  v_request_id uuid;
  v_result jsonb;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if p_reason_code is null or p_reason_code not in ('ordered_by_mistake', 'slot_not_suitable', 'change_items', 'other') then
    raise exception 'Choose a reason' using errcode = 'PT422', detail = 'reasonCode';
  end if;
  if p_reason_code = 'other' and (v_text is null or char_length(v_text) < 3) then
    raise exception 'Tell us why (at least 3 characters)' using errcode = 'PT422', detail = 'reasonText';
  end if;
  if v_text is not null and char_length(v_text) > 300 then
    raise exception 'Keep the reason under 300 characters' using errcode = 'PT422', detail = 'reasonText';
  end if;
  if v_policy is null then raise exception 'cancellation_policy_missing' using errcode = 'PT503'; end if;

  select * into v_order from public.orders where id = p_order_id and user_id = v_uid for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if not coalesce(v_policy -> 'customerCancellableStatuses' ? v_order.status::text, false) then
    raise exception 'This order can no longer be cancelled' using errcode = 'PT409';
  end if;
  if private.has_open_payment_exception(p_order_id) then
    raise exception 'Your payment is being checked. Contact support to cancel.' using errcode = 'PT409';
  end if;

  if coalesce(v_policy -> 'approvalRequiredStatuses' ? v_order.status::text, false) then
    if exists (select 1 from public.order_cancellation_requests where order_id = p_order_id and status = 'requested') then
      raise exception 'You have already asked to cancel this order' using errcode = 'PT409';
    end if;
    insert into public.order_cancellation_requests (order_id, user_id, reason_code, reason_text)
    values (p_order_id, v_uid, p_reason_code, v_text)
    returning id into v_request_id;
    return jsonb_build_object('outcome', 'requested', 'orderId', p_order_id, 'requestId', v_request_id);
  end if;

  v_result := private.cancel_order_core(p_order_id, private.cancellation_reason_label(p_reason_code, v_text), 'customer');
  return jsonb_build_object('outcome', 'cancelled', 'orderId', p_order_id, 'paymentStatus', v_result ->> 'paymentStatus',
                            'refundId', v_result ->> 'refundId', 'walletPaise', (v_result ->> 'walletPaise')::bigint);
end;
$$;

-- Operations decide a customer's request (20261204090300), with the wallet part in the result.
create or replace function public.admin_decide_cancellation_request(p_cancellation_id uuid, p_decision text, p_note text,
                                                                    p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb := private.checkout_config();
  v_req public.order_cancellation_requests%rowtype;
  v_order public.orders%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_result jsonb;
begin
  if p_decision not in ('approve', 'reject') then
    raise exception 'decision must be approve or reject' using errcode = 'PT422', detail = 'decision';
  end if;
  if p_decision = 'reject' and (v_note is null or char_length(v_note) < 3) then
    raise exception 'Tell the customer why (at least 3 characters)' using errcode = 'PT422', detail = 'note';
  end if;
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id,
                                     coalesce(v_note, 'cancellation request ' || p_decision));
  select * into v_req from public.order_cancellation_requests where id = p_cancellation_id for update;
  if v_req.id is null then raise exception 'request not found' using errcode = 'PT404'; end if;
  if v_req.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if v_req.status <> 'requested' then raise exception 'This request was already decided' using errcode = 'PT409'; end if;
  select * into v_order from public.orders where id = v_req.order_id for update;

  if p_decision = 'approve' then
    if not coalesce(v_cfg #> '{cancellation,staffCancellableStatuses}' ? v_order.status::text, false) then
      raise exception 'The order can no longer be cancelled (status: %)', v_order.status using errcode = 'PT409';
    end if;
    if private.has_open_payment_exception(v_order.id) then
      raise exception 'Resolve the open payment exception on this order first' using errcode = 'PT409';
    end if;
    v_result := private.cancel_order_core(v_order.id,
      'Customer request: ' || private.cancellation_reason_label(v_req.reason_code, v_req.reason_text), 'admin');
  end if;
  update public.order_cancellation_requests
     set status = case when p_decision = 'approve' then 'approved' else 'rejected' end::public.cancellation_request_status,
         decided_by = (select auth.uid()), decided_at = now(), decision_note = left(v_note, 300)
   where id = v_req.id;
  return jsonb_build_object('cancellationId', v_req.id, 'status', case when p_decision = 'approve' then 'approved' else 'rejected' end,
                            'orderId', v_order.id, 'refundId', v_result ->> 'refundId',
                            'walletPaise', coalesce((v_result ->> 'walletPaise')::bigint, 0));
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Payment exceptions (20261218120000): an order's refund is the provider's
-- money only; an order with a wallet part isn't re-reserved (its wallet part
-- went back when the hold lapsed), it is refunded and the customer orders again.
-- -----------------------------------------------------------------------------
create or replace function public.admin_resolve_payment_exception(p_exception_id uuid, p_action text, p_note text, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := private.require_reason(p_note, 'note');
  v_exc public.payment_exceptions%rowtype;
  v_order public.orders%rowtype;
  v_slot public.delivery_slots%rowtype;
  v_product record;
  v_refund jsonb;
begin
  perform private.begin_admin_action(array['super_admin', 'finance_admin']::public.app_role[], p_request_id, v_note);
  select * into v_exc from public.payment_exceptions where id = p_exception_id for update;
  if v_exc.id is null then raise exception 'exception not found' using errcode = 'PT404'; end if;
  if v_exc.status <> 'open' then raise exception 'This exception is already resolved' using errcode = 'PT409'; end if;
  if p_action not in ('resolve', 'refund', 're_reserve') then
    raise exception 'action must be resolve, refund or re_reserve' using errcode = 'PT422', detail = 'action';
  end if;
  if p_action = 'refund' then
    if v_exc.milk_booking_id is not null then
      v_refund := private.create_milk_refund(v_exc.milk_booking_id, null, 'Payment exception: ' || v_note,
                                             'exception:' || v_exc.id::text, 'payment_exception');
    elsif v_exc.order_id is not null then
      v_refund := private.create_provider_refund(v_exc.order_id, null, 'Payment exception: ' || v_note,
                                                 'exception:' || v_exc.id::text, 'payment_exception');
    else
      raise exception 'No order or booking is linked to this exception' using errcode = 'PT409';
    end if;
  elsif p_action = 're_reserve' then
    if v_exc.milk_booking_id is not null then
      raise exception 'A milk booking is refunded instead; the customer books again' using errcode = 'PT409';
    end if;
    if v_exc.exception_type <> 'capture_after_release' then
      raise exception 'Re-reserve applies only to a capture after release' using errcode = 'PT409';
    end if;
    select * into v_order from public.orders where id = v_exc.order_id for update;
    if v_order.status <> 'cancelled' or v_order.payment_status <> 'captured' then
      raise exception 'The order is not in a re-reservable state' using errcode = 'PT409';
    end if;
    if v_order.wallet_paise > 0 then
      raise exception 'This order was paid partly from the wallet; refund it instead' using errcode = 'PT409';
    end if;
    perform private.lock_products(array(select i.product_id from public.order_items i where i.order_id = v_order.id));
    select * into v_slot from public.delivery_slots where id = v_order.delivery_slot_id for update;
    if v_slot.slot_date < public.current_business_date() or v_slot.booked_count >= v_slot.capacity then
      raise exception 'The delivery slot is full or in the past; refund instead' using errcode = 'PT409';
    end if;
    for v_product in
      select i.product_id, sum(i.base_quantity) as qty from public.order_items i
      where i.order_id = v_order.id group by i.product_id order by i.product_id
    loop
      begin
        perform private.reserve_order_stock(v_order.id, v_product.product_id, v_order.delivery_date, v_order.zone_id,
                                            v_product.qty, null);
      exception when sqlstate 'PT409' then
        raise exception 'Not enough stock to re-reserve this order; refund instead' using errcode = 'PT409';
      end;
    end loop;
    update public.delivery_slots set booked_count = booked_count + 1 where id = v_slot.id;
    update public.orders
       set status = 'confirmed', slot_booked = true, cancelled_at = null, cancelled_by = null,
           cancellation_reason = null, confirmed_at = now()
     where id = v_order.id;
    perform private.add_order_history(v_order.id, 'cancelled', 'confirmed', 'captured', 'captured', 'admin',
                                      're-reserved after a late capture: ' || v_note);
  end if;
  update public.payment_exceptions
     set status = 'resolved', resolution = case p_action when 'refund' then 'refunded' when 're_reserve' then 're_reserved' else 'resolved' end,
         resolution_note = v_note, resolved_by = (select auth.uid()), resolved_at = now()
   where id = p_exception_id;
  return jsonb_build_object('exceptionId', p_exception_id, 'action', p_action, 'refundId', v_refund ->> 'refundId');
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Reads: the order status and the hosted page
-- -----------------------------------------------------------------------------
-- As 20261202090100, with walletCredits: what came back to the wallet for the order
-- (order_refund, or payment_returned for an unpaid order), newest last.
create or replace function private.order_status_payload(p_order_id uuid)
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
    'walletCredits', coalesce((
      select jsonb_agg(jsonb_build_object('kind', e.kind, 'amountPaise', e.amount_paise, 'createdAt', e.created_at)
                       order by e.created_at, e.id)
      from public.wallet_entries e
      where e.order_id = p_order_id and e.kind in ('order_refund', 'payment_returned')), '[]'::jsonb),
    'cancellationEligibility', jsonb_build_object(
      'allowed', v_allowed,
      'requiresApproval', v_allowed and v_approval,
      'reason', case when v_allowed then null
                     when v_order.status = 'cancelled' then 'already_cancelled'
                     when v_exception then 'payment_under_review'
                     else 'status_not_cancellable' end));
end;
$$;

-- The hosted page's token exchange (20261218120000): an order's summary adds its wallet part.
create or replace function public.service_open_checkout_session(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.checkout_sessions%rowtype;
  v_order public.orders%rowtype;
  v_booking public.milk_bookings%rowtype;
  v_payment public.payments%rowtype;
  v_state text;
  v_user uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'invalid');
  end if;
  select * into v_session from public.checkout_sessions s
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') for update;
  if v_session.id is null then return jsonb_build_object('state', 'invalid'); end if;

  if v_session.milk_booking_id is not null then
    select * into v_booking from public.milk_bookings where id = v_session.milk_booking_id;
    select * into v_payment from public.payments where milk_booking_id = v_booking.id;
    v_user := v_booking.user_id;
    v_state := case
      when v_payment.status <> 'pending' then 'paid_or_closed'
      when v_booking.status <> 'pending_payment' then 'paid_or_closed'
      when v_session.opened_at is not null then 'used'
      when v_session.revoked_at is not null or v_session.expires_at <= now() then 'expired'
      when private.milk_booking_has_open_exception(v_booking.id) or v_payment.provider_order_id is null then 'unavailable'
      else 'ready'
    end;
  else
    select * into v_order from public.orders where id = v_session.order_id;
    select * into v_payment from public.payments where order_id = v_session.order_id;
    v_user := v_order.user_id;
    v_state := case
      when v_payment.status <> 'pending' then 'paid_or_closed'
      when v_order.status <> 'pending_payment' then 'paid_or_closed'
      when v_session.opened_at is not null then 'used'
      when v_session.revoked_at is not null or v_session.expires_at <= now() then 'expired'
      when private.has_open_payment_exception(v_order.id) or v_payment.provider_order_id is null then 'unavailable'
      else 'ready'
    end;
  end if;
  if v_state <> 'ready' then
    return jsonb_build_object('state', v_state, 'returnUrl', v_session.return_url,
                              'kind', case when v_booking.id is not null then 'milk' else 'order' end,
                              'orderId', v_order.id, 'bookingId', v_booking.id);
  end if;

  update public.checkout_sessions set opened_at = now() where id = v_session.id;
  if v_booking.id is not null then
    return jsonb_build_object(
      'state', 'ready',
      'kind', 'milk',
      'bookingId', v_booking.id,
      -- The receipt the provider shows, as for orders.
      'orderNumber', v_booking.booking_number,
      'amountPaise', v_payment.amount_paise,
      'currency', v_payment.currency_code,
      'providerOrderId', v_payment.provider_order_id,
      'expiresAt', v_session.expires_at,
      'returnUrl', v_session.return_url,
      'storeName', private.setting_value('store.display_name') #>> '{}',
      'prefillContact', (select p.phone_e164 from public.profiles p where p.id = v_user),
      'holdSeconds', greatest(0, floor(extract(epoch from (v_session.expires_at - now()))))::integer,
      'productName', (select p.name from public.products p where p.id = v_booking.product_id),
      'firstDate', v_booking.first_date,
      'lastDate', v_booking.last_date,
      'daysCount', v_booking.days_count,
      'bottlesCount', v_booking.bottles_count,
      'subtotalPaise', v_booking.subtotal_paise,
      'walletPaise', v_booking.wallet_paise,
      'deliveryFeePaise', 0);
  end if;
  return jsonb_build_object(
    'state', 'ready',
    'kind', 'order',
    'orderId', v_order.id,
    'orderNumber', v_order.order_number,
    'amountPaise', v_payment.amount_paise,
    'currency', v_payment.currency_code,
    'providerOrderId', v_payment.provider_order_id,
    'expiresAt', v_session.expires_at,
    'returnUrl', v_session.return_url,
    'storeName', private.setting_value('store.display_name') #>> '{}',
    'prefillContact', (select p.phone_e164 from public.profiles p where p.id = v_user),
    -- Seconds left on the stock and slot hold by the database clock, which decides the expiry;
    -- the page counts down from it on the device.
    'holdSeconds', greatest(0, floor(extract(epoch from (v_session.expires_at - now()))))::integer,
    -- The summary card (counted as the customer's order list counts items).
    'itemCount', (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = v_order.id),
    'deliveryDate', v_order.delivery_date,
    'slotStartsAt', to_char(v_order.slot_starts_at, 'HH24:MI'),
    'slotEndsAt', to_char(v_order.slot_ends_at, 'HH24:MI'),
    'subtotalPaise', v_order.subtotal_paise,
    'discountPaise', v_order.discount_paise,
    'deliveryFeePaise', v_order.delivery_fee_paise,
    -- Inclusive tax is already inside the prices, so only exclusive tax is a line of its own.
    'taxPaise', case when v_order.tax_mode = 'exclusive' then v_order.tax_paise else 0 end,
    -- Paid from the wallet first (decision 106); amountPaise is the online rest.
    'walletPaise', v_order.wallet_paise);
end;
$$;
