-- M2-2 step 2.4 (ADR-0018 §6): staff notifications.
-- No event table: admin_attention_items() reads the open items the caller's roles act on
-- from existing tables, plus the failing System health checks. "Unread" means newer than
-- the caller's seen_at bookmark; a health problem is unread when its count has grown since
-- the caller last opened the panel.

-- Per-staff bookmark for the notifications bell. Not audited: it is a UI preference written
-- every time the panel opens and holds no business data (like notification_outbox, which is
-- not audited either). staff_profiles is audited, so the bookmark is not a column there.
-- Read and written only through the RPCs below.
create table public.staff_notification_state (
  user_id uuid primary key references public.staff_profiles (user_id) on delete cascade,
  seen_at timestamptz not null default now(),
  -- Failing System health checks and their counts when the panel was last opened.
  seen_health jsonb not null default '{}'::jsonb
    check (jsonb_typeof(seen_health) = 'object')
);

comment on table public.staff_notification_state is
  'Notifications bell bookmark per staff member (ADR-0018 §6). RPC access only; not audited.';

alter table public.staff_notification_state enable row level security;
revoke all on public.staff_notification_state from public, anon, authenticated;
grant select, insert, update, delete on public.staff_notification_state to service_role;

-- Roles that see System health (the same list admin_system_health() checks).
create function private.can_view_system_health()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'operations_admin', 'finance_admin']::public.app_role[])
$$;

create function public.admin_attention_items()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_seen timestamptz;
  v_seen_health jsonb := '{}'::jsonb;
  v_health jsonb := null;
  v_result jsonb;
begin
  if not private.is_dashboard_staff() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;

  select s.seen_at, s.seen_health into v_seen, v_seen_health
    from public.staff_notification_state s
   where s.user_id = (select auth.uid());
  v_seen_health := coalesce(v_seen_health, '{}'::jsonb);

  -- Failing System health checks; null when the caller's roles don't see System health.
  if private.can_view_system_health() then
    select coalesce(jsonb_agg(jsonb_build_object(
             'key', c.chk ->> 'key',
             'severity', c.chk ->> 'severity',
             'count', (c.chk ->> 'count')::bigint,
             'unread', coalesce((v_seen_health ->> (c.chk ->> 'key'))::bigint, 0)
                       < (c.chk ->> 'count')::bigint
           ) order by c.ord), '[]'::jsonb)
      into v_health
      from jsonb_array_elements(public.admin_system_health() -> 'checks') with ordinality as c (chk, ord)
     where c.chk ->> 'severity' <> 'ok';
  end if;

  with items as (
    -- Support tickets waiting for staff (super_admin, support_agent).
    select 'support_ticket'::text as kind,
           t.id,
           t.ticket_number as title,
           t.topic::text as detail,
           null::uuid as order_id,
           coalesce(t.last_customer_message_at, t.created_at) as at
      from public.support_tickets t
     where private.can_work_support() and t.status = 'open'
    union all
    -- Cancellation requests made after picking started (super_admin, operations_admin).
    select 'cancellation_request', r.id, o.order_number, r.reason_code::text, r.order_id, r.created_at
      from public.order_cancellation_requests r
      join public.orders o on o.id = r.order_id
     where private.has_any_role(array['super_admin', 'operations_admin']::public.app_role[])
       and r.status = 'requested'
    union all
    -- Account deletion requests to decide or finish (super_admin, support_agent). No PII.
    select 'deletion_request', d.id, null::text, d.status::text, null::uuid, d.created_at
      from public.account_deletion_requests d
     where private.can_work_support() and d.status in ('requested', 'processing')
    union all
    -- Open payment exceptions (super_admin, finance_admin).
    select 'payment_exception', e.id, o.order_number, e.exception_type::text, e.order_id, e.created_at
      from public.payment_exceptions e
      left join public.orders o on o.id = e.order_id
     where private.can_read_payments() and e.status = 'open'
    union all
    -- Open operations exceptions (super_admin, operations_admin, finance_admin).
    select 'operations_exception', x.id, p.name, x.exception_type::text, null::uuid, x.created_at
      from public.operations_exceptions x
      left join public.products p on p.id = x.product_id
     where private.can_read_inventory() and x.status = 'open'
  )
  select jsonb_build_object(
           'asOf', now(),
           'seenAt', v_seen,
           'counts', coalesce(
             (select jsonb_object_agg(c.kind, c.n)
                from (select i.kind, count(*) as n from items i group by i.kind) c),
             '{}'::jsonb
           ),
           'unread', (select count(*) from items i where v_seen is null or i.at > v_seen),
           'items', coalesce(
             (select jsonb_agg(
                       jsonb_build_object(
                         'kind', l.kind,
                         'id', l.id,
                         'title', l.title,
                         'detail', l.detail,
                         'orderId', l.order_id,
                         'at', l.at,
                         'unread', v_seen is null or l.at > v_seen
                       )
                       order by l.at desc
                     )
                from (select * from items i order by i.at desc limit 30) l),
             '[]'::jsonb
           ),
           'health', v_health
         )
    into v_result;

  return v_result;
end;
$$;

comment on function public.admin_attention_items() is
  'Open items the caller''s roles act on, newest first, failing health checks and unread flags (ADR-0018 §6).';

-- Moves the caller's bookmark to p_as_of (the asOf of the list the panel showed, so items
-- that arrived after it stay unread). Never later than now and never backwards. Stores the
-- failing health checks the caller now has seen.
create function public.admin_mark_notifications_seen(p_as_of timestamptz)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_at timestamptz := least(coalesce(p_as_of, now()), now());
  v_health jsonb := '{}'::jsonb;
  v_seen timestamptz;
begin
  if not private.is_dashboard_staff() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;

  if private.can_view_system_health() then
    select coalesce(jsonb_object_agg(c.chk ->> 'key', (c.chk ->> 'count')::bigint), '{}'::jsonb)
      into v_health
      from jsonb_array_elements(public.admin_system_health() -> 'checks') as c (chk)
     where c.chk ->> 'severity' <> 'ok';
  end if;

  insert into public.staff_notification_state as s (user_id, seen_at, seen_health)
  values ((select auth.uid()), v_at, v_health)
  on conflict (user_id) do update
    set seen_at = greatest(s.seen_at, excluded.seen_at),
        seen_health = excluded.seen_health
  returning s.seen_at into v_seen;

  return v_seen;
end;
$$;

comment on function public.admin_mark_notifications_seen(timestamptz) is
  'Marks the caller''s notifications as seen up to p_as_of (ADR-0018 §6).';

revoke all on function private.can_view_system_health() from public, anon;
grant execute on function private.can_view_system_health() to authenticated, service_role;
revoke all on function public.admin_attention_items() from public, anon;
revoke all on function public.admin_mark_notifications_seen(timestamptz) from public, anon;
grant execute on function public.admin_attention_items() to authenticated;
grant execute on function public.admin_mark_notifications_seen(timestamptz) to authenticated;
