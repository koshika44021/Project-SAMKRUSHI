-- M2-6 step 6.4 part 2 (ADR-0022 §4–§5; decisions 107, 109): what the change API and the hosted
-- page show of a change booking. A booking's summary names its kind and the part the replaced
-- milk pays (`credit_paise`); the hosted page's milk summary carries that part too, so its lines
-- add up to the amount charged online: milk − already paid − wallet = online.

-- -----------------------------------------------------------------------------
-- 1. A booking's summary (20261218120000), with its kind and credit
-- -----------------------------------------------------------------------------
create or replace function private.milk_booking_summary(p_booking_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', b.id, 'bookingNumber', b.booking_number, 'status', b.status,
    -- A change booking pays for more milk on one paid day (step 6.4); creditPaise is the part
    -- the milk it replaces pays, so wallet + online + credit = total.
    'kind', b.kind, 'creditPaise', b.credit_paise,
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

-- -----------------------------------------------------------------------------
-- 2. The hosted page's token exchange (20261221120000): a milk session adds the credit
-- -----------------------------------------------------------------------------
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
      -- A change to another size: the part the day's booked milk pays (decision 109).
      'creditPaise', v_booking.credit_paise,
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
revoke all on function public.service_open_checkout_session(text) from public, anon, authenticated;
grant execute on function public.service_open_checkout_session(text) to service_role;
