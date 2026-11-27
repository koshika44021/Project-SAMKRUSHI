-- =============================================================================
-- Phase 5 — customer identity, service zones/PINs, delivery slots, addresses,
-- app config, public category list (ADR-0013). Zones, PINs, slots and contact
-- values are DATA: real values are entered before launch; the dev seed holds
-- clearly labelled synthetic rows only.
-- =============================================================================

create type public.service_zone_status as enum ('active', 'suspended', 'inactive');
create type public.delivery_slot_status as enum ('open', 'closed');
create type public.address_label as enum ('home', 'work', 'other');
create type public.serviceability_result as enum ('serviceable', 'suspended', 'not_serviceable', 'invalid_pin');

-- -----------------------------------------------------------------------------
-- Service zones and PIN coverage
-- -----------------------------------------------------------------------------
create table public.service_zones (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9-]{1,29}$'),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  status public.service_zone_status not null default 'active',
  suspension_message text check (suspension_message is null or char_length(suspension_message) <= 300),
  is_test boolean not null default false,
  version integer not null default 1,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.service_zones is 'Delivery zones. is_test rows are synthetic (dev seed) and must never exist in production.';

create table public.zone_pin_codes (
  pin_code text primary key check (pin_code ~ '^[1-9][0-9]{5}$'),
  zone_id uuid not null references public.service_zones (id),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.zone_pin_codes is 'PIN → exactly one zone. Serviceability never infers coverage from city/locality names.';
create index zone_pin_codes_zone_idx on public.zone_pin_codes (zone_id);

-- -----------------------------------------------------------------------------
-- Delivery slots (display in Phase 5; capacity reservations in Phase 6)
-- -----------------------------------------------------------------------------
create table public.delivery_slots (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.service_zones (id),
  slot_date date not null,
  starts_at time not null,
  ends_at time not null,
  cutoff_at timestamptz not null,
  capacity integer not null check (capacity >= 0 and capacity <= 100000),
  status public.delivery_slot_status not null default 'open',
  version integer not null default 1,
  created_by uuid references auth.users (id),
  updated_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_slots_window check (ends_at > starts_at),
  constraint delivery_slots_unique unique (zone_id, slot_date, starts_at)
);
comment on table public.delivery_slots is
  'Delivery windows (Asia/Kolkata local times on slot_date). cutoff_at is validated with SERVER time. Capacity is counted from Phase 6.';
create index delivery_slots_zone_date_idx on public.delivery_slots (zone_id, slot_date, starts_at);

-- -----------------------------------------------------------------------------
-- Customer addresses (soft archive; orders snapshot the address in Phase 6)
-- -----------------------------------------------------------------------------
create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  label public.address_label not null default 'home',
  recipient_name text not null check (char_length(btrim(recipient_name)) between 2 and 120),
  contact_phone text not null check (contact_phone ~ '^\+91[6-9][0-9]{9}$'),
  line1 text not null check (char_length(btrim(line1)) between 3 and 200),
  line2 text check (line2 is null or char_length(line2) <= 200),
  landmark text check (landmark is null or char_length(landmark) <= 120),
  locality text not null check (char_length(btrim(locality)) between 2 and 120),
  city text not null check (char_length(btrim(city)) between 2 and 80),
  state text not null check (char_length(btrim(state)) between 2 and 80),
  pin_code text not null check (pin_code ~ '^[1-9][0-9]{5}$'),
  -- Server serviceability result at the last save (rechecked at checkout).
  serviceability public.serviceability_result not null,
  zone_id uuid references public.service_zones (id),
  serviceability_checked_at timestamptz not null default now(),
  -- Consent-gated and unused at launch (master §5).
  latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  is_default boolean not null default false,
  archived_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_addresses_geo_pair check ((latitude is null) = (longitude is null)),
  constraint customer_addresses_default_not_archived check (not (is_default and archived_at is not null)),
  constraint customer_addresses_zone_consistent check ((serviceability = 'serviceable') = (zone_id is not null) or serviceability = 'suspended')
);
comment on table public.customer_addresses is 'Customer-owned addresses. Written only by trusted functions; soft-archived, never deleted.';
create unique index customer_addresses_one_default on public.customer_addresses (user_id)
  where is_default and archived_at is null;
create index customer_addresses_user_idx on public.customer_addresses (user_id, created_at desc) where archived_at is null;

