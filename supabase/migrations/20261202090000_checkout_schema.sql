-- =============================================================================
-- Phase 6 — checkout, orders, payments, refunds, payment exceptions (ADR-0014).
-- Schema only; the write path is in 20261202090100_checkout_rpcs.sql.
--
-- Money is integer paise, quantities are base-unit NUMERIC, timestamps UTC,
-- delivery dates/slots Asia/Kolkata. Every order/payment/refund state change
-- goes through trusted functions and writes order_status_history + audit.
-- =============================================================================

create type public.order_status as enum (
  'pending_payment', 'confirmed', 'processing', 'packed', 'out_for_delivery',
  'delivered', 'delivery_failed', 'returned', 'cancelled'
);
create type public.payment_status as enum (
  'pending', 'captured', 'voided', 'partially_refunded', 'refunded', 'cash_due', 'cash_collected'
);
create type public.payment_method as enum ('online', 'cod');
-- Open founder decision (business decisions, Phase 6/7): only "no substitution" for now.
create type public.substitution_preference as enum ('no_substitution');
create type public.refund_status as enum ('requested', 'pending', 'processed', 'failed', 'cancelled', 'manual_review');
create type public.payment_event_status as enum ('processed', 'ignored', 'quarantined');
create type public.payment_exception_type as enum (
  'amount_mismatch', 'currency_mismatch', 'unknown_provider_order', 'capture_after_release',
  'duplicate_capture', 'refund_mismatch', 'invalid_event'
);
create type public.payment_exception_status as enum ('open', 'resolved');

create sequence private.order_number_seq as bigint minvalue 1 start 1;

-- Slot capacity is counted from Phase 6 (booked under the slot row lock).
alter table public.delivery_slots
  add column booked_count integer not null default 0 check (booked_count >= 0);
comment on column public.delivery_slots.booked_count is
  'Orders holding this slot (pending or confirmed). Changed only by checkout/cancel/expiry functions under a row lock.';

-- -----------------------------------------------------------------------------
-- Quotes: server-computed, non-binding, reserve nothing (master §4.3 step 6).
-- -----------------------------------------------------------------------------
create table public.checkout_quotes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  request jsonb not null,
  quote jsonb not null,
  total_paise bigint not null check (total_paise >= 0),
  can_place_order boolean not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
comment on table public.checkout_quotes is
  'Server quotes (ADR-0014). create-order recomputes under lock and compares the fingerprint.';
create index checkout_quotes_user_idx on public.checkout_quotes (user_id, created_at desc);
create index checkout_quotes_expiry_idx on public.checkout_quotes (expires_at);

-- -----------------------------------------------------------------------------
-- Orders and immutable line snapshots
-- -----------------------------------------------------------------------------
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid not null references auth.users (id),
  status public.order_status not null default 'pending_payment',
  payment_status public.payment_status not null,
  payment_method public.payment_method not null,
  substitution_preference public.substitution_preference not null default 'no_substitution',
  currency_code text not null default 'INR' check (currency_code = 'INR'),
  subtotal_paise bigint not null check (subtotal_paise >= 0),
  discount_paise bigint not null default 0 check (discount_paise >= 0),
  delivery_fee_paise bigint not null check (delivery_fee_paise >= 0),
  tax_paise bigint not null default 0 check (tax_paise >= 0),
  tax_mode text not null check (tax_mode in ('inclusive', 'exclusive')),
  tax_configured boolean not null,
  total_paise bigint not null check (total_paise >= 0),
  zone_id uuid not null references public.service_zones (id),
  delivery_slot_id uuid not null references public.delivery_slots (id),
  delivery_date date not null,
  slot_starts_at time not null,
  slot_ends_at time not null,
  slot_booked boolean not null default true,
  address_id uuid references public.customer_addresses (id),
  shipping_address_snapshot jsonb not null,
  quote_id uuid references public.checkout_quotes (id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_-]{16,64}$'),
  request_fingerprint text not null check (request_fingerprint ~ '^[0-9a-f]{64}$'),
  policy_versions jsonb not null default '{}'::jsonb,
  reservation_expires_at timestamptz,
  cancellation_reason text check (cancellation_reason is null or char_length(cancellation_reason) <= 500),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id),
  placed_at timestamptz not null default now(),
  confirmed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_user_idempotency_unique unique (user_id, idempotency_key),
  constraint orders_total_reconciles check (
    total_paise = subtotal_paise - discount_paise + delivery_fee_paise
                  + case when tax_mode = 'exclusive' then tax_paise else 0 end
  ),
  constraint orders_discount_bounded check (discount_paise <= subtotal_paise),
  constraint orders_cancel_consistent check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint orders_method_payment_status check (
    (payment_method = 'online' and payment_status in ('pending', 'captured', 'voided', 'partially_refunded', 'refunded'))
    or (payment_method = 'cod' and payment_status in ('cash_due', 'cash_collected', 'voided'))
  )
);
comment on table public.orders is
  'Customer orders (ADR-0014). Status/payment_status change only through trusted functions; see order_status_history.';
