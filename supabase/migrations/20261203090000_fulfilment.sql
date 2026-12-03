-- =============================================================================
-- Phase 7 — picking/packing, dispatch, rider route, delivery code (ADR-0015).
--
-- Packing consumes stock (decision 40): the order's reservations become
-- `sale` movements; short packs are refunded (paid) or collect less (COD).
-- Delivery codes (decision 38, ADR-0010) are stored encrypted (Vault key)
-- plus an HMAC; only the order owner ever sees the plaintext.
-- =============================================================================

create type public.delivery_assignment_status as enum (
  'assigned', 'out_for_delivery', 'delivered', 'failed', 'reassigned'
);
create type public.delivery_otp_status as enum ('active', 'used', 'expired', 'locked', 'revoked');

alter table public.orders
  add column packed_at timestamptz,
  add column packed_by uuid references auth.users (id),
  add column delivered_at timestamptz,
  add column returned_at timestamptz,
  add column fulfilment_adjustment_paise bigint not null default 0 check (fulfilment_adjustment_paise >= 0);
alter table public.orders add constraint orders_adjustment_bounded check (fulfilment_adjustment_paise <= subtotal_paise);
comment on column public.orders.fulfilment_adjustment_paise is
  'Value of items not packed (short pack, no substitution). Refunded for paid orders; not collected for COD.';

-- New sources for history and refunds.
alter table public.order_status_history drop constraint order_status_history_source_check;
alter table public.order_status_history add constraint order_status_history_source_check
  check (source in ('customer', 'admin', 'payment_webhook', 'reconciliation', 'system', 'rider'));
alter table public.refunds drop constraint refunds_source_check;
alter table public.refunds add constraint refunds_source_check
  check (source in ('admin', 'cancellation', 'payment_exception', 'shortfall', 'return'));

-- Packed quantity per order line (order_items are immutable snapshots).
create table public.order_packing_lines (
  order_item_id uuid primary key references public.order_items (id),
  order_id uuid not null references public.orders (id),
  packed_quantity integer not null check (packed_quantity >= 0),
  shortfall_paise bigint not null check (shortfall_paise >= 0),
  packed_by uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index order_packing_lines_order_idx on public.order_packing_lines (order_id);

create table public.delivery_assignments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  rider_user_id uuid not null references auth.users (id),
  status public.delivery_assignment_status not null default 'assigned',
  sequence integer check (sequence is null or sequence between 1 and 999),
  cod_due_paise bigint not null default 0 check (cod_due_paise >= 0),
  cod_collected_paise bigint check (cod_collected_paise is null or cod_collected_paise >= 0),
  proof_type text check (proof_type is null or proof_type in ('otp')),
  failed_reason text check (failed_reason is null or char_length(failed_reason) between 3 and 300),
  assigned_by uuid references auth.users (id),
  assigned_at timestamptz not null default now(),
  out_at timestamptz,
  delivered_at timestamptz,
  failed_at timestamptz,
  closed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_assignments_delivered_consistent check ((status = 'delivered') = (delivered_at is not null)),
  constraint delivery_assignments_failed_consistent check ((status = 'failed') = (failed_reason is not null))
);
comment on table public.delivery_assignments is
  'Rider assignments (ADR-0015). One active (assigned / out_for_delivery) row per order; reassignment closes the previous one.';
create unique index delivery_assignments_one_active on public.delivery_assignments (order_id)
  where status in ('assigned', 'out_for_delivery');
create index delivery_assignments_rider_idx on public.delivery_assignments (rider_user_id, status);

create table public.delivery_otps (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  assignment_id uuid not null references public.delivery_assignments (id),
  code_encrypted bytea not null,
  code_hmac text not null check (code_hmac ~ '^[0-9a-f]{64}$'),
  status public.delivery_otp_status not null default 'active',
  attempts integer not null default 0 check (attempts >= 0),
  max_attempts integer not null check (max_attempts between 1 and 10),
  expires_at timestamptz not null,
  view_count integer not null default 0,
  last_viewed_at timestamptz,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.delivery_otps is
  'Delivery codes (ADR-0010/0015): encrypted (Vault key) + HMAC. Plaintext is returned only to the order owner by get-delivery-otp.';
create unique index delivery_otps_one_active on public.delivery_otps (order_id) where status = 'active';

-- Integrity, audit (code columns never logged), no deletes.
create trigger delivery_assignments_bump_version before insert or update on public.delivery_assignments
  for each row execute function private.bump_version();
create trigger delivery_otps_set_updated_at before update on public.delivery_otps
  for each row execute function private.set_updated_at();
create trigger delivery_assignments_immutable before update on public.delivery_assignments
  for each row execute function private.forbid_column_change('order_id', 'rider_user_id', 'assigned_at', 'created_at');
create trigger delivery_otps_immutable before update on public.delivery_otps
  for each row execute function private.forbid_column_change('order_id', 'assignment_id', 'code_encrypted', 'code_hmac', 'created_at');
create trigger order_packing_lines_no_update before update on public.order_packing_lines
  for each row execute function private.forbid_update();
do $$
declare t text;
begin
  foreach t in array array['delivery_assignments', 'delivery_otps', 'order_packing_lines'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.forbid_delete()', t || '_no_delete', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()', t || '_no_truncate', t);
  end loop;
end;
$$;
create trigger delivery_assignments_audit after insert or update or delete on public.delivery_assignments
  for each row execute function private.audit_row_change('id');
create trigger delivery_otps_audit after insert or update or delete on public.delivery_otps
  for each row execute function private.audit_row_change('id', 'code_encrypted:omit', 'code_hmac:omit');

-- -----------------------------------------------------------------------------
-- RLS. Dispatch reads orders now; riders read only their own assignments.
-- -----------------------------------------------------------------------------
create or replace function private.can_read_orders()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'operations_admin', 'finance_admin', 'support_agent', 'dispatch_admin']::public.app_role[]);
$$;

alter table public.order_packing_lines enable row level security;
alter table public.delivery_assignments enable row level security;
alter table public.delivery_otps enable row level security;
revoke all on public.order_packing_lines, public.delivery_assignments, public.delivery_otps from anon, authenticated;
grant select on public.order_packing_lines, public.delivery_assignments to authenticated;
-- Code columns are never readable by any client role.
grant select (id, order_id, assignment_id, status, attempts, max_attempts, expires_at, view_count, last_viewed_at, used_at, created_at)
  on public.delivery_otps to authenticated;
grant select, insert, update on public.order_packing_lines, public.delivery_assignments, public.delivery_otps to service_role;

create policy order_packing_lines_select on public.order_packing_lines for select to authenticated
  using ((select private.can_read_orders()));
create policy delivery_assignments_select on public.delivery_assignments for select to authenticated
  using (rider_user_id = (select auth.uid()) or (select private.can_read_orders()));
create policy delivery_otps_select on public.delivery_otps for select to authenticated
  using ((select private.has_any_role(array['super_admin', 'operations_admin', 'dispatch_admin']::public.app_role[])));

-- Founder-approved prototype values (decisions 38, 2026-12-03).
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('delivery.otp_policy', '{"length": 4, "maxAttempts": 5}',
   'PROTOTYPE (founders 2026-12-03): 4-digit in-app delivery code, locks after 5 wrong tries, valid until the end of the delivery day. Confirm before production.', false)
on conflict (key) do nothing;
