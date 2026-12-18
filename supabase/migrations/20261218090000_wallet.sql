-- M2-6 step 6.1 (ADR-0022 §6; designs m2-admin 03, 04, 22, 23): the SAMKRUSHI wallet.
-- wallet_entries is an append-only ledger per customer; wallets keeps the balance the ledger
-- adds up to. Only private.wallet_post changes them, in the caller's transaction, and a balance
-- never goes below zero (decision 81). finance_admin and super_admin add a credit or record a
-- payout made outside the app, each with a reason (decisions 80, 81). Account deletion waits
-- while the wallet holds money (decision 82). The job wallet-check compares every balance with
-- its ledger. Milk (steps 6.3–6.5) and the wallet at checkout (6.3, decision 106) post their
-- entries through the same function.

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
create type public.wallet_entry_kind as enum (
  'milk_day_cancelled', -- a customer cancelled a paid milk day (decision 75)
  'milk_day_changed',   -- a paid milk day changed to less milk (decision 107)
  'milk_day_failed',    -- staff credited a failed milk delivery (decision 80)
  'staff_credit',       -- a credit from SAMKRUSHI, with a reason
  'payout',             -- SAMKRUSHI paid the balance out of the app (decision 81)
  'order_payment',      -- the wallet part of a pack order (decision 106)
  'milk_payment',       -- the wallet part of a milk booking (decision 106)
  'payment_returned',   -- the wallet part of an order or booking not paid in time, given back
  'order_refund'        -- a refund that goes back to the wallet (decision 106)
);
comment on type public.wallet_entry_kind is
  'Wallet entry kinds (ADR-0022 §6). payout, order_payment and milk_payment are debits; the others are credits.';

create table public.wallets (
  user_id uuid primary key references auth.users (id),
  balance_paise bigint not null default 0 check (balance_paise >= 0),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.wallets is
  'Customer wallet balances (ADR-0022 §6): the sum of wallet_entries, changed only by private.wallet_post and never below zero.';

create table public.wallet_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.wallets (user_id),
  kind public.wallet_entry_kind not null,
  -- A technical bound per entry (±₹10,00,000), not a business limit.
  amount_paise bigint not null check (amount_paise <> 0 and amount_paise between -100000000 and 100000000),
  balance_after_paise bigint not null check (balance_after_paise >= 0),
  order_id uuid references public.orders (id),
  reason text check (reason is null or char_length(btrim(reason)) between 3 and 500),
  created_by uuid references auth.users (id),
  request_id text check (request_id is null or char_length(request_id) <= 128),
  -- clock_timestamp(): entries written in one transaction keep their order.
  created_at timestamptz not null default clock_timestamp(),
  constraint wallet_entries_sign check ((kind in ('payout', 'order_payment', 'milk_payment')) = (amount_paise < 0)),
  constraint wallet_entries_staff_reason check (kind not in ('staff_credit', 'payout', 'milk_day_failed') or reason is not null)
);
comment on table public.wallet_entries is
  'Wallet ledger (ADR-0022 §6): append-only; entries are never changed or deleted. The balance is their sum.';
create index wallet_entries_user_idx on public.wallet_entries (user_id, created_at desc, id);
create index wallet_entries_order_idx on public.wallet_entries (order_id) where order_id is not null;
create index wallet_entries_recent_idx on public.wallet_entries (created_at, kind);

create trigger wallets_bump_version before insert or update on public.wallets
  for each row execute function private.bump_version();
create trigger wallets_immutable before update on public.wallets
  for each row execute function private.forbid_column_change('user_id', 'created_at');
create trigger wallet_entries_no_update before update on public.wallet_entries
  for each row execute function private.forbid_update();
do $$
declare t text;
begin
  foreach t in array array['wallets', 'wallet_entries'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.forbid_delete()',
                   t || '_no_delete', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()',
                   t || '_no_truncate', t);
  end loop;
end;
$$;
create trigger wallets_audit after insert or update on public.wallets
  for each row execute function private.audit_row_change('user_id');
create trigger wallet_entries_audit after insert on public.wallet_entries
  for each row execute function private.audit_row_change('id');

