-- M2-6 step 6.4 part 1 (ADR-0022 §5, §10; decisions 74, 75, 107, 108, 109): changing and
-- cancelling paid milk days, the milk notifications and the midnight list.
--
-- A "day line" is the customer's active milk of one product, date and size in confirmed
-- bookings. A line can have several rows (price lots): a change that adds bottles is a small
-- booking of its own with a row at the day's price, so every row keeps the price it was paid at.
-- Until a day's cutoff (00:00 IST at its start, decision 74) the customer can:
--   * cancel it: the line's amount goes to the wallet at once (decision 75);
--   * take fewer bottles of the same size: the newest rows give bottles back first, each
--     credited at the price paid for it (decision 109);
--   * take more of the same size: the added bottles cost today's price, paid from the wallet
--     first and online for the rest; until the payment the day keeps its old milk (decision 107);
--   * take another size: the new milk costs today's price and the old milk pays for it. A
--     cheaper result is applied at once with the rest credited; a dearer one is a change booking
--     (paid by the old milk, its `credit_paise`, then the wallet, then online) whose capture
--     replaces the old rows.
-- Notifications are push only (decision 108). At midnight the job close-milk-bookings records
-- the day's bottles per size and zone, the list the dairy delivers.

-- -----------------------------------------------------------------------------
-- 1. Notification policy: the milk events are push only
-- -----------------------------------------------------------------------------
update public.app_settings
   set value = '{"milk_booking_confirmed": {"push": true, "sms": false}, "milk_out_for_delivery": {"push": true, "sms": false},
                 "milk_delivery_failed": {"push": true, "sms": false}, "wallet_credited": {"push": true, "sms": false}}'::jsonb
               || value
 where key = 'notification.policy';

-- As 20261215100000, and the milk events can't send an SMS (decision 108).
create or replace function private.valid_checkout_setting(p_key text, p_value jsonb)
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
      and not exists (select 1 from jsonb_array_elements_text(p_value -> 'customerCancellableStatuses') s
                      where s in ('out_for_delivery', 'delivered', 'delivery_failed', 'returned', 'cancelled'))
      and not exists (select 1 from jsonb_array_elements_text(p_value -> 'staffCancellableStatuses') s
                      where s in ('out_for_delivery', 'delivered', 'delivery_failed', 'returned', 'cancelled'))
    when 'refund.policy' then
      jsonb_typeof(p_value) = 'object' and jsonb_typeof(p_value -> 'autoRefundOnCancellation') = 'boolean'
      and p_value ->> 'amount' = 'full' and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'payment.checkout_mode' then p_value = '"hosted"'::jsonb
    when 'rate_limit.checkout' then
      private.valid_rate_limit(p_value, array['quote', 'createOrder', 'resumePayment', 'orderStatus'])
    when 'delivery.otp_policy' then
      jsonb_typeof(p_value) = 'object'
      and p_value -> 'length' in ('4'::jsonb, '6'::jsonb)
      and private.is_int_between(p_value -> 'maxAttempts', 1, 10)
      and (select count(*) from jsonb_object_keys(p_value)) = 2
    when 'rate_limit.delivery' then private.valid_rate_limit(p_value, array['otpView', 'otpConfirm'])
    when 'rate_limit.support' then
      private.valid_rate_limit(p_value, array['cancelOrder', 'createTicket', 'addMessage', 'uploadUrl', 'accountDeletion'])
    when 'support.attachment_policy' then
      jsonb_typeof(p_value) = 'object'
      and private.is_int_between(p_value -> 'maxPerMessage', 0, 5)
      and private.is_int_between(p_value -> 'maxBytes', 1024, 10485760)
      and jsonb_typeof(p_value -> 'contentTypes') = 'array'
      and not exists (select 1 from jsonb_array_elements_text(p_value -> 'contentTypes') t
                      where t not in ('image/jpeg', 'image/png', 'image/webp'))
      and (select count(*) from jsonb_object_keys(p_value)) = 3
    -- Phase 9 (ADR-0017); M2-5 adds pack_ending and M2-6 the milk events, push only.
    when 'rate_limit.push' then private.valid_rate_limit(p_value, array['register', 'revoke'])
    when 'notification.policy' then
      jsonb_typeof(p_value) = 'object'
      and (select count(*) from jsonb_object_keys(p_value)) = cardinality(enum_range(null::public.notification_event))
      and not exists (
        select 1 from unnest(enum_range(null::public.notification_event)) e
         where not (jsonb_typeof(p_value -> e::text) = 'object'
                    and jsonb_typeof(p_value -> e::text -> 'push') = 'boolean'
                    and jsonb_typeof(p_value -> e::text -> 'sms') = 'boolean'
                    and (select count(*) from jsonb_object_keys(p_value -> e::text)) = 2))
      and p_value -> 'pack_ending' -> 'sms' = 'false'::jsonb
      and not exists (
        select 1 from unnest(array['milk_booking_confirmed', 'milk_out_for_delivery', 'milk_delivery_failed',
                                   'wallet_credited']) e
         where p_value -> e -> 'sms' is distinct from 'false'::jsonb)
    when 'notification.sms_templates' then
      jsonb_typeof(p_value) = 'object'
      and not exists (
        select 1 from jsonb_each(p_value) t
         where t.key not in (select unnest(enum_range(null::public.notification_event))::text)
            or jsonb_typeof(t.value) <> 'object'
            or (select count(*) from jsonb_object_keys(t.value)) <> 2
            or coalesce(char_length(t.value ->> 'templateId'), 0) not between 1 and 64
            or coalesce(char_length(t.value ->> 'text'), 0) not between 1 and 500)
    else false
  end, false);
$$;

