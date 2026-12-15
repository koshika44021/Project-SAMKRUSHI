-- =============================================================================
-- Release m2, M2-5 (ADR-0021 §2, §7): get-app-config also returns the pack
-- types customers can choose (the shown ones, in display order, with the
-- default) and the daily amounts per age group. packs.suggestions is already
-- a customer-visible setting.
-- =============================================================================
create or replace function public.get_customer_app_config()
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
    'packTypes', coalesce((
      select jsonb_agg(jsonb_build_object('code', t.code, 'name', t.name, 'days', t.days, 'isDefault', t.is_default,
                                          'suggestionsEnabled', t.suggestions_enabled) order by t.display_order)
      from public.day_pack_types t where t.is_visible), '[]'::jsonb),
    'nutritionTargets', coalesce((
      select jsonb_agg(jsonb_build_object('ageGroup', n.age_group, 'vegetablesG', n.vegetables_g, 'fruitG', n.fruit_g,
                                          'milkMl', n.milk_ml) order by n.age_group)
      from public.nutrition_targets n), '[]'::jsonb),
    'serverBusinessDate', public.current_business_date(),
    'serverTime', now());
$$;