-- -----------------------------------------------------------------------------
-- 2. Access: the customer reads their own wallet; finance and super_admin read all.
-- Staff with Customers access see a customer's balance through admin_get_customer.
-- -----------------------------------------------------------------------------
create function private.can_manage_wallets()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'finance_admin']::public.app_role[]);
$$;
revoke all on function private.can_manage_wallets() from public, anon;
grant execute on function private.can_manage_wallets() to authenticated, service_role;

alter table public.wallets enable row level security;
alter table public.wallet_entries enable row level security;
revoke all on public.wallets, public.wallet_entries from anon, authenticated, service_role;
grant select on public.wallets, public.wallet_entries to authenticated, service_role;
create policy wallets_select on public.wallets for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_manage_wallets()));
create policy wallet_entries_select on public.wallet_entries for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_manage_wallets()));

-- -----------------------------------------------------------------------------
-- 3. Posting: the only writer. Locks the wallet, refuses a balance below zero,
-- writes the entry with the balance after it. Callers check roles and context.
-- -----------------------------------------------------------------------------
create function private.wallet_post(
  p_user uuid,
  p_kind public.wallet_entry_kind,
  p_amount_paise bigint,
  p_reason text default null,
  p_order_id uuid default null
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
  insert into public.wallet_entries (user_id, kind, amount_paise, balance_after_paise, order_id, reason, created_by, request_id)
  values (p_user, p_kind, p_amount_paise, v_balance + p_amount_paise, p_order_id, nullif(btrim(p_reason), ''),
          (select auth.uid()), private.current_request_id())
  returning * into v_entry;
  return v_entry;
end;
$$;
revoke all on function private.wallet_post(uuid, public.wallet_entry_kind, bigint, text, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Staff: add a credit or record a payout (design 23). The caller sends the
-- wallet version it showed (0 before the first entry), so a balance that
-- changed meanwhile is refused. A payout can't exceed the balance.
-- -----------------------------------------------------------------------------
create function public.admin_adjust_wallet(
  p_user_id uuid,
  p_kind text,
  p_amount_paise bigint,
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
  v_wallet public.wallets%rowtype;
  v_entry public.wallet_entries%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'finance_admin']::public.app_role[], p_request_id, v_reason);
  if p_kind is null or p_kind not in ('credit', 'payout') then
    raise exception 'Choose Add credit or Record payout' using errcode = 'PT422', detail = 'kind';
  end if;
  if p_amount_paise is null or p_amount_paise not between 1 and 100000000 then
    raise exception 'Enter an amount from ₹0.01 to ₹10,00,000' using errcode = 'PT422', detail = 'amountPaise';
  end if;
  if not exists (select 1 from public.user_roles ur where ur.user_id = p_user_id and ur.role = 'customer') then
    raise exception 'customer not found' using errcode = 'PT404';
  end if;
  if exists (select 1 from public.profiles pf where pf.id = p_user_id and pf.anonymised_at is not null) then
    raise exception 'This account is deleted' using errcode = 'PT409';
  end if;
  select * into v_wallet from public.wallets where user_id = p_user_id for update;
  if p_expected_version is null or coalesce(v_wallet.version, 0) <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  if p_kind = 'payout' and coalesce(v_wallet.balance_paise, 0) < p_amount_paise then
    raise exception 'The payout is more than the balance' using errcode = 'PT422', detail = 'amountPaise';
  end if;
  v_entry := private.wallet_post(
    p_user_id,
    case when p_kind = 'credit' then 'staff_credit' else 'payout' end::public.wallet_entry_kind,
    case when p_kind = 'credit' then p_amount_paise else -p_amount_paise end,
    v_reason);
  return jsonb_build_object(
    'entryId', v_entry.id,
    'balancePaise', v_entry.balance_after_paise,
    'version', (select w.version from public.wallets w where w.user_id = p_user_id));
end;
$$;
comment on function public.admin_adjust_wallet(uuid, text, bigint, integer, text, text) is
  'Add a credit or record a payout (ADR-0022 §6, decisions 80–81): finance_admin and super_admin, with a reason; audited.';

-- -----------------------------------------------------------------------------
-- 5. Staff reads (Payments & refunds › Wallets, design 22)
-- -----------------------------------------------------------------------------
-- "Credited" leaves out returned payments (they only undo a debit); "used" is
-- what payments took, less what came back.
create function public.admin_list_wallets(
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
  v_week timestamptz := now() - interval '7 days';
  v_month timestamptz := date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  v_result jsonb;
begin
  if not private.can_manage_wallets() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  if v_search is not null then
    v_like := '%' || replace(replace(replace(v_search, '\', '\\'), '%', '\%'), '_', '\_') || '%';
    v_digits := case
      when v_search ~ '^\+?[0-9 ]+$' and char_length(regexp_replace(v_search, '[^0-9]', '', 'g')) >= 4
        then regexp_replace(v_search, '[^0-9]', '', 'g')
    end;
  end if;

  with base as (
    select w.user_id, w.balance_paise, pf.full_name, pf.phone_e164, pf.anonymised_at,
           (select max(e.created_at) from public.wallet_entries e where e.user_id = w.user_id) as last_entry_at
      from public.wallets w
      left join public.profiles pf on pf.id = w.user_id
  ),
  matched as (
    select b.*
      from base b
     where v_search is null
        or coalesce(b.full_name, '') ilike v_like
        or (v_digits is not null
            and regexp_replace(coalesce(b.phone_e164, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%')
  ),
  page as (
    select m.*
      from matched m
     order by m.balance_paise desc, m.last_entry_at desc nulls last, m.user_id
     offset (v_page - 1) * v_size
     limit v_size
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
               'userId', p.user_id,
               'name', p.full_name,
               'phone', p.phone_e164,
               'status', private.customer_status(p.user_id, p.anonymised_at),
               'balancePaise', p.balance_paise,
               'credited30Paise', (
                 select coalesce(sum(e.amount_paise), 0) from public.wallet_entries e
                  where e.user_id = p.user_id and e.amount_paise > 0 and e.kind <> 'payment_returned'
                    and e.created_at >= now() - interval '30 days'),
               'used30Paise', (
                 select coalesce(-sum(e.amount_paise), 0) from public.wallet_entries e
                  where e.user_id = p.user_id and e.kind in ('order_payment', 'milk_payment', 'payment_returned')
                    and e.created_at >= now() - interval '30 days'),
               'lastEntryAt', p.last_entry_at
             ) order by p.balance_paise desc, p.last_entry_at desc nulls last, p.user_id)
        from page p
    ), '[]'::jsonb),
    'pagination', jsonb_build_object(
      'page', v_page,
      'pageSize', v_size,
      'totalItems', (select count(*) from matched),
      'totalPages', ceil((select count(*) from matched)::numeric / v_size)::integer
    ),
    -- Over all wallets, whatever the search.
    'summary', jsonb_build_object(
      'totalBalancePaise', (select coalesce(sum(w.balance_paise), 0) from public.wallets w),
      'customersWithBalance', (select count(*) from public.wallets w where w.balance_paise > 0),
      'creditedWeekPaise', (
        select coalesce(sum(e.amount_paise), 0) from public.wallet_entries e
         where e.amount_paise > 0 and e.kind <> 'payment_returned' and e.created_at >= v_week),
      'cancelledDaysWeek', (
        select count(*) from public.wallet_entries e where e.kind = 'milk_day_cancelled' and e.created_at >= v_week),
      'usedWeekPaise', (
        select coalesce(-sum(e.amount_paise), 0) from public.wallet_entries e
         where e.kind in ('order_payment', 'milk_payment', 'payment_returned') and e.created_at >= v_week),
      'paymentsWeek', (
        select count(*) from public.wallet_entries e
         where e.kind in ('order_payment', 'milk_payment') and e.created_at >= v_week),
      'adjustmentsMonth', (
        select count(*) from public.wallet_entries e
         where e.kind in ('staff_credit', 'payout', 'milk_day_failed') and e.created_at >= v_month)
    )
  )
  into v_result;
  return v_result;
end;
$$;
comment on function public.admin_list_wallets(text, integer, integer) is
  'Customer wallets for finance and super_admin, highest balance first, with the week''s credits and use (ADR-0022 §6).';

create function public.admin_get_wallet(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_wallet public.wallets%rowtype;
begin
  if not private.can_manage_wallets() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select pf.* into v_profile
    from public.profiles pf
   where pf.id = p_user_id
     and exists (select 1 from public.user_roles ur where ur.user_id = pf.id and ur.role = 'customer');
  if not found then
    raise exception 'customer not found' using errcode = 'PT404';
  end if;
  select * into v_wallet from public.wallets where user_id = p_user_id;
  return jsonb_build_object(
    'userId', v_profile.id,
    'name', v_profile.full_name,
    'phone', v_profile.phone_e164,
    'status', private.customer_status(v_profile.id, v_profile.anonymised_at),
    'balancePaise', coalesce(v_wallet.balance_paise, 0),
    'version', coalesce(v_wallet.version, 0),
    'entries', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', e.id,
               'kind', e.kind,
               'amountPaise', e.amount_paise,
               'balanceAfterPaise', e.balance_after_paise,
               'createdAt', e.created_at,
               'orderId', e.order_id,
               'orderNumber', o.order_number,
               'reason', e.reason,
               'actorName', sp.full_name
             ) order by e.created_at desc, e.id desc)
        from (
          select * from public.wallet_entries x
           where x.user_id = p_user_id
           order by x.created_at desc, x.id desc
           limit 200
        ) e
        left join public.orders o on o.id = e.order_id
        left join public.staff_profiles sp on sp.user_id = e.created_by
    ), '[]'::jsonb)
  );
end;
$$;
comment on function public.admin_get_wallet(uuid) is
  'One customer''s wallet for finance and super_admin: balance, version and the newest 200 entries (ADR-0022 §6).';

revoke all on function public.admin_adjust_wallet(uuid, text, bigint, integer, text, text) from public, anon;
revoke all on function public.admin_list_wallets(text, integer, integer) from public, anon;
revoke all on function public.admin_get_wallet(uuid) from public, anon;
grant execute on function public.admin_adjust_wallet(uuid, text, bigint, integer, text, text) to authenticated;
grant execute on function public.admin_list_wallets(text, integer, integer) to authenticated;
grant execute on function public.admin_get_wallet(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Customers list and detail with the wallet (designs 03, 04). The list gains
-- a filter for customers with a balance (the "Wallet balance" tab).
-- -----------------------------------------------------------------------------
drop function public.admin_list_customers(text, integer, integer);
create function public.admin_list_customers(
  p_search text default null,
  p_page integer default 1,
  p_page_size integer default 25,
  p_filter text default 'all'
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
  v_wallet_only boolean := coalesce(p_filter, 'all') = 'wallet';
  v_result jsonb;
begin
  if not private.can_read_customers() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  if coalesce(p_filter, 'all') not in ('all', 'wallet') then
    raise exception 'Unknown filter' using errcode = 'PT422', detail = 'filter';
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
    select pf.id, pf.full_name, pf.phone_e164, pf.created_at, pf.anonymised_at,
           coalesce(w.balance_paise, 0) as wallet_paise
      from public.profiles pf
      left join public.wallets w on w.user_id = pf.id
     where exists (select 1 from public.user_roles ur where ur.user_id = pf.id and ur.role = 'customer')
  ),
  matched as (
    select c.*
      from customers c
     where (not v_wallet_only or c.wallet_paise > 0)
       and (v_search is null
            or coalesce(c.full_name, '') ilike v_like
            or (
              v_digits is not null
              and regexp_replace(coalesce(c.phone_e164, ''), '[^0-9]', '', 'g') like '%' || v_digits || '%'
            ))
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
     order by case when v_wallet_only then w.wallet_paise end desc nulls last,
              w.last_order_at desc nulls last, w.created_at desc, w.id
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
               'walletPaise', p.wallet_paise,
               'status', private.customer_status(p.id, p.anonymised_at)
             ) order by case when v_wallet_only then p.wallet_paise end desc nulls last,
                        p.last_order_at desc nulls last, p.created_at desc, p.id)
        from page p
    ), '[]'::jsonb),
    'pagination', jsonb_build_object(
      'page', v_page,
      'pageSize', v_size,
      'totalItems', (select count(*) from matched),
      'totalPages', ceil((select count(*) from matched)::numeric / v_size)::integer
    ),
    -- Over all customers, whatever the search and filter.
    'summary', jsonb_build_object(
      'total', (select count(*) from customers),
      'newThisWeek', (select count(*) from customers c where c.created_at >= now() - interval '7 days'),
      'orderedLast30Days', (
        select count(distinct o.user_id)
          from public.orders o
          join customers c on c.id = o.user_id
         where o.confirmed_at is not null and o.placed_at >= now() - interval '30 days'
      ),
      'walletPaise', (select coalesce(sum(c.wallet_paise), 0) from customers c),
      'walletCustomers', (select count(*) from customers c where c.wallet_paise > 0)
    )
  )
  into v_result;

  return v_result;