-- Queues a milk notification: push only, whatever the SMS switch says (decision 108). Never
-- raises, like private.enqueue_notification. Payloads name the booking, the date or the
-- wallet entry, never amounts, addresses or names.
create function private.enqueue_milk_notification(
  p_event public.notification_event,
  p_user uuid,
  p_subject text,
  p_payload jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null or p_subject is null then
    return;
  end if;
  begin
    if (select value -> p_event::text -> 'push' from public.app_settings where key = 'notification.policy') = 'true'::jsonb then
      insert into public.notification_outbox (event_type, channel, user_id, dedupe_key, payload)
      values (p_event, 'push', p_user, left(p_event::text || ':' || p_subject || ':push', 200),
              jsonb_strip_nulls(coalesce(p_payload, '{}'::jsonb)))
      on conflict (dedupe_key) do nothing;
    end if;
  exception when others then
    raise warning 'notification enqueue skipped (%): %', p_event, sqlstate;
  end;
end;
$$;
revoke all on function private.enqueue_milk_notification(public.notification_event, uuid, text, jsonb)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Columns: the day a wallet entry belongs to, change bookings
-- -----------------------------------------------------------------------------
alter table public.wallet_entries add column milk_booking_day_id uuid references public.milk_booking_days (id);
create index wallet_entries_booking_day_idx on public.wallet_entries (milk_booking_day_id)
  where milk_booking_day_id is not null;

-- Same as 20261221120000, with the milk day an entry belongs to.
drop function private.wallet_post(uuid, public.wallet_entry_kind, bigint, text, uuid, uuid, text);
create function private.wallet_post(
  p_user uuid,
  p_kind public.wallet_entry_kind,
  p_amount_paise bigint,
  p_reason text default null,
  p_order_id uuid default null,
  p_milk_booking_id uuid default null,
  p_idempotency_key text default null,
  p_milk_booking_day_id uuid default null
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
         or v_entry.order_id is distinct from p_order_id or v_entry.milk_booking_id is distinct from p_milk_booking_id
         or v_entry.milk_booking_day_id is distinct from p_milk_booking_day_id then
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
                                     milk_booking_day_id, reason, created_by, request_id, idempotency_key)
  values (p_user, p_kind, p_amount_paise, v_balance + p_amount_paise, p_order_id, p_milk_booking_id,
          p_milk_booking_day_id, nullif(btrim(p_reason), ''), (select auth.uid()), private.current_request_id(),
          p_idempotency_key)
  returning * into v_entry;
  return v_entry;
end;
$$;
revoke all on function private.wallet_post(uuid, public.wallet_entry_kind, bigint, text, uuid, uuid, text, uuid)
  from public, anon, authenticated;

-- A line's newest rows give bottles back first; clock_timestamp() keeps rows written in one
-- transaction in order too (as wallet_entries does).
alter table public.milk_booking_days alter column created_at set default clock_timestamp();

-- A change booking pays for changed milk; the milk it replaces pays first (credit_paise).
alter table public.milk_bookings add column kind text not null default 'booking' check (kind in ('booking', 'change'));
alter table public.milk_bookings add column credit_paise bigint not null default 0 check (credit_paise >= 0);
alter table public.milk_bookings drop constraint milk_bookings_paid_in_full;
alter table public.milk_bookings add constraint milk_bookings_paid_in_full
  check (wallet_paise + online_paise + credit_paise = subtotal_paise);
alter table public.milk_bookings add constraint milk_bookings_credit_for_changes check (credit_paise = 0 or kind = 'change');
create trigger milk_bookings_kind_fixed before update on public.milk_bookings
  for each row execute function private.forbid_column_change('kind', 'credit_paise');

-- -----------------------------------------------------------------------------
-- 3. Changes and the midnight list
-- -----------------------------------------------------------------------------
create table public.milk_day_changes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  product_id uuid not null references public.products (id),
  delivery_date date not null,
  from_sku_id uuid not null references public.product_skus (id),
  from_bottles integer not null check (from_bottles between 1 and 999),
  from_paise bigint not null check (from_paise > 0),
  to_sku_id uuid not null references public.product_skus (id),
  to_bottles integer not null check (to_bottles between 1 and 999),
  to_paise bigint not null check (to_paise > 0),
  payable_paise bigint not null default 0 check (payable_paise >= 0),
  credit_paise bigint not null default 0 check (credit_paise >= 0),
  from_day_ids uuid[] not null check (cardinality(from_day_ids) >= 1),
  change_booking_id uuid unique references public.milk_bookings (id),
  status text not null check (status in ('applied', 'pending_payment', 'cancelled')),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_-]{16,64}$'),
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  applied_at timestamptz,
  cancelled_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint milk_day_changes_user_idempotency_unique unique (user_id, idempotency_key),
  constraint milk_day_changes_one_way check (payable_paise = 0 or credit_paise = 0),
  constraint milk_day_changes_applied check ((status = 'applied') = (applied_at is not null)),
  constraint milk_day_changes_cancelled check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint milk_day_changes_paid_by_booking check (status <> 'pending_payment' or change_booking_id is not null)
);
comment on table public.milk_day_changes is
  'Changes of paid milk days (ADR-0022 §5, decisions 107, 109): the milk before and after, what was paid or credited, and the change booking that pays for more milk.';
create index milk_day_changes_line_idx on public.milk_day_changes (user_id, product_id, delivery_date)
  where status = 'pending_payment';

create table public.milk_day_totals (
  id uuid primary key default gen_random_uuid(),
  delivery_date date not null,
  sku_id uuid not null references public.product_skus (id),
  zone_id uuid not null references public.service_zones (id),
  bottles integer not null check (bottles >= 0),
  days integer not null check (days >= 0),
  closed_at timestamptz not null default now(),
  constraint milk_day_totals_one_per_size_zone unique (delivery_date, sku_id, zone_id)
);
comment on table public.milk_day_totals is
  'Bottles per delivery date, size and zone, written by the job close-milk-bookings when the date''s cutoff passes (ADR-0022 §5): the list the dairy delivers.';