create index orders_user_idx on public.orders (user_id, placed_at desc);
create index orders_status_idx on public.orders (status, placed_at desc);
create index orders_pending_expiry_idx on public.orders (reservation_expires_at) where status = 'pending_payment';
create index orders_slot_idx on public.orders (delivery_slot_id);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  line_number integer not null check (line_number between 1 and 100),
  product_id uuid not null references public.products (id),
  sku_id uuid not null references public.product_skus (id),
  product_name_snapshot text not null,
  sku_code_snapshot text not null,
  sku_label_snapshot text not null,
  pack_quantity_snapshot numeric(12, 3) not null check (pack_quantity_snapshot > 0),
  base_unit_snapshot text not null,
  sale_unit_snapshot text not null,
  tax_code_snapshot text,
  unit_price_paise bigint not null check (unit_price_paise >= 0),
  quantity integer not null check (quantity between 1 and 999),
  base_quantity numeric not null check (base_quantity > 0),
  line_total_paise bigint not null check (line_total_paise >= 0),
  created_at timestamptz not null default now(),
  constraint order_items_line_unique unique (order_id, line_number),
  constraint order_items_sku_unique unique (order_id, sku_id),
  constraint order_items_total check (line_total_paise = unit_price_paise * quantity),
  constraint order_items_base_qty check (base_quantity = pack_quantity_snapshot * quantity)
);
comment on table public.order_items is 'Immutable order line snapshots (master §5): live catalog changes never alter them.';
create index order_items_product_idx on public.order_items (product_id);

create table public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  old_status public.order_status,
  new_status public.order_status not null,
  old_payment_status public.payment_status,
  new_payment_status public.payment_status not null,
  source text not null check (source in ('customer', 'admin', 'payment_webhook', 'reconciliation', 'system')),
  reason text check (reason is null or char_length(reason) <= 500),
  changed_by uuid references auth.users (id),
  request_id text check (request_id is null or char_length(request_id) <= 128),
  created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

-- -----------------------------------------------------------------------------
-- Payments (one provider order per internal order), events, sessions
-- -----------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders (id),
  provider text not null default 'razorpay' check (provider in ('razorpay')),
  provider_order_id text unique check (provider_order_id is null or provider_order_id ~ '^[A-Za-z0-9_]{6,64}$'),
  provider_payment_id text unique check (provider_payment_id is null or provider_payment_id ~ '^[A-Za-z0-9_]{6,64}$'),
  amount_paise bigint not null check (amount_paise > 0),
  currency_code text not null default 'INR' check (currency_code = 'INR'),
  status public.payment_status not null default 'pending'
    check (status in ('pending', 'captured', 'voided', 'partially_refunded', 'refunded')),
  captured_amount_paise bigint not null default 0 check (captured_amount_paise >= 0),
  refunded_amount_paise bigint not null default 0 check (refunded_amount_paise >= 0),
  captured_at timestamptz,
  last_attempt_failed_at timestamptz,
  last_failure_code text check (last_failure_code is null or char_length(last_failure_code) <= 80),
  last_failure_reason text check (last_failure_reason is null or char_length(last_failure_reason) <= 300),
  last_provider_check_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint payments_refund_bounded check (refunded_amount_paise <= captured_amount_paise),
  constraint payments_captured_consistent check (
    (status in ('captured', 'partially_refunded', 'refunded')) = (captured_at is not null and provider_payment_id is not null)
  )
);
comment on table public.payments is
  'Online payment per order (ADR-0014). No card/UPI credentials are ever stored. Captured only by the verified webhook or a server-side provider lookup.';

