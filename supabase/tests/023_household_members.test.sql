-- M2-3 (ADR-0019): family members. Member 1 with the profile, owner-only
-- reads, no direct writes, the customer RPCs (age group, names, versions, the
-- limit, Member 1 can't be removed), staff and anon see nothing, redacted
-- audit, the app config limit, deletion with the account. DEV data only.
begin;
\ir _helpers.psql
select * from no_plan();
create temporary table actors (label text primary key, user_id uuid);
create temporary table ctx (key text primary key, val jsonb);
grant select on actors to authenticated, service_role, anon;
grant select, insert, update on ctx to authenticated, service_role;
create function tests.uid(p_label text) returns uuid language sql stable as
  $$ select user_id from actors where label = p_label $$;
create function tests.ctx(p_key text) returns jsonb language sql stable as $$ select val from ctx where key = p_key $$;
create function tests.put(p_key text, p_val jsonb) returns void language sql as
  $$ insert into ctx values (p_key, p_val) on conflict (key) do update set val = excluded.val $$;
grant execute on all functions in schema tests to authenticated, service_role, anon;
insert into actors values
  ('cust',    tests.create_user('fam-cust', '{customer}', false)),
  ('cust2',   tests.create_user('fam-cust2', '{customer}', false)),
  ('super',   tests.create_user('fam-super', '{super_admin}', true)),
  ('support', tests.create_user('fam-support', '{support_agent}', true));
-- Phone sign-up creates the profile, and the profile creates Member 1.
insert into public.profiles (id, phone_e164) values
  (tests.uid('cust'), '+919999970001'), (tests.uid('cust2'), '+919999970002');

-- ------------------------------------------------------------------ Member 1
select is((select count(*)::int from public.household_members where user_id = tests.uid('cust') and is_account_holder), 1,
  'a new customer profile gets Member 1');
select is((select age_group from public.household_members where user_id = tests.uid('cust') and is_account_holder),
  null::public.age_group, 'Member 1 has no age group until the customer picks one');
select is((select count(*)::int from public.profiles p
            where p.anonymised_at is null
              and not exists (select 1 from public.household_members h where h.user_id = p.id and h.is_account_holder)), 0,
  'every customer profile has its Member 1');
select throws_ok(
  $$insert into public.household_members (user_id, is_account_holder) values ((select user_id from actors where label = 'cust'), true)$$,
  '23505', null, 'one account holder per customer');
select throws_ok(
  $$insert into public.household_members (user_id) values ((select user_id from actors where label = 'cust'))$$,
  '23514', null, 'only Member 1 may be without an age group');

-- ------------------------------------------------------- the customer saves
select tests.authenticate_as(tests.uid('cust'));
select tests.put('m1', public.customer_save_household_member(
  (select id from public.household_members where is_account_holder), 1, '  Priya  ', 'adult'));
select is(tests.ctx('m1') ->> 'ageGroup', 'adult', 'Member 1 picks an age group');
select is(tests.ctx('m1') ->> 'displayName', 'Priya', 'names are trimmed');
select is((tests.ctx('m1') ->> 'version')::int, 2, 'the row version moves on');
select is((tests.ctx('m1') ->> 'isAccountHolder')::boolean, true, 'and it is still the account holder');

select tests.put('kid', public.customer_save_household_member(null, null, null, 'child'));
select is(tests.ctx('kid') ->> 'displayName', null, 'the name is optional (the app shows Member N)');
select is(tests.ctx('kid') ->> 'ageGroup', 'child', 'a member is added with an age group');
select is((tests.ctx('kid') ->> 'isAccountHolder')::boolean, false, 'an added member is not the account holder');
select tests.put('teen', public.customer_save_household_member(null, null, 'Ravi   Kumar', 'teen'));
select is(tests.ctx('teen') ->> 'displayName', 'Ravi Kumar', 'inner spaces collapse to one');
select is((select count(*)::int from public.household_members), 3, 'the customer reads their own three members');

select throws_ok($$select public.customer_save_household_member(null, null, 'X', null)$$,
  'PT422', 'choose an age group', 'the age group is required');
select throws_ok(format($$select public.customer_save_household_member(null, null, %L, 'adult')$$, repeat('a', 41)),
  'PT422', null, 'names are at most 40 characters');
select throws_ok(format($$select public.customer_save_household_member(%L, 99, null, 'teen')$$, tests.ctx('kid') ->> 'id'),
  'PT409', 'version_conflict', 'a stale version is refused');
select lives_ok(format($$select public.customer_save_household_member(%L, 1, 'Anu', 'teen')$$, tests.ctx('kid') ->> 'id'),
  'a member can be renamed and change age group');
select is((select age_group::text from public.household_members where id = (tests.ctx('kid') ->> 'id')::uuid), 'teen',
  'the change is saved');

select throws_ok($$update public.household_members set display_name = 'Hacked'$$, '42501', null,
  'customers cannot update rows directly');
select throws_ok($$insert into public.household_members (user_id, age_group) values (auth.uid(), 'adult')$$, '42501', null,
  'customers cannot insert rows directly');
select throws_ok($$delete from public.household_members$$, '42501', null, 'customers cannot delete rows directly');

select throws_ok(format($$select public.customer_remove_household_member(%L, 2)$$, tests.ctx('m1') ->> 'id'),
  'PT409', 'Member 1 is you and can''t be removed', 'Member 1 cannot be removed');
select throws_ok(format($$select public.customer_remove_household_member(%L, 99)$$, tests.ctx('teen') ->> 'id'),
  'PT409', 'version_conflict', 'removing needs the current version');
select is(public.customer_remove_household_member((tests.ctx('teen') ->> 'id')::uuid, 1) ->> 'removed', 'true',
  'a member is removed');
select is((select count(*)::int from public.household_members), 2, 'and is gone');
select tests.clear_authentication();

-- ------------------------------------------- other customers, staff and anon
select tests.authenticate_as(tests.uid('cust2'));
select is((select count(*)::int from public.household_members), 1, 'another customer reads only their own Member 1');
select is((select count(*)::int from public.household_members where user_id = tests.uid('cust')), 0,
  'and none of the first customer''s family');
select throws_ok(format($$select public.customer_save_household_member(%L, 2, 'Mine', 'adult')$$, tests.ctx('kid') ->> 'id'),
  'PT404', null, 'nor can change it');
select throws_ok(format($$select public.customer_remove_household_member(%L, 2)$$, tests.ctx('kid') ->> 'id'),
  'PT404', null, 'nor remove it');
select tests.clear_authentication();

select tests.authenticate_as(tests.uid('super'));
select is((select count(*)::int from public.household_members), 0, 'super admin reads no family data');
select throws_ok($$select public.customer_save_household_member(null, null, null, 'adult')$$, 'PT403', null,
  'staff cannot use the customer RPCs');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('support'));