create trigger milk_day_changes_bump_version before insert or update on public.milk_day_changes
  for each row execute function private.bump_version();
create trigger milk_day_changes_immutable before update on public.milk_day_changes
  for each row execute function private.forbid_column_change(
    'user_id', 'product_id', 'delivery_date', 'from_sku_id', 'from_bottles', 'from_paise', 'to_sku_id', 'to_bottles',
    'to_paise', 'payable_paise', 'credit_paise', 'from_day_ids', 'idempotency_key', 'request_fingerprint', 'created_at');
create trigger milk_day_totals_immutable before update on public.milk_day_totals
  for each row execute function private.forbid_column_change('delivery_date', 'sku_id', 'zone_id');
do $$
declare t text;
begin
  foreach t in array array['milk_day_changes', 'milk_day_totals'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.forbid_delete()',
                   t || '_no_delete', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()',
                   t || '_no_truncate', t);
  end loop;
end;
$$;
create trigger milk_day_changes_audit after insert or update on public.milk_day_changes
  for each row execute function private.audit_row_change('id');
create trigger milk_day_totals_audit after insert or update on public.milk_day_totals
  for each row execute function private.audit_row_change('id');

-- Changes: the customer and the order roles, as for the days. Totals hold no customer data:
-- the Milk page roles.
alter table public.milk_day_changes enable row level security;
alter table public.milk_day_totals enable row level security;
revoke all on public.milk_day_changes, public.milk_day_totals from anon, authenticated, service_role;
grant select on public.milk_day_changes, public.milk_day_totals to authenticated, service_role;
create policy milk_day_changes_select on public.milk_day_changes for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_read_orders()));
create policy milk_day_totals_select on public.milk_day_totals for select to authenticated
  using ((select private.can_read_milk()));

-- -----------------------------------------------------------------------------
-- 4. Lines, the change quote and its summary
-- -----------------------------------------------------------------------------
-- The customer's active rows of one product, date and size in confirmed bookings, newest first.
create function private.milk_day_line(p_user uuid, p_product_id uuid, p_date date, p_sku_id uuid)
returns setof public.milk_booking_days
language sql
stable
security definer
set search_path = ''
as $$
  select d.* from public.milk_booking_days d
  join public.milk_bookings b on b.id = d.booking_id
  where d.user_id = p_user and b.product_id = p_product_id and d.delivery_date = p_date and d.sku_id = p_sku_id
    and d.status = 'booked' and b.status = 'confirmed'
  order by d.created_at desc, d.id desc;
$$;
revoke all on function private.milk_day_line(uuid, uuid, date, uuid) from public, anon, authenticated;

create function private.milk_day_change_pending(p_user uuid, p_product_id uuid, p_date date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.milk_day_changes c
                 where c.user_id = p_user and c.product_id = p_product_id and c.delivery_date = p_date
                   and c.status = 'pending_payment');
$$;
revoke all on function private.milk_day_change_pending(uuid, uuid, date) from public, anon, authenticated;

-- Request: { productId, date, skuId (the line), newSkuId (default: the same size), bottles,
-- useWallet (default true) }.
create function private.milk_change_normalize(p_request jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'productId', lower(p_request ->> 'productId'),
    'date', p_request ->> 'date',
    'skuId', lower(p_request ->> 'skuId'),
    'newSkuId', lower(coalesce(p_request ->> 'newSkuId', p_request ->> 'skuId')),
    'bottles', p_request -> 'bottles',
    'useWallet', coalesce(p_request -> 'useWallet', 'true'::jsonb));
$$;
revoke all on function private.milk_change_normalize(jsonb) from public, anon;

