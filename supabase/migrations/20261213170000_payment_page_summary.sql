-- =============================================================================
-- Hosted payment page summary (M2-2 step 2.9, ADR-0018 §11). The m2 design shows
-- what the customer pays for: the item count, the delivery date and window, and
-- the order's subtotal, discount, delivery fee and tax, plus how long the items
-- stay held. The page reads them from the same single-use token exchange; the
-- token rules (ADR-0014) and the amount charged (the server-created payment)
-- don't change. No personal data is added.
-- =============================================================================

create or replace function public.service_open_checkout_session(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.checkout_sessions%rowtype;
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_state text;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('state', 'invalid');
  end if;
  select * into v_session from public.checkout_sessions s
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') for update;
  if v_session.id is null then return jsonb_build_object('state', 'invalid'); end if;
  select * into v_order from public.orders where id = v_session.order_id;
  select * into v_payment from public.payments where order_id = v_session.order_id;

  v_state := case
    when v_payment.status <> 'pending' then 'paid_or_closed'
    when v_order.status <> 'pending_payment' then 'paid_or_closed'
    when v_session.opened_at is not null then 'used'
    when v_session.revoked_at is not null or v_session.expires_at <= now() then 'expired'
    when private.has_open_payment_exception(v_order.id) or v_payment.provider_order_id is null then 'unavailable'
    else 'ready'
  end;
  if v_state <> 'ready' then
    return jsonb_build_object('state', v_state, 'returnUrl', v_session.return_url, 'orderId', v_order.id);
  end if;

  update public.checkout_sessions set opened_at = now() where id = v_session.id;
  return jsonb_build_object(
    'state', 'ready',
    'orderId', v_order.id,
    'orderNumber', v_order.order_number,
    'amountPaise', v_payment.amount_paise,
    'currency', v_payment.currency_code,
    'providerOrderId', v_payment.provider_order_id,
    'expiresAt', v_session.expires_at,
    'returnUrl', v_session.return_url,
    'storeName', private.setting_value('store.display_name') #>> '{}',
    'prefillContact', (select p.phone_e164 from public.profiles p where p.id = v_order.user_id),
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

revoke all on function public.service_open_checkout_session(text) from public, anon, authenticated;
grant execute on function public.service_open_checkout_session(text) to service_role;
