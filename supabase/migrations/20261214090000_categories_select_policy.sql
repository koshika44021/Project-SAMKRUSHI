-- =============================================================================
-- One SELECT policy per role on public.categories. The catalog migration's
-- categories_select (staff who read the catalog) and the customer browse
-- migration's categories_public_select (anyone, active categories) were both
-- permissive SELECT policies for `authenticated`, which the database advisor
-- reports as multiple_permissive_policies (CI runs it with --fail-on warn).
-- Access doesn't change: anyone may read active categories, and staff who read
-- the catalog also see inactive ones.
-- =============================================================================

drop policy categories_public_select on public.categories;
drop policy categories_select on public.categories;

create policy categories_anon_select on public.categories
  for select to anon using (is_active);

create policy categories_select on public.categories
  for select to authenticated using (is_active or (select private.can_read_catalog()));
