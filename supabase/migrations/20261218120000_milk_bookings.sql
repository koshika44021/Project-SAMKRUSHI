-- =============================================================================
-- M2-6 step 6.3 part 1 (ADR-0022 §3, §4, §6): milk bookings in the database.
-- A booking (SAM-MLK- + 6 digits) is one purchase of days for one milk product
-- and one address; each day has one size and its bottles. The quote checks the
-- window and cutoff by server time, the size's minimum, step and maximum (the
-- maximum counts every booked row of the customer for that size and date) and
-- the bottles left under the daily limit. Creating a booking takes the bottles
-- under the count lock, pays from the wallet first (decision 106) and holds
-- the rest for the hosted Razorpay payment, as orders do; a booking the wallet
-- covers is confirmed at once. Milk has no delivery fee (decision 105).
-- The payment tables learn bookings (exactly one of an order or a booking),
-- and every payment SQL function handles them: sessions, the hosted page,
-- events (capture confirms; a capture after the hold lapsed is a payment
-- exception), expiry (bottles and the wallet part come back), reconciliation,
-- refunds of payment problems. Edge Functions follow in part 2.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Numbers, statuses, tables
-- -----------------------------------------------------------------------------
create sequence private.milk_booking_number_seq;

-- Same numbers as before, plus milk bookings: SAM-MLK- + 6 digits (as decision 37).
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
    when 'milk_booking' then 'SAM-MLK-' || lpad(nextval('private.milk_booking_number_seq')::text, 6, '0')
  end;
end;
$$;

create type public.milk_booking_status as enum ('pending_payment', 'confirmed', 'cancelled');
create type public.milk_day_status as enum ('booked', 'cancelled', 'out_for_delivery', 'delivered', 'failed', 'credited');
comment on type public.milk_day_status is
  'A milk day (ADR-0022 §3): booked until it goes out; cancelled days and credited failed days pay back to the wallet.';

create table public.milk_bookings (
  id uuid primary key default gen_random_uuid(),
  booking_number text not null unique check (booking_number ~ '^SAM-MLK-[0-9]{6,}$'),
  user_id uuid not null references auth.users (id),
  product_id uuid not null references public.products (id),
  status public.milk_booking_status not null,
  address_id uuid references public.customer_addresses (id),
  address_snapshot jsonb not null,
  zone_id uuid not null references public.service_zones (id),
  first_date date not null,
  last_date date not null,
  days_count integer not null check (days_count between 1 and 62),
  bottles_count integer not null check (bottles_count >= 1),
  subtotal_paise bigint not null check (subtotal_paise > 0),
  wallet_paise bigint not null default 0 check (wallet_paise >= 0),
  online_paise bigint not null check (online_paise >= 0),
  quote_id uuid references public.checkout_quotes (id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_-]{16,64}$'),
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  hold_expires_at timestamptz,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text check (cancellation_reason is null or char_length(cancellation_reason) <= 500),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint milk_bookings_user_idempotency_unique unique (user_id, idempotency_key),
  constraint milk_bookings_paid_in_full check (wallet_paise + online_paise = subtotal_paise),
  constraint milk_bookings_dates check (last_date >= first_date),
  constraint milk_bookings_hold check ((status = 'pending_payment') = (hold_expires_at is not null)),
  constraint milk_bookings_confirmed check (status <> 'confirmed' or confirmed_at is not null),
  constraint milk_bookings_cancelled check ((status = 'cancelled') = (cancelled_at is not null))
);
comment on table public.milk_bookings is
  'Milk bookings (ADR-0022 §3): paid upfront, from the wallet first and the rest online. Changed only by trusted functions.';
create index milk_bookings_user_idx on public.milk_bookings (user_id, created_at desc);
create index milk_bookings_pending_idx on public.milk_bookings (hold_expires_at) where status = 'pending_payment';

create table public.milk_booking_days (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.milk_bookings (id),
  user_id uuid not null references auth.users (id),
  delivery_date date not null,
  sku_id uuid not null references public.product_skus (id),
  size_label_snapshot text not null check (char_length(size_label_snapshot) between 1 and 60),
  volume_ml integer not null check (volume_ml > 0),
  bottles integer not null check (bottles between 1 and 999),
  unit_price_paise bigint not null check (unit_price_paise > 0),
  amount_paise bigint not null,
  status public.milk_day_status not null default 'booked',
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint milk_booking_days_one_per_date unique (booking_id, delivery_date),
  constraint milk_booking_days_amount check (amount_paise = unit_price_paise * bottles)
);
comment on table public.milk_booking_days is
  'One date of a milk booking with its size, bottles and the price it was booked at (ADR-0022 §3).';
create index milk_booking_days_user_date_idx on public.milk_booking_days (user_id, delivery_date);
create index milk_booking_days_date_idx on public.milk_booking_days (delivery_date, sku_id)
  where status in ('booked', 'out_for_delivery');

create trigger milk_bookings_bump_version before insert or update on public.milk_bookings
  for each row execute function private.bump_version();
create trigger milk_booking_days_bump_version before insert or update on public.milk_booking_days
  for each row execute function private.bump_version();
create trigger milk_bookings_immutable before update on public.milk_bookings
  for each row execute function private.forbid_column_change(
    'booking_number', 'user_id', 'product_id', 'address_snapshot', 'zone_id', 'idempotency_key',
    'request_fingerprint', 'quote_id', 'created_at');
create trigger milk_booking_days_immutable before update on public.milk_booking_days
  for each row execute function private.forbid_column_change('booking_id', 'user_id', 'delivery_date', 'created_at');
do $$
declare t text;
begin
  foreach t in array array['milk_bookings', 'milk_booking_days'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.forbid_delete()',
                   t || '_no_delete', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()',
                   t || '_no_truncate', t);
  end loop;
end;
$$;
create trigger milk_bookings_audit after insert or update on public.milk_bookings
  for each row execute function private.audit_row_change('id', 'address_snapshot');
create trigger milk_booking_days_audit after insert or update on public.milk_booking_days
  for each row execute function private.audit_row_change('id');

-- The customer reads their own; the order roles read all (they hold addresses, so no viewer).
alter table public.milk_bookings enable row level security;
alter table public.milk_booking_days enable row level security;
revoke all on public.milk_bookings, public.milk_booking_days from anon, authenticated, service_role;
grant select on public.milk_bookings, public.milk_booking_days to authenticated, service_role;
create policy milk_bookings_select on public.milk_bookings for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_read_orders()));
create policy milk_booking_days_select on public.milk_booking_days for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_read_orders()));

-- -----------------------------------------------------------------------------
-- 2. The wallet and the payment tables learn bookings
-- -----------------------------------------------------------------------------
alter table public.wallet_entries add column milk_booking_id uuid references public.milk_bookings (id);
create index wallet_entries_booking_idx on public.wallet_entries (milk_booking_id) where milk_booking_id is not null;

