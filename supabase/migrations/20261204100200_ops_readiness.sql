-- =============================================================================
-- Phase 9 — production readiness (ADR-0017, decisions 55, 56, 58):
--   * prototype production rate limits (the dev values, created when missing);
--   * the settings editor accepts the notification and push settings;
--   * policy publishing (super_admin) and the server-only read used by the
--     public legal pages;
--   * System health checks for staff.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Rate limits (decision 58). Existing rows (e.g. dev seeds) are kept.
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('rate_limit.staff_login', '{"limit": 5, "windowSeconds": 900}',
   'PROTOTYPE (founders 2026-12-04, decision 58): failed staff sign-ins per email+IP per window.', false),
  ('rate_limit.checkout',
   '{"quote": {"limit": 60, "windowSeconds": 60}, "createOrder": {"limit": 20, "windowSeconds": 60}, "resumePayment": {"limit": 20, "windowSeconds": 60}, "orderStatus": {"limit": 240, "windowSeconds": 60}}',
   'PROTOTYPE (founders 2026-12-04, decision 58): checkout limits per customer.', false),
  ('rate_limit.delivery',
   '{"otpView": {"limit": 30, "windowSeconds": 60}, "otpConfirm": {"limit": 20, "windowSeconds": 60}}',
   'PROTOTYPE (founders 2026-12-04, decision 58): delivery-code views (customer) and confirmations (rider).', false),
  ('rate_limit.support',
   '{"cancelOrder": {"limit": 10, "windowSeconds": 60}, "createTicket": {"limit": 10, "windowSeconds": 300}, "addMessage": {"limit": 30, "windowSeconds": 60}, "uploadUrl": {"limit": 30, "windowSeconds": 60}, "accountDeletion": {"limit": 5, "windowSeconds": 300}}',
   'PROTOTYPE (founders 2026-12-04, decision 58): cancel-order, support tickets, messages, photo uploads and account deletion.', false),
  ('rate_limit.push',
   '{"register": {"limit": 10, "windowSeconds": 300}, "revoke": {"limit": 10, "windowSeconds": 300}}',
   'PROTOTYPE (founders 2026-12-04, decision 58): push-token registration and revocation per customer.', false)
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------
-- Settings editor: everything from Phase 8 plus the Phase 9 keys.
-- -----------------------------------------------------------------------------
create or replace function private.valid_rate_limit(p_value jsonb, p_buckets text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_value) = 'object'
     and (select count(*) from jsonb_object_keys(p_value)) = cardinality(p_buckets)
     and not exists (
       select 1 from unnest(p_buckets) k
        where not (private.is_int_between(p_value -> k -> 'limit', 1, 10000)
                   and private.is_int_between(p_value -> k -> 'windowSeconds', 1, 86400)));
$$;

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
    -- Phase 9 (ADR-0017)
    when 'rate_limit.push' then private.valid_rate_limit(p_value, array['register', 'revoke'])
    when 'notification.policy' then
      jsonb_typeof(p_value) = 'object'
      and (select count(*) from jsonb_object_keys(p_value)) = 7
      and not exists (
        select 1 from unnest(enum_range(null::public.notification_event)) e
         where not (jsonb_typeof(p_value -> e::text) = 'object'
                    and jsonb_typeof(p_value -> e::text -> 'push') = 'boolean'
                    and jsonb_typeof(p_value -> e::text -> 'sms') = 'boolean'
                    and (select count(*) from jsonb_object_keys(p_value -> e::text)) = 2))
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

-- -----------------------------------------------------------------------------
-- Policy publishing (decision 55). A new version is published and the
-- previous one retired; published text is immutable (Phase 2 triggers).
-- -----------------------------------------------------------------------------
create function public.admin_publish_policy(
  p_type text,
  p_title text,
  p_body_markdown text,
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
  v_type public.policy_type;
  v_version integer;
  v_id uuid;
begin
  perform private.begin_admin_action(array['super_admin']::public.app_role[], p_request_id, v_reason);
  if p_type is null or p_type not in ('privacy', 'terms', 'refund', 'cancellation', 'delivery', 'substitution') then
    raise exception 'Choose a policy' using errcode = 'PT422', detail = 'type';
  end if;
  v_type := p_type::public.policy_type;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 200 then
    raise exception 'Give the policy a title' using errcode = 'PT422', detail = 'title';
  end if;
  if p_body_markdown is null or char_length(btrim(p_body_markdown)) not between 20 and 100000 then
    raise exception 'Paste the approved text (at least 20 characters)' using errcode = 'PT422', detail = 'body';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('samkrushi.policy:' || p_type, 0));
  update public.policy_versions set status = 'retired' where policy_type = v_type and status = 'published';
  select coalesce(max(version_number), 0) + 1 into v_version from public.policy_versions where policy_type = v_type;
  insert into public.policy_versions (policy_type, version_number, title, body_markdown, status, effective_from,
                                      published_at, published_by, created_by)
  values (v_type, v_version, btrim(p_title), btrim(p_body_markdown), 'published', now(), now(),
          (select auth.uid()), (select auth.uid()))
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'type', p_type, 'version', v_version);
end;
$$;

-- Published text for the public pages (admin-web server, service role only).
create function public.service_published_policies()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'type', p.policy_type, 'version', p.version_number, 'title', p.title,
           'bodyMarkdown', p.body_markdown, 'effectiveFrom', p.effective_from) order by p.policy_type), '[]'::jsonb)
    from public.policy_versions p
   where p.status = 'published';
$$;

-- -----------------------------------------------------------------------------
-- System health (decision 56): counts only, no personal data.
-- severity: ok | warning | critical.
-- -----------------------------------------------------------------------------
create function public.admin_system_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_checks jsonb := '[]'::jsonb;
  v_count bigint;
  v_today date := public.current_business_date();
  v_job record;