-- -----------------------------------------------------------------------------
-- Integrity, audit, guards
-- -----------------------------------------------------------------------------
create trigger service_zones_bump_version before insert or update on public.service_zones
  for each row execute function private.bump_version();
create trigger delivery_slots_bump_version before insert or update on public.delivery_slots
  for each row execute function private.bump_version();
create trigger customer_addresses_bump_version before insert or update on public.customer_addresses
  for each row execute function private.bump_version();
create trigger zone_pin_codes_set_updated_at before update on public.zone_pin_codes
  for each row execute function private.set_updated_at();
create trigger customer_addresses_immutable before update on public.customer_addresses
  for each row execute function private.forbid_column_change('user_id', 'created_at');
create trigger service_zones_immutable before update on public.service_zones
  for each row execute function private.forbid_column_change('code', 'created_at');

create trigger service_zones_audit after insert or update or delete on public.service_zones
  for each row execute function private.audit_row_change('id');
create trigger zone_pin_codes_audit after insert or update or delete on public.zone_pin_codes
  for each row execute function private.audit_row_change('pin_code');
create trigger delivery_slots_audit after insert or update or delete on public.delivery_slots
  for each row execute function private.audit_row_change('id');
create trigger customer_addresses_audit after insert or update or delete on public.customer_addresses
  for each row execute function private.audit_row_change('id', 'contact_phone:phone', 'recipient_name', 'line1', 'line2', 'landmark', 'latitude', 'longitude');

create trigger customer_addresses_no_delete before delete on public.customer_addresses
  for each row execute function private.forbid_delete();
create trigger service_zones_no_delete before delete on public.service_zones
  for each row execute function private.forbid_delete();
do $$
declare t text;
begin
  foreach t in array array['service_zones', 'zone_pin_codes', 'delivery_slots', 'customer_addresses'] loop
    execute format('create trigger %I before truncate on public.%I for each statement execute function private.forbid_truncate()',
                   t || '_no_truncate', t);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- RLS. Zones/PINs/slots: staff read (super/ops/dispatch); customers use the
-- public functions. Addresses: owner reads own non-archived rows.
-- -----------------------------------------------------------------------------
create function private.can_read_zones()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_any_role(array['super_admin', 'operations_admin', 'dispatch_admin']::public.app_role[]);
$$;
revoke all on function private.can_read_zones() from public, anon;
grant execute on function private.can_read_zones() to authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['service_zones', 'zone_pin_codes', 'delivery_slots'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select private.can_read_zones()))',
                   t || '_select', t);
  end loop;
end;
$$;

alter table public.customer_addresses enable row level security;
revoke all on public.customer_addresses from anon, authenticated;
grant select (id, user_id, label, recipient_name, contact_phone, line1, line2, landmark, locality, city, state, pin_code,
              serviceability, zone_id, serviceability_checked_at, is_default, archived_at, version, created_at, updated_at)
  on public.customer_addresses to authenticated;
create policy customer_addresses_select_own on public.customer_addresses
  for select to authenticated
  using (user_id = (select auth.uid()) and archived_at is null);

-- Public category list (master §7: RLS-direct, active rows).
grant select on public.categories to anon;
create policy categories_public_select on public.categories
  for select to anon, authenticated using (is_active);

-- -----------------------------------------------------------------------------
-- Phone sign-up → customer profile + role. Staff are created by the server
-- with email (no phone), so they never receive the customer role here.
-- -----------------------------------------------------------------------------
create function private.handle_new_phone_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(new.phone, '') <> '' and coalesce(new.email, '') = '' then
    insert into public.profiles (id, phone_e164)
    values (new.id, case when new.phone ~ '^\+' then new.phone else '+' || new.phone end)
    on conflict (id) do nothing;
    insert into public.user_roles (user_id, role) values (new.id, 'customer')
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function private.handle_new_phone_user() from public, anon, authenticated;
create trigger on_auth_phone_user_created
  after insert on auth.users
  for each row execute function private.handle_new_phone_user();