-- What a change costs (decision 109). Issues: date_closed, day_not_found, change_pending,
-- unchanged, size_unavailable, quantity_invalid_step (minBottles, stepBottles),
-- quantity_above_max (maxBottles), sold_out (bottlesLeft). differencePaise is payable minus
-- credit: positive to pay, negative to the wallet.
create function private.milk_change_compute(p_user uuid, p_request jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_date date;
  v_product uuid;
  v_sku uuid;
  v_new uuid;
  v_bottles integer;
  v_use_wallet boolean;
  v_line public.milk_booking_days[];
  v_row public.milk_booking_days;
  v_old_bottles integer := 0;
  v_old_paise bigint := 0;
  v_size record;
  v_others integer;
  v_booked integer;
  v_limit integer;
  v_added integer;
  v_issues jsonb := '[]'::jsonb;
  v_payable bigint := 0;
  v_credit bigint := 0;
  v_new_paise bigint := 0;
  v_left integer;
  v_take integer;
  v_balance bigint;
  v_wallet bigint := 0;
  v_from_label text;
begin
  if coalesce(p_request ->> 'productId', '') !~ v_uuid then
    raise exception 'productId is required' using errcode = 'PT422', detail = 'productId';
  end if;
  if coalesce(p_request ->> 'skuId', '') !~ v_uuid or coalesce(p_request ->> 'newSkuId', '') !~ v_uuid then
    raise exception 'skuId is required' using errcode = 'PT422', detail = 'skuId';
  end if;
  if coalesce(p_request ->> 'date', '') !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'date is required' using errcode = 'PT422', detail = 'date';
  end if;
  begin
    v_date := (p_request ->> 'date')::date;
  exception when others then
    raise exception 'date is not a valid date' using errcode = 'PT422', detail = 'date';
  end;
  if not private.is_int_between(p_request -> 'bottles', 1, 999) then
    raise exception 'Choose 1 to 999 bottles' using errcode = 'PT422', detail = 'bottles';
  end if;
  if jsonb_typeof(p_request -> 'useWallet') is distinct from 'boolean' then
    raise exception 'useWallet must be true or false' using errcode = 'PT422', detail = 'useWallet';
  end if;
  v_product := (p_request ->> 'productId')::uuid;
  v_sku := (p_request ->> 'skuId')::uuid;
  v_new := (p_request ->> 'newSkuId')::uuid;
  v_bottles := (p_request ->> 'bottles')::integer;
  v_use_wallet := (p_request ->> 'useWallet')::boolean;

  select coalesce(array_agg(l order by l.created_at desc, l.id desc), '{}') into v_line
    from private.milk_day_line(p_user, v_product, v_date, v_sku) l;
  foreach v_row in array v_line loop
    v_old_bottles := v_old_bottles + v_row.bottles;
    v_old_paise := v_old_paise + v_row.amount_paise;
    v_from_label := v_row.size_label_snapshot;
  end loop;

  select k.id, k.label, k.pack_quantity, k.price_paise, k.min_order_packs, k.max_order_packs, k.order_step_packs,
         k.is_active and p.is_active and p.is_listable as listed
    into v_size
    from public.product_skus k join public.products p on p.id = k.product_id
   where k.id = v_new and k.product_id = v_product and p.kind = 'milk';
  v_added := case when v_new = v_sku then greatest(v_bottles - v_old_bottles, 0) else v_bottles end;

  if now() >= private.milk_cutoff_at(v_date) then
    v_issues := v_issues || jsonb_build_object('type', 'date_closed', 'cutoffAt', private.milk_cutoff_at(v_date));
  elsif cardinality(v_line) = 0 then
    v_issues := v_issues || jsonb_build_object('type', 'day_not_found');
  elsif private.milk_day_change_pending(p_user, v_product, v_date) then
    v_issues := v_issues || jsonb_build_object('type', 'change_pending');
  elsif v_new = v_sku and v_bottles = v_old_bottles then
    v_issues := v_issues || jsonb_build_object('type', 'unchanged');
  elsif v_size.id is null or (v_added > 0 and not v_size.listed) then
    -- Fewer bottles of a hidden size are fine; new milk needs a listed size.
    v_issues := v_issues || jsonb_build_object('type', 'size_unavailable');
  elsif v_bottles < v_size.min_order_packs or (v_bottles - v_size.min_order_packs) % v_size.order_step_packs <> 0 then
    v_issues := v_issues || jsonb_build_object('type', 'quantity_invalid_step',
      'minBottles', v_size.min_order_packs, 'stepBottles', v_size.order_step_packs);
  else
    -- The size's maximum counts the customer's other milk of that size and date.
    select coalesce(sum(x.bottles), 0) into v_others
      from public.milk_booking_days x join public.milk_bookings b on b.id = x.booking_id
     where x.user_id = p_user and x.sku_id = v_new and x.delivery_date = v_date
       and x.status in ('booked', 'out_for_delivery', 'delivered') and b.status <> 'cancelled'
       and not (x.id = any (array(select l.id from unnest(v_line) l)));
    select coalesce(c.booked_bottles, 0) into v_booked from public.milk_daily_counts c
     where c.sku_id = v_new and c.delivery_date = v_date;
    select coalesce(l.daily_limit, 0) into v_limit from public.milk_size_limits l where l.sku_id = v_new;
    if v_size.max_order_packs is not null and v_others + v_bottles > v_size.max_order_packs then
      v_issues := v_issues || jsonb_build_object('type', 'quantity_above_max',
        'maxBottles', greatest(v_size.max_order_packs - v_others, 0));
    elsif v_added > coalesce(v_limit, 0) - coalesce(v_booked, 0) then
      v_issues := v_issues || jsonb_build_object('type', 'sold_out',
        'bottlesLeft', greatest(coalesce(v_limit, 0) - coalesce(v_booked, 0), 0));
    end if;
  end if;

  if cardinality(v_line) > 0 and v_size.id is not null then
    if v_new = v_sku and v_bottles < v_old_bottles then
      -- The newest rows give bottles back first, each at the price paid for it.
      v_left := v_old_bottles - v_bottles;
      foreach v_row in array v_line loop
        exit when v_left = 0;
        v_take := least(v_left, v_row.bottles);
        v_credit := v_credit + v_take * v_row.unit_price_paise;
        v_left := v_left - v_take;
      end loop;
      v_new_paise := v_old_paise - v_credit;
    elsif v_new = v_sku then
      -- Added bottles cost today's price; the bottles that stay keep theirs.
      v_payable := (v_bottles - v_old_bottles) * v_size.price_paise;
      v_new_paise := v_old_paise + v_payable;
    else
      v_new_paise := v_bottles * v_size.price_paise;
      if v_new_paise <= v_old_paise then
        v_credit := v_old_paise - v_new_paise;
      else
        v_payable := v_new_paise - v_old_paise;
      end if;
    end if;
  end if;

  v_balance := coalesce((select w.balance_paise from public.wallets w where w.user_id = p_user), 0);
  if v_use_wallet then
    v_wallet := least(v_balance, v_payable);
  end if;

  return jsonb_build_object(
    'productId', v_product, 'date', v_date, 'cutoffAt', private.milk_cutoff_at(v_date),
    'from', case when cardinality(v_line) = 0 then null else jsonb_build_object(
      'skuId', v_sku, 'sizeLabel', v_from_label, 'bottles', v_old_bottles, 'amountPaise', v_old_paise) end,
    'to', case when v_size.id is null then null else jsonb_build_object(
      'skuId', v_new, 'sizeLabel', v_size.label, 'volumeMl', v_size.pack_quantity::integer, 'bottles', v_bottles,
      'unitPricePaise', v_size.price_paise, 'amountPaise', v_new_paise) end,
    'payablePaise', v_payable, 'creditPaise', v_credit, 'differencePaise', v_payable - v_credit,
    'walletBalancePaise', v_balance, 'useWallet', v_use_wallet,
    'walletPaise', v_wallet, 'onlinePaise', v_payable - v_wallet,
    'issues', v_issues,
    'canChange', jsonb_array_length(v_issues) = 0);
end;
$$;
revoke all on function private.milk_change_compute(uuid, jsonb) from public, anon, authenticated;

create function private.milk_change_summary(p_change_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id, 'status', c.status, 'productId', c.product_id, 'date', c.delivery_date,
    'from', jsonb_build_object('skuId', c.from_sku_id, 'bottles', c.from_bottles, 'amountPaise', c.from_paise),
    'to', jsonb_build_object('skuId', c.to_sku_id, 'bottles', c.to_bottles, 'amountPaise', c.to_paise),
    'payablePaise', c.payable_paise, 'creditPaise', c.credit_paise,
    'walletPaise', coalesce(b.wallet_paise, 0), 'onlinePaise', coalesce(b.online_paise, 0),
    'bookingId', b.id, 'bookingNumber', b.booking_number, 'holdExpiresAt', b.hold_expires_at,
    'createdAt', c.created_at, 'appliedAt', c.applied_at, 'cancelledAt', c.cancelled_at)
  from public.milk_day_changes c
  left join public.milk_bookings b on b.id = c.change_booking_id
  where c.id = p_change_id;
$$;
revoke all on function private.milk_change_summary(uuid) from public, anon, authenticated;

-- get-milk-change-quote (customer JWT): what a change would cost. Stateless: nothing is held.
create function public.customer_milk_change_quote(p_request jsonb, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  return private.milk_change_compute(v_uid, private.milk_change_normalize(p_request));
end;
$$;
comment on function public.customer_milk_change_quote(jsonb, text) is
  'What changing a paid milk day costs (ADR-0022 §5, decision 109): payable from the wallet first and online, or credited.';

-- -----------------------------------------------------------------------------
-- 5. Changing a day
-- -----------------------------------------------------------------------------
-- Replaces a size change's old rows when its payment is in (or at once when nothing is left to
-- pay): the old milk paid for the new, so nothing is credited.
create function private.apply_milk_change(p_change_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change public.milk_day_changes%rowtype;
  v_row record;
begin
  select * into v_change from public.milk_day_changes where id = p_change_id for update;
  -- Only a change waiting for its payment applies; an applied or cancelled one never again.
  if v_change.status is distinct from 'pending_payment' then return; end if;
  if v_change.to_sku_id <> v_change.from_sku_id then
    for v_row in
      select d.id, d.sku_id, d.delivery_date, d.bottles from public.milk_booking_days d
      where d.id = any (v_change.from_day_ids) and d.status = 'booked'
      order by d.sku_id, d.delivery_date, d.id
    loop
      perform private.milk_count_change(v_row.sku_id, v_row.delivery_date, -v_row.bottles);
      update public.milk_booking_days set status = 'cancelled' where id = v_row.id;
    end loop;
  end if;
  update public.milk_day_changes set status = 'applied', applied_at = now() where id = p_change_id;
end;
$$;
revoke all on function private.apply_milk_change(uuid) from public, anon, authenticated;

-- A change booking confirmed by its capture applies the change; one released (not paid in time,
-- or its payment couldn't start) cancels it, and the day keeps its old milk.
create function private.milk_bookings_change_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change uuid;
begin
  if new.kind <> 'change' or new.status is not distinct from old.status then
    return null;
  end if;
  select c.id into v_change from public.milk_day_changes c
   where c.change_booking_id = new.id and c.status = 'pending_payment';
  if v_change is null then
    return null;
  end if;
  if new.status = 'confirmed' then
    perform private.apply_milk_change(v_change);
  elsif new.status = 'cancelled' then
    update public.milk_day_changes set status = 'cancelled', cancelled_at = now() where id = v_change;
  end if;
  return null;
end;
$$;
revoke all on function private.milk_bookings_change_status() from public, anon, authenticated;
create trigger milk_bookings_apply_change after update of status on public.milk_bookings
  for each row execute function private.milk_bookings_change_status();

-- change-milk-day (customer JWT). Request: the quote's request + expectedDifferencePaise (what the
-- app showed). Locks the wallet, then the sizes and date, then the line; recomputes; a different
-- result answers quote_changed. Outcomes: applied (fewer bottles, or a size change the old milk
-- covers, or more milk the wallet covers), pending_payment (a change booking with its hold),
-- existing (the same key again).
create function public.customer_change_milk_day(
  p_request jsonb,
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
  v_request jsonb := private.milk_change_normalize(p_request);
  v_fp text := encode(extensions.digest(v_request::text, 'sha256'), 'hex');
  v_cfg jsonb := private.checkout_config();
  v_existing public.milk_day_changes%rowtype;
  v_q jsonb;
  v_date date;
  v_product uuid;
  v_sku uuid;
  v_new uuid;
  v_bottles integer;
  v_line public.milk_booking_days[];
  v_row public.milk_booking_days;
  v_first public.milk_booking_days;
  v_booking public.milk_bookings%rowtype;
  v_change_id uuid := gen_random_uuid();
  v_booking_id uuid;
  v_old integer := 0;
  v_left integer;
  v_take integer;
  v_payable bigint;
  v_credit bigint;
  v_wallet bigint;
  v_online bigint;
  v_new_paise bigint;
  v_old_paise bigint;
  v_size record;
  v_added integer;
  v_status text;
  v_hold timestamptz;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_-]{16,64}$' then
    raise exception 'idempotencyKey must be 16 to 64 letters, digits, - or _' using errcode = 'PT422', detail = 'idempotencyKey';
  end if;
  if not private.is_int_between(p_request -> 'expectedDifferencePaise', -100000000, 100000000) then
    raise exception 'expectedDifferencePaise is required' using errcode = 'PT422', detail = 'expectedDifferencePaise';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('samkrushi.milk-change:' || v_uid::text || ':' || p_idempotency_key, 0));
  select * into v_existing from public.milk_day_changes c where c.user_id = v_uid and c.idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    if v_existing.request_fingerprint <> v_fp then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return jsonb_build_object('outcome', 'existing', 'change', private.milk_change_summary(v_existing.id));
  end if;

  -- Validates the request before taking locks.
  v_q := private.milk_change_compute(v_uid, v_request);
  v_date := (v_request ->> 'date')::date;
  v_product := (v_request ->> 'productId')::uuid;
  v_sku := (v_request ->> 'skuId')::uuid;
  v_new := (v_request ->> 'newSkuId')::uuid;
  v_bottles := (v_request ->> 'bottles')::integer;

  -- Locks: the wallet, then both sizes on the date (sorted), then the line's rows.
  perform 1 from public.wallets w where w.user_id = v_uid for update;
  perform private.lock_milk_days(jsonb_build_array(jsonb_build_object('skuId', v_sku, 'date', v_date),
                                                   jsonb_build_object('skuId', v_new, 'date', v_date)));
  perform 1 from public.milk_booking_days d
   where d.id in (select l.id from private.milk_day_line(v_uid, v_product, v_date, v_sku) l) for update;

  v_q := private.milk_change_compute(v_uid, v_request);
  if not (v_q ->> 'canChange')::boolean then
    return jsonb_build_object('outcome', 'quote_changed', 'reason', 'issues', 'quote', v_q);
  end if;
  if (v_q ->> 'differencePaise')::bigint <> (p_request ->> 'expectedDifferencePaise')::bigint then
    return jsonb_build_object('outcome', 'quote_changed', 'reason', 'changed', 'quote', v_q);
  end if;

  select array_agg(l order by l.created_at desc, l.id desc) into v_line
    from private.milk_day_line(v_uid, v_product, v_date, v_sku) l;
  foreach v_row in array v_line loop
    v_old := v_old + v_row.bottles;
    v_first := v_row; -- the oldest row ends up here
  end loop;
  select * into v_booking from public.milk_bookings where id = v_first.booking_id;
  select k.id, k.label, k.pack_quantity, k.price_paise into v_size from public.product_skus k where k.id = v_new;
  v_payable := (v_q ->> 'payablePaise')::bigint;
  v_credit := (v_q ->> 'creditPaise')::bigint;
  v_wallet := (v_q ->> 'walletPaise')::bigint;
  v_online := (v_q ->> 'onlinePaise')::bigint;
  v_new_paise := (v_q #>> '{to,amountPaise}')::bigint;
  v_old_paise := (v_q #>> '{from,amountPaise}')::bigint;

  if v_new = v_sku and v_bottles < v_old then
    -- Fewer bottles: the newest rows give theirs back; the credit is one wallet entry.
    v_left := v_old - v_bottles;
    foreach v_row in array v_line loop
      exit when v_left = 0;
      v_take := least(v_left, v_row.bottles);
      if v_take = v_row.bottles then
        update public.milk_booking_days set status = 'cancelled' where id = v_row.id;
      else
        update public.milk_booking_days
           set bottles = bottles - v_take, amount_paise = unit_price_paise * (bottles - v_take)
         where id = v_row.id;
      end if;
      v_left := v_left - v_take;
    end loop;
    perform private.milk_count_change(v_sku, v_date, -(v_old - v_bottles));
    insert into public.milk_day_changes (id, user_id, product_id, delivery_date, from_sku_id, from_bottles, from_paise,
      to_sku_id, to_bottles, to_paise, credit_paise, from_day_ids, status, idempotency_key, request_fingerprint, applied_at)
    values (v_change_id, v_uid, v_product, v_date, v_sku, v_old, v_old_paise, v_new, v_bottles, v_new_paise, v_credit,
            array(select l.id from unnest(v_line) l), 'applied', p_idempotency_key, v_fp, now());
    perform private.wallet_post(v_uid, 'milk_day_changed', v_credit, null, null, v_first.booking_id,
                                'milk-change:' || replace(v_change_id::text, '-', ''), v_first.id);
    return jsonb_build_object('outcome', 'applied', 'change', private.milk_change_summary(v_change_id));
  end if;

  if v_new <> v_sku and v_payable = 0 then
    -- Another size the old milk covers: replace the line now and credit the rest.
    foreach v_row in array v_line loop
      update public.milk_booking_days set status = 'cancelled' where id = v_row.id;
    end loop;
    perform private.milk_count_change(v_sku, v_date, -v_old);
    v_status := 'confirmed';
  else
    -- More milk: a change booking pays for it, from the wallet first and online for the rest.
    v_status := case when v_online > 0 then 'pending_payment' else 'confirmed' end;
  end if;
  v_added := case when v_new = v_sku then v_bottles - v_old else v_bottles end;
  if v_status = 'pending_payment' then
    v_hold := least(now() + make_interval(secs => (v_cfg ->> 'holdSeconds')::integer), private.milk_cutoff_at(v_date));
  end if;

  insert into public.milk_bookings (
    booking_number, user_id, product_id, status, kind, address_id, address_snapshot, zone_id, first_date, last_date,
    days_count, bottles_count, subtotal_paise, wallet_paise, online_paise, credit_paise, idempotency_key,
    request_fingerprint, hold_expires_at, confirmed_at
  ) values (
    private.next_document_number('milk_booking'), v_uid, v_product, v_status::public.milk_booking_status, 'change',
    v_booking.address_id, v_booking.address_snapshot, v_booking.zone_id, v_date, v_date, 1, v_added,
    case when v_new = v_sku then v_payable else v_new_paise end,
    v_wallet, v_online, case when v_new = v_sku then 0 else v_new_paise - v_payable end,
    replace(v_change_id::text, '-', ''), v_fp, v_hold, case when v_status = 'confirmed' then now() end
  ) returning id into v_booking_id;
  insert into public.milk_booking_days (booking_id, user_id, delivery_date, sku_id, size_label_snapshot, volume_ml,
                                        bottles, unit_price_paise, amount_paise)
  values (v_booking_id, v_uid, v_date, v_new, v_size.label, v_size.pack_quantity::integer, v_added, v_size.price_paise,
          v_size.price_paise * v_added);
  perform private.milk_count_change(v_new, v_date, v_added);
  if v_wallet > 0 then
    perform private.wallet_post(v_uid, 'milk_payment', -v_wallet, null, null, v_booking_id);
  end if;
  if v_online > 0 then
    insert into public.payments (milk_booking_id, amount_paise) values (v_booking_id, v_online);
  end if;

  insert into public.milk_day_changes (id, user_id, product_id, delivery_date, from_sku_id, from_bottles, from_paise,
    to_sku_id, to_bottles, to_paise, payable_paise, credit_paise, from_day_ids, change_booking_id, status,
    idempotency_key, request_fingerprint, applied_at)
  values (v_change_id, v_uid, v_product, v_date, v_sku, v_old, v_old_paise, v_new, v_bottles, v_new_paise, v_payable,
          v_credit, array(select l.id from unnest(v_line) l), v_booking_id, 'pending_payment', p_idempotency_key, v_fp,
          null);
  if v_status = 'confirmed' then
    -- Nothing to pay online: a dearer size is applied now (a cheaper one already was).
    perform private.apply_milk_change(v_change_id);
    if v_credit > 0 then
      perform private.wallet_post(v_uid, 'milk_day_changed', v_credit, null, null, v_first.booking_id,
                                  'milk-change:' || replace(v_change_id::text, '-', ''), v_first.id);
    end if;
  end if;
  return jsonb_build_object('outcome', case when v_status = 'confirmed' then 'applied' else 'pending_payment' end,
                            'change', private.milk_change_summary(v_change_id));
end;
$$;
comment on function public.customer_change_milk_day(jsonb, text, text) is
  'Changes a paid milk day before its cutoff (ADR-0022 §5, decisions 107, 109): less milk is credited at once; more milk is a change booking paid from the wallet first.';

-- -----------------------------------------------------------------------------
-- 6. Cancelling a day (design 24): the line's amount goes to the wallet at once.
-- -----------------------------------------------------------------------------
create function public.customer_cancel_milk_day(
  p_product_id uuid,
  p_date date,
  p_sku_id uuid,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_row record;
  v_first uuid;
  v_first_booking uuid;
  v_bottles integer := 0;
  v_paise bigint := 0;
  v_entry public.wallet_entries%rowtype;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(p_request_id, 128), true); end if;
  if p_product_id is null or p_date is null or p_sku_id is null then
    raise exception 'Choose the day and the size' using errcode = 'PT422', detail = 'date';
  end if;
  perform 1 from public.wallets w where w.user_id = v_uid for update;
  perform private.lock_milk_days(jsonb_build_array(jsonb_build_object('skuId', p_sku_id, 'date', p_date)));
  if now() >= private.milk_cutoff_at(p_date) then
    raise exception 'milk_day_closed' using errcode = 'PT409', detail = 'date_closed';
  end if;
  if private.milk_day_change_pending(v_uid, p_product_id, p_date) then
    raise exception 'milk_change_pending' using errcode = 'PT409', detail = 'change_pending';
  end if;
  for v_row in
    select l.id, l.booking_id, l.bottles, l.amount_paise
      from private.milk_day_line(v_uid, p_product_id, p_date, p_sku_id) l
     order by l.created_at, l.id
  loop
    update public.milk_booking_days set status = 'cancelled' where id = v_row.id;
    v_first := coalesce(v_first, v_row.id);
    v_first_booking := coalesce(v_first_booking, v_row.booking_id);
    v_bottles := v_bottles + v_row.bottles;
    v_paise := v_paise + v_row.amount_paise;
  end loop;
  if v_first is null then
    if exists (select 1 from public.milk_booking_days d join public.milk_bookings b on b.id = d.booking_id
               where d.user_id = v_uid and b.product_id = p_product_id and d.delivery_date = p_date
                 and d.sku_id = p_sku_id and d.status = 'cancelled' and b.status = 'confirmed') then
      return jsonb_build_object('outcome', 'already_cancelled', 'date', p_date, 'skuId', p_sku_id,
        'balancePaise', coalesce((select w.balance_paise from public.wallets w where w.user_id = v_uid), 0));
    end if;
    raise exception 'milk day not found' using errcode = 'PT404', detail = 'day_not_found';
  end if;
  perform private.milk_count_change(p_sku_id, p_date, -v_bottles);
  v_entry := private.wallet_post(v_uid, 'milk_day_cancelled', v_paise, null, null, v_first_booking,
                                 'milk-cancel:' || replace(v_first::text, '-', ''), v_first);
  return jsonb_build_object('outcome', 'cancelled', 'date', p_date, 'skuId', p_sku_id, 'bottles', v_bottles,
                            'creditedPaise', v_paise, 'balancePaise', v_entry.balance_after_paise);
end;
$$;
comment on function public.customer_cancel_milk_day(uuid, date, uuid, text) is
  'Cancels a paid milk day before its cutoff (ADR-0022 §5, decision 75): its bottles go back and its amount to the wallet.';

-- -----------------------------------------------------------------------------
-- 7. Releasing a booking (20261218120000), now with the wallet row locked first, as every
-- milk path locks it, so a lapsing booking and a new one of the same customer can't deadlock.
-- -----------------------------------------------------------------------------
create or replace function private.release_milk_booking(p_booking_id uuid, p_reason text)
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
  perform 1 from public.wallets w where w.user_id = v_booking.user_id for update;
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

-- -----------------------------------------------------------------------------
-- 8. Notifications (decision 108): a confirmed booking, and money added to the wallet
-- for a milk day or by staff. Push only; tapping opens My milk or the wallet.
-- -----------------------------------------------------------------------------
create function private.notify_milk_booking_confirmed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'confirmed' and (tg_op = 'INSERT' or old.status is distinct from 'confirmed') then
    perform private.enqueue_milk_notification('milk_booking_confirmed', new.user_id, new.id::text,
      jsonb_build_object('bookingId', new.id, 'bookingNumber', new.booking_number, 'date', new.first_date,
                         'lastDate', new.last_date, 'change', new.kind = 'change'));
  end if;
  return null;
end;
$$;
revoke all on function private.notify_milk_booking_confirmed() from public, anon, authenticated;
create trigger milk_bookings_notify_confirmed after insert or update of status on public.milk_bookings
  for each row execute function private.notify_milk_booking_confirmed();

create function private.notify_wallet_credited()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind in ('milk_day_cancelled', 'milk_day_changed', 'milk_day_failed', 'staff_credit') then
    perform private.enqueue_milk_notification('wallet_credited', new.user_id, new.id::text,
      jsonb_build_object('entryId', new.id, 'kind', new.kind, 'bookingId', new.milk_booking_id,
                         'date', (select d.delivery_date from public.milk_booking_days d where d.id = new.milk_booking_day_id)));
  end if;
  return null;
end;
$$;
revoke all on function private.notify_wallet_credited() from public, anon, authenticated;
create trigger wallet_entries_notify_credited after insert on public.wallet_entries
  for each row execute function private.notify_wallet_credited();

-- -----------------------------------------------------------------------------
-- 9. The job close-milk-bookings (design 26): when a date's cutoff passes, its bottles per size
-- and zone are recorded for the dairy. It runs at 00:05 IST, after the expiry job has settled
-- the holds that ended at midnight, and can run again (it rewrites the date's rows).
-- -----------------------------------------------------------------------------
create function private.close_milk_bookings(p_date date default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run uuid := public.service_start_job('close-milk-bookings', 'pg_cron', 900);
  v_date date := coalesce(p_date, public.current_business_date());
  v_rows integer := 0;
  v_bottles integer := 0;
begin
  if v_run is null then return jsonb_build_object('skipped', true); end if;
  begin
    with t as (
      select d.sku_id, b.zone_id, sum(d.bottles)::integer as bottles, count(*)::integer as days
        from public.milk_booking_days d
        join public.milk_bookings b on b.id = d.booking_id
       where d.delivery_date = v_date and d.status = 'booked' and b.status = 'confirmed'
       group by d.sku_id, b.zone_id
    )
    insert into public.milk_day_totals (delivery_date, sku_id, zone_id, bottles, days, closed_at)
    select v_date, t.sku_id, t.zone_id, t.bottles, t.days, now() from t
    on conflict on constraint milk_day_totals_one_per_size_zone
    do update set bottles = excluded.bottles, days = excluded.days, closed_at = excluded.closed_at;
    get diagnostics v_rows = row_count;
    -- Sizes and zones whose milk was all cancelled since an earlier run show 0.
    update public.milk_day_totals t set bottles = 0, days = 0, closed_at = now()
     where t.delivery_date = v_date and t.bottles > 0
       and not exists (select 1 from public.milk_booking_days d join public.milk_bookings b on b.id = d.booking_id
                       where d.delivery_date = v_date and d.sku_id = t.sku_id and b.zone_id = t.zone_id
                         and d.status = 'booked' and b.status = 'confirmed');
    select coalesce(sum(t.bottles), 0)::integer into v_bottles from public.milk_day_totals t where t.delivery_date = v_date;
    perform public.service_finish_job(v_run, 'succeeded',
      jsonb_build_object('date', v_date, 'rows', v_rows, 'bottles', v_bottles));
  exception when others then
    perform public.service_finish_job(v_run, 'failed', jsonb_build_object('date', v_date), sqlerrm);
    return jsonb_build_object('failed', true);
  end;
  return jsonb_build_object('date', v_date, 'rows', v_rows, 'bottles', v_bottles);
end;
$$;
revoke all on function private.close_milk_bookings(date) from public, anon, authenticated;

select cron.schedule('samkrushi-close-milk-bookings', '35 18 * * *', $$select private.close_milk_bookings()$$);

-- -----------------------------------------------------------------------------
-- 10. Grants
-- -----------------------------------------------------------------------------
revoke all on function public.customer_milk_change_quote(jsonb, text) from public, anon;
revoke all on function public.customer_change_milk_day(jsonb, text, text) from public, anon;
revoke all on function public.customer_cancel_milk_day(uuid, date, uuid, text) from public, anon;
grant execute on function public.customer_milk_change_quote(jsonb, text) to authenticated;
grant execute on function public.customer_change_milk_day(jsonb, text, text) to authenticated;
grant execute on function public.customer_cancel_milk_day(uuid, date, uuid, text) to authenticated;
