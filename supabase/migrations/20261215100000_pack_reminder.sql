-- =============================================================================
-- Release m2, M2-5 (ADR-0021 §8): the pack reminder.
--   1. A pack's last day is set when its order is delivered: the delivery
--      date + its days - 1, so the delivery day is day 1 (decision 102).
--   2. The notification event pack_ending, push only (decision 68).
--   3. A SQL job every 15 minutes queues one push per delivered pack on its
--      last day once the send time has passed (8:30 AM, decision 83).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Last day at delivery (every path that delivers an order counts)
-- -----------------------------------------------------------------------------
create function private.set_day_pack_last_day()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    update public.order_day_packs
       set last_day = (coalesce(new.delivered_at, pg_catalog.now()) at time zone 'Asia/Kolkata')::date
                      + days_snapshot - 1
     where order_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.set_day_pack_last_day() from public, anon, authenticated;

create trigger orders_day_pack_last_day
  after update of status on public.orders
  for each row execute function private.set_day_pack_last_day();

-- -----------------------------------------------------------------------------
-- 2. The event and its channel policy
-- -----------------------------------------------------------------------------
alter type public.notification_event add value if not exists 'pack_ending';

update public.app_settings
   set value = value || '{"pack_ending": {"push": true, "sms": false}}'::jsonb
 where key = 'notification.policy' and not (value ? 'pack_ending');

-- The policy names every event, and the pack reminder is push only (decision 68).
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
    -- Phase 9 (ADR-0017); M2-5 adds pack_ending, push only.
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
-- 3. The job: one push per delivered pack on its last day, once
-- -----------------------------------------------------------------------------
-- Customers without a push token get nothing: the dispatcher skips the row.
-- With the policy's push switched off, due packs are only marked as handled.
create function private.enqueue_pack_reminders()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run uuid := public.service_start_job('pack-reminders', 'pg_cron', 900);
  v_setting jsonb;
  v_push boolean;
  v_send_at time;
  v_today date := public.current_business_date();
  v_pack record;
  v_due integer := 0;
  v_queued integer := 0;
begin
  if v_run is null then return jsonb_build_object('skipped', true); end if;
  begin
    v_setting := (select value from public.app_settings where key = 'packs.reminder');
    v_push := coalesce((select value -> 'pack_ending' -> 'push' from public.app_settings
                        where key = 'notification.policy') = 'true'::jsonb, false);
    v_send_at := (v_setting ->> 'sendAt')::time;
    if v_send_at is null or (pg_catalog.now() at time zone 'Asia/Kolkata')::time < v_send_at then
      perform public.service_finish_job(v_run, 'succeeded', jsonb_build_object('due', 0, 'queued', 0));
      return jsonb_build_object('due', 0, 'queued', 0);
    end if;
    for v_pack in
      select dp.id, dp.order_id, dp.name_snapshot, o.user_id, o.order_number
      from public.order_day_packs dp
      join public.orders o on o.id = dp.order_id
      where dp.last_day = v_today and dp.reminder_enqueued_at is null and o.status = 'delivered'
      order by dp.id
      for update of dp skip locked
    loop
      v_due := v_due + 1;
      if v_push then
        insert into public.notification_outbox (event_type, channel, user_id, order_id, dedupe_key, payload)
        values ('pack_ending', 'push', v_pack.user_id, v_pack.order_id, 'pack_ending:' || v_pack.id::text || ':push',
                jsonb_build_object('orderId', v_pack.order_id, 'orderNumber', v_pack.order_number,
                                   'title', replace(v_setting ->> 'title', '{pack}', v_pack.name_snapshot),
                                   'body', v_setting ->> 'body'))
        on conflict (dedupe_key) do nothing;
        v_queued := v_queued + 1;
      end if;
      update public.order_day_packs set reminder_enqueued_at = pg_catalog.now() where id = v_pack.id;
    end loop;
    perform public.service_finish_job(v_run, 'succeeded', jsonb_build_object('due', v_due, 'queued', v_queued));
  exception when others then
    perform public.service_finish_job(v_run, 'failed', jsonb_build_object('due', v_due, 'queued', v_queued), sqlerrm);
    return jsonb_build_object('failed', true);
  end;
  return jsonb_build_object('due', v_due, 'queued', v_queued);
end;
$$;
revoke all on function private.enqueue_pack_reminders() from public, anon, authenticated;

select cron.schedule('samkrushi-pack-reminders', '*/15 * * * *', $$select private.enqueue_pack_reminders()$$);
