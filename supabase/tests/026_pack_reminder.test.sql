-- M2-5 (ADR-0021 §8): a pack's last day is set at delivery (decision 102), and
-- the reminder job queues one push per delivered pack on that day once the
-- send time has passed (decisions 68, 83). DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table ctx (key text primary key, val jsonb);
create function tests.ctx(p_key text) returns jsonb language sql stable as $$ select val from ctx where key = p_key $$;
create function tests.put(p_key text, p_val jsonb) returns void language sql as
  $$ insert into ctx values (p_key, p_val) on conflict (key) do update set val = excluded.val $$;

select tests.put('cust', to_jsonb(tests.create_user('p26-cust', '{customer}', false)));

-- Zone and slot; two online orders on their way, inserted as the owner: the
-- first with a 3-day and a 5-day pack, the second with a 1-week pack.
insert into public.service_zones (id, code, name, status, is_test) values
  ('00000000-0000-0000-0000-0000000026a1', 'P26-ZONE', 'DEV P26 Zone', 'active', true);
insert into public.delivery_slots (id, zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity) values
  ('00000000-0000-0000-0000-0000000026b1', '00000000-0000-0000-0000-0000000026a1', public.current_business_date(),
   '06:00', '08:00', now() - interval '1 day', 5);
insert into public.orders (id, order_number, user_id, status, payment_status, payment_method, subtotal_paise,
  delivery_fee_paise, tax_mode, tax_configured, total_paise, zone_id, delivery_slot_id, delivery_date,
  slot_starts_at, slot_ends_at, shipping_address_snapshot, idempotency_key, request_fingerprint)
select v.id, v.num, (tests.ctx('cust') #>> '{}')::uuid, 'out_for_delivery', 'captured', 'online', 10000, 0,
       'inclusive', false, 10000, '00000000-0000-0000-0000-0000000026a1', '00000000-0000-0000-0000-0000000026b1',
       public.current_business_date(), '06:00', '08:00', '{}'::jsonb, v.idem, repeat('b', 64)
from (values ('00000000-0000-0000-0000-0000000026e1'::uuid, 'P26-ORD-1', 'p26-order-idempotency-1'),
             ('00000000-0000-0000-0000-0000000026e2'::uuid, 'P26-ORD-2', 'p26-order-idempotency-2')) as v(id, num, idem);
insert into public.order_day_packs (order_id, position, day_pack_code, name_snapshot, days_snapshot, item_count, subtotal_paise)
values ('00000000-0000-0000-0000-0000000026e1', 1, 'three_day', '3-day pack', 3, 1, 4000),
       ('00000000-0000-0000-0000-0000000026e1', 2, 'five_day', '5-day pack', 5, 1, 6000),
       ('00000000-0000-0000-0000-0000000026e2', 1, 'one_week', '1-week pack', 7, 1, 10000);

-- --------------------------------------------------------- last day at delivery
update public.orders set status = 'delivered', delivered_at = now() where id = '00000000-0000-0000-0000-0000000026e1';
select results_eq(
  $$select day_pack_code::text, last_day from public.order_day_packs
    where order_id = '00000000-0000-0000-0000-0000000026e1' order by position$$,
  $$values ('three_day', public.current_business_date() + 2), ('five_day', public.current_business_date() + 4)$$,
  'the delivery day is day 1: delivery date + days - 1 (decision 102)');
select is((select last_day from public.order_day_packs where order_id = '00000000-0000-0000-0000-0000000026e2'), null,
  'a pack that is not delivered yet has no last day');

-- --------------------------------------------------------------- channel policy
select is((select value -> 'pack_ending' from public.app_settings where key = 'notification.policy'),
  '{"push": true, "sms": false}'::jsonb, 'the pack reminder is a push only (decision 68)');
select ok(private.valid_checkout_setting('notification.policy',
  (select value from public.app_settings where key = 'notification.policy')), 'the stored policy names every event');
select ok(not private.valid_checkout_setting('notification.policy',
  jsonb_set((select value from public.app_settings where key = 'notification.policy'), '{pack_ending,sms}', 'true')),
  'an SMS for the pack reminder is refused');

-- ----------------------------------------------------------------------- job
-- The 3-day pack ends today; so does the undelivered order's pack. Send time past.
update public.order_day_packs set last_day = public.current_business_date()
 where order_id = '00000000-0000-0000-0000-0000000026e1' and day_pack_code = 'three_day';
update public.order_day_packs set last_day = public.current_business_date()
 where order_id = '00000000-0000-0000-0000-0000000026e2';
update public.app_settings set value = jsonb_set(value, '{sendAt}', '"00:00"') where key = 'packs.reminder';

select is(private.enqueue_pack_reminders(), '{"due": 1, "queued": 1}'::jsonb,
  'one delivered pack ends today: one push is queued, none for the undelivered order');
select results_eq(
  $$select event_type::text, channel::text, user_id, payload ->> 'title', payload ->> 'body'
    from public.notification_outbox where event_type = 'pack_ending'$$,
  $$values ('pack_ending', 'push', (tests.ctx('cust') #>> '{}')::uuid, 'Your 3-day pack ends today',
            'Running low on fresh produce? Order your next pack for tomorrow morning.')$$,
  'the push names the pack, with the text of Settings > Packs (design 14)');
select isnt((select reminder_enqueued_at from public.order_day_packs
             where order_id = '00000000-0000-0000-0000-0000000026e1' and day_pack_code = 'three_day'), null,
  'the pack is marked as reminded');
select is(private.enqueue_pack_reminders(), '{"due": 0, "queued": 0}'::jsonb, 'a pack is reminded once');
select is((select count(*)::int from public.notification_outbox where event_type = 'pack_ending'), 1, 'still one push');
select ok(exists (select 1 from public.scheduled_job_runs where job_name = 'pack-reminders' and status = 'succeeded'),
  'each run is logged');

-- Before the send time nothing is queued.
update public.order_day_packs set last_day = public.current_business_date()
 where order_id = '00000000-0000-0000-0000-0000000026e1' and day_pack_code = 'five_day';
update public.app_settings set value = jsonb_set(value, '{sendAt}', '"23:59"') where key = 'packs.reminder';
select is(private.enqueue_pack_reminders(), '{"due": 0, "queued": 0}'::jsonb, 'before the send time nothing is queued');
select is((select reminder_enqueued_at from public.order_day_packs
           where order_id = '00000000-0000-0000-0000-0000000026e1' and day_pack_code = 'five_day'), null,
  'and the pack waits');

-- With the push switched off, due packs are only marked as handled.
update public.app_settings set value = jsonb_set(value, '{pack_ending,push}', 'false') where key = 'notification.policy';
update public.app_settings set value = jsonb_set(value, '{sendAt}', '"00:00"') where key = 'packs.reminder';
select is(private.enqueue_pack_reminders(), '{"due": 1, "queued": 0}'::jsonb, 'with the push off, nothing is queued');
select is((select count(*)::int from public.notification_outbox where event_type = 'pack_ending'), 1, 'no new push');

select ok(exists (select 1 from cron.job where jobname = 'samkrushi-pack-reminders' and schedule = '*/15 * * * *'),
  'the job runs every 15 minutes');

select * from finish();
rollback;
