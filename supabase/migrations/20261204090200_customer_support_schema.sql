-- =============================================================================
-- Phase 8 schema (ADR-0016, decisions 42–49): customer cancellation requests,
-- support tickets / messages / attachments, account deletion requests, COD
-- deposits and day closures. Every table: RLS, explicit grants, audit trigger,
-- no deletes (append-only or status changes only).
-- =============================================================================

create type public.cancellation_request_status as enum ('requested', 'approved', 'rejected', 'withdrawn');
create type public.support_ticket_topic as enum (
  'missing_damaged', 'delivery_slots', 'payments_refunds', 'account_addresses', 'other'
);
create type public.support_ticket_status as enum ('open', 'waiting_on_customer', 'resolved', 'closed');
create type public.account_deletion_status as enum ('requested', 'processing', 'completed', 'rejected', 'withdrawn');

-- ----------------------------------------------------- cancellation requests
create table public.order_cancellation_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  user_id uuid not null references auth.users (id),
  reason_code text not null check (reason_code in ('ordered_by_mistake', 'slot_not_suitable', 'change_items', 'other')),
  reason_text text check (reason_text is null or char_length(btrim(reason_text)) between 3 and 300),
  status public.cancellation_request_status not null default 'requested',
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(btrim(decision_note)) between 3 and 300),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint order_cancellation_requests_other_text check (reason_code <> 'other' or reason_text is not null),
  constraint order_cancellation_requests_decided check ((status in ('approved', 'rejected')) = (decided_at is not null))
);
comment on table public.order_cancellation_requests is
  'Customer cancellation requests once picking has started (decision 42). One open request per order.';
create unique index order_cancellation_requests_one_open on public.order_cancellation_requests (order_id)
  where status = 'requested';
create index order_cancellation_requests_status_idx on public.order_cancellation_requests (status, created_at);

-- ------------------------------------------------------------------ support
create sequence private.support_ticket_number_seq as bigint minvalue 1 start 1;

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique check (ticket_number ~ '^SAM-TKT-[0-9]{6,}$'),
  user_id uuid not null references auth.users (id),
  order_id uuid references public.orders (id),
  topic public.support_ticket_topic not null,
  status public.support_ticket_status not null default 'open',
  assigned_to uuid references auth.users (id),
  last_message_at timestamptz not null default now(),
  last_customer_message_at timestamptz,
  last_staff_message_at timestamptz,
  resolved_at timestamptz,
  closed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.support_tickets is 'Customer support tickets (decision 43). Staff: support_agent, super_admin.';
create index support_tickets_user_idx on public.support_tickets (user_id, last_message_at desc);
create index support_tickets_status_idx on public.support_tickets (status, last_message_at desc);
create index support_tickets_order_idx on public.support_tickets (order_id) where order_id is not null;

create table public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets (id),
  author_user_id uuid references auth.users (id),
  author_kind text not null check (author_kind in ('customer', 'staff')),
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  is_internal boolean not null default false,
  redacted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint support_messages_internal_staff_only check (not (is_internal and author_kind = 'customer'))
);
comment on table public.support_messages is
  'Ticket thread. is_internal notes are staff-only and never readable by customers (RLS).';
create index support_messages_ticket_idx on public.support_messages (ticket_id, created_at);

create table public.support_attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  ticket_id uuid references public.support_tickets (id),
  message_id uuid references public.support_messages (id),
  storage_path text not null unique check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'),
  content_type text not null check (content_type in ('image/jpeg', 'image/png', 'image/webp')),
  size_bytes integer check (size_bytes is null or size_bytes between 1 and 10485760),
  status text not null default 'pending' check (status in ('pending', 'attached', 'deleted')),
  -- Set by the server after it checked the uploaded bytes and stripped metadata.
  verified_at timestamptz,
  attached_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint support_attachments_attached check ((status = 'attached') = (message_id is not null and attached_at is not null)),
  constraint support_attachments_verified check (status <> 'attached' or verified_at is not null)
);
comment on table public.support_attachments is
  'Photos in private bucket support-attachments at <user id>/<attachment id> (decision 44).';
create index support_attachments_message_idx on public.support_attachments (message_id);
create index support_attachments_pending_idx on public.support_attachments (user_id, created_at) where status = 'pending';

-- ---------------------------------------------------------- account deletion
alter table public.profiles add column anonymised_at timestamptz;

create table public.account_deletion_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  status public.account_deletion_status not null default 'requested',
  reason_text text check (reason_text is null or char_length(btrim(reason_text)) between 1 and 300),
  decided_by uuid references auth.users (id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or char_length(btrim(decision_note)) between 3 and 300),
  completed_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint account_deletion_requests_completed check ((status = 'completed') = (completed_at is not null))
);
comment on table public.account_deletion_requests is
  'Customer account deletion requests (decision 46): staff-approved anonymisation; orders/payments kept.';
