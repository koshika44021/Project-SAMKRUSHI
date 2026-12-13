-- M2-2 step 2.7 (ADR-0018 §8): Service zones & PINs and Pause deliveries.
-- super_admin and operations_admin rename a zone, add or remove a PIN, and pause or resume
-- deliveries for all zones or one, each with a reason (audited by the zone and PIN triggers).
-- Pausing uses the existing zone suspension: serviceability reports it to the app with the
-- message, and the slots of a paused zone are closed, so quotes and checkout refuse it.
-- Zones are not created or deleted here.

create function public.admin_list_zones()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can_read_zones() then
    raise exception 'not authorized' using errcode = 'PT403';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', z.id,
             'code', z.code,
             'name', z.name,
             'status', z.status,
             'suspensionMessage', z.suspension_message,
             'isTest', z.is_test,
             'version', z.version,
             'pins', coalesce((
               select jsonb_agg(p.pin_code order by p.pin_code)
                 from public.zone_pin_codes p
                where p.zone_id = z.id and p.is_active
             ), '[]'::jsonb),
             'openSlots', (
               select count(*) from public.delivery_slots s
                where s.zone_id = z.id and s.status = 'open' and s.slot_date >= public.current_business_date()
             )
           ) order by z.name, z.code)
      from public.service_zones z
     where z.status <> 'inactive'
  ), '[]'::jsonb);
end;
$$;

comment on function public.admin_list_zones() is
  'Zones with their active PINs, pause state and open slots, for Settings (ADR-0018 §8).';

create function public.admin_rename_zone(
  p_zone_id uuid,
  p_name text,
  p_expected_version integer,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_name text := btrim(coalesce(p_name, ''));
  v_zone public.service_zones%rowtype;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Use 2 to 120 characters for the zone name' using errcode = 'PT422', detail = 'name';
  end if;
  select * into v_zone from public.service_zones where id = p_zone_id and status <> 'inactive' for update;
  if not found then
    raise exception 'zone not found' using errcode = 'PT404';
  end if;
  if p_expected_version is null or v_zone.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409';
  end if;
  update public.service_zones set name = v_name, updated_by = (select auth.uid())
   where id = v_zone.id
  returning * into v_zone;
  return jsonb_build_object('id', v_zone.id, 'version', v_zone.version);
end;
$$;

create function public.admin_add_zone_pin(
  p_zone_id uuid,
  p_pin_code text,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_pin text := btrim(coalesce(p_pin_code, ''));
  v_existing public.zone_pin_codes%rowtype;
  v_other text;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  if v_pin !~ '^[1-9][0-9]{5}$' then
    raise exception 'A PIN code has 6 digits and doesn''t start with 0' using errcode = 'PT422', detail = 'pinCode';
  end if;
  if not exists (select 1 from public.service_zones z where z.id = p_zone_id and z.status <> 'inactive') then
    raise exception 'zone not found' using errcode = 'PT404';
  end if;

  select * into v_existing from public.zone_pin_codes where pin_code = v_pin for update;
  if found and v_existing.is_active then
    if v_existing.zone_id = p_zone_id then
      raise exception 'This PIN is already in this zone' using errcode = 'PT409', detail = 'pinCode';
    end if;
    select z.name into v_other from public.service_zones z where z.id = v_existing.zone_id;
    raise exception 'This PIN belongs to %. Remove it there first.', coalesce(v_other, 'another zone')
      using errcode = 'PT409', detail = 'pinCode';
  elsif found then
    -- A removed PIN comes back, in this zone.
    update public.zone_pin_codes set zone_id = p_zone_id, is_active = true where pin_code = v_pin;
  else
    insert into public.zone_pin_codes (pin_code, zone_id) values (v_pin, p_zone_id);
  end if;
  return jsonb_build_object('pinCode', v_pin, 'zoneId', p_zone_id);
end;
$$;

-- Removing keeps the row (inactive) for history; serviceability stops using it at once.
create function public.admin_remove_zone_pin(
  p_pin_code text,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_pin text := btrim(coalesce(p_pin_code, ''));
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  update public.zone_pin_codes set is_active = false where pin_code = v_pin and is_active;
  if not found then
    raise exception 'PIN not found' using errcode = 'PT404';
  end if;
  return jsonb_build_object('pinCode', v_pin);
end;
$$;

-- Pause (suspend) or resume deliveries for one zone, or for every zone when p_zone_id is null.
-- The message is what customers see while the zone is paused.
create function public.admin_set_deliveries_paused(
  p_zone_id uuid,
  p_paused boolean,
  p_message text,
  p_reason text,
  p_request_id text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := private.require_reason(p_reason);
  v_message text := nullif(btrim(coalesce(p_message, '')), '');
  v_status public.service_zone_status;
  v_count integer;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);
  if p_paused is null then
    raise exception 'Choose pause or resume' using errcode = 'PT422', detail = 'paused';
  end if;
  if p_paused and (v_message is null or char_length(v_message) not between 3 and 300) then
    raise exception 'Write the message customers see (3 to 300 characters)' using errcode = 'PT422', detail = 'message';
  end if;
  if p_zone_id is not null
     and not exists (select 1 from public.service_zones z where z.id = p_zone_id and z.status <> 'inactive') then
    raise exception 'zone not found' using errcode = 'PT404';
  end if;
  v_status := case when p_paused then 'suspended'::public.service_zone_status
                   else 'active'::public.service_zone_status end;
  if not p_paused then
    v_message := null;
  end if;

  update public.service_zones
     set status = v_status, suspension_message = v_message, updated_by = (select auth.uid())
   where status <> 'inactive'
     and (p_zone_id is null or id = p_zone_id)
     and (status, suspension_message) is distinct from (v_status, v_message);
  get diagnostics v_count = row_count;
  return jsonb_build_object('paused', p_paused, 'changed', v_count);
end;
$$;

comment on function public.admin_set_deliveries_paused(uuid, boolean, text, text, text) is
  'Pauses (suspends) or resumes deliveries for one zone or all zones, with the customer message (ADR-0018 §8).';

revoke all on function public.admin_list_zones() from public, anon;
revoke all on function public.admin_rename_zone(uuid, text, integer, text, text) from public, anon;
revoke all on function public.admin_add_zone_pin(uuid, text, text, text) from public, anon;
revoke all on function public.admin_remove_zone_pin(text, text, text) from public, anon;
revoke all on function public.admin_set_deliveries_paused(uuid, boolean, text, text, text) from public, anon;
grant execute on function public.admin_list_zones() to authenticated;
grant execute on function public.admin_rename_zone(uuid, text, integer, text, text) to authenticated;
grant execute on function public.admin_add_zone_pin(uuid, text, text, text) to authenticated;
grant execute on function public.admin_remove_zone_pin(text, text, text) to authenticated;
grant execute on function public.admin_set_deliveries_paused(uuid, boolean, text, text, text) to authenticated;