create table public.payment_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'razorpay',
  provider_event_id text not null unique check (char_length(provider_event_id) between 1 and 200),
  event_type text not null check (char_length(event_type) between 1 and 80),
  source text not null check (source in ('webhook', 'status_check', 'reconciliation')),
  signature_verified boolean not null,
  provider_order_id text,
  provider_payment_id text,
  provider_refund_id text,
  amount_paise bigint,
  currency_code text,
  order_id uuid references public.orders (id),
  status public.payment_event_status not null,
  processing_note text check (processing_note is null or char_length(processing_note) <= 300),
  payload_redacted jsonb not null default '{}'::jsonb,
  received_at timestamptz not null default now()
);
comment on table public.payment_events is
  'Provider events, unique by provider event id (idempotency). Only a redacted subset of the payload is kept.';
create index payment_events_order_idx on public.payment_events (order_id, received_at);
create index payment_events_provider_order_idx on public.payment_events (provider_order_id);

create table public.checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  return_url text not null check (char_length(return_url) between 8 and 300),
  expires_at timestamptz not null,
  opened_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
comment on table public.checkout_sessions is
  'Single-use hosted-checkout session tokens (ADR-0008). Only the SHA-256 of the token is stored.';
create index checkout_sessions_order_idx on public.checkout_sessions (order_id, created_at desc);
create index checkout_sessions_expiry_idx on public.checkout_sessions (expires_at) where opened_at is null and revoked_at is null;

-- -----------------------------------------------------------------------------
-- Refunds and payment exceptions
-- -----------------------------------------------------------------------------
create table public.refunds (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  payment_id uuid not null references public.payments (id),
  amount_paise bigint not null check (amount_paise > 0),
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status public.refund_status not null default 'requested',
  source text not null check (source in ('admin', 'cancellation', 'payment_exception')),
  provider_refund_id text unique check (provider_refund_id is null or provider_refund_id ~ '^[A-Za-z0-9_]{6,64}$'),
  idempotency_key text not null unique check (idempotency_key ~ '^[A-Za-z0-9_:-]{16,100}$'),
  failure_reason text check (failure_reason is null or char_length(failure_reason) <= 300),
  requested_by uuid references auth.users (id),
  submitted_at timestamptz,
  processed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint refunds_processed_consistent check ((status = 'processed') = (processed_at is not null))
);
comment on table public.refunds is
  'Refunds (master §4.6). Never marked processed before provider confirmation/reconciliation.';
create index refunds_order_idx on public.refunds (order_id);
create index refunds_open_idx on public.refunds (status, created_at) where status in ('requested', 'pending', 'manual_review');

create table public.payment_exceptions (
  id uuid primary key default gen_random_uuid(),
  exception_type public.payment_exception_type not null,
  status public.payment_exception_status not null default 'open',
  order_id uuid references public.orders (id),
  payment_id uuid references public.payments (id),
  refund_id uuid references public.refunds (id),
  payment_event_id uuid references public.payment_events (id),
  provider_order_id text,
  provider_payment_id text,
  expected_amount_paise bigint,
  received_amount_paise bigint,
  currency_code text,
  details jsonb not null default '{}'::jsonb,
  resolution text check (resolution is null or resolution in ('re_reserved', 'refunded', 'resolved')),
  resolution_note text check (resolution_note is null or char_length(resolution_note) <= 1000),
  resolved_by uuid references auth.users (id),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint payment_exceptions_resolved_consistent check (
    (status = 'resolved') = (resolved_at is not null and resolved_by is not null and resolution is not null and resolution_note is not null)
  )
);
comment on table public.payment_exceptions is
  'Payment exception / quarantine queue (master §13.2). An open exception blocks automatic changes on its order.';
create index payment_exceptions_open_idx on public.payment_exceptions (status, created_at desc);
create index payment_exceptions_order_idx on public.payment_exceptions (order_id) where status = 'open';

-- -----------------------------------------------------------------------------
-- Integrity: versions, immutability, append-only, no deletes/truncates, audit
-- -----------------------------------------------------------------------------
create trigger orders_bump_version before insert or update on public.orders
  for each row execute function private.bump_version();
