-- =============================================================================
-- Family members (release m2, M2-3; ADR-0019, M2 spec §3, decisions 64, 83, 92).
--
-- A customer's family: the account holder (Member 1, created with the profile)
-- and up to `family.max_members` people in all, each with an optional name and
-- an age group. Owner-only: customers read their own rows through RLS, staff
-- have no policy, and every write goes through the customer RPCs below. Audit
-- snapshots redact the name and age group. Members are deleted, not archived,
-- and the whole family goes when the account is anonymised.
-- =============================================================================

create type public.age_group as enum ('child', 'teen', 'adult');
comment on type public.age_group is 'Child 1–12, Teen 13–18, Adult above 18 years (decisions 83, 92).';

create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id),
  is_account_holder boolean not null default false,
  display_name text check (display_name is null or char_length(display_name) between 1 and 40),
  age_group public.age_group,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Only Member 1 may be without an age group, until the customer picks one.
  constraint household_members_age_group_required check (is_account_holder or age_group is not null)
);
comment on table public.household_members is
  'A customer''s family (ADR-0019): owner-only, written only by the customer RPCs, deleted with the account. Audit snapshots redact the name and age group.';
create unique index household_members_one_holder on public.household_members (user_id) where is_account_holder;
create index household_members_user_idx on public.household_members (user_id, created_at);

create trigger household_members_bump_version before insert or update on public.household_members
  for each row execute function private.bump_version();
create trigger household_members_immutable before update on public.household_members
  for each row execute function private.forbid_column_change('user_id', 'is_account_holder', 'created_at');
create trigger household_members_audit after insert or update or delete on public.household_members
  for each row execute function private.audit_row_change('id', 'display_name', 'age_group');

alter table public.household_members enable row level security;
revoke all on public.household_members from anon, authenticated;
grant select (id, user_id, is_account_holder, display_name, age_group, version, created_at, updated_at)
  on public.household_members to authenticated;
create policy household_members_select_own on public.household_members
  for select to authenticated using (user_id = (select auth.uid()));

-- Most members per account, Member 1 included (decision 64). Customer-visible
-- so the app can show "4 of 10".
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('family.max_members', '10', 'Most family members per account, Member 1 included (decision 64).', true)
on conflict (key) do nothing;

create function private.family_max_members()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(1, least(50, coalesce(
    (select case when jsonb_typeof(s.value) = 'number' then (s.value #>> '{}')::integer end
       from public.app_settings s where s.key = 'family.max_members'),
    10)));
$$;
revoke all on function private.family_max_members() from public, anon, authenticated;

create function private.household_member_json(p public.household_members)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p.id,
    'isAccountHolder', p.is_account_holder,
    'displayName', p.display_name,
    'ageGroup', p.age_group,
    'version', p.version,
    'createdAt', p.created_at);
$$;
revoke all on function private.household_member_json(public.household_members) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Member 1 with every customer profile, and the family goes with the account.
-- -----------------------------------------------------------------------------
create function private.household_on_profile_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.household_members (user_id, is_account_holder) values (new.id, true)
  on conflict (user_id) where is_account_holder do nothing;
  return null;
end;
$$;
revoke all on function private.household_on_profile_created() from public, anon, authenticated;
create trigger profiles_household_member_one after insert on public.profiles
  for each row execute function private.household_on_profile_created();

-- Account deletion (decision 46): the family is deleted with the account.
create function private.household_on_anonymise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.anonymised_at is not null and old.anonymised_at is null then
    delete from public.household_members where user_id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function private.household_on_anonymise() from public, anon, authenticated;
create trigger profiles_household_anonymise after update of anonymised_at on public.profiles
  for each row execute function private.household_on_anonymise();

-- Customers who signed up before M2-3 get their Member 1 now.
insert into public.household_members (user_id, is_account_holder)
select p.id, true from public.profiles p where p.anonymised_at is null
on conflict (user_id) where is_account_holder do nothing;

-- -----------------------------------------------------------------------------
-- Customer RPCs (the save-family-member and remove-family-member functions).
-- -----------------------------------------------------------------------------

-- Adds a member (p_member_id null) or changes one (row version required). The
-- age group is required on every save; Member 1 gets one the first time.
create function public.customer_save_household_member(
  p_member_id uuid,
  p_expected_version integer,
  p_display_name text,
  p_age_group public.age_group,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_name text;
  v_max integer;
  v_row public.household_members%rowtype;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(btrim(p_request_id), 128), true); end if;
  v_name := private.clean_text(p_display_name, 'displayName', 1, 40, false);
  if p_age_group is null then
    raise exception 'choose an age group' using errcode = 'PT422', detail = 'ageGroup';
  end if;
  -- One save at a time per customer, so two adds can't pass the limit together.
  perform 1 from public.profiles where id = v_uid and anonymised_at is null for update;
  if not found then raise exception 'not authorized' using errcode = 'PT403'; end if;

  if p_member_id is null then
    v_max := private.family_max_members();
    if (select count(*) from public.household_members where user_id = v_uid) >= v_max then
      raise exception 'you can add up to % family members', v_max using errcode = 'PT409', detail = 'family_full';
    end if;
    insert into public.household_members (user_id, display_name, age_group)
    values (v_uid, v_name, p_age_group)
    returning * into v_row;
  else
    select * into v_row from public.household_members where id = p_member_id and user_id = v_uid for update;
    if v_row.id is null then raise exception 'family member not found' using errcode = 'PT404'; end if;
    if p_expected_version is null or v_row.version <> p_expected_version then
      raise exception 'version_conflict' using errcode = 'PT409', hint = 'Reload and try again.';
    end if;
    update public.household_members set display_name = v_name, age_group = p_age_group
    where id = p_member_id
    returning * into v_row;
  end if;
  return private.household_member_json(v_row);
end;
$$;

-- Deletes a member. Member 1 is the account holder and can't be removed.
create function public.customer_remove_household_member(
  p_member_id uuid,
  p_expected_version integer,
  p_request_id text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_customer();
  v_row public.household_members%rowtype;
begin
  if p_request_id is not null then perform set_config('app.request_id', left(btrim(p_request_id), 128), true); end if;
  select * into v_row from public.household_members where id = p_member_id and user_id = v_uid for update;
  if v_row.id is null then raise exception 'family member not found' using errcode = 'PT404'; end if;
  if v_row.is_account_holder then
    raise exception 'Member 1 is you and can''t be removed' using errcode = 'PT409', detail = 'account_holder';
  end if;
  if p_expected_version is null or v_row.version <> p_expected_version then
    raise exception 'version_conflict' using errcode = 'PT409', hint = 'Reload and try again.';
  end if;
  delete from public.household_members where id = p_member_id;
  return jsonb_build_object('id', p_member_id, 'removed', true);
end;
$$;

revoke all on function public.customer_save_household_member(uuid, integer, text, public.age_group, text) from public, anon;
grant execute on function public.customer_save_household_member(uuid, integer, text, public.age_group, text) to authenticated;
revoke all on function public.customer_remove_household_member(uuid, integer, text) from public, anon;
grant execute on function public.customer_remove_household_member(uuid, integer, text) to authenticated;