-- -----------------------------------------------------------------------------
-- Serviceability core (shared by get-serviceability and save-address)
-- -----------------------------------------------------------------------------
create function private.pin_serviceability(p_pin text)
returns table (result public.serviceability_result, zone_id uuid, zone_code text, zone_name text, message text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pin text := btrim(coalesce(p_pin, ''));
  v_zone public.service_zones%rowtype;
begin
  if v_pin !~ '^[1-9][0-9]{5}$' then
    return query select 'invalid_pin'::public.serviceability_result, null::uuid, null::text, null::text, null::text;
    return;
  end if;
  select z.* into v_zone
  from public.zone_pin_codes p join public.service_zones z on z.id = p.zone_id
  where p.pin_code = v_pin and p.is_active and z.status <> 'inactive';
  if v_zone.id is null then
    return query select 'not_serviceable'::public.serviceability_result, null::uuid, null::text, null::text, null::text;
  elsif v_zone.status = 'suspended' then
    return query select 'suspended'::public.serviceability_result, v_zone.id, v_zone.code, v_zone.name, v_zone.suspension_message;
  else
    return query select 'serviceable'::public.serviceability_result, v_zone.id, v_zone.code, v_zone.name, null::text;
  end if;
end;
$$;
revoke all on function private.pin_serviceability(text) from public, anon, authenticated;

-- Slots for a zone from a date, with server-computed state.
create function private.zone_slots(p_zone_id uuid, p_from date, p_days integer)
returns table (slot_id uuid, slot_date date, starts_at time, ends_at time, cutoff_at timestamptz, state text)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.slot_date, s.starts_at, s.ends_at, s.cutoff_at,
         case
           when s.status = 'closed' or s.cutoff_at <= now() then 'closed'
           when s.capacity = 0 then 'full'
           else 'available'
         end
  from public.delivery_slots s
  join public.service_zones z on z.id = s.zone_id and z.status = 'active'
  where s.zone_id = p_zone_id
    and s.slot_date >= greatest(p_from, public.current_business_date())
    and s.slot_date < greatest(p_from, public.current_business_date()) + least(greatest(coalesce(p_days, 7), 1), 31)
  order by s.slot_date, s.starts_at;
$$;
revoke all on function private.zone_slots(uuid, date, integer) from public, anon, authenticated;

-- get-serviceability (Edge Function → service role).
create function public.get_serviceability(p_pin text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v record;
begin
  select * into v from private.pin_serviceability(p_pin);
  return jsonb_build_object(
    'result', v.result,
    'zone', case when v.zone_id is null then null else jsonb_build_object('id', v.zone_id, 'code', v.zone_code, 'name', v.zone_name) end,
    'message', v.message,
    'nextDeliveryDates', case when v.result = 'serviceable' then coalesce((
        select jsonb_agg(d order by d) from (
          select distinct s.slot_date as d from private.zone_slots(v.zone_id, public.current_business_date(), 14) s
          where s.state = 'available' order by 1 limit 7) x), '[]'::jsonb)
      else '[]'::jsonb end);
end;
$$;

-- get-delivery-slots (Edge Function → service role).
create function public.get_delivery_slots(p_zone_id uuid, p_from date default null, p_days integer default 7)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.service_zones where id = p_zone_id and status = 'active') then
    raise exception 'zone is not serviceable' using errcode = 'PT404';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('date', d.slot_date, 'slots', d.slots) order by d.slot_date)
    from (
      select s.slot_date, jsonb_agg(jsonb_build_object(
               'id', s.slot_id, 'startsAt', to_char(s.starts_at, 'HH24:MI'), 'endsAt', to_char(s.ends_at, 'HH24:MI'),
               'cutoffAt', s.cutoff_at, 'state', s.state) order by s.starts_at) as slots
      from private.zone_slots(p_zone_id, coalesce(p_from, public.current_business_date()), p_days) s
      group by s.slot_date
    ) d), '[]'::jsonb);
end;
$$;

-- get-app-config (Edge Function → service role): customer-visible settings only.
create function public.get_customer_app_config()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'settings', coalesce((select jsonb_object_agg(s.key, s.value) from public.app_settings s where s.is_customer_visible), '{}'::jsonb),
    'policies', coalesce((
      select jsonb_agg(jsonb_build_object('type', p.policy_type, 'version', p.version_number, 'title', p.title,
                                          'effectiveFrom', p.effective_from) order by p.policy_type)
      from public.policy_versions p where p.status = 'published'), '[]'::jsonb),
    'serverBusinessDate', public.current_business_date(),
    'serverTime', now());
$$;