create trigger payments_bump_version before insert or update on public.payments
  for each row execute function private.bump_version();
create trigger refunds_bump_version before insert or update on public.refunds
  for each row execute function private.bump_version();

create trigger orders_immutable before update on public.orders
  for each row execute function private.forbid_column_change(
    'order_number', 'user_id', 'payment_method', 'subtotal_paise', 'discount_paise', 'delivery_fee_paise',
    'tax_paise', 'total_paise', 'zone_id', 'delivery_slot_id', 'delivery_date', 'shipping_address_snapshot',
    'idempotency_key', 'request_fingerprint', 'quote_id', 'placed_at', 'created_at');
create trigger payments_immutable before update on public.payments
  for each row execute function private.forbid_column_change('order_id', 'provider', 'amount_paise', 'currency_code', 'created_at');
create trigger refunds_immutable before update on public.refunds
  for each row execute function private.forbid_column_change('order_id', 'payment_id', 'amount_paise', 'idempotency_key', 'created_at');

-- Append-only ledgers: line snapshots, history, events.
create function private.forbid_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows are immutable', tg_table_name using errcode = '42501';
end;
$$;
revoke all on function private.forbid_update() from public;

do $$
declare t text;
begin
  foreach t in array array['order_items', 'order_status_history', 'payment_events', 'checkout_quotes'] loop
    execute format('create trigger %I before update on public.%I for each row execute function private.forbid_update()',
                   t || '_no_update', t);
  end loop;
  foreach t in array array['orders', 'order_items', 'order_status_history', 'payments', 'payment_events',
                           'checkout_sessions', 'refunds', 'payment_exceptions'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.forbid_delete()',
                   t || '_no_delete', t);
  end loop;
  foreach t in array array['orders', 'order_items', 'order_status_history', 'payments', 'payment_events',
                           'checkout_sessions', 'refunds', 'payment_exceptions', 'checkout_quotes'] loop
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()',
                   t || '_no_truncate', t);
  end loop;
end;
$$;

-- Audit (history/events/items are their own ledgers; quotes/sessions are high volume, no PII).
create trigger orders_audit after insert or update or delete on public.orders
  for each row execute function private.audit_row_change('id', 'shipping_address_snapshot');
create trigger payments_audit after insert or update or delete on public.payments
  for each row execute function private.audit_row_change('id');
create trigger refunds_audit after insert or update or delete on public.refunds
  for each row execute function private.audit_row_change('id');
create trigger payment_exceptions_audit after insert or update or delete on public.payment_exceptions
  for each row execute function private.audit_row_change('id');

-- -----------------------------------------------------------------------------
-- RLS. Customers: own orders/items/history (read). Staff: orders for
-- super/ops/finance/support; payments, events, refunds, exceptions, sessions
-- for super/finance. No client writes: everything goes through functions.
-- -----------------------------------------------------------------------------
create function private.can_read_orders()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'operations_admin', 'finance_admin', 'support_agent']::public.app_role[]);
$$;
create function private.can_read_payments()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'finance_admin']::public.app_role[]);
$$;
revoke all on function private.can_read_orders(), private.can_read_payments() from public, anon;
grant execute on function private.can_read_orders(), private.can_read_payments() to authenticated;

alter table public.checkout_quotes enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.checkout_sessions enable row level security;
alter table public.refunds enable row level security;
alter table public.payment_exceptions enable row level security;

revoke all on public.checkout_quotes, public.orders, public.order_items, public.order_status_history,
  public.payments, public.payment_events, public.checkout_sessions, public.refunds, public.payment_exceptions
  from anon, authenticated;
grant select on public.orders, public.order_items, public.order_status_history,
  public.payments, public.payment_events, public.refunds, public.payment_exceptions to authenticated;
-- Session rows carry no secret (hash only) but are staff-only metadata.
grant select (id, order_id, expires_at, opened_at, revoked_at, created_at) on public.checkout_sessions to authenticated;
grant select, insert, update on public.orders, public.order_items, public.order_status_history, public.payments,
  public.payment_events, public.checkout_sessions, public.refunds, public.payment_exceptions, public.checkout_quotes
  to service_role;

