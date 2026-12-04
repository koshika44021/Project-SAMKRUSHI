-- =============================================================================
-- Phase 9 — customer notifications (ADR-0017, decisions 50–52): push tokens,
-- the notification outbox, enqueue triggers (same transaction as the business
-- change), dispatcher RPCs and the every-minute schedule.
--
-- Notifications are informational. Enqueueing can never fail the business
-- change, and nothing in the business tables reads the outbox back.
-- Payloads carry the order id and number only (never the delivery code,
-- amounts, addresses or names).
-- =============================================================================

create type public.notification_event as enum (
  'order_confirmed', 'out_for_delivery', 'delivered', 'delivery_failed', 'order_cancelled',
  'refund_processed', 'payment_failed'
);
create type public.notification_channel as enum ('push', 'sms');
create type public.notification_status as enum ('pending', 'processing', 'sent', 'failed', 'skipped');

-- -----------------------------------------------------------------------------
-- Push tokens (Expo). A token belongs to the account that registered it last.
-- -----------------------------------------------------------------------------
create table public.notification_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  token text not null unique check (token ~ '^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{8,200}\]$'),
  provider text not null default 'expo' check (provider = 'expo'),
  platform text not null check (platform in ('android', 'ios')),
  is_active boolean not null default true,
  last_registered_at timestamptz not null default now(),
  deactivated_at timestamptz,
  deactivation_reason text check (
    deactivation_reason is null
    or deactivation_reason in ('logout', 'permission_revoked', 'device_not_registered', 'account_deleted')
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_tokens_active_consistent check (is_active = (deactivated_at is null))
);
comment on table public.notification_tokens is
  'Customer push tokens (ADR-0017). Registered/revoked through Edge Functions; the dispatcher deactivates tokens Expo reports as not registered.';
create index notification_tokens_user_idx on public.notification_tokens (user_id) where is_active;

-- -----------------------------------------------------------------------------
-- Outbox: one row per event and channel.
-- -----------------------------------------------------------------------------
create table public.notification_outbox (
  id uuid primary key default gen_random_uuid(),
  event_type public.notification_event not null,
  channel public.notification_channel not null,
  user_id uuid not null references auth.users (id),
  order_id uuid references public.orders (id),
  dedupe_key text not null unique check (char_length(dedupe_key) between 3 and 200),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  status public.notification_status not null default 'pending',
  attempt_count integer not null default 0 check (attempt_count between 0 and 50),
  next_attempt_at timestamptz not null default now(),
  claimed_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 300),
  provider_reference text check (provider_reference is null or char_length(provider_reference) <= 200),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint notification_outbox_sent_consistent check ((status = 'sent') = (sent_at is not null))
);
comment on table public.notification_outbox is
  'Notification outbox (master §13.1 dispatch-outbox, ADR-0017). Written by triggers, sent by the dispatch-outbox job with retry/backoff.';
create index notification_outbox_due_idx on public.notification_outbox (next_attempt_at) where status = 'pending';
create index notification_outbox_status_idx on public.notification_outbox (status, created_at desc);
create index notification_outbox_order_idx on public.notification_outbox (order_id);

create trigger notification_tokens_set_updated_at before update on public.notification_tokens
  for each row execute function private.set_updated_at();
create trigger notification_outbox_set_updated_at before update on public.notification_outbox
  for each row execute function private.set_updated_at();
create trigger notification_tokens_no_truncate before truncate on public.notification_tokens
  for each statement execute function private.forbid_truncate();
create trigger notification_outbox_no_truncate before truncate on public.notification_outbox
  for each statement execute function private.forbid_truncate();
-- Tokens are audited with the token itself redacted. The outbox is its own
-- high-volume ledger (order number only, no PII), so it is not audited.
create trigger notification_tokens_audit after insert or update or delete on public.notification_tokens
  for each row execute function private.audit_row_change('id', 'token');

-- -----------------------------------------------------------------------------
-- RLS: super_admin reads the outbox (System health also summarises it through
-- an RPC). Tokens have no client read path. Writes: functions only.
-- -----------------------------------------------------------------------------
alter table public.notification_tokens enable row level security;
alter table public.notification_outbox enable row level security;
revoke all on public.notification_tokens, public.notification_outbox from anon, authenticated;
grant select on public.notification_outbox to authenticated;
grant select, insert, update on public.notification_tokens, public.notification_outbox to service_role;

create policy notification_outbox_select on public.notification_outbox for select to authenticated
  using ((select private.has_role('super_admin')));