create unique index account_deletion_requests_one_open on public.account_deletion_requests (user_id)
  where status in ('requested', 'processing');
create index account_deletion_requests_status_idx on public.account_deletion_requests (status, created_at);

-- ------------------------------------------------------------ COD reconciliation
create table public.cod_deposits (
  id uuid primary key default gen_random_uuid(),
  rider_user_id uuid not null references auth.users (id),
  business_date date not null,
  amount_paise bigint not null check (amount_paise <> 0 and abs(amount_paise) <= 100000000),
  note text check (note is null or char_length(btrim(note)) between 3 and 300),
  received_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  constraint cod_deposits_correction_note check (amount_paise > 0 or note is not null)
);
comment on table public.cod_deposits is
  'Cash handed in by riders (decision 47). Append-only; a correction is a negative row with a note.';
create index cod_deposits_day_idx on public.cod_deposits (business_date, rider_user_id);

create table public.cod_day_closures (
  id uuid primary key default gen_random_uuid(),
  rider_user_id uuid not null references auth.users (id),
  business_date date not null,
  collected_paise bigint not null check (collected_paise >= 0),
  deposited_paise bigint not null,
  variance_paise bigint not null,
  variance_reason text check (variance_reason is null or char_length(btrim(variance_reason)) between 3 and 300),
  closed_by uuid references auth.users (id),
  closed_at timestamptz not null default now(),
  constraint cod_day_closures_unique unique (rider_user_id, business_date),
  constraint cod_day_closures_variance check (variance_paise = deposited_paise - collected_paise),
  constraint cod_day_closures_reason check (variance_paise = 0 or variance_reason is not null)
);
comment on table public.cod_day_closures is 'Closed COD days per rider (decision 47). A closed day takes no deposits.';

-- Account deletion anonymises the order's address snapshot (decision 46); it is
-- otherwise immutable. Only private.anonymise_customer sets app.anonymising.
drop trigger orders_immutable on public.orders;
create trigger orders_immutable before update on public.orders
  for each row execute function private.forbid_column_change(
    'order_number', 'user_id', 'payment_method', 'subtotal_paise', 'discount_paise', 'delivery_fee_paise',
    'tax_paise', 'total_paise', 'zone_id', 'delivery_slot_id', 'delivery_date',
    'idempotency_key', 'request_fingerprint', 'quote_id', 'placed_at', 'created_at');
create function private.guard_order_address_snapshot()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.shipping_address_snapshot is distinct from old.shipping_address_snapshot
     and coalesce(current_setting('app.anonymising', true), '') <> 'on' then
    raise exception 'orders.shipping_address_snapshot is immutable' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_order_address_snapshot() from public, anon, authenticated;
create trigger orders_address_snapshot_guard before update on public.orders
  for each row execute function private.guard_order_address_snapshot();

-- ------------------------------------------------- integrity, audit, no delete
create trigger order_cancellation_requests_bump_version before insert or update on public.order_cancellation_requests
  for each row execute function private.bump_version();
create trigger support_tickets_bump_version before insert or update on public.support_tickets
  for each row execute function private.bump_version();
create trigger account_deletion_requests_bump_version before insert or update on public.account_deletion_requests
  for each row execute function private.bump_version();
create trigger order_cancellation_requests_immutable before update on public.order_cancellation_requests
  for each row execute function private.forbid_column_change('order_id', 'user_id', 'reason_code', 'reason_text', 'created_at');
create trigger support_tickets_immutable before update on public.support_tickets
  for each row execute function private.forbid_column_change('ticket_number', 'user_id', 'order_id', 'created_at');
create trigger support_messages_immutable before update on public.support_messages
  for each row execute function private.forbid_column_change('ticket_id', 'author_user_id', 'author_kind', 'is_internal', 'created_at');
create trigger support_attachments_immutable before update on public.support_attachments
  for each row execute function private.forbid_column_change('user_id', 'storage_path', 'content_type', 'created_at');
create trigger account_deletion_requests_immutable before update on public.account_deletion_requests
  for each row execute function private.forbid_column_change('user_id', 'created_at');
create trigger cod_deposits_no_update before update on public.cod_deposits
  for each row execute function private.forbid_update();
create trigger cod_day_closures_no_update before update on public.cod_day_closures
  for each row execute function private.forbid_update();
do $$
declare t text;
begin
  foreach t in array array['order_cancellation_requests', 'support_tickets', 'support_messages', 'support_attachments',
                           'account_deletion_requests', 'cod_deposits', 'cod_day_closures'] loop
    execute format('create trigger %I before delete on public.%I for each row execute function private.forbid_delete()', t || '_no_delete', t);
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()', t || '_no_truncate', t);
  end loop;
end;
$$;
create trigger order_cancellation_requests_audit after insert or update or delete on public.order_cancellation_requests
  for each row execute function private.audit_row_change('id');