-- -----------------------------------------------------------------------------
-- Customer mutations (called by Edge Functions with the customer's JWT).
-- Every function acts on auth.uid() only and requires the customer role.
-- -----------------------------------------------------------------------------
create function private.require_customer()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not private.has_role('customer') then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  perform set_config('app.actor_role', 'customer', true);
  perform set_config('app.source', 'customer-app', true);
  return v_uid;
end;
$$;
revoke all on function private.require_customer() from public, anon;
grant execute on function private.require_customer() to authenticated;

create function private.clean_text(p_value text, p_field text, p_min integer, p_max integer, p_required boolean)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := nullif(regexp_replace(btrim(coalesce(p_value, '')), '\s+', ' ', 'g'), '');
begin
  if v is null then
    if p_required then raise exception '% is required', p_field using errcode = 'PT422', detail = p_field; end if;
    return null;
  end if;
  if char_length(v) < p_min or char_length(v) > p_max then
    raise exception '% must be % to % characters', p_field, p_min, p_max using errcode = 'PT422', detail = p_field;
  end if;
  return v;
end;
$$;
revoke all on function private.clean_text(text, text, integer, integer, boolean) from public, anon;
grant execute on function private.clean_text(text, text, integer, integer, boolean) to authenticated;

create function public.customer_save_address(
  p_address_id uuid,
  p_expected_version integer,
  p_label public.address_label,
  p_recipient_name text,
  p_contact_phone text,
  p_line1 text,
  p_line2 text,
  p_landmark text,
  p_locality text,
  p_city text,
  p_state text,
  p_pin_code text,
  p_make_default boolean default false,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_service record;
  v_id uuid;
  v_version integer;
  v_default boolean;
  v_max integer := coalesce((select (value #>> '{}')::integer from public.app_settings where key = 'customer.max_addresses'), 20);
  v_phone text := btrim(coalesce(p_contact_phone, ''));
begin
  if p_request_id is not null then perform set_config('app.request_id', left(btrim(p_request_id), 128), true); end if;
  if v_phone !~ '^\+91[6-9][0-9]{9}$' then
    raise exception 'enter a valid Indian mobile number' using errcode = 'PT422', detail = 'contactPhone';
  end if;
  select * into v_service from private.pin_serviceability(p_pin_code);
  if v_service.result = 'invalid_pin' then
    raise exception 'enter a valid 6-digit PIN code' using errcode = 'PT422', detail = 'pinCode';
  end if;

  if p_address_id is null then
    if (select count(*) from public.customer_addresses where user_id = v_uid and archived_at is null) >= v_max then
      raise exception 'you can save up to % addresses; archive one first', v_max using errcode = 'PT409';
    end if;
    -- First address becomes the default.
    v_default := coalesce(p_make_default, false)
      or not exists (select 1 from public.customer_addresses where user_id = v_uid and archived_at is null);
    if v_default then
      update public.customer_addresses set is_default = false where user_id = v_uid and is_default and archived_at is null;
    end if;
    insert into public.customer_addresses (user_id, label, recipient_name, contact_phone, line1, line2, landmark, locality,
                                           city, state, pin_code, serviceability, zone_id, is_default)
    values (v_uid, coalesce(p_label, 'home'),
            private.clean_text(p_recipient_name, 'recipientName', 2, 120, true), v_phone,
            private.clean_text(p_line1, 'line1', 3, 200, true), private.clean_text(p_line2, 'line2', 1, 200, false),
            private.clean_text(p_landmark, 'landmark', 1, 120, false), private.clean_text(p_locality, 'locality', 2, 120, true),
            private.clean_text(p_city, 'city', 2, 80, true), private.clean_text(p_state, 'state', 2, 80, true),
            btrim(p_pin_code), v_service.result, v_service.zone_id, v_default)
    returning id, version, is_default into v_id, v_version, v_default;
  else
    perform 1 from public.customer_addresses where id = p_address_id and user_id = v_uid and archived_at is null for update;
    if not found then raise exception 'address not found' using errcode = 'PT404'; end if;
    if (select version from public.customer_addresses where id = p_address_id) <> p_expected_version then
      raise exception 'version_conflict' using errcode = 'PT409', hint = 'Reload and try again.';
    end if;
    if coalesce(p_make_default, false) then
      update public.customer_addresses set is_default = false
      where user_id = v_uid and is_default and archived_at is null and id <> p_address_id;
    end if;
    update public.customer_addresses set
      label = coalesce(p_label, label),
      recipient_name = private.clean_text(p_recipient_name, 'recipientName', 2, 120, true),
      contact_phone = v_phone,
      line1 = private.clean_text(p_line1, 'line1', 3, 200, true),
      line2 = private.clean_text(p_line2, 'line2', 1, 200, false),
      landmark = private.clean_text(p_landmark, 'landmark', 1, 120, false),
      locality = private.clean_text(p_locality, 'locality', 2, 120, true),
      city = private.clean_text(p_city, 'city', 2, 80, true),
      state = private.clean_text(p_state, 'state', 2, 80, true),
      pin_code = btrim(p_pin_code),
      serviceability = v_service.result,
      zone_id = v_service.zone_id,
      serviceability_checked_at = now(),
      is_default = is_default or coalesce(p_make_default, false)
    where id = p_address_id
    returning id, version, is_default into v_id, v_version, v_default;
  end if;

  return jsonb_build_object('id', v_id, 'version', v_version, 'isDefault', v_default,
    'serviceability', jsonb_build_object('result', v_service.result, 'zoneId', v_service.zone_id, 'message', v_service.message));
end;
$$;

create function public.customer_set_default_address(p_address_id uuid, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_version integer;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(btrim(p_request_id), 128), true); end if;
  perform 1 from public.customer_addresses where id = p_address_id and user_id = v_uid and archived_at is null for update;
  if not found then raise exception 'address not found' using errcode = 'PT404'; end if;
  update public.customer_addresses set is_default = false
  where user_id = v_uid and is_default and archived_at is null and id <> p_address_id;
  update public.customer_addresses set is_default = true where id = p_address_id and not is_default;
  select version into v_version from public.customer_addresses where id = p_address_id;
  return jsonb_build_object('id', p_address_id, 'version', v_version, 'isDefault', true);
end;
$$;

-- Soft archive (founder decision 25). The default flag is cleared; no other
-- address is promoted automatically (the app asks the customer).
create function public.customer_archive_address(p_address_id uuid, p_expected_version integer, p_request_id text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
begin
  if p_request_id is not null then perform set_config('app.request_id', left(btrim(p_request_id), 128), true); end if;
  update public.customer_addresses set archived_at = now(), is_default = false
  where id = p_address_id and user_id = v_uid and archived_at is null and version = p_expected_version;
  if not found then
    if not exists (select 1 from public.customer_addresses where id = p_address_id and user_id = v_uid and archived_at is null) then
      raise exception 'address not found' using errcode = 'PT404';
    end if;
    raise exception 'version_conflict' using errcode = 'PT409', hint = 'Reload and try again.';
  end if;
  return jsonb_build_object('id', p_address_id, 'archived', true);
end;
$$;

-- Profile: customer-editable fields only (name, optional email). The phone is
-- the Auth identity and is not editable here.
create function public.customer_update_profile(p_full_name text, p_email text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_email text := nullif(lower(btrim(coalesce(p_email, ''))), '');
begin
  if v_email is not null and (char_length(v_email) > 254 or v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'enter a valid email address' using errcode = 'PT422', detail = 'email';
  end if;
  insert into public.profiles (id, full_name, email, phone_e164)
  values (v_uid, private.clean_text(p_full_name, 'fullName', 1, 120, true), v_email,
          (select case when coalesce(u.phone, '') = '' then null when u.phone ~ '^\+' then u.phone else '+' || u.phone end
           from auth.users u where u.id = v_uid))
  on conflict (id) do update set full_name = excluded.full_name, email = excluded.email;
  return (select jsonb_build_object('fullName', full_name, 'email', email, 'phone', phone_e164)
          from public.profiles where id = v_uid);
end;
$$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke all on function public.get_serviceability(text) from public, anon, authenticated;
revoke all on function public.get_delivery_slots(uuid, date, integer) from public, anon, authenticated;
revoke all on function public.get_customer_app_config() from public, anon, authenticated;
grant execute on function public.get_serviceability(text) to service_role;
grant execute on function public.get_delivery_slots(uuid, date, integer) to service_role;
grant execute on function public.get_customer_app_config() to service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'public.customer_save_address(uuid, integer, public.address_label, text, text, text, text, text, text, text, text, text, boolean, text)',
    'public.customer_set_default_address(uuid, text)',
    'public.customer_archive_address(uuid, integer, text)',
    'public.customer_update_profile(text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end;
$$;
revoke truncate on all tables in schema public from anon, authenticated, service_role;
revoke execute on all functions in schema private from public, anon;