begin
  if not private.has_any_role(array['super_admin', 'operations_admin', 'finance_admin']::public.app_role[]) then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;

  -- Scheduled jobs: failures in 24 h, and expected jobs without a recent success.
  select count(*) into v_count from public.scheduled_job_runs
   where status = 'failed' and started_at > now() - interval '24 hours';
  v_checks := v_checks || jsonb_build_object('key', 'job_failures', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);

  v_count := 0;
  for v_job in
    select j.name, j.max_age from (values
      ('expire-reservations', interval '10 minutes'),
      ('reconcile-payments', interval '30 minutes'),
      ('dispatch-outbox', interval '10 minutes')) as j(name, max_age)
  loop
    if not exists (select 1 from public.scheduled_job_runs r
                    where r.job_name = v_job.name and r.status = 'succeeded'
                      and r.finished_at > now() - v_job.max_age) then
      v_count := v_count + 1;
    end if;
  end loop;
  v_checks := v_checks || jsonb_build_object('key', 'jobs_not_running', 'count', v_count,
    'severity', case when v_count > 0 then 'critical' else 'ok' end);

  -- Notifications.
  select count(*) into v_count from public.notification_outbox
   where status = 'failed' and updated_at > now() - interval '24 hours';
  v_checks := v_checks || jsonb_build_object('key', 'notifications_failed', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);
  select count(*) into v_count from public.notification_outbox
   where status = 'pending' and next_attempt_at < now() - interval '10 minutes';
  v_checks := v_checks || jsonb_build_object('key', 'notifications_backlog', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);

  -- Payments and refunds.
  select count(*) into v_count from public.orders
   where status = 'pending_payment' and reservation_expires_at < now() - interval '10 minutes';
  v_checks := v_checks || jsonb_build_object('key', 'payments_stuck', 'count', v_count,
    'severity', case when v_count > 0 then 'critical' else 'ok' end);
  select count(*) into v_count from public.payment_exceptions where status = 'open';
  v_checks := v_checks || jsonb_build_object('key', 'payment_exceptions_open', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);
  select count(*) into v_count from public.refunds
   where status = 'manual_review'
      or (status in ('requested', 'pending') and created_at < now() - interval '1 hour');
  v_checks := v_checks || jsonb_build_object('key', 'refunds_attention', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);

  -- Stock.
  select count(*) into v_count from public.inventory_reservations
   where status = 'active' and expires_at is not null and expires_at < now() - interval '10 minutes';
  v_checks := v_checks || jsonb_build_object('key', 'reservations_overdue', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);
  select count(*) into v_count from (
    select m.batch_id from public.inventory_movements m group by m.batch_id having sum(m.quantity_delta) < 0) n;
  v_checks := v_checks || jsonb_build_object('key', 'negative_stock', 'count', v_count,
    'severity', case when v_count > 0 then 'critical' else 'ok' end);
  select count(*) into v_count from public.operations_exceptions where status = 'open';
  v_checks := v_checks || jsonb_build_object('key', 'operations_exceptions_open', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);

  -- COD days (last 30 days, before today) with collected cash and no closure.
  select count(*) into v_count from (
    select a.rider_user_id, private.ist_date(a.delivered_at) as d
      from public.delivery_assignments a
     where a.status = 'delivered' and coalesce(a.cod_collected_paise, 0) > 0
       and a.delivered_at >= ((v_today - 30)::timestamp at time zone 'Asia/Kolkata')
       and a.delivered_at < (v_today::timestamp at time zone 'Asia/Kolkata')
     group by 1, 2) x
   where not exists (select 1 from public.cod_day_closures c
                      where c.rider_user_id = x.rider_user_id and c.business_date = x.d);
  v_checks := v_checks || jsonb_build_object('key', 'cod_days_unclosed', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);

  -- Account deletions left half-done.
  select count(*) into v_count from public.account_deletion_requests
   where status = 'processing' and updated_at < now() - interval '1 hour';
  v_checks := v_checks || jsonb_build_object('key', 'deletions_stuck', 'count', v_count,
    'severity', case when v_count > 0 then 'warning' else 'ok' end);

  return jsonb_build_object(
    'generatedAt', now(),
    'checks', v_checks,
    'recentJobFailures', coalesce((
      select jsonb_agg(jsonb_build_object('job', r.job_name, 'at', r.started_at, 'error', left(r.error, 200))
                       order by r.started_at desc)
        from (select * from public.scheduled_job_runs where status = 'failed'
               order by started_at desc limit 10) r), '[]'::jsonb),
    'recentNotificationFailures', coalesce((
      select jsonb_agg(jsonb_build_object('event', n.event_type, 'channel', n.channel, 'attempts', n.attempt_count,
                                          'orderNumber', n.payload ->> 'orderNumber', 'error', n.last_error,
                                          'at', n.updated_at)
                       order by n.updated_at desc)
        from (select * from public.notification_outbox where status = 'failed'
               order by updated_at desc limit 10) n), '[]'::jsonb),
    'notificationsToday', (
      select jsonb_build_object(
        'sent', count(*) filter (where status = 'sent'),
        'pending', count(*) filter (where status in ('pending', 'processing')),
        'failed', count(*) filter (where status = 'failed'),
        'skipped', count(*) filter (where status = 'skipped'))
        from public.notification_outbox
       where created_at >= (v_today::timestamp at time zone 'Asia/Kolkata')));
end;
$$;

-- ------------------------------------------------------------------ grants
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
revoke all on function public.service_published_policies() from authenticated;
grant execute on function public.service_published_policies() to service_role;
grant execute on function public.admin_publish_policy(text, text, text, text, text),
  public.admin_system_health() to authenticated;