create policy orders_select on public.orders for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_read_orders()));
create policy order_items_select on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.user_id = (select auth.uid()) or (select private.can_read_orders()))));
create policy order_status_history_select on public.order_status_history for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and (o.user_id = (select auth.uid()) or (select private.can_read_orders()))));
create policy payments_select on public.payments for select to authenticated
  using ((select private.can_read_payments()));
create policy payment_events_select on public.payment_events for select to authenticated
  using ((select private.can_read_payments()));
create policy checkout_sessions_select on public.checkout_sessions for select to authenticated
  using ((select private.can_read_payments()));
create policy refunds_select on public.refunds for select to authenticated
  using ((select private.can_read_payments()));
create policy payment_exceptions_select on public.payment_exceptions for select to authenticated
  using ((select private.can_read_payments()));
-- checkout_quotes: no client policy (service role / definer functions only).

-- -----------------------------------------------------------------------------
-- Availability lock (ADR-0007/0012/0014): one transaction advisory lock per
-- product, shared by checkout reservations and every write that changes ATP
-- (stock movements, batch status, dated supply). Per product (not per date)
-- because on-hand batches serve every business date.
-- -----------------------------------------------------------------------------
create function private.lock_products(p_product_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  -- Sorted to avoid deadlocks between multi-product checkouts.
  for v_id in select distinct x from unnest(p_product_ids) x where x is not null order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('samkrushi.availability:' || v_id::text, 0));
  end loop;
end;
$$;
revoke all on function private.lock_products(uuid[]) from public, anon, authenticated;

create function private.lock_product_on_stock_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- inventory_movements, product_batches and supply_confirmations all carry product_id.
  perform private.lock_products(array[new.product_id]);
  return new;
end;
$$;
revoke all on function private.lock_product_on_stock_change() from public, anon, authenticated;

create trigger inventory_movements_availability_lock after insert on public.inventory_movements
  for each row execute function private.lock_product_on_stock_change();
create trigger product_batches_availability_lock after update of status on public.product_batches
  for each row when (old.status is distinct from new.status) execute function private.lock_product_on_stock_change();
create trigger supply_confirmations_availability_lock after insert or update on public.supply_confirmations
  for each row execute function private.lock_product_on_stock_change();

-- -----------------------------------------------------------------------------
-- Settings approved for the PROTOTYPE by the founders on 2026-12-02 (business
-- decisions 29–36). Each needs founder confirmation before production and is
-- editable (audited) by super_admin. Values are validated by the shared Zod
-- schemas and by private.require_setting_* in the RPC migration.
-- -----------------------------------------------------------------------------
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('checkout.delivery_fee', '{"mode": "flat", "amountPaise": 5000}',
   'PROTOTYPE (founders 2026-12-02): flat delivery fee per order, ₹50. Confirm before production.', true),
  ('checkout.minimum_order_paise', '0',
   'PROTOTYPE (founders 2026-12-02): no minimum order value. Confirm before production.', true),
  ('tax.configuration', '{"pricesIncludeTax": true, "taxConfigured": false}',
   'PROTOTYPE (founders 2026-12-02): prices shown inclusive of tax; no GST rates configured (CA review pending).', true),
  ('checkout.reservation_hold_seconds', '900',
   'PROTOTYPE (founders 2026-12-02): unpaid orders hold stock and slot for 15 minutes. Confirm before production.', false),
  ('order.cancellation_policy',
   '{"customerCancellableStatuses": ["pending_payment", "confirmed"], "approvalRequiredStatuses": [], "staffCancellableStatuses": ["pending_payment", "confirmed"]}',
   'PROTOTYPE (founders 2026-12-02): cancellation allowed before fulfilment. Confirm cutoff/approval rules before production.', false),
  ('refund.policy', '{"autoRefundOnCancellation": true, "amount": "full"}',
   'PROTOTYPE (founders 2026-12-02): cancelled paid orders get a full Razorpay refund automatically. Confirm before production.', false),
  ('feature.cod_enabled', 'false',
   'PROTOTYPE (founders 2026-12-02): cash on delivery disabled.', true),
  ('cod.policy', '{"maxOrderPaise": null}',
   'COD limits (used only when feature.cod_enabled is true). Founder decision before enabling COD.', false),
  ('payment.checkout_mode', '"hosted"',
   'Razorpay Hosted/Standard Checkout (ADR-0008).', true)
on conflict (key) do nothing;