-- -----------------------------------------------------------------------------
-- Prototype channel policy (founders 2026-12-04, decision 50).
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('notification.policy',
   '{"order_confirmed": {"push": true, "sms": true}, "out_for_delivery": {"push": true, "sms": true}, "delivered": {"push": true, "sms": true}, "delivery_failed": {"push": true, "sms": false}, "order_cancelled": {"push": true, "sms": false}, "refund_processed": {"push": true, "sms": true}, "payment_failed": {"push": true, "sms": false}}',
   'PROTOTYPE (founders 2026-12-04, decision 50): channels per customer notification event. Confirm before production.',
   false)
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- Enqueueing. Never raises: a broken setting or row must not undo an order,
-- payment or refund change (it is logged as a warning instead).
-- -----------------------------------------------------------------------------
create function private.enqueue_notification(
  p_event public.notification_event,
  p_user uuid,
  p_order_id uuid,
  p_subject text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_policy jsonb;
  v_order_number text;
  v_channel public.notification_channel;
begin
  if p_user is null or p_subject is null then
    return;
  end if;
  begin
    v_policy := (select value -> p_event::text from public.app_settings where key = 'notification.policy');
    if v_policy is null or jsonb_typeof(v_policy) <> 'object' then
      return;
    end if;
    v_order_number := (select order_number from public.orders where id = p_order_id);
    foreach v_channel in array array['push', 'sms']::public.notification_channel[] loop
      if v_policy -> v_channel::text = 'true'::jsonb then
        insert into public.notification_outbox (event_type, channel, user_id, order_id, dedupe_key, payload)
        values (p_event, v_channel, p_user, p_order_id,
                left(p_event::text || ':' || p_subject || ':' || v_channel::text, 200),
                jsonb_strip_nulls(jsonb_build_object('orderId', p_order_id, 'orderNumber', v_order_number)))
        on conflict (dedupe_key) do nothing;
      end if;
    end loop;
  exception when others then
    raise warning 'notification enqueue skipped (%): %', p_event, sqlstate;
  end;
end;
$$;
revoke all on function private.enqueue_notification(public.notification_event, uuid, uuid, text) from public, anon, authenticated;

-- Order status changes (each history row is one change, so it is the subject).
create function private.notify_order_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event text;
begin
  if new.old_status is not distinct from new.new_status then
    return null;
  end if;
  v_event := case new.new_status
    when 'confirmed' then 'order_confirmed'
    when 'out_for_delivery' then 'out_for_delivery'
    when 'delivered' then 'delivered'
    when 'delivery_failed' then 'delivery_failed'
    when 'cancelled' then 'order_cancelled'
  end;
  if v_event is not null then
    perform private.enqueue_notification(
      v_event::public.notification_event,
      (select user_id from public.orders where id = new.order_id),
      new.order_id,
      new.id::text);
  end if;
  return null;
end;
$$;
revoke all on function private.notify_order_status() from public, anon, authenticated;
create trigger order_status_history_notify after insert on public.order_status_history
  for each row execute function private.notify_order_status();

create function private.notify_refund_processed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'processed' and old.status is distinct from 'processed' then
    perform private.enqueue_notification(
      'refund_processed',
      (select user_id from public.orders where id = new.order_id),
      new.order_id,
      new.id::text);
  end if;
  return null;
end;
$$;
revoke all on function private.notify_refund_processed() from public, anon, authenticated;
create trigger refunds_notify_processed after update of status on public.refunds
  for each row execute function private.notify_refund_processed();

-- A failed attempt while the order still waits for payment (it is held, the
-- customer can retry). One notification per failed attempt.
create function private.notify_payment_failed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.last_attempt_failed_at is not null
     and new.last_attempt_failed_at is distinct from old.last_attempt_failed_at
     and exists (select 1 from public.orders o where o.id = new.order_id and o.status = 'pending_payment') then
    perform private.enqueue_notification(
      'payment_failed',
      (select user_id from public.orders where id = new.order_id),
      new.order_id,
      new.id::text || ':' || floor(extract(epoch from new.last_attempt_failed_at))::bigint::text);
  end if;
  return null;
end;
$$;
revoke all on function private.notify_payment_failed() from public, anon, authenticated;
create trigger payments_notify_failed after update of last_attempt_failed_at on public.payments
  for each row execute function private.notify_payment_failed();

-- Account deletion (decision 46): tokens end, nothing more is sent.
create function private.notifications_on_anonymise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.anonymised_at is not null and old.anonymised_at is null then
    update public.notification_tokens
       set is_active = false, deactivated_at = now(), deactivation_reason = 'account_deleted'
     where user_id = new.id and is_active;
    update public.notification_outbox
       set status = 'skipped', last_error = 'account deleted', claimed_at = null
     where user_id = new.id and status in ('pending', 'processing');
  end if;
  return null;
end;
$$;
revoke all on function private.notifications_on_anonymise() from public, anon, authenticated;
create trigger profiles_notifications_anonymise after update of anonymised_at on public.profiles
  for each row execute function private.notifications_on_anonymise();

-- -----------------------------------------------------------------------------
-- Customer: register / revoke a push token (Edge Functions, rate-limited).
-- -----------------------------------------------------------------------------
create function public.customer_register_push_token(p_token text, p_platform text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
begin
  if p_token is null or p_token !~ '^(Exponent|Expo)PushToken\[[A-Za-z0-9_-]{8,200}\]$' then
    raise exception 'That is not a valid push token' using errcode = 'PT422', detail = 'token';
  end if;
  if p_platform is null or p_platform not in ('android', 'ios') then
    raise exception 'Unknown platform' using errcode = 'PT422', detail = 'platform';
  end if;
  insert into public.notification_tokens (user_id, token, platform)
  values (v_uid, p_token, p_platform)
  on conflict (token) do update
    set user_id = excluded.user_id, platform = excluded.platform, is_active = true,
        deactivated_at = null, deactivation_reason = null, last_registered_at = now();
  return jsonb_build_object('registered', true);
end;
$$;

create function public.customer_revoke_push_token(p_token text, p_reason text default 'logout')
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
begin
  if coalesce(p_reason, '') not in ('logout', 'permission_revoked') then
    raise exception 'Unknown reason' using errcode = 'PT422', detail = 'reason';
  end if;
  update public.notification_tokens
     set is_active = false, deactivated_at = now(), deactivation_reason = p_reason
   where token = p_token and user_id = v_uid and is_active;
  return jsonb_build_object('revoked', found);
end;
$$;

-- -----------------------------------------------------------------------------
-- Dispatcher (service role only).
-- -----------------------------------------------------------------------------
-- Claims due rows; a row left in `processing` for 10 minutes (crashed run) is claimed again.
create function public.service_claim_notifications(p_limit integer default 50)
returns setof public.notification_outbox
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  update public.notification_outbox o
     set status = 'processing', attempt_count = o.attempt_count + 1, claimed_at = now()
   where o.id in (
     select c.id from public.notification_outbox c
      where (c.status = 'pending' and c.next_attempt_at <= now())
         or (c.status = 'processing' and c.claimed_at < now() - interval '10 minutes')
      order by c.next_attempt_at
      limit least(greatest(coalesce(p_limit, 50), 1), 200)
      for update skip locked)
  returning o.*;
end;
$$;

-- Active tokens (newest first, at most 10) and the phone, read at send time.
create function public.service_notification_recipient(p_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tokens', coalesce((select jsonb_agg(t.token order by t.last_registered_at desc)
                          from (select token, last_registered_at from public.notification_tokens
                                 where user_id = p_user and is_active
                                 order by last_registered_at desc limit 10) t), '[]'::jsonb),
    'phone', (select phone_e164 from public.profiles where id = p_user and anonymised_at is null));