create trigger support_tickets_audit after insert or update or delete on public.support_tickets
  for each row execute function private.audit_row_change('id');
-- Message text and storage paths can hold personal data: kept out of audit rows.
create trigger support_messages_audit after insert or update or delete on public.support_messages
  for each row execute function private.audit_row_change('id', 'body:omit');
create trigger support_attachments_audit after insert or update or delete on public.support_attachments
  for each row execute function private.audit_row_change('id', 'storage_path:omit');
create trigger account_deletion_requests_audit after insert or update or delete on public.account_deletion_requests
  for each row execute function private.audit_row_change('id', 'reason_text:omit');
create trigger cod_deposits_audit after insert or update or delete on public.cod_deposits
  for each row execute function private.audit_row_change('id');
create trigger cod_day_closures_audit after insert or update or delete on public.cod_day_closures
  for each row execute function private.audit_row_change('id');

-- ------------------------------------------------------------------------ RLS
create function private.can_work_support()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'support_agent']::public.app_role[]);
$$;
revoke all on function private.can_work_support() from public, anon;
grant execute on function private.can_work_support() to authenticated;

create function private.can_read_cod()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'finance_admin', 'dispatch_admin']::public.app_role[]);
$$;
revoke all on function private.can_read_cod() from public, anon;
grant execute on function private.can_read_cod() to authenticated;

-- Owner of a ticket (customers see only their own; RLS helper, no recursion).
create function private.owns_support_ticket(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.support_tickets t where t.id = p_ticket_id and t.user_id = (select auth.uid()));
$$;
revoke all on function private.owns_support_ticket(uuid) from public, anon;
grant execute on function private.owns_support_ticket(uuid) to authenticated;

create function private.is_internal_message(p_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select m.is_internal from public.support_messages m where m.id = p_message_id), true);
$$;
revoke all on function private.is_internal_message(uuid) from public, anon;
grant execute on function private.is_internal_message(uuid) to authenticated;

alter table public.order_cancellation_requests enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.support_attachments enable row level security;
alter table public.account_deletion_requests enable row level security;
alter table public.cod_deposits enable row level security;
alter table public.cod_day_closures enable row level security;

revoke all on public.order_cancellation_requests, public.support_tickets, public.support_messages,
  public.support_attachments, public.account_deletion_requests, public.cod_deposits, public.cod_day_closures
  from anon, authenticated;
grant select on public.order_cancellation_requests, public.support_tickets, public.support_messages,
  public.support_attachments, public.account_deletion_requests, public.cod_deposits, public.cod_day_closures
  to authenticated;
grant select, insert, update on public.order_cancellation_requests, public.support_tickets, public.support_messages,
  public.support_attachments, public.account_deletion_requests, public.cod_deposits, public.cod_day_closures
  to service_role;

create policy order_cancellation_requests_select on public.order_cancellation_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_read_orders()));
create policy support_tickets_select on public.support_tickets for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_work_support()));
create policy support_messages_select on public.support_messages for select to authenticated
  using ((select private.can_work_support())
         or (not is_internal and private.owns_support_ticket(ticket_id)));
create policy support_attachments_select on public.support_attachments for select to authenticated
  using ((select private.can_work_support())
         or (user_id = (select auth.uid()) and status = 'attached' and not private.is_internal_message(message_id)));
create policy account_deletion_requests_select on public.account_deletion_requests for select to authenticated
  using (user_id = (select auth.uid()) or (select private.can_work_support()));
create policy cod_deposits_select on public.cod_deposits for select to authenticated
  using ((select private.can_read_cod()));
create policy cod_day_closures_select on public.cod_day_closures for select to authenticated
  using ((select private.can_read_cod()));

-- Storage: customers read their own attachment objects; uploads only through
-- single-use signed upload URLs issued by create-upload-url (no insert policy).
create policy support_attachments_owner_read on storage.objects for select to authenticated
  using (bucket_id = 'support-attachments' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Founder-approved prototype values (decisions 42 and 44, 2026-12-04).
update public.app_settings
   set value = '{"customerCancellableStatuses": ["pending_payment", "confirmed", "processing", "packed"], "approvalRequiredStatuses": ["processing", "packed"], "staffCancellableStatuses": ["pending_payment", "confirmed", "processing", "packed"]}',
       description = 'PROTOTYPE (founders 2026-12-04, decision 42): instant customer cancellation before picking; a request that operations approve once picking starts; never once out for delivery. Confirm before production.'
 where key = 'order.cancellation_policy';
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('support.attachment_policy', '{"maxPerMessage": 3, "maxBytes": 5242880, "contentTypes": ["image/jpeg", "image/png", "image/webp"]}',
   'PROTOTYPE (founders 2026-12-04, decision 44): up to 3 photos per support message, JPEG/PNG/WebP, 5 MB each.', true)
on conflict (key) do nothing;