select is((select count(*)::int from public.household_members), 0, 'support reads no family data');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.household_members$$, '42501', null, 'anon has no access to the table');
select throws_ok($$select public.customer_save_household_member(null, null, null, 'adult')$$, '42501', null,
  'anon cannot call the RPCs');
select tests.clear_authentication();

-- ------------------------------------------------------------------ the limit
update public.app_settings set value = '3' where key = 'family.max_members';
select tests.authenticate_as(tests.uid('cust'));
select lives_ok($$select public.customer_save_household_member(null, null, null, 'adult')$$,
  'the third member fits a limit of 3 (Member 1 counts)');
select throws_ok($$select public.customer_save_household_member(null, null, null, 'adult')$$,
  'PT409', 'you can add up to 3 family members', 'a fourth is refused');
select lives_ok(format($$select public.customer_save_household_member(%L, 2, 'Anu', 'child')$$, tests.ctx('kid') ->> 'id'),
  'members can still be changed at the limit');
select tests.clear_authentication();
update public.app_settings set value = '10' where key = 'family.max_members';

-- ------------------------------------------------ app config, audit, deletion
select tests.authenticate_as_service_role();
select is(public.get_customer_app_config() #>> '{settings,family.max_members}', '10',
  'the app config carries the member limit');
select tests.clear_authentication();

select is((select count(*)::int from public.audit_logs
            where entity_type = 'household_members' and entity_id = tests.ctx('kid') ->> 'id'), 3,
  'adding and changing a member are audited');
select ok((select bool_and(after_data ->> 'age_group' = '[redacted]' and after_data::text not like '%Anu%'
                           and coalesce(before_data::text, '') not like '%Anu%')
             from public.audit_logs where entity_type = 'household_members' and entity_id = tests.ctx('kid') ->> 'id'),
  'audit snapshots redact the name and age group');
select is((select count(*)::int from public.audit_logs
            where entity_type = 'household_members' and entity_id = tests.ctx('teen') ->> 'id'
              and action = 'household_members.delete'), 1,
  'a removal is audited');

select lives_ok($$select private.anonymise_customer((select user_id from actors where label = 'cust'))$$,
  'the account is anonymised (account deletion)');
select is((select count(*)::int from public.household_members where user_id = tests.uid('cust')), 0,
  'the family is deleted with the account');
select is((select count(*)::int from public.household_members where user_id = tests.uid('cust2')), 1,
  'other families stay');

select * from finish();
rollback;