-- Same as 20261218090000, with the booking an entry belongs to.
drop function private.wallet_post(uuid, public.wallet_entry_kind, bigint, text, uuid);
create function private.wallet_post(
  p_user uuid,
  p_kind public.wallet_entry_kind,
  p_amount_paise bigint,
  p_reason text default null,
  p_order_id uuid default null,
  p_milk_booking_id uuid default null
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
  if v_balance + p_amount_paise < 0 then
    raise exception 'wallet_insufficient' using errcode = 'PT409', detail = 'amountPaise';
  end if;
  update public.wallets set balance_paise = v_balance + p_amount_paise where user_id = p_user;
  insert into public.wallet_entries (user_id, kind, amount_paise, balance_after_paise, order_id, milk_booking_id,
                                     reason, created_by, request_id)
  values (p_user, p_kind, p_amount_paise, v_balance + p_amount_paise, p_order_id, p_milk_booking_id,
          nullif(btrim(p_reason), ''), (select auth.uid()), private.current_request_id())
  returning * into v_entry;
  return v_entry;
end;
$$;
revoke all on function private.wallet_post(uuid, public.wallet_entry_kind, bigint, text, uuid, uuid)
  from public, anon, authenticated;

alter table public.payments alter column order_id drop not null;
alter table public.payments add column milk_booking_id uuid unique references public.milk_bookings (id);
alter table public.payments add constraint payments_one_payable check ((order_id is null) <> (milk_booking_id is null));
alter table public.checkout_sessions alter column order_id drop not null;
alter table public.checkout_sessions add column milk_booking_id uuid references public.milk_bookings (id);
alter table public.checkout_sessions add constraint checkout_sessions_one_payable
  check ((order_id is null) <> (milk_booking_id is null));
alter table public.refunds alter column order_id drop not null;
alter table public.refunds add column milk_booking_id uuid references public.milk_bookings (id);
alter table public.refunds add constraint refunds_one_payable check ((order_id is null) <> (milk_booking_id is null));
alter table public.payment_events add column milk_booking_id uuid references public.milk_bookings (id);
alter table public.payment_exceptions add column milk_booking_id uuid references public.milk_bookings (id);
create index checkout_sessions_booking_idx on public.checkout_sessions (milk_booking_id, created_at desc)
  where milk_booking_id is not null;
create index refunds_booking_idx on public.refunds (milk_booking_id) where milk_booking_id is not null;
create index payment_events_booking_idx on public.payment_events (milk_booking_id) where milk_booking_id is not null;
create index payment_exceptions_booking_idx on public.payment_exceptions (milk_booking_id) where status = 'open';
create trigger payments_booking_fixed before update on public.payments
  for each row execute function private.forbid_column_change('milk_booking_id');
create trigger refunds_booking_fixed before update on public.refunds
  for each row execute function private.forbid_column_change('milk_booking_id');
create trigger checkout_sessions_payable_fixed before update on public.checkout_sessions
  for each row execute function private.forbid_column_change('order_id', 'milk_booking_id');
grant select (milk_booking_id) on public.checkout_sessions to authenticated;

create function private.milk_booking_has_open_exception(p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.payment_exceptions e where e.milk_booking_id = p_booking_id and e.status = 'open');
$$;
revoke all on function private.milk_booking_has_open_exception(uuid) from public, anon, authenticated;

-- Same as 20261202090200, with the booking an exception belongs to.
drop function private.raise_payment_exception(public.payment_exception_type, uuid, uuid, uuid, uuid, text, text,
  bigint, bigint, text, jsonb);
create function private.raise_payment_exception(
  p_type public.payment_exception_type,
  p_order_id uuid,
  p_payment_id uuid,
  p_refund_id uuid,
  p_event_id uuid,
  p_provider_order_id text,
  p_provider_payment_id text,
  p_expected bigint,
  p_received bigint,
  p_currency text,
  p_details jsonb default '{}'::jsonb,
  p_milk_booking_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.payment_exceptions (exception_type, order_id, milk_booking_id, payment_id, refund_id, payment_event_id,
    provider_order_id, provider_payment_id, expected_amount_paise, received_amount_paise, currency_code, details)
  values (p_type, p_order_id, p_milk_booking_id, p_payment_id, p_refund_id, p_event_id, p_provider_order_id,
          p_provider_payment_id, p_expected, p_received, p_currency, coalesce(p_details, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function private.raise_payment_exception(public.payment_exception_type, uuid, uuid, uuid, uuid, text, text,
  bigint, bigint, text, jsonb, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. The quote (ADR-0022 §3). Request:
--   { productId, addressId, useWallet, days: [{ date, skuId, bottles }] }
-- Day issues: date_closed, size_unavailable, quantity_invalid_step,
-- quantity_above_max (maxBottles), sold_out (bottlesLeft). Booking issues:
-- product_unavailable, address_not_found, address_not_serviceable.
-- -----------------------------------------------------------------------------
create function private.normalize_milk_request(p_request jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'productId', lower(p_request ->> 'productId'),
    'addressId', lower(p_request ->> 'addressId'),
    'useWallet', coalesce(p_request -> 'useWallet', 'true'::jsonb),
    'days', coalesce((select jsonb_agg(jsonb_build_object('date', e ->> 'date', 'skuId', lower(e ->> 'skuId'),
                                                          'bottles', e -> 'bottles')
                                       order by e ->> 'date', lower(e ->> 'skuId'))
                      from jsonb_array_elements(case when jsonb_typeof(p_request -> 'days') = 'array'
                                                     then p_request -> 'days' else '[]'::jsonb end) e), '[]'::jsonb));
$$;
revoke all on function private.normalize_milk_request(jsonb) from public, anon;

-- Serializes bookings of the same size and date (sorted, so two bookings never deadlock).
create function private.lock_milk_days(p_days jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  for v_key in
    select distinct (e ->> 'skuId') || ':' || (e ->> 'date') from jsonb_array_elements(p_days) e order by 1
  loop
    perform pg_advisory_xact_lock(hashtextextended('samkrushi.milk-day:' || v_key, 0));
  end loop;
end;
$$;
revoke all on function private.lock_milk_days(jsonb) from public, anon, authenticated;

create function private.milk_compute_quote(p_user_id uuid, p_request jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cfg jsonb := private.checkout_config();
  v_days jsonb := p_request -> 'days';
  v_first date;
  v_last date;
  v_product public.products%rowtype;
  v_address public.customer_addresses%rowtype;
  v_svc record;
  v_zone uuid;
  v_issues jsonb := '[]'::jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_fp_lines jsonb := '[]'::jsonb;
  v_day record;
  v_day_issues jsonb;
  v_subtotal bigint := 0;
  v_bottles integer := 0;
  v_balance bigint;
  v_wallet bigint := 0;
  v_can boolean;
begin
  if jsonb_typeof(v_days) is distinct from 'array' or jsonb_array_length(v_days) not between 1 and 62 then
    raise exception 'Choose 1 to 62 days' using errcode = 'PT422', detail = 'days';
  end if;
  if exists (select 1 from jsonb_array_elements(v_days) e
             where jsonb_typeof(e) is distinct from 'object'
                or coalesce(e ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$'
                or coalesce(e ->> 'skuId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                or not private.is_int_between(e -> 'bottles', 1, 999)) then
    raise exception 'Each day needs a date, a size and 1 to 999 bottles' using errcode = 'PT422', detail = 'days';
  end if;
  if (select count(distinct e ->> 'date') from jsonb_array_elements(v_days) e) <> jsonb_array_length(v_days) then
    raise exception 'Each date may appear once' using errcode = 'PT422', detail = 'days';
  end if;
  if coalesce(p_request ->> 'productId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'productId is required' using errcode = 'PT422', detail = 'productId';
  end if;
  if coalesce(p_request ->> 'addressId', '') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    raise exception 'addressId is required' using errcode = 'PT422', detail = 'addressId';
  end if;
  if jsonb_typeof(p_request -> 'useWallet') is distinct from 'boolean' then
    raise exception 'useWallet must be true or false' using errcode = 'PT422', detail = 'useWallet';
  end if;
  begin
    perform (e ->> 'date')::date from jsonb_array_elements(v_days) e;
  exception when others then
    raise exception 'Each day needs a valid date' using errcode = 'PT422', detail = 'days';
  end;

  select w.first_date, w.last_date into v_first, v_last from private.milk_booking_window() w;

  select * into v_product from public.products p
   where p.id = (p_request ->> 'productId')::uuid and p.kind = 'milk' and p.is_active and p.is_listable;
  if v_product.id is null then
    v_issues := v_issues || jsonb_build_object('type', 'product_unavailable');
  end if;

  -- Address: owned, not archived, serviceability rechecked now; a paused zone is not serviceable.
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

  for v_day in
    select (e ->> 'date')::date as d, (e ->> 'skuId')::uuid as sku_id, (e ->> 'bottles')::integer as bottles,
           k.id as found_id, k.label, k.pack_quantity, k.price_paise, k.min_order_packs, k.max_order_packs,
           k.order_step_packs, coalesce(k.is_active and v_product.id is not null, false) as listed,
           coalesce(l.daily_limit, 0) as daily_limit, coalesce(c.booked_bottles, 0) as booked,
           coalesce((select sum(x.bottles) from public.milk_booking_days x join public.milk_bookings b on b.id = x.booking_id
                     where x.user_id = p_user_id and x.sku_id = k.id and x.delivery_date = (e ->> 'date')::date
                       and x.status in ('booked', 'out_for_delivery', 'delivered') and b.status <> 'cancelled'), 0) as mine
    from jsonb_array_elements(v_days) e
    left join public.product_skus k on k.id = (e ->> 'skuId')::uuid and k.product_id = v_product.id
    left join public.milk_size_limits l on l.sku_id = k.id
    left join public.milk_daily_counts c on c.sku_id = k.id and c.delivery_date = (e ->> 'date')::date
    order by (e ->> 'date')::date
  loop
    v_day_issues := '[]'::jsonb;
    if v_day.d < v_first or v_day.d > v_last then
      v_day_issues := v_day_issues || jsonb_build_object('type', 'date_closed', 'firstDate', v_first, 'lastDate', v_last);
    elsif v_day.found_id is null or not v_day.listed then
      v_day_issues := v_day_issues || jsonb_build_object('type', 'size_unavailable');
    elsif v_day.bottles < v_day.min_order_packs or (v_day.bottles - v_day.min_order_packs) % v_day.order_step_packs <> 0 then
      v_day_issues := v_day_issues || jsonb_build_object('type', 'quantity_invalid_step',
        'minBottles', v_day.min_order_packs, 'stepBottles', v_day.order_step_packs);
    elsif v_day.max_order_packs is not null and v_day.mine + v_day.bottles > v_day.max_order_packs then
      v_day_issues := v_day_issues || jsonb_build_object('type', 'quantity_above_max',
        'maxBottles', greatest(v_day.max_order_packs - v_day.mine, 0));
    elsif v_day.bottles > v_day.daily_limit - v_day.booked then
      v_day_issues := v_day_issues || jsonb_build_object('type', 'sold_out',
        'bottlesLeft', greatest(v_day.daily_limit - v_day.booked, 0));
    end if;
    if v_day.found_id is not null then
      v_subtotal := v_subtotal + v_day.price_paise * v_day.bottles;
      v_bottles := v_bottles + v_day.bottles;
    end if;
    v_lines := v_lines || jsonb_build_object(
      'date', v_day.d, 'skuId', v_day.sku_id, 'sizeLabel', v_day.label, 'volumeMl', v_day.pack_quantity::integer,
      'bottles', v_day.bottles, 'unitPricePaise', v_day.price_paise,
      'amountPaise', case when v_day.found_id is not null then v_day.price_paise * v_day.bottles end,
      'cutoffAt', private.milk_cutoff_at(v_day.d), 'issues', v_day_issues);
    v_fp_lines := v_fp_lines || jsonb_build_array(jsonb_build_array(v_day.d, v_day.sku_id, v_day.bottles, v_day.price_paise));
  end loop;

  select coalesce((select w.balance_paise from public.wallets w where w.user_id = p_user_id), 0) into v_balance;
  if (p_request ->> 'useWallet')::boolean then
    v_wallet := least(v_balance, v_subtotal);
  end if;
  v_can := jsonb_array_length(v_issues) = 0
           and not exists (select 1 from jsonb_array_elements(v_lines) x where jsonb_array_length(x -> 'issues') > 0);

  return jsonb_build_object(
    'quote', jsonb_build_object(
      'productId', v_product.id, 'productName', v_product.name,
      'addressId', v_address.id, 'zoneId', v_zone,
      'days', v_lines, 'daysCount', jsonb_array_length(v_lines), 'bottlesCount', v_bottles,
      'firstDate', (select min((x ->> 'date')::date) from jsonb_array_elements(v_lines) x),
      'lastDate', (select max((x ->> 'date')::date) from jsonb_array_elements(v_lines) x),
      'subtotalPaise', v_subtotal, 'deliveryFeePaise', 0, 'totalPaise', v_subtotal,
      'walletBalancePaise', v_balance, 'useWallet', (p_request ->> 'useWallet')::boolean,
      'walletPaise', v_wallet, 'onlinePaise', v_subtotal - v_wallet,
      'windowFirstDate', v_first, 'windowLastDate', v_last,
      'issues', v_issues, 'canBook', v_can),
    'fingerprint', encode(extensions.digest(jsonb_build_object(
      'productId', v_product.id, 'addressId', v_address.id, 'days', v_fp_lines,
      'subtotal', v_subtotal, 'wallet', v_wallet)::text, 'sha256'), 'hex'),
    'canPlaceOrder', v_can,
    'totalPaise', v_subtotal,
    'quoteTtlSeconds', (v_cfg ->> 'quoteTtlSeconds')::integer,
    'holdSeconds', (v_cfg ->> 'holdSeconds')::integer);
end;
$$;
revoke all on function private.milk_compute_quote(uuid, jsonb) from public, anon, authenticated;

-- get-milk-quote (customer JWT). Non-binding; takes no bottles.
create function public.customer_milk_quote(p_request jsonb, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_request jsonb := private.normalize_milk_request(p_request);
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  return private.store_quote(v_uid, v_request, private.milk_compute_quote(v_uid, v_request));
end;
$$;
comment on function public.customer_milk_quote(jsonb, text) is
  'Quotes a milk booking (ADR-0022 §3): window, cutoff, sizes, limits and the wallet; stored for create-milk-booking.';

-- -----------------------------------------------------------------------------
-- 4. A booking: summary, create, reads
-- -----------------------------------------------------------------------------
create function private.milk_booking_summary(p_booking_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'bookingNumber', b.booking_number, 'status', b.status,
    'productId', b.product_id, 'productName', p.name, 'imageKey', private.product_image_key(p.id),
    'address', jsonb_build_object('label', b.address_snapshot ->> 'label', 'locality', b.address_snapshot ->> 'locality',
                                  'line1', b.address_snapshot ->> 'line1', 'city', b.address_snapshot ->> 'city'),
    'firstDate', b.first_date, 'lastDate', b.last_date, 'daysCount', b.days_count, 'bottlesCount', b.bottles_count,
    'subtotalPaise', b.subtotal_paise, 'deliveryFeePaise', 0, 'totalPaise', b.subtotal_paise,
    'walletPaise', b.wallet_paise, 'onlinePaise', b.online_paise,
    'paymentStatus', coalesce(pay.status::text, 'not_required'),
    'holdExpiresAt', b.hold_expires_at, 'createdAt', b.created_at, 'confirmedAt', b.confirmed_at,
    'cancelledAt', b.cancelled_at, 'cancellationReason', b.cancellation_reason,
    'days', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'date', d.delivery_date, 'skuId', d.sku_id, 'sizeLabel', d.size_label_snapshot,
        'volumeMl', d.volume_ml, 'bottles', d.bottles, 'unitPricePaise', d.unit_price_paise,
        'amountPaise', d.amount_paise, 'status', d.status, 'cutoffAt', private.milk_cutoff_at(d.delivery_date))
        order by d.delivery_date)
      from public.milk_booking_days d where d.booking_id = b.id), '[]'::jsonb))
  from public.milk_bookings b
  join public.products p on p.id = b.product_id
  left join public.payments pay on pay.milk_booking_id = b.id
  where b.id = p_booking_id;
$$;
revoke all on function private.milk_booking_summary(uuid) from public, anon, authenticated;

create function public.customer_create_milk_booking(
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
  v_request jsonb := private.normalize_milk_request(p_request);
  v_request_fp text := encode(extensions.digest(v_request::text, 'sha256'), 'hex');
  v_existing public.milk_bookings%rowtype;
  v_quote public.checkout_quotes%rowtype;
  v_computed jsonb;
  v_q jsonb;
  v_reason text;
  v_address public.customer_addresses%rowtype;
  v_booking_id uuid;
  v_online bigint;
  v_wallet bigint;
  v_hold timestamptz;
  v_day jsonb;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'idempotencyKey must be 16 to 64 letters, digits, - or _' using errcode = 'PT422', detail = 'idempotencyKey';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('samkrushi.milk-idempotency:' || v_uid::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.milk_bookings b where b.user_id = v_uid and b.idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    if v_existing.request_fingerprint <> v_request_fp then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return jsonb_build_object('outcome', 'existing', 'booking', private.milk_booking_summary(v_existing.id));
  end if;

  select * into v_quote from public.checkout_quotes q where q.id = p_quote_id and q.user_id = v_uid;
  if v_quote.id is null then
    raise exception 'quote not found' using errcode = 'PT404';
  end if;

  -- Locks: the wallet (when there is one), then each size and date (sorted); the quote is
  -- recomputed under them.
  perform 1 from public.wallets w where w.user_id = v_uid for update;
  perform private.lock_milk_days(v_request -> 'days');

  v_computed := private.milk_compute_quote(v_uid, v_request);
  v_reason := case
    when not (v_computed ->> 'canPlaceOrder')::boolean then 'issues'
    when v_computed ->> 'fingerprint' <> v_quote.fingerprint then 'changed'
    when v_quote.expires_at <= now() then 'expired'
  end;
  if v_reason is not null then
    return jsonb_build_object('outcome', 'quote_changed', 'reason', v_reason,
                              'quote', private.store_quote(v_uid, v_request, v_computed));
  end if;

  v_q := v_computed -> 'quote';
  v_wallet := (v_q ->> 'walletPaise')::bigint;
  v_online := (v_q ->> 'onlinePaise')::bigint;
  select * into v_address from public.customer_addresses a where a.id = (v_q ->> 'addressId')::uuid;
  -- The hold is the order hold (decision 33), ending no later than the first day's cutoff.
  if v_online > 0 then
    v_hold := least(now() + make_interval(secs => (v_computed ->> 'holdSeconds')::integer),
                    private.milk_cutoff_at((v_q ->> 'firstDate')::date));
  end if;

  insert into public.milk_bookings (
    booking_number, user_id, product_id, status, address_id, address_snapshot, zone_id, first_date, last_date,
    days_count, bottles_count, subtotal_paise, wallet_paise, online_paise, quote_id, idempotency_key,
    request_fingerprint, hold_expires_at, confirmed_at
  ) values (
    private.next_document_number('milk_booking'), v_uid, (v_q ->> 'productId')::uuid,
    case when v_online > 0 then 'pending_payment' else 'confirmed' end::public.milk_booking_status,
    v_address.id,
    jsonb_build_object('label', v_address.label, 'recipientName', v_address.recipient_name,
                       'contactPhone', v_address.contact_phone, 'line1', v_address.line1, 'line2', v_address.line2,
                       'landmark', v_address.landmark, 'locality', v_address.locality, 'city', v_address.city,
                       'state', v_address.state, 'pinCode', v_address.pin_code),
    (v_q ->> 'zoneId')::uuid, (v_q ->> 'firstDate')::date, (v_q ->> 'lastDate')::date,
    (v_q ->> 'daysCount')::integer, (v_q ->> 'bottlesCount')::integer, (v_q ->> 'subtotalPaise')::bigint,
    v_wallet, v_online, v_quote.id, p_idempotency_key, v_request_fp, v_hold,
    case when v_online = 0 then now() end
  ) returning id into v_booking_id;

  for v_day in
    select x from jsonb_array_elements(v_q -> 'days') x order by x ->> 'skuId', x ->> 'date'
  loop
    insert into public.milk_booking_days (booking_id, user_id, delivery_date, sku_id, size_label_snapshot, volume_ml,
                                          bottles, unit_price_paise, amount_paise)
    values (v_booking_id, v_uid, (v_day ->> 'date')::date, (v_day ->> 'skuId')::uuid, v_day ->> 'sizeLabel',
            (v_day ->> 'volumeMl')::integer, (v_day ->> 'bottles')::integer, (v_day ->> 'unitPricePaise')::bigint,
            (v_day ->> 'amountPaise')::bigint);
    perform private.milk_count_change((v_day ->> 'skuId')::uuid, (v_day ->> 'date')::date, (v_day ->> 'bottles')::integer);
  end loop;

  if v_wallet > 0 then
    perform private.wallet_post(v_uid, 'milk_payment', -v_wallet, null, null, v_booking_id);
  end if;
  if v_online > 0 then
    insert into public.payments (milk_booking_id, amount_paise) values (v_booking_id, v_online);
  end if;
  return jsonb_build_object('outcome', 'created', 'booking', private.milk_booking_summary(v_booking_id));
end;
$$;
comment on function public.customer_create_milk_booking(jsonb, uuid, text, text) is
  'Creates a milk booking from its quote (ADR-0022 §3–§4): takes the bottles, pays from the wallet first and holds the rest for online payment.';

-- One of the customer's bookings (the payment result screen).
create function public.customer_get_milk_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
begin
  if not exists (select 1 from public.milk_bookings b where b.id = p_booking_id and b.user_id = v_uid) then
    raise exception 'booking not found' using errcode = 'PT404';
  end if;
  return private.milk_booking_summary(p_booking_id);
end;
$$;

-- My milk (design 23): the customer's days from all bookings, by date, from a date (today by default).
create function public.customer_milk_days(p_from date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_from date := coalesce(p_from, public.current_business_date());
begin
  return jsonb_build_object(
    'businessDate', public.current_business_date(),
    'days', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'date', d.delivery_date, 'bookingId', b.id, 'bookingNumber', b.booking_number,
        'bookingStatus', b.status, 'productName', p.name, 'skuId', d.sku_id, 'sizeLabel', d.size_label_snapshot,
        'volumeMl', d.volume_ml, 'bottles', d.bottles, 'amountPaise', d.amount_paise, 'status', d.status,
        'cutoffAt', private.milk_cutoff_at(d.delivery_date))
        order by d.delivery_date, b.created_at)
      from public.milk_booking_days d
      join public.milk_bookings b on b.id = d.booking_id
      join public.products p on p.id = b.product_id
      where d.user_id = v_uid and d.delivery_date >= v_from and b.status <> 'cancelled'), '[]'::jsonb));
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Payment for bookings: payable, provider order, sessions, the hosted page
-- -----------------------------------------------------------------------------
create function public.customer_payable_milk_booking(p_booking_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_booking public.milk_bookings%rowtype;
  v_payment public.payments%rowtype;
begin
  if v_uid is null or not private.has_role('customer') then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select * into v_booking from public.milk_bookings b where b.id = p_booking_id and b.user_id = v_uid;
  if v_booking.id is null then raise exception 'booking not found' using errcode = 'PT404'; end if;
  select * into v_payment from public.payments where milk_booking_id = p_booking_id;
  if v_payment.id is null then
    raise exception 'booking_not_payable' using errcode = 'PT409', detail = 'not_online';
  elsif v_payment.status <> 'pending' then
    raise exception 'booking_not_payable' using errcode = 'PT409', detail = 'already_paid';
  elsif v_booking.status <> 'pending_payment' then
    raise exception 'booking_not_payable' using errcode = 'PT409', detail = 'booking_closed';
  elsif v_booking.hold_expires_at <= now() + interval '30 seconds' then
    raise exception 'booking_not_payable' using errcode = 'PT409', detail = 'hold_expired';
  elsif private.milk_booking_has_open_exception(p_booking_id) then
    raise exception 'booking_not_payable' using errcode = 'PT409', detail = 'under_review';
  end if;
  return jsonb_build_object('bookingId', v_booking.id, 'bookingNumber', v_booking.booking_number,
    'amountPaise', v_payment.amount_paise, 'currency', v_payment.currency_code,
    'providerOrderId', v_payment.provider_order_id, 'holdExpiresAt', v_booking.hold_expires_at);
end;
$$;

create function public.service_attach_milk_provider_order(p_booking_id uuid, p_provider_order_id text,
                                                         p_amount_paise bigint, p_currency text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
begin
  select * into v_payment from public.payments where milk_booking_id = p_booking_id for update;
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

-- A single-use hosted-checkout session for a booking (customer JWT), as for orders.
create function public.customer_issue_milk_checkout_session(p_booking_id uuid, p_return_url text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payable jsonb := public.customer_payable_milk_booking(p_booking_id);
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires timestamptz := (v_payable ->> 'holdExpiresAt')::timestamptz;
begin
  if v_payable ->> 'providerOrderId' is null then
    raise exception 'booking_not_payable' using errcode = 'PT409', detail = 'provider_order_missing';
  end if;
  if p_return_url is null or p_return_url !~ '^[a-z][a-z0-9+.-]*://[A-Za-z0-9/._~:?&=%-]*$' or char_length(p_return_url) > 300 then
    raise exception 'invalid return url' using errcode = 'PT422', detail = 'returnUrl';
  end if;
  update public.checkout_sessions set revoked_at = now()
   where milk_booking_id = p_booking_id and opened_at is null and revoked_at is null;
  insert into public.checkout_sessions (milk_booking_id, token_hash, return_url, expires_at)
  values (p_booking_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_return_url, v_expires);
  return jsonb_build_object('token', v_token, 'expiresAt', v_expires);
end;
$$;

-- The hosted page's token exchange (20261213170000), for orders and bookings. `kind` tells
-- the page which summary it shows; a booking's has its dates, days, bottles and the wallet part.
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
    'taxPaise', case when v_order.tax_mode = 'exclusive' then v_order.tax_paise else 0 end);
end;
$$;

-- -----------------------------------------------------------------------------
-- 6. Ending a booking that isn't paid: expiry and the failed start of a payment.
-- The bottles go back to the count and the wallet part to the wallet ("payment returned").
-- -----------------------------------------------------------------------------
create function private.release_milk_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.milk_bookings%rowtype;
  v_day record;
begin
  select * into v_booking from public.milk_bookings where id = p_booking_id for update;
  for v_day in
    select d.id, d.sku_id, d.delivery_date, d.bottles from public.milk_booking_days d
    where d.booking_id = p_booking_id and d.status = 'booked'
    order by d.sku_id, d.delivery_date
  loop
    perform private.milk_count_change(v_day.sku_id, v_day.delivery_date, -v_day.bottles);
    update public.milk_booking_days set status = 'cancelled' where id = v_day.id;
  end loop;
  if v_booking.wallet_paise > 0 then
    perform private.wallet_post(v_booking.user_id, 'payment_returned', v_booking.wallet_paise, null, null, p_booking_id);
  end if;
  update public.payments set status = 'voided' where milk_booking_id = p_booking_id and status = 'pending';
  update public.milk_bookings
     set status = 'cancelled', cancelled_at = now(), cancellation_reason = left(p_reason, 500), hold_expires_at = null
   where id = p_booking_id;
end;
$$;
revoke all on function private.release_milk_booking(uuid, text) from public, anon, authenticated;

create function public.service_expired_pending_milk_bookings(p_limit integer default 100)
returns table (booking_id uuid, provider_order_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, p.provider_order_id
  from public.milk_bookings b
  left join public.payments p on p.milk_booking_id = b.id
  where b.status = 'pending_payment' and b.hold_expires_at <= now()
    and not private.milk_booking_has_open_exception(b.id)
  order by b.hold_expires_at
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

create function public.service_expire_milk_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.milk_bookings%rowtype;
begin
  perform private.payment_context('system');
  select * into v_booking from public.milk_bookings where id = p_booking_id for update;
  perform 1 from public.payments where milk_booking_id = p_booking_id for update;
  if v_booking.id is null or v_booking.status <> 'pending_payment' or v_booking.hold_expires_at > now()
     or private.milk_booking_has_open_exception(p_booking_id)
     or exists (select 1 from public.payments p where p.milk_booking_id = p_booking_id and p.status <> 'pending') then
    return jsonb_build_object('expired', false);
  end if;
  perform private.release_milk_booking(p_booking_id, 'Payment was not completed in time');
  return jsonb_build_object('expired', true);
end;
$$;

-- create-milk-booking compensation: the provider order could not be created.
create function public.service_cancel_unpaid_milk_booking(p_booking_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.milk_bookings%rowtype;
begin
  perform private.payment_context('system');
  select * into v_booking from public.milk_bookings where id = p_booking_id for update;
  if v_booking.status is distinct from 'pending_payment'
     or exists (select 1 from public.payments p where p.milk_booking_id = p_booking_id
                and (p.status <> 'pending' or p.provider_order_id is not null)) then
    return;
  end if;
  perform private.release_milk_booking(p_booking_id, coalesce(nullif(btrim(p_reason), ''), 'Payment could not be started'));
end;
$$;

-- The status screen's early provider check (as service_claim_provider_check for orders).
create function public.service_claim_milk_provider_check(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_interval integer := coalesce((private.setting_value('payment.status_check_min_interval_seconds') #>> '{}')::integer, 15);
  v_payment public.payments%rowtype;
begin
  update public.payments p
     set last_provider_check_at = now()
    from public.milk_bookings b
   where p.milk_booking_id = p_booking_id and b.id = p.milk_booking_id
     and b.status = 'pending_payment' and p.status = 'pending' and p.provider_order_id is not null
     and (p.last_provider_check_at is null or p.last_provider_check_at <= now() - make_interval(secs => v_interval))
  returning p.* into v_payment;
  if v_payment.id is null then return jsonb_build_object('claimed', false); end if;
  return jsonb_build_object('claimed', true, 'providerOrderId', v_payment.provider_order_id);
end;
$$;

-- Reconciliation (20261202090200) with the pending payments of bookings.
create or replace function public.service_reconciliation_candidates(p_limit integer default 100, p_min_age_seconds integer default 120)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('orderId', x.order_id, 'bookingId', x.milk_booking_id,
                                          'providerOrderId', x.provider_order_id))
      from (select p.order_id, p.milk_booking_id, p.provider_order_id
            from public.payments p
            left join public.orders o on o.id = p.order_id
            left join public.milk_bookings b on b.id = p.milk_booking_id
            where p.status = 'pending' and p.provider_order_id is not null
              and p.created_at <= now() - make_interval(secs => p_min_age_seconds)
              and ((o.status = 'pending_payment' and not private.has_open_payment_exception(o.id))
                   or (b.status = 'pending_payment' and not private.milk_booking_has_open_exception(b.id)))
            order by p.last_provider_check_at nulls first, p.created_at
            limit least(greatest(p_limit, 1), 500)) x), '[]'::jsonb),
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object('refundId', x.id, 'providerRefundId', x.provider_refund_id,
                                          'providerPaymentId', x.provider_payment_id, 'status', x.status,
                                          'amountPaise', x.amount_paise))
      from (select r.id, r.provider_refund_id, p.provider_payment_id, r.status, r.amount_paise
            from public.refunds r join public.payments p on p.id = r.payment_id
            -- requested: never submitted (e.g. the submitting call failed) → the job submits it.
            where r.status in ('requested', 'pending', 'manual_review')
              and r.updated_at <= now() - make_interval(secs => p_min_age_seconds)
            order by r.updated_at
            limit least(greatest(p_limit, 1), 500)) x), '[]'::jsonb));
$$;

-- -----------------------------------------------------------------------------
-- 7. Provider events (20261202090200) for orders and bookings. A capture
-- confirms a pending booking; a capture after its hold lapsed is recorded and
-- becomes a payment exception, which staff refund. A booking's refunds come
-- only from payment problems (decision 75: cancelled days go to the wallet).
-- -----------------------------------------------------------------------------
create or replace function public.service_record_payment_event(p_event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid := gen_random_uuid();
  v_type text := p_event ->> 'eventType';
  v_source text := coalesce(p_event ->> 'source', 'webhook');
  v_provider_order text := p_event ->> 'providerOrderId';
  v_provider_payment text := p_event ->> 'providerPaymentId';
  v_provider_refund text := p_event ->> 'providerRefundId';
  v_amount bigint := (p_event ->> 'amountPaise')::bigint;
  v_currency text := p_event ->> 'currency';
  v_history_source text := case when v_source = 'webhook' then 'payment_webhook' else 'reconciliation' end;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_booking public.milk_bookings%rowtype;
  v_refund public.refunds%rowtype;
  v_status public.payment_event_status := 'ignored'::public.payment_event_status;
  v_note text;
  v_exception public.payment_exception_type;
  v_exception_details jsonb := '{}'::jsonb;
  v_skip boolean := false;
begin
  if p_event ->> 'eventId' is null or v_type is null then
    raise exception 'eventId and eventType are required' using errcode = 'PT422';
  end if;
  if coalesce((p_event ->> 'signatureVerified')::boolean, false) is not true and v_source = 'webhook' then
    raise exception 'unverified webhook' using errcode = 'PT403';
  end if;
  perform set_config('app.request_id', coalesce(private.current_request_id(), 'payment-event'), true);
  perform private.payment_context(v_history_source);

  -- Idempotency: the provider event id is unique.
  perform pg_advisory_xact_lock(hashtextextended('samkrushi.payment-event:' || (p_event ->> 'eventId'), 0));
  if exists (select 1 from public.payment_events e where e.provider_event_id = p_event ->> 'eventId') then
    return jsonb_build_object('result', 'duplicate');
  end if;

  if v_type in ('payment.captured', 'order.paid', 'payment.failed', 'payment.authorized') then
    select * into v_payment from public.payments p where p.provider_order_id = v_provider_order for update;
    if v_payment.id is null and v_type in ('payment.captured', 'order.paid') then
      v_status := 'quarantined';
      v_exception := 'unknown_provider_order';
      v_note := 'unknown provider order';
    elsif v_payment.id is null then
      v_note := 'unknown provider order (no money captured)';
      v_skip := true;
    elsif v_payment.milk_booking_id is not null then
      select * into v_booking from public.milk_bookings b where b.id = v_payment.milk_booking_id for update;
    else
      select * into v_order from public.orders o where o.id = v_payment.order_id for update;
    end if;
  elsif v_type in ('refund.processed', 'refund.failed', 'refund.created') then
    -- The webhook may arrive before the submission stored the provider id:
    -- match our own refund id from the provider notes as well.
    select * into v_refund from public.refunds r
    where r.provider_refund_id = v_provider_refund
       or (r.provider_refund_id is null and r.id::text = p_event ->> 'refundRef')
    order by (r.provider_refund_id = v_provider_refund) desc nulls last
    limit 1
    for update;
    if v_refund.id is not null and v_refund.provider_refund_id is null and v_provider_refund ~ '^[A-Za-z0-9_]{6,64}$' then
      update public.refunds set provider_refund_id = v_provider_refund where id = v_refund.id;
    end if;
    if v_refund.id is null then
      v_status := 'quarantined';
      v_exception := 'refund_mismatch';
      v_note := 'unknown provider refund';
    else
      if v_refund.milk_booking_id is not null then
        select * into v_booking from public.milk_bookings b where b.id = v_refund.milk_booking_id for update;
      else
        select * into v_order from public.orders o where o.id = v_refund.order_id for update;
      end if;
      select * into v_payment from public.payments p where p.id = v_refund.payment_id for update;
    end if;
  else
    v_note := 'event type not handled';
    v_skip := true;
  end if;

  if v_skip then
    null;
  elsif v_exception is null and v_order.id is not null and private.has_open_payment_exception(v_order.id) then
    v_status := 'quarantined';
    v_note := 'order has an open payment exception';
  elsif v_exception is null and v_booking.id is not null and private.milk_booking_has_open_exception(v_booking.id) then
    v_status := 'quarantined';
    v_note := 'booking has an open payment exception';
  elsif v_exception is null and v_type in ('payment.captured', 'order.paid') then
    if v_currency is distinct from v_payment.currency_code then
      v_status := 'quarantined'; v_exception := 'currency_mismatch'; v_note := 'currency mismatch';
    elsif v_amount is distinct from v_payment.amount_paise then
      v_status := 'quarantined'; v_exception := 'amount_mismatch'; v_note := 'amount mismatch';
    elsif v_provider_payment is null or v_provider_payment !~ '^[A-Za-z0-9_]{6,64}$' then
      v_status := 'quarantined'; v_exception := 'invalid_event'; v_note := 'missing payment id';
    elsif v_payment.status in ('captured', 'partially_refunded', 'refunded') then
      if v_payment.provider_payment_id = v_provider_payment then
        v_status := 'ignored'; v_note := 'already captured';
      else
        v_status := 'quarantined'; v_exception := 'duplicate_capture';
        v_note := case when v_booking.id is not null then 'second capture for one booking' else 'second capture for one order' end;
        v_exception_details := jsonb_build_object('firstProviderPaymentId', v_payment.provider_payment_id);
      end if;
    elsif v_payment.status = 'pending' and v_booking.id is not null and v_booking.status = 'pending_payment' then
      -- Confirm the booking: its bottles are still taken (expiry checks the provider first).
      update public.payments
         set status = 'captured', provider_payment_id = v_provider_payment, captured_amount_paise = v_amount,
             captured_at = now(), last_attempt_failed_at = null, last_failure_code = null, last_failure_reason = null
       where id = v_payment.id;
      update public.milk_bookings set status = 'confirmed', confirmed_at = now(), hold_expires_at = null
       where id = v_booking.id;
      update public.checkout_sessions set revoked_at = now()
       where milk_booking_id = v_booking.id and opened_at is null and revoked_at is null;
      v_status := 'processed';
    elsif v_payment.status = 'pending' and v_order.id is not null and v_order.status = 'pending_payment' then
      -- Confirm: stock and slot are still held (expiry checks the provider first).
      update public.payments
         set status = 'captured', provider_payment_id = v_provider_payment, captured_amount_paise = v_amount,
             captured_at = now(), last_attempt_failed_at = null, last_failure_code = null, last_failure_reason = null
       where id = v_payment.id;
      update public.orders
         set status = 'confirmed', payment_status = 'captured', confirmed_at = now(), reservation_expires_at = null
       where id = v_order.id;
      update public.inventory_reservations set expires_at = null
       where reference_type = 'order' and reference_id = v_order.id and status = 'active';
      update public.checkout_sessions set revoked_at = now()
       where order_id = v_order.id and opened_at is null and revoked_at is null;
      perform private.add_order_history(v_order.id, v_order.status, 'confirmed', v_order.payment_status, 'captured',
                                        v_history_source, 'payment captured');
      v_status := 'processed';
    elsif v_payment.status = 'voided' then
      -- Captured after the hold was released: record the money, never re-sell silently.
      update public.payments
         set status = 'captured', provider_payment_id = v_provider_payment, captured_amount_paise = v_amount, captured_at = now()
       where id = v_payment.id;
      if v_order.id is not null then
        update public.orders set payment_status = 'captured' where id = v_order.id;
        perform private.add_order_history(v_order.id, v_order.status, v_order.status, v_order.payment_status, 'captured',
                                          v_history_source, 'payment captured after the hold was released');
      end if;
      v_status := 'quarantined'; v_exception := 'capture_after_release'; v_note := 'capture after release';
    else
      v_status := 'quarantined'; v_exception := 'invalid_event'; v_note := 'unexpected payment state';
    end if;
  elsif v_exception is null and v_type = 'payment.failed' then
    if v_payment.status = 'pending' then
      update public.payments
         set last_attempt_failed_at = now(),
             last_failure_code = left(p_event ->> 'errorCode', 80),
             last_failure_reason = left(p_event ->> 'errorDescription', 300)
       where id = v_payment.id;
      v_status := 'processed'; v_note := 'attempt failed';
    else
      v_note := 'attempt failed after payment closed';
    end if;
  elsif v_exception is null and v_type = 'payment.authorized' then
    v_note := 'authorized; waiting for capture';
  elsif v_exception is null and v_type in ('refund.processed', 'refund.failed', 'refund.created') then
    if v_amount is distinct from v_refund.amount_paise then
      v_status := 'quarantined'; v_exception := 'refund_mismatch'; v_note := 'refund amount mismatch';
    elsif v_type = 'refund.processed' then
      if v_refund.status = 'processed' then
        v_note := 'already processed';
      else
        perform private.apply_refund_processed(v_refund.id, v_history_source);
        v_status := 'processed';
      end if;
    elsif v_type = 'refund.failed' then
      if v_refund.status in ('requested', 'pending', 'manual_review') then
        update public.refunds set status = 'failed', failure_reason = left(coalesce(p_event ->> 'errorDescription', 'refund failed'), 300)
         where id = v_refund.id;
        v_status := 'processed';
      else
        v_note := 'refund already final';
      end if;
    else
      if v_refund.status = 'requested' then
        update public.refunds set status = 'pending', submitted_at = coalesce(submitted_at, now()) where id = v_refund.id;
        v_status := 'processed';
      else
        v_note := 'refund already submitted';
      end if;
    end if;
  end if;

  insert into public.payment_events (id, provider_event_id, event_type, source, signature_verified, provider_order_id,
    provider_payment_id, provider_refund_id, amount_paise, currency_code, order_id, milk_booking_id, status,
    processing_note, payload_redacted)
  values (v_event_id, p_event ->> 'eventId', left(v_type, 80), v_source,
          coalesce((p_event ->> 'signatureVerified')::boolean, false), left(v_provider_order, 64), left(v_provider_payment, 64),
          left(v_provider_refund, 64), v_amount, left(v_currency, 8), v_order.id, v_booking.id, v_status, v_note,
          coalesce(p_event -> 'payload', '{}'::jsonb));

  if v_exception is not null then
    perform private.raise_payment_exception(v_exception, v_order.id, v_payment.id, v_refund.id, v_event_id,
      v_provider_order, v_provider_payment, coalesce(v_refund.amount_paise, v_payment.amount_paise), v_amount, v_currency,
      v_exception_details || jsonb_build_object('eventType', v_type, 'source', v_source), v_booking.id);
  end if;

  return jsonb_build_object('result', v_status, 'orderId', v_order.id, 'bookingId', v_booking.id, 'note', v_note);
end;
$$;

-- Applies a processed refund (20261202090200) to the payment and, for an order, the order.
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
    update public.orders set payment_status = v_new where id = v_order.id;
    perform private.add_order_history(v_order.id, v_order.status, v_order.status, v_order.payment_status, v_new,
                                      p_source, 'refund processed');
  end if;
end;
$$;

-- A refund of a booking's online payment: only for payment problems (a late or
-- second capture, a wrong amount), through the payment exception.
create function private.create_milk_refund(
  p_booking_id uuid,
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
    if v_existing.milk_booking_id is distinct from p_booking_id then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return jsonb_build_object('refundId', v_existing.id, 'amountPaise', v_existing.amount_paise,
                              'status', v_existing.status, 'existing', true);
  end if;
  select * into v_payment from public.payments where milk_booking_id = p_booking_id for update;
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
  insert into public.refunds (milk_booking_id, payment_id, amount_paise, reason, source, idempotency_key, requested_by)
  values (p_booking_id, v_payment.id, v_amount, private.require_reason(p_reason), p_source, p_idempotency_key,
          (select auth.uid()))
  returning id into v_id;
  return jsonb_build_object('refundId', v_id, 'amountPaise', v_amount, 'status', 'requested', 'existing', false);
end;
$$;
revoke all on function private.create_milk_refund(uuid, bigint, text, text, text) from public, anon, authenticated;

-- Resolving a payment exception (20261202090200): a booking's is refunded or resolved; re-reserving is for orders.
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
      v_refund := private.create_refund(v_exc.order_id, null, 'Payment exception: ' || v_note,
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

-- create-refund's lookup (20261203090100) names the booking too.
create or replace function public.admin_refund_for_submission(p_refund_id uuid, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
begin
  v_role := private.begin_admin_action(array['super_admin', 'finance_admin', 'operations_admin', 'dispatch_admin']::public.app_role[], p_request_id);
  select * into v_refund from public.refunds where id = p_refund_id;
  if v_refund.id is null then raise exception 'refund not found' using errcode = 'PT404'; end if;
  if v_role in ('operations_admin', 'dispatch_admin') and v_refund.source not in ('cancellation', 'shortfall', 'return') then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select * into v_payment from public.payments where id = v_refund.payment_id;
  return jsonb_build_object('refundId', v_refund.id, 'status', v_refund.status, 'amountPaise', v_refund.amount_paise,
    'providerPaymentId', v_payment.provider_payment_id, 'providerRefundId', v_refund.provider_refund_id,
    'orderId', v_refund.order_id, 'bookingId', v_refund.milk_booking_id);
end;
$$;

-- The session and quote job (20261202090200): a quote used by a booking is kept too.
create or replace function private.expire_checkout_sessions()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run uuid := public.service_start_job('expire-checkout-sessions', 'pg_cron', 900);
  v_sessions integer;
  v_quotes integer;
begin
  if v_run is null then return jsonb_build_object('skipped', true); end if;
  with s as (
    update public.checkout_sessions set revoked_at = expires_at
     where opened_at is null and revoked_at is null and expires_at <= now()
     returning id
  ) select count(*) into v_sessions from s;
  with q as (
    delete from public.checkout_quotes q
     where q.expires_at < now() - interval '1 day'
       and not exists (select 1 from public.orders o where o.quote_id = q.id)
       and not exists (select 1 from public.milk_bookings b where b.quote_id = q.id)
     returning q.id
  ) select count(*) into v_quotes from q;
  perform public.service_finish_job(v_run, 'succeeded', jsonb_build_object('sessionsExpired', v_sessions, 'quotesPruned', v_quotes));
  return jsonb_build_object('sessionsExpired', v_sessions, 'quotesPruned', v_quotes);
end;
$$;

-- -----------------------------------------------------------------------------
-- 8. Account deletion waits while milk is booked ahead (decision 82, design 28).
-- -----------------------------------------------------------------------------
create or replace function private.deletion_blockers(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(array_remove(array[
    case when exists (select 1 from public.orders o where o.user_id = p_user
                      and o.status in ('pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery', 'delivery_failed'))
         then 'active_order' end,
    case when exists (select 1 from public.refunds r
                      left join public.orders o on o.id = r.order_id
                      left join public.milk_bookings b on b.id = r.milk_booking_id
                      where coalesce(o.user_id, b.user_id) = p_user and r.status in ('requested', 'pending', 'manual_review'))
         then 'pending_refund' end,
    case when exists (select 1 from public.wallets w where w.user_id = p_user and w.balance_paise > 0)
         then 'wallet_balance' end,
    case when exists (select 1 from public.milk_booking_days d join public.milk_bookings b on b.id = d.booking_id
                      where d.user_id = p_user and b.status <> 'cancelled'
                        and d.status in ('booked', 'out_for_delivery')
                        and d.delivery_date >= public.current_business_date())
         then 'milk_booked' end
  ], null));
$$;

-- -----------------------------------------------------------------------------
-- 9. Grants
-- -----------------------------------------------------------------------------
revoke all on function public.customer_milk_quote(jsonb, text) from public, anon;
revoke all on function public.customer_create_milk_booking(jsonb, uuid, text, text) from public, anon;
revoke all on function public.customer_get_milk_booking(uuid) from public, anon;
revoke all on function public.customer_milk_days(date) from public, anon;
revoke all on function public.customer_payable_milk_booking(uuid) from public, anon;
revoke all on function public.customer_issue_milk_checkout_session(uuid, text) from public, anon;
grant execute on function public.customer_milk_quote(jsonb, text) to authenticated;
grant execute on function public.customer_create_milk_booking(jsonb, uuid, text, text) to authenticated;
grant execute on function public.customer_get_milk_booking(uuid) to authenticated;
grant execute on function public.customer_milk_days(date) to authenticated;
grant execute on function public.customer_payable_milk_booking(uuid) to authenticated;
grant execute on function public.customer_issue_milk_checkout_session(uuid, text) to authenticated;
revoke all on function public.service_attach_milk_provider_order(uuid, text, bigint, text) from public, anon, authenticated;
revoke all on function public.service_expired_pending_milk_bookings(integer) from public, anon, authenticated;
revoke all on function public.service_expire_milk_booking(uuid) from public, anon, authenticated;
revoke all on function public.service_cancel_unpaid_milk_booking(uuid, text) from public, anon, authenticated;
revoke all on function public.service_claim_milk_provider_check(uuid) from public, anon, authenticated;
grant execute on function public.service_attach_milk_provider_order(uuid, text, bigint, text) to service_role;
grant execute on function public.service_expired_pending_milk_bookings(integer) to service_role;
grant execute on function public.service_expire_milk_booking(uuid) to service_role;
grant execute on function public.service_cancel_unpaid_milk_booking(uuid, text) to service_role;
grant execute on function public.service_claim_milk_provider_check(uuid) to service_role;