end;
$$;
comment on function public.admin_list_customers(text, integer, integer, text) is
  'Customers for staff, last order first (or highest wallet balance for the wallet filter), with order counts and wallet balances (ADR-0018 §5, ADR-0022 §9). No family data.';
revoke all on function public.admin_list_customers(text, integer, integer, text) from public, anon;
grant execute on function public.admin_list_customers(text, integer, integer, text) to authenticated;

create or replace function public.admin_get_customer(p_customer_id uuid)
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
    ), '[]'::jsonb) end,
    -- The wallet card (design 04): balance, version for the adjust drawer, newest entries.
    -- Staff reasons stay on the Wallets page (finance and super_admin).
    'wallet', jsonb_build_object(
      'balancePaise', coalesce((select w.balance_paise from public.wallets w where w.user_id = v_profile.id), 0),
      'version', coalesce((select w.version from public.wallets w where w.user_id = v_profile.id), 0),
      'entries', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', e.id,
                 'kind', e.kind,
                 'amountPaise', e.amount_paise,
                 'createdAt', e.created_at,
                 'orderNumber', o.order_number
               ) order by e.created_at desc, e.id desc)
          from (
            select * from public.wallet_entries x
             where x.user_id = v_profile.id
             order by x.created_at desc, x.id desc
             limit 3
          ) e
          left join public.orders o on o.id = e.order_id
      ), '[]'::jsonb)
    )
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- 7. Deletion waits while the wallet holds money (decision 82). A booked milk
-- day joins with the bookings (step 6.3).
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
    case when exists (select 1 from public.refunds r join public.orders o on o.id = r.order_id
                      where o.user_id = p_user and r.status in ('requested', 'pending', 'manual_review'))
         then 'pending_refund' end,
    case when exists (select 1 from public.wallets w where w.user_id = p_user and w.balance_paise > 0)
         then 'wallet_balance' end
  ], null));
