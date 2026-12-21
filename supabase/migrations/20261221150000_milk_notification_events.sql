-- M2-6 step 6.4 (ADR-0022 §10, decision 108): the milk notification events, push only.
-- On their own because a new enum value can't be used in the transaction that adds it;
-- 20261221150100_milk_day_changes.sql adds their policy rows and queues them.
alter type public.notification_event add value if not exists 'milk_booking_confirmed';
alter type public.notification_event add value if not exists 'milk_out_for_delivery';
alter type public.notification_event add value if not exists 'milk_delivery_failed';
alter type public.notification_event add value if not exists 'wallet_credited';
