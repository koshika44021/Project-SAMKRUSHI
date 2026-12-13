-- M2-2 step 2.7 (ADR-0018 §8): Store & contacts become editable in Settings. The store
-- display name and the support contacts (phone, email, hours) are founder values that
-- customers see; super_admin edits them through the existing settings RPC, with a reason.
-- The deploy step that set them with SQL is no longer needed.

create function private.valid_store_setting(p_key text, p_value jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(case p_key
    when 'store.display_name' then
      jsonb_typeof(p_value) = 'string'
      and char_length(p_value #>> '{}') between 2 and 60
      and (p_value #>> '{}') = btrim(p_value #>> '{}')
    when 'support.contacts' then
      jsonb_typeof(p_value) = 'object'
      and (select count(*) from jsonb_object_keys(p_value)) = 3
      and jsonb_typeof(p_value -> 'phone') = 'string'
      and (p_value ->> 'phone') ~ '^\+[1-9][0-9]{7,14}$'
      and jsonb_typeof(p_value -> 'email') = 'string'
      and char_length(p_value ->> 'email') <= 254
      and (p_value ->> 'email') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
      and jsonb_typeof(p_value -> 'hours') = 'string'
      and char_length(p_value ->> 'hours') between 3 and 120
      and (p_value ->> 'hours') = btrim(p_value ->> 'hours')
    else false
  end, false);
$$;

revoke all on function private.valid_store_setting(text, jsonb) from public, anon;

-- Same RPC as before, now also for the two store settings (customer-visible when created).
create or replace function public.admin_update_checkout_setting(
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
  if not (private.valid_checkout_setting(p_key, p_value) or private.valid_store_setting(p_key, p_value)) then
    raise exception 'Invalid value for %', p_key using errcode = 'PT422', detail = 'value';
  end if;
  select * into v_row from public.app_settings where key = p_key for update;
  if v_row.key is null then
    if p_expected_version is not null then raise exception 'version_conflict' using errcode = 'PT409'; end if;
    insert into public.app_settings (key, value, description, is_customer_visible, updated_by)
    values (p_key, p_value,
            case when p_key in ('store.display_name', 'support.contacts')
                 then 'Store setting (set in the admin Store & contacts page).'
                 else 'Checkout setting (set in the admin Checkout settings page).' end,
            p_key in ('checkout.delivery_fee', 'checkout.minimum_order_paise', 'tax.configuration',
                      'feature.cod_enabled', 'payment.checkout_mode', 'store.display_name', 'support.contacts'),
            (select auth.uid()))
    returning * into v_row;
  else
    if v_row.version <> p_expected_version then raise exception 'version_conflict' using errcode = 'PT409'; end if;
    update public.app_settings set value = p_value, updated_by = (select auth.uid()) where key = p_key returning * into v_row;
  end if;
  return jsonb_build_object('key', v_row.key, 'version', v_row.version);
end;
$$;
