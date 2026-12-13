-- M2-2 step 2.7 (ADR-0018 §8): the delivery-slot editor. Replaces seed-only slots (ADR-0013).
-- super_admin and operations_admin create and change slots with a reason and the row
-- version. Rules: the window ends after it starts; the cutoff is before the window starts;
-- capacity never goes below the orders already booked; a slot with orders keeps its date and
-- window (close it and add a new one instead); slots are closed, never deleted.

create function public.admin_list_delivery_slots(p_zone_id uuid, p_from date, p_to date)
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
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 31 then
    raise exception 'Choose up to 31 days' using errcode = 'PT422', detail = 'to';
  end if;

  return jsonb_build_object(
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', z.id, 'code', z.code, 'name', z.name, 'status', z.status, 'isTest', z.is_test
             ) order by z.name, z.code)
        from public.service_zones z
       where z.status <> 'inactive'
    ), '[]'::jsonb),
    'zoneId', p_zone_id,
    'from', p_from,
    'to', p_to,
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id,
               'slotDate', s.slot_date,
               'startsAt', s.starts_at,
               'endsAt', s.ends_at,
               'cutoffAt', s.cutoff_at,
               'capacity', s.capacity,
               'bookedCount', s.booked_count,
               'status', s.status,
               'state', private.slot_state(s),
               'hasOrders', exists (select 1 from public.orders o where o.delivery_slot_id = s.id),
               'version', s.version
             ) order by s.slot_date, s.starts_at)
        from public.delivery_slots s
       where s.zone_id = p_zone_id
         and s.slot_date between p_from and p_to
    ), '[]'::jsonb)
  );
end;
$$;

comment on function public.admin_list_delivery_slots(uuid, date, date) is
  'Slots of one zone for up to 31 days, with booked counts and state, for the Settings editor (ADR-0018 §8).';

create function public.admin_save_delivery_slot(
  p_slot_id uuid,
  p_zone_id uuid,
  p_slot_date date,
  p_starts_at time,
  p_ends_at time,
  p_cutoff_at timestamptz,
  p_capacity integer,
  p_status text,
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
  v_slot public.delivery_slots%rowtype;
  v_status public.delivery_slot_status;
begin
  perform private.begin_admin_action(array['super_admin', 'operations_admin']::public.app_role[], p_request_id, v_reason);

  if p_status is null or p_status not in ('open', 'closed') then
    raise exception 'Choose open or closed' using errcode = 'PT422', detail = 'status';
  end if;
  v_status := p_status::public.delivery_slot_status;
  if p_slot_date is null then
    raise exception 'Choose the delivery date' using errcode = 'PT422', detail = 'slotDate';
  end if;
  if p_slot_date < public.current_business_date() then
    raise exception 'Slots in the past can''t be added or changed' using errcode = 'PT422', detail = 'slotDate';
  end if;
  if p_starts_at is null or p_ends_at is null then
    raise exception 'Choose when the window starts and ends' using errcode = 'PT422', detail = 'startsAt';
  end if;
  if p_ends_at <= p_starts_at then
    raise exception 'The window must end after it starts' using errcode = 'PT422', detail = 'endsAt';
  end if;
  if p_cutoff_at is null then
    raise exception 'Choose the order cutoff' using errcode = 'PT422', detail = 'cutoffAt';
  end if;
  if p_cutoff_at >= ((p_slot_date + p_starts_at) at time zone 'Asia/Kolkata') then
    raise exception 'The order cutoff must be before the window starts' using errcode = 'PT422', detail = 'cutoffAt';
  end if;
  if p_capacity is null or p_capacity < 0 or p_capacity > 100000 then
    raise exception 'Capacity is a whole number from 0 to 100,000' using errcode = 'PT422', detail = 'capacity';
  end if;

  if p_slot_id is null then
    if p_zone_id is null or not exists (
      select 1 from public.service_zones z where z.id = p_zone_id and z.status <> 'inactive'
    ) then
      raise exception 'Choose a zone' using errcode = 'PT422', detail = 'zoneId';
    end if;
    if p_cutoff_at <= now() then
      raise exception 'The order cutoff has already passed' using errcode = 'PT422', detail = 'cutoffAt';
    end if;
    begin
      insert into public.delivery_slots (zone_id, slot_date, starts_at, ends_at, cutoff_at, capacity, status,
                                         created_by, updated_by)
      values (p_zone_id, p_slot_date, p_starts_at, p_ends_at, p_cutoff_at, p_capacity, v_status,
              (select auth.uid()), (select auth.uid()))
      returning * into v_slot;
    exception when unique_violation then
      raise exception 'A slot already starts at this time on this date' using errcode = 'PT409', detail = 'startsAt';
    end;
  else
    select * into v_slot from public.delivery_slots where id = p_slot_id for update;
    if not found then
      raise exception 'slot not found' using errcode = 'PT404';
    end if;
    if p_expected_version is null or v_slot.version <> p_expected_version then
      raise exception 'version_conflict' using errcode = 'PT409';
    end if;
    if p_zone_id is not null and p_zone_id <> v_slot.zone_id then
      raise exception 'A slot can''t move to another zone' using errcode = 'PT422', detail = 'zoneId';
    end if;
    if v_slot.slot_date < public.current_business_date() then
      raise exception 'Slots in the past can''t be added or changed' using errcode = 'PT422', detail = 'slotDate';
    end if;
    if (p_slot_date, p_starts_at, p_ends_at) is distinct from (v_slot.slot_date, v_slot.starts_at, v_slot.ends_at)
       and exists (select 1 from public.orders o where o.delivery_slot_id = v_slot.id) then
      raise exception 'This slot has orders, so its date and window stay. Close it and add a new slot.'
        using errcode = 'PT422', detail = 'slotDate';
    end if;
    if p_capacity < v_slot.booked_count then
      raise exception 'Capacity can''t be below the % orders already booked', v_slot.booked_count
        using errcode = 'PT422', detail = 'capacity';
    end if;
    begin
      update public.delivery_slots
         set slot_date = p_slot_date, starts_at = p_starts_at, ends_at = p_ends_at, cutoff_at = p_cutoff_at,
             capacity = p_capacity, status = v_status, updated_by = (select auth.uid())
       where id = v_slot.id
      returning * into v_slot;
    exception when unique_violation then
      raise exception 'A slot already starts at this time on this date' using errcode = 'PT409', detail = 'startsAt';
    end;
  end if;

  return jsonb_build_object('id', v_slot.id, 'version', v_slot.version);
end;
$$;

comment on function public.admin_save_delivery_slot(uuid, uuid, date, time, time, timestamptz, integer, text, integer, text, text) is
  'Creates (p_slot_id null) or changes a delivery slot, with a reason and the row version (ADR-0018 §8).';

revoke all on function public.admin_list_delivery_slots(uuid, date, date) from public, anon;
revoke all on function public.admin_save_delivery_slot(uuid, uuid, date, time, time, timestamptz, integer, text, integer, text, text)
  from public, anon;
grant execute on function public.admin_list_delivery_slots(uuid, date, date) to authenticated;
grant execute on function public.admin_save_delivery_slot(uuid, uuid, date, time, time, timestamptz, integer, text, integer, text, text)
  to authenticated;