$$;

-- Outcome of one attempt. `retry` backs off 1, 2, 4, 8 minutes; the 5th
-- failed attempt is final. Finishing a row that is no longer processing is a no-op.
create function public.service_finish_notification(
  p_id uuid,
  p_outcome text,
  p_error text default null,
  p_reference text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.notification_outbox%rowtype;
  v_outcome text := p_outcome;
begin
  if v_outcome is null or v_outcome not in ('sent', 'skipped', 'failed', 'retry') then
    raise exception 'unknown outcome' using errcode = 'PT422', detail = 'outcome';
  end if;
  select * into v_row from public.notification_outbox where id = p_id for update;
  if v_row.id is null then
    raise exception 'notification not found' using errcode = 'PT404';
  end if;
  if v_row.status <> 'processing' then
    return v_row.status::text;
  end if;
  if v_outcome = 'retry' and v_row.attempt_count >= 5 then
    v_outcome := 'failed';
  end if;
  update public.notification_outbox
     set status = case v_outcome when 'retry' then 'pending' else v_outcome end::public.notification_status,
         next_attempt_at = case when v_outcome = 'retry'
                                then now() + make_interval(mins => power(2, greatest(v_row.attempt_count - 1, 0))::integer)
                                else next_attempt_at end,
         sent_at = case when v_outcome = 'sent' then now() end,
         last_error = case when v_outcome = 'sent' then null else left(p_error, 300) end,
         provider_reference = coalesce(left(p_reference, 200), provider_reference),
         claimed_at = null
   where id = p_id;
  return case v_outcome when 'retry' then 'pending' else v_outcome end;
end;
$$;

create function public.service_deactivate_push_token(p_token text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notification_tokens
     set is_active = false, deactivated_at = now(), deactivation_reason = 'device_not_registered'
   where token = p_token and is_active;
$$;

-- Every minute (master §13.1). Base URL and cron secret come from Vault.
select cron.schedule('samkrushi-dispatch-outbox', '* * * * *', $$select private.invoke_job_function('dispatch-outbox')$$);

-- ------------------------------------------------------------------ grants
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
revoke all on function public.service_claim_notifications(integer), public.service_notification_recipient(uuid),
  public.service_finish_notification(uuid, text, text, text), public.service_deactivate_push_token(text)
  from authenticated;
grant execute on function public.service_claim_notifications(integer), public.service_notification_recipient(uuid),
  public.service_finish_notification(uuid, text, text, text), public.service_deactivate_push_token(text)
  to service_role;
grant execute on function public.customer_register_push_token(text, text),
  public.customer_revoke_push_token(text, text) to authenticated;
