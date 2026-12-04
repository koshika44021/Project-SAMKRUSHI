-- =============================================================================
-- Hosted payment page: the customer's sign-in phone is passed to Razorpay
-- Standard Checkout as `prefill.contact`, so the customer is not asked to type
-- it again. It goes only into the Checkout options (never into URLs or the page
-- text). Same token rules as before (ADR-0014).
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
    'prefillContact', (select p.phone_e164 from public.profiles p where p.id = v_order.user_id));
end;
$$;

revoke all on function public.service_open_checkout_session(text) from public, anon, authenticated;
grant execute on function public.service_open_checkout_session(text) to service_role;
