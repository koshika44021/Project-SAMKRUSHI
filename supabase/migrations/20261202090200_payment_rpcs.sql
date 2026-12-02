-- =============================================================================
-- Phase 6 — payment state machine (ADR-0014): provider events (webhook,
-- status check, reconciliation), reservation expiry, staff cancellation,
-- refunds, payment exceptions, checkout settings, scheduled jobs (pg_cron).
--
-- Authority: only these functions change payment state, and only from a
-- verified provider event or a server-side provider lookup. An OPEN payment
-- exception blocks every automatic change on its order (master §13.2).
-- =============================================================================

create function private.payment_context(p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('app.actor_role', 'system', true);
  perform set_config('app.source', left(p_source, 64), true);
end;
$$;
revoke all on function private.payment_context(text) from public, anon, authenticated;

create function private.raise_payment_exception(
  p_type public.payment_exception_type,
  p_order_id uuid,
  p_payment_id uuid,
  p_refund_id uuid,
  p_event_id uuid,
  p_provider_order_id text,
  p_provider_payment_id text,
  p_expected bigint,
  p_received bigint,
  p_currency text,
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.payment_exceptions (exception_type, order_id, payment_id, refund_id, payment_event_id,
    provider_order_id, provider_payment_id, expected_amount_paise, received_amount_paise, currency_code, details)
  values (p_type, p_order_id, p_payment_id, p_refund_id, p_event_id, p_provider_order_id, p_provider_payment_id,
          p_expected, p_received, p_currency, coalesce(p_details, '{}'::jsonb))
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function private.raise_payment_exception(public.payment_exception_type, uuid, uuid, uuid, uuid, text, text,
  bigint, bigint, text, jsonb) from public, anon, authenticated;

-- Applies a processed refund amount to the payment and order.
create function private.apply_refund_processed(p_refund_id uuid, p_source text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_new public.payment_status;
begin
  select * into v_refund from public.refunds where id = p_refund_id for update;
  if v_refund.status = 'processed' then return; end if;
  select * into v_payment from public.payments where id = v_refund.payment_id for update;
  select * into v_order from public.orders where id = v_refund.order_id for update;
  update public.refunds set status = 'processed', processed_at = now(), failure_reason = null where id = p_refund_id;
  v_new := case when v_payment.refunded_amount_paise + v_refund.amount_paise >= v_payment.captured_amount_paise
                then 'refunded' else 'partially_refunded' end::public.payment_status;
  update public.payments
     set refunded_amount_paise = least(captured_amount_paise, refunded_amount_paise + v_refund.amount_paise), status = v_new
   where id = v_payment.id;
  update public.orders set payment_status = v_new where id = v_order.id;
  perform private.add_order_history(v_order.id, v_order.status, v_order.status, v_order.payment_status, v_new,
                                    p_source, 'refund processed');
end;
$$;
revoke all on function private.apply_refund_processed(uuid, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Provider events. p_event:
--   { eventId, eventType, source: webhook|status_check|reconciliation,
--     signatureVerified, providerOrderId, providerPaymentId, providerRefundId,
--     amountPaise, currency, errorCode, errorDescription, payload }
-- Returns { result: processed|duplicate|ignored|quarantined, orderId, note }.
-- -----------------------------------------------------------------------------
create function public.service_record_payment_event(p_event jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id uuid := gen_random_uuid();
  v_type text := p_event ->> 'eventType';
  v_source text := coalesce(p_event ->> 'source', 'webhook');
  v_provider_order text := p_event ->> 'providerOrderId';
  v_provider_payment text := p_event ->> 'providerPaymentId';
  v_provider_refund text := p_event ->> 'providerRefundId';
  v_amount bigint := (p_event ->> 'amountPaise')::bigint;
  v_currency text := p_event ->> 'currency';
  v_history_source text := case when v_source = 'webhook' then 'payment_webhook' else 'reconciliation' end;
  v_payment public.payments%rowtype;
  v_order public.orders%rowtype;
  v_refund public.refunds%rowtype;
  v_status public.payment_event_status := 'ignored'::public.payment_event_status;
  v_note text;
  v_exception public.payment_exception_type;
  v_exception_details jsonb := '{}'::jsonb;
  v_skip boolean := false;
begin
  if p_event ->> 'eventId' is null or v_type is null then
    raise exception 'eventId and eventType are required' using errcode = 'PT422';
  end if;
  if coalesce((p_event ->> 'signatureVerified')::boolean, false) is not true and v_source = 'webhook' then
    raise exception 'unverified webhook' using errcode = 'PT403';
  end if;
  perform set_config('app.request_id', coalesce(private.current_request_id(), 'payment-event'), true);
  perform private.payment_context(v_history_source);

  -- Idempotency: the provider event id is unique.
  perform pg_advisory_xact_lock(hashtextextended('samkrushi.payment-event:' || (p_event ->> 'eventId'), 0));
  if exists (select 1 from public.payment_events e where e.provider_event_id = p_event ->> 'eventId') then
    return jsonb_build_object('result', 'duplicate');
  end if;

  if v_type in ('payment.captured', 'order.paid', 'payment.failed', 'payment.authorized') then
    select * into v_payment from public.payments p where p.provider_order_id = v_provider_order for update;
    if v_payment.id is null and v_type in ('payment.captured', 'order.paid') then
      v_status := 'quarantined';
      v_exception := 'unknown_provider_order';
      v_note := 'unknown provider order';
    elsif v_payment.id is null then
      v_note := 'unknown provider order (no money captured)';
      v_skip := true;
    else
      select * into v_order from public.orders o where o.id = v_payment.order_id for update;
    end if;
  elsif v_type in ('refund.processed', 'refund.failed', 'refund.created') then
    -- The webhook may arrive before the submission stored the provider id:
    -- match our own refund id from the provider notes as well.
    select * into v_refund from public.refunds r
    where r.provider_refund_id = v_provider_refund
       or (r.provider_refund_id is null and r.id::text = p_event ->> 'refundRef')
    order by (r.provider_refund_id = v_provider_refund) desc nulls last
    limit 1
    for update;
    if v_refund.id is not null and v_refund.provider_refund_id is null and v_provider_refund ~ '^[A-Za-z0-9_]{6,64}$' then
      update public.refunds set provider_refund_id = v_provider_refund where id = v_refund.id;
    end if;
    if v_refund.id is null then
      v_status := 'quarantined';
      v_exception := 'refund_mismatch';
      v_note := 'unknown provider refund';
    else
      select * into v_order from public.orders o where o.id = v_refund.order_id for update;
      select * into v_payment from public.payments p where p.id = v_refund.payment_id for update;
    end if;
  else
    v_note := 'event type not handled';
    v_skip := true;
  end if;

  if v_skip then
    null;
  elsif v_exception is null and v_order.id is not null and private.has_open_payment_exception(v_order.id) then
    v_status := 'quarantined';
    v_note := 'order has an open payment exception';
  elsif v_exception is null and v_type in ('payment.captured', 'order.paid') then
    if v_currency is distinct from v_payment.currency_code then
      v_status := 'quarantined'; v_exception := 'currency_mismatch'; v_note := 'currency mismatch';
    elsif v_amount is distinct from v_payment.amount_paise then
      v_status := 'quarantined'; v_exception := 'amount_mismatch'; v_note := 'amount mismatch';
    elsif v_provider_payment is null or v_provider_payment !~ '^[A-Za-z0-9_]{6,64}$' then
      v_status := 'quarantined'; v_exception := 'invalid_event'; v_note := 'missing payment id';
    elsif v_payment.status in ('captured', 'partially_refunded', 'refunded') then
      if v_payment.provider_payment_id = v_provider_payment then
        v_status := 'ignored'; v_note := 'already captured';
      else
        v_status := 'quarantined'; v_exception := 'duplicate_capture'; v_note := 'second capture for one order';
        v_exception_details := jsonb_build_object('firstProviderPaymentId', v_payment.provider_payment_id);
      end if;
    elsif v_payment.status = 'pending' and v_order.status = 'pending_payment' then
      -- Confirm: stock and slot are still held (expiry checks the provider first).
      update public.payments
         set status = 'captured', provider_payment_id = v_provider_payment, captured_amount_paise = v_amount,
             captured_at = now(), last_attempt_failed_at = null, last_failure_code = null, last_failure_reason = null
       where id = v_payment.id;
      update public.orders
         set status = 'confirmed', payment_status = 'captured', confirmed_at = now(), reservation_expires_at = null
       where id = v_order.id;
      update public.inventory_reservations set expires_at = null
       where reference_type = 'order' and reference_id = v_order.id and status = 'active';
      update public.checkout_sessions set revoked_at = now()
       where order_id = v_order.id and opened_at is null and revoked_at is null;
      perform private.add_order_history(v_order.id, v_order.status, 'confirmed', v_order.payment_status, 'captured',
                                        v_history_source, 'payment captured');
      v_status := 'processed';
    elsif v_payment.status = 'voided' then
      -- Captured after the hold was released: record the money, never re-sell silently.
      update public.payments
         set status = 'captured', provider_payment_id = v_provider_payment, captured_amount_paise = v_amount, captured_at = now()
       where id = v_payment.id;
      update public.orders set payment_status = 'captured' where id = v_order.id;
      perform private.add_order_history(v_order.id, v_order.status, v_order.status, v_order.payment_status, 'captured',
                                        v_history_source, 'payment captured after the hold was released');
      v_status := 'quarantined'; v_exception := 'capture_after_release'; v_note := 'capture after release';
    else
      v_status := 'quarantined'; v_exception := 'invalid_event'; v_note := 'unexpected payment state';
    end if;
  elsif v_exception is null and v_type = 'payment.failed' then
    if v_payment.status = 'pending' then
      update public.payments
         set last_attempt_failed_at = now(),
             last_failure_code = left(p_event ->> 'errorCode', 80),
             last_failure_reason = left(p_event ->> 'errorDescription', 300)
       where id = v_payment.id;
      v_status := 'processed'; v_note := 'attempt failed';
    else
      v_note := 'attempt failed after payment closed';
    end if;
  elsif v_exception is null and v_type = 'payment.authorized' then
    v_note := 'authorized; waiting for capture';
  elsif v_exception is null and v_type in ('refund.processed', 'refund.failed', 'refund.created') then
    if v_amount is distinct from v_refund.amount_paise then
      v_status := 'quarantined'; v_exception := 'refund_mismatch'; v_note := 'refund amount mismatch';
    elsif v_type = 'refund.processed' then
      if v_refund.status = 'processed' then
        v_note := 'already processed';
      else
        perform private.apply_refund_processed(v_refund.id, v_history_source);
        v_status := 'processed';
      end if;
    elsif v_type = 'refund.failed' then
      if v_refund.status in ('requested', 'pending', 'manual_review') then
        update public.refunds set status = 'failed', failure_reason = left(coalesce(p_event ->> 'errorDescription', 'refund failed'), 300)
         where id = v_refund.id;
        v_status := 'processed';
      else
        v_note := 'refund already final';
      end if;
    else
      if v_refund.status = 'requested' then
        update public.refunds set status = 'pending', submitted_at = coalesce(submitted_at, now()) where id = v_refund.id;
        v_status := 'processed';
      else
        v_note := 'refund already submitted';
      end if;
    end if;
  end if;

  insert into public.payment_events (id, provider_event_id, event_type, source, signature_verified, provider_order_id,
    provider_payment_id, provider_refund_id, amount_paise, currency_code, order_id, status, processing_note, payload_redacted)
  values (v_event_id, p_event ->> 'eventId', left(v_type, 80), v_source,
          coalesce((p_event ->> 'signatureVerified')::boolean, false), left(v_provider_order, 64), left(v_provider_payment, 64),
          left(v_provider_refund, 64), v_amount, left(v_currency, 8), v_order.id, v_status, v_note,
          coalesce(p_event -> 'payload', '{}'::jsonb));

  if v_exception is not null then
    perform private.raise_payment_exception(v_exception, v_order.id, v_payment.id, v_refund.id, v_event_id,
      v_provider_order, v_provider_payment, coalesce(v_refund.amount_paise, v_payment.amount_paise), v_amount, v_currency,
      v_exception_details || jsonb_build_object('eventType', v_type, 'source', v_source));
  end if;

  return jsonb_build_object('result', v_status, 'orderId', v_order.id, 'note', v_note);
end;
$$;

-- get-order-status early provider check throttle: true when a lookup may run now.
create function public.service_claim_provider_check(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_interval integer := coalesce((private.setting_value('payment.status_check_min_interval_seconds') #>> '{}')::integer, 15);
  v_payment public.payments%rowtype;
begin
  update public.payments p
     set last_provider_check_at = now()
    from public.orders o
   where p.order_id = p_order_id and o.id = p.order_id
     and o.status = 'pending_payment' and p.status = 'pending' and p.provider_order_id is not null
     and (p.last_provider_check_at is null or p.last_provider_check_at <= now() - make_interval(secs => v_interval))
  returning p.* into v_payment;
  if v_payment.id is null then return jsonb_build_object('claimed', false); end if;
  return jsonb_build_object('claimed', true, 'providerOrderId', v_payment.provider_order_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Expiry (job: expire-reservations). The Edge Function lists candidates,
-- checks the provider for each, records any capture, and only then expires.
-- -----------------------------------------------------------------------------
create function public.service_expired_pending_orders(p_limit integer default 100)
returns table (order_id uuid, provider_order_id text)
language sql
stable
security definer
set search_path = ''
as $$
  select o.id, p.provider_order_id
  from public.orders o
  left join public.payments p on p.order_id = o.id
  where o.status = 'pending_payment' and o.reservation_expires_at <= now()
    and not private.has_open_payment_exception(o.id)
  order by o.reservation_expires_at
  limit least(greatest(coalesce(p_limit, 100), 1), 500);
$$;

create function public.service_expire_order(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform private.payment_context('system');
  select * into v_order from public.orders where id = p_order_id for update;
  perform 1 from public.payments where order_id = p_order_id for update;
  if v_order.id is null or v_order.status <> 'pending_payment' or v_order.reservation_expires_at > now()
     or private.has_open_payment_exception(p_order_id)
     or exists (select 1 from public.payments p where p.order_id = p_order_id and p.status <> 'pending') then
    return jsonb_build_object('expired', false);
  end if;
  perform private.release_order_holds(p_order_id, 'expired');
  update public.payments set status = 'voided' where order_id = p_order_id;
  update public.orders
     set status = 'cancelled', payment_status = 'voided', cancelled_at = now(),
         cancellation_reason = 'Payment was not completed in time', reservation_expires_at = null
   where id = p_order_id;
  perform private.add_order_history(p_order_id, 'pending_payment', 'cancelled', v_order.payment_status, 'voided',
                                    'system', 'payment not completed before the hold expired');
  return jsonb_build_object('expired', true);
end;
$$;

-- create-order compensation: provider order creation failed → cancel + release.
create function public.service_cancel_unpaid_order(p_order_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders%rowtype;
begin
  perform private.payment_context('system');
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.status <> 'pending_payment'
     or exists (select 1 from public.payments p where p.order_id = p_order_id and (p.status <> 'pending' or p.provider_order_id is not null)) then
    return;
  end if;
  perform private.release_order_holds(p_order_id, 'released');
  update public.payments set status = 'voided' where order_id = p_order_id;
  update public.orders
     set status = 'cancelled', payment_status = 'voided', cancelled_at = now(),
         cancellation_reason = left(p_reason, 500), reservation_expires_at = null
   where id = p_order_id;
  perform private.add_order_history(p_order_id, 'pending_payment', 'cancelled', 'pending', 'voided', 'system', p_reason);
end;
$$;

-- Reconciliation candidates: pending payments with a provider order (oldest
-- checks first) and submitted/ambiguous refunds.
create function public.service_reconciliation_candidates(p_limit integer default 100, p_min_age_seconds integer default 120)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object('orderId', x.order_id, 'providerOrderId', x.provider_order_id))
      from (select p.order_id, p.provider_order_id
            from public.payments p join public.orders o on o.id = p.order_id
            where p.status = 'pending' and p.provider_order_id is not null and o.status = 'pending_payment'
              and p.created_at <= now() - make_interval(secs => p_min_age_seconds)
              and not private.has_open_payment_exception(o.id)
            order by p.last_provider_check_at nulls first, p.created_at
            limit least(greatest(p_limit, 1), 500)) x), '[]'::jsonb),
    'refunds', coalesce((
      select jsonb_agg(jsonb_build_object('refundId', x.id, 'providerRefundId', x.provider_refund_id,
                                          'providerPaymentId', x.provider_payment_id, 'status', x.status,
                                          'amountPaise', x.amount_paise))
      from (select r.id, r.provider_refund_id, p.provider_payment_id, r.status, r.amount_paise
            from public.refunds r join public.payments p on p.id = r.payment_id
            -- requested: never submitted (e.g. the submitting call failed) → the job submits it.
            where r.status in ('requested', 'pending', 'manual_review')
              and r.updated_at <= now() - make_interval(secs => p_min_age_seconds)
            order by r.updated_at
            limit least(greatest(p_limit, 1), 500)) x), '[]'::jsonb));
$$;

-- -----------------------------------------------------------------------------
-- Refunds (finance / super_admin). Bounded by captured − prior non-failed refunds.
-- -----------------------------------------------------------------------------
create function private.create_refund(
  p_order_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_idempotency_key text,
  p_source text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_existing public.refunds%rowtype;
  v_refundable bigint;
  v_amount bigint;
  v_id uuid;
begin
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9_:-]{16,100}$' then
    raise exception 'idempotencyKey is invalid' using errcode = 'PT422', detail = 'idempotencyKey';
  end if;
  select * into v_existing from public.refunds where idempotency_key = p_idempotency_key;
  if v_existing.id is not null then
    if v_existing.order_id <> p_order_id then
      raise exception 'idempotency_key_reused' using errcode = 'PT409';
    end if;
    return jsonb_build_object('refundId', v_existing.id, 'amountPaise', v_existing.amount_paise,
                              'status', v_existing.status, 'existing', true);
  end if;
  select * into v_payment from public.payments where order_id = p_order_id for update;
  if v_payment.id is null or v_payment.status not in ('captured', 'partially_refunded') then
    raise exception 'nothing to refund: no captured online payment' using errcode = 'PT409';
  end if;
  select v_payment.captured_amount_paise - coalesce(sum(r.amount_paise), 0) into v_refundable
  from public.refunds r where r.payment_id = v_payment.id and r.status not in ('failed', 'cancelled');
  v_amount := coalesce(p_amount_paise, v_refundable);
  if v_amount <= 0 or v_amount > v_refundable then
    raise exception 'refund amount must be between ₹0.01 and the refundable balance (% paise)', v_refundable
      using errcode = 'PT422', detail = 'amountPaise';
  end if;
  insert into public.refunds (order_id, payment_id, amount_paise, reason, source, idempotency_key, requested_by)
  values (p_order_id, v_payment.id, v_amount, private.require_reason(p_reason), p_source, p_idempotency_key, (select auth.uid()))
  returning id into v_id;
  return jsonb_build_object('refundId', v_id, 'amountPaise', v_amount, 'status', 'requested', 'existing', false);
end;
$$;
revoke all on function private.create_refund(uuid, bigint, text, text, text) from public, anon, authenticated;

create function public.admin_request_refund(
  p_order_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_idempotency_key text,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.begin_admin_action(array['super_admin', 'finance_admin']::public.app_role[], p_request_id, p_reason);
  return private.create_refund(p_order_id, p_amount_paise, p_reason, p_idempotency_key, 'admin');
end;
$$;

-- create-refund: what the Edge Function needs to submit a refund to the provider.
-- Finance/super submit any refund; operations may submit only the automatic
-- refund their cancellation created (approved by refund.policy).
create function public.admin_refund_for_submission(p_refund_id uuid, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_refund public.refunds%rowtype;
  v_payment public.payments%rowtype;
begin
  v_role := private.begin_admin_action(array['super_admin', 'finance_admin', 'operations_admin']::public.app_role[], p_request_id);
  select * into v_refund from public.refunds where id = p_refund_id;
  if v_refund.id is null then raise exception 'refund not found' using errcode = 'PT404'; end if;
  if v_role = 'operations_admin' and v_refund.source <> 'cancellation' then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  select * into v_payment from public.payments where id = v_refund.payment_id;
  return jsonb_build_object('refundId', v_refund.id, 'status', v_refund.status, 'amountPaise', v_refund.amount_paise,
    'providerPaymentId', v_payment.provider_payment_id, 'providerRefundId', v_refund.provider_refund_id,
    'orderId', v_refund.order_id);
end;
$$;

-- Provider outcome of a submission / lookup (service role only).
create function public.service_update_refund(p_refund_id uuid, p_outcome text, p_provider_refund_id text, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refund public.refunds%rowtype;
begin
  perform private.payment_context('payments');
  select * into v_refund from public.refunds where id = p_refund_id for update;
  if v_refund.id is null then raise exception 'refund not found' using errcode = 'PT404'; end if;
  if v_refund.status in ('processed', 'failed', 'cancelled') then
    return jsonb_build_object('status', v_refund.status);
  end if;
  if p_provider_refund_id is not null and v_refund.provider_refund_id is null then
    update public.refunds set provider_refund_id = p_provider_refund_id where id = p_refund_id;
  end if;
  case p_outcome
    when 'pending' then
      update public.refunds set status = 'pending', submitted_at = coalesce(submitted_at, now()) where id = p_refund_id;
    when 'processed' then
      update public.refunds set submitted_at = coalesce(submitted_at, now()) where id = p_refund_id;
      perform private.apply_refund_processed(p_refund_id, 'reconciliation');
    when 'failed' then
      update public.refunds set status = 'failed', failure_reason = left(coalesce(p_note, 'refund failed'), 300) where id = p_refund_id;
    when 'manual_review' then
      update public.refunds set status = 'manual_review', failure_reason = left(p_note, 300) where id = p_refund_id;
    else
      raise exception 'unknown refund outcome' using errcode = 'PT422';
  end case;
  select * into v_refund from public.refunds where id = p_refund_id;
  return jsonb_build_object('status', v_refund.status);
end;
$$;

-- -----------------------------------------------------------------------------
-- Staff cancellation (before fulfilment, per order.cancellation_policy).
-- Releases stock and slot; voids an unpaid payment; a captured payment gets
-- an automatic full refund request when refund.policy says so.
-- -----------------------------------------------------------------------------
create function public.admin_cancel_order(p_order_id uuid, p_reason text, p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_cfg jsonb := private.checkout_config();
  v_order public.orders%rowtype;
  v_payment public.payments%rowtype;
  v_new_payment public.payment_status;
  v_refund jsonb;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order.id is null then raise exception 'order not found' using errcode = 'PT404'; end if;
  if v_order.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
  if not coalesce(v_cfg #> '{cancellation,staffCancellableStatuses}' ? v_order.status::text, false) then
    raise exception 'This order can no longer be cancelled (status: %)', v_order.status using errcode = 'PT409';
  end if;
  if private.has_open_payment_exception(p_order_id) then
    raise exception 'Resolve the open payment exception on this order first' using errcode = 'PT409';
  end if;
  select * into v_payment from public.payments where order_id = p_order_id for update;

  perform private.release_order_holds(p_order_id, 'released');
  v_new_payment := case
    when v_order.payment_status in ('pending', 'cash_due') then 'voided'
    else v_order.payment_status end;
  if v_payment.id is not null and v_payment.status = 'pending' then
    update public.payments set status = 'voided' where id = v_payment.id;
  end if;
  update public.orders
     set status = 'cancelled', payment_status = v_new_payment, cancelled_at = now(), cancelled_by = (select auth.uid()),
         cancellation_reason = v_reason, reservation_expires_at = null
   where id = p_order_id;
  perform private.add_order_history(p_order_id, v_order.status, 'cancelled', v_order.payment_status, v_new_payment,
                                    'admin', v_reason);

  if v_new_payment in ('captured', 'partially_refunded')
     and (v_cfg #>> '{refund,autoRefundOnCancellation}')::boolean then
    v_refund := private.create_refund(p_order_id, null, 'Order cancelled: ' || v_reason, 'cancel:' || p_order_id::text, 'cancellation');
  end if;
  return jsonb_build_object('orderId', p_order_id, 'status', 'cancelled', 'paymentStatus', v_new_payment,
                            'refundId', v_refund ->> 'refundId');
end;
$$;

-- -----------------------------------------------------------------------------
-- Payment exception resolution (finance / super_admin), audited.
--   resolve     close with a note
--   refund      full refund request of the captured balance
--   re_reserve  capture after release: re-reserve stock + slot if ATP allows
-- -----------------------------------------------------------------------------
create function public.admin_resolve_payment_exception(p_exception_id uuid, p_action text, p_note text, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := private.require_reason(p_note, 'note');
  v_exc public.payment_exceptions%rowtype;
  v_order public.orders%rowtype;
  v_slot public.delivery_slots%rowtype;
  v_product record;
  v_refund jsonb;
begin
  perform private.begin_admin_action(array['super_admin', 'finance_admin']::public.app_role[], p_request_id, v_note);
  select * into v_exc from public.payment_exceptions where id = p_exception_id for update;
  if v_exc.id is null then raise exception 'exception not found' using errcode = 'PT404'; end if;
  if v_exc.status <> 'open' then raise exception 'This exception is already resolved' using errcode = 'PT409'; end if;
  if p_action not in ('resolve', 'refund', 're_reserve') then
    raise exception 'action must be resolve, refund or re_reserve' using errcode = 'PT422', detail = 'action';
  end if;

  if p_action = 'refund' then
    if v_exc.order_id is null then raise exception 'No order is linked to this exception' using errcode = 'PT409'; end if;
    v_refund := private.create_refund(v_exc.order_id, null, 'Payment exception: ' || v_note,
                                      'exception:' || v_exc.id::text, 'payment_exception');
  elsif p_action = 're_reserve' then
    if v_exc.exception_type <> 'capture_after_release' then
      raise exception 'Re-reserve applies only to a capture after release' using errcode = 'PT409';
    end if;
    select * into v_order from public.orders where id = v_exc.order_id for update;
    if v_order.status <> 'cancelled' or v_order.payment_status <> 'captured' then
      raise exception 'The order is not in a re-reservable state' using errcode = 'PT409';
    end if;
    perform private.lock_products(array(select i.product_id from public.order_items i where i.order_id = v_order.id));
    select * into v_slot from public.delivery_slots where id = v_order.delivery_slot_id for update;
    if v_slot.slot_date < public.current_business_date() or v_slot.booked_count >= v_slot.capacity then
      raise exception 'The delivery slot is full or in the past; refund instead' using errcode = 'PT409';
    end if;
    for v_product in
      select i.product_id, sum(i.base_quantity) as qty from public.order_items i
      where i.order_id = v_order.id group by i.product_id order by i.product_id
    loop
      begin
        perform private.reserve_order_stock(v_order.id, v_product.product_id, v_order.delivery_date, v_order.zone_id,
                                            v_product.qty, null);
      exception when sqlstate 'PT409' then
        raise exception 'Not enough stock to re-reserve this order; refund instead' using errcode = 'PT409';
      end;
    end loop;
    update public.delivery_slots set booked_count = booked_count + 1 where id = v_slot.id;
    update public.orders
       set status = 'confirmed', slot_booked = true, cancelled_at = null, cancelled_by = null,
           cancellation_reason = null, confirmed_at = now()
     where id = v_order.id;
    perform private.add_order_history(v_order.id, 'cancelled', 'confirmed', 'captured', 'captured', 'admin',
                                      're-reserved after a late capture: ' || v_note);
  end if;

  update public.payment_exceptions
     set status = 'resolved', resolution = case p_action when 'refund' then 'refunded' when 're_reserve' then 're_reserved' else 'resolved' end,
         resolution_note = v_note, resolved_by = (select auth.uid()), resolved_at = now()
   where id = p_exception_id;
  return jsonb_build_object('exceptionId', p_exception_id, 'action', p_action, 'refundId', v_refund ->> 'refundId');
end;
$$;

-- -----------------------------------------------------------------------------
-- Checkout settings editor (super_admin; audited by the app_settings trigger).
-- -----------------------------------------------------------------------------
create function public.admin_update_checkout_setting(
  p_key text,
  p_value jsonb,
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
  v_row public.app_settings%rowtype;
begin
  perform private.begin_admin_action(array['super_admin']::public.app_role[], p_request_id, v_reason);
  if not private.valid_checkout_setting(p_key, p_value) then
    raise exception 'Invalid value for %', p_key using errcode = 'PT422', detail = 'value';
  end if;
  select * into v_row from public.app_settings where key = p_key for update;
  if v_row.key is null then
    if p_expected_version is not null then raise exception 'version_conflict' using errcode = 'PT409'; end if;
    insert into public.app_settings (key, value, description, is_customer_visible, updated_by)
    values (p_key, p_value, 'Checkout setting (set in the admin Checkout settings page).',
            p_key in ('checkout.delivery_fee', 'checkout.minimum_order_paise', 'tax.configuration',
                      'feature.cod_enabled', 'payment.checkout_mode'),
            (select auth.uid()))
    returning * into v_row;
  else
    if v_row.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
    update public.app_settings set value = p_value, updated_by = (select auth.uid()) where key = p_key returning * into v_row;
  end if;
  return jsonb_build_object('key', v_row.key, 'version', v_row.version);
end;
$$;

-- Settings rows the Checkout settings page edits (super_admin reads app_settings directly).

-- -----------------------------------------------------------------------------
-- Scheduled jobs (master §13.1): single-flight run rows, pg_cron + pg_net.
-- -----------------------------------------------------------------------------
create function public.service_start_job(p_job text, p_request_id text, p_stale_seconds integer default 900)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('samkrushi.job:' || p_job, 0));
  update public.scheduled_job_runs
     set status = 'failed', finished_at = now(), error = 'stale run (no finish recorded)'
   where job_name = p_job and status = 'running' and started_at < now() - make_interval(secs => p_stale_seconds);
  if exists (select 1 from public.scheduled_job_runs where job_name = p_job and status = 'running') then
    return null;
  end if;
  insert into public.scheduled_job_runs (job_name, request_id) values (p_job, left(p_request_id, 128)) returning id into v_id;
  return v_id;
end;
$$;

create function public.service_finish_job(p_run_id uuid, p_status public.job_run_status, p_counts jsonb, p_error text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.scheduled_job_runs
     set status = p_status, finished_at = now(), counts = coalesce(p_counts, '{}'::jsonb), error = left(p_error, 2000)
   where id = p_run_id and status = 'running';
$$;

-- expire-checkout-sessions (pure SQL): invalidate unused tokens past their TTL
-- and prune old unreferenced quotes.
create function private.expire_checkout_sessions()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run uuid := public.service_start_job('expire-checkout-sessions', 'pg_cron', 900);
  v_sessions integer;
  v_quotes integer;
begin
  if v_run is null then return jsonb_build_object('skipped', true); end if;
  with s as (
    update public.checkout_sessions set revoked_at = expires_at
     where opened_at is null and revoked_at is null and expires_at <= now()
     returning id
  ) select count(*) into v_sessions from s;
  with q as (
    delete from public.checkout_quotes q
     where q.expires_at < now() - interval '1 day'
       and not exists (select 1 from public.orders o where o.quote_id = q.id)
     returning q.id
  ) select count(*) into v_quotes from q;
  perform public.service_finish_job(v_run, 'succeeded', jsonb_build_object('sessionsExpired', v_sessions, 'quotesPruned', v_quotes));
  return jsonb_build_object('sessionsExpired', v_sessions, 'quotesPruned', v_quotes);
end;
$$;
revoke all on function private.expire_checkout_sessions() from public, anon, authenticated;

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Calls a job Edge Function. The functions base URL and cron secret live in
-- Vault (`samkrushi_functions_url`, `samkrushi_cron_secret`); without them the
-- call is skipped, so an unconfigured environment never fails noisily.
create function private.invoke_job_function(p_name text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'samkrushi_functions_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'samkrushi_cron_secret');
begin
  if v_url is null or v_secret is null or p_name !~ '^[a-z][a-z0-9-]{1,63}$' then
    return null;
  end if;
  return net.http_post(
    url := rtrim(v_url, '/') || '/' || p_name,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
end;
$$;
revoke all on function private.invoke_job_function(text) from public, anon, authenticated;

-- Schedules (cadence is operational; change with cron.alter_job, see docs/runbooks/payments.md).
select cron.schedule('samkrushi-expire-reservations', '* * * * *', $$select private.invoke_job_function('expire-reservations')$$);
select cron.schedule('samkrushi-reconcile-payments', '*/5 * * * *', $$select private.invoke_job_function('reconcile-payments')$$);
select cron.schedule('samkrushi-expire-checkout-sessions', '*/5 * * * *', $$select private.expire_checkout_sessions()$$);

-- ------------------------------------------------------------------ grants
revoke all on function public.service_record_payment_event(jsonb) from public, anon, authenticated;
revoke all on function public.service_claim_provider_check(uuid) from public, anon, authenticated;
revoke all on function public.service_expired_pending_orders(integer) from public, anon, authenticated;
revoke all on function public.service_expire_order(uuid) from public, anon, authenticated;
revoke all on function public.service_cancel_unpaid_order(uuid, text) from public, anon, authenticated;
revoke all on function public.service_reconciliation_candidates(integer, integer) from public, anon, authenticated;
revoke all on function public.service_update_refund(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.service_start_job(text, text, integer) from public, anon, authenticated;
revoke all on function public.service_finish_job(uuid, public.job_run_status, jsonb, text) from public, anon, authenticated;
grant execute on function public.service_record_payment_event(jsonb), public.service_claim_provider_check(uuid),
  public.service_expired_pending_orders(integer), public.service_expire_order(uuid),
  public.service_cancel_unpaid_order(uuid, text), public.service_reconciliation_candidates(integer, integer),
  public.service_update_refund(uuid, text, text, text), public.service_start_job(text, text, integer),
  public.service_finish_job(uuid, public.job_run_status, jsonb, text) to service_role;

revoke all on function public.admin_request_refund(uuid, bigint, text, text, text) from public, anon;
revoke all on function public.admin_refund_for_submission(uuid, text) from public, anon;
revoke all on function public.admin_cancel_order(uuid, text, integer, text) from public, anon;
revoke all on function public.admin_resolve_payment_exception(uuid, text, text, text) from public, anon;
revoke all on function public.admin_update_checkout_setting(text, jsonb, integer, text, text) from public, anon;
grant execute on function public.admin_request_refund(uuid, bigint, text, text, text),
  public.admin_refund_for_submission(uuid, text), public.admin_cancel_order(uuid, text, integer, text),
  public.admin_resolve_payment_exception(uuid, text, text, text),
  public.admin_update_checkout_setting(text, jsonb, integer, text, text) to authenticated;

-- Defence in depth (as in earlier phases): nothing in public/private is
-- executable by PUBLIC/anon; grants above are explicit.
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema private from public, anon;
revoke truncate on all tables in schema public from anon, authenticated, service_role;