$$;

-- -----------------------------------------------------------------------------
-- 8. wallet-check (design 26): every balance against its ledger, hourly. A
-- difference fails the run, which System health shows.
-- -----------------------------------------------------------------------------
create function private.check_wallets()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run uuid := public.service_start_job('wallet-check', 'pg_cron', 900);
  v_wallets integer := 0;
  v_bad integer := 0;
begin
  if v_run is null then return jsonb_build_object('skipped', true); end if;
  begin
    select count(*),
           count(*) filter (where w.balance_paise <> coalesce(l.total, 0)
                               or w.balance_paise <> coalesce(l.last_after, 0))
      into v_wallets, v_bad
      from public.wallets w
      left join lateral (
        select sum(e.amount_paise) as total,
               (select x.balance_after_paise from public.wallet_entries x
                 where x.user_id = w.user_id order by x.created_at desc, x.id desc limit 1) as last_after
          from public.wallet_entries e
         where e.user_id = w.user_id
      ) l on true;
    if v_bad > 0 then
      perform public.service_finish_job(v_run, 'failed', jsonb_build_object('wallets', v_wallets, 'mismatched', v_bad),
        format('%s %s from the ledger', v_bad, case when v_bad = 1 then 'wallet balance differs' else 'wallet balances differ' end));
    else
      perform public.service_finish_job(v_run, 'succeeded', jsonb_build_object('wallets', v_wallets, 'mismatched', 0));
    end if;
  exception when others then
    perform public.service_finish_job(v_run, 'failed', jsonb_build_object('wallets', v_wallets), sqlerrm);
    return jsonb_build_object('failed', true);
  end;
  return jsonb_build_object('wallets', v_wallets, 'mismatched', v_bad);
end;
$$;
revoke all on function private.check_wallets() from public, anon, authenticated;

select cron.schedule('samkrushi-wallet-check', '17 * * * *', $$select private.check_wallets()$$);
