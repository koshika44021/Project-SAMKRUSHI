-- M2-6 step 6.1 (ADR-0022 §6): the wallet ledger and its balance, staff credits and payouts
-- (decisions 80, 81), the deletion blocker (decision 82), the wallet-check job and the
-- customer reads for staff. DEV synthetic data.
begin;
\ir _helpers.psql
select * from no_plan();

create temporary table ctx (key text primary key, val jsonb);
grant select on ctx to authenticated;
create function tests.uid(p_key text) returns uuid language sql stable as
  $$ select (val #>> '{}')::uuid from ctx where key = p_key $$;
create function tests.put(p_key text, p_val jsonb) returns void language sql as
  $$ insert into ctx values (p_key, p_val) on conflict (key) do update set val = excluded.val $$;
grant execute on function tests.uid(text) to authenticated;

select tests.put('cust', to_jsonb(tests.create_user('w28-cust', '{customer}', false)));
select tests.put('other', to_jsonb(tests.create_user('w28-other', '{customer}', false)));
select tests.put('fin', to_jsonb(tests.create_user('w28-fin', '{finance_admin}', true)));
select tests.put('super', to_jsonb(tests.create_user('w28-super', '{super_admin}', true)));
select tests.put('ops', to_jsonb(tests.create_user('w28-ops', '{operations_admin}', true)));
select tests.put('support', to_jsonb(tests.create_user('w28-support', '{support_agent}', true)));
select tests.put('viewer', to_jsonb(tests.create_user('w28-viewer', '{viewer}', true)));
select tests.put('gone', to_jsonb(tests.create_user('w28-gone', '{customer}', false)));
insert into public.profiles (id, full_name, phone_e164) values
  (tests.uid('cust'), 'W28 Customer (DEV)', '+919900002801'),
  (tests.uid('other'), 'W28 Other (DEV)', '+919900002802');
-- A deleted account: the profile is anonymised.
insert into public.profiles (id, full_name, phone_e164, anonymised_at) values (tests.uid('gone'), null, null, now());

-- As one user: the SQLSTATE of a statement ('00000' when it succeeds).
create function tests.state_as(p_key text, p_sql text) returns text language plpgsql as $$
declare v text;
begin
  perform tests.authenticate_as(tests.uid(p_key));
  v := tests.sqlstate_of(p_sql);
  perform tests.clear_authentication();
  return v;
end;
$$;
create function tests.adjust(p_key text, p_kind text, p_amount bigint, p_version integer, p_reason text default 'W28 test')
returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform tests.authenticate_as(tests.uid(p_key));
  v := public.admin_adjust_wallet(tests.uid('cust'), p_kind, p_amount, p_version, p_reason, 'w28-request');
  perform tests.clear_authentication();
  return v;
end;
$$;
create function tests.balance() returns bigint language sql stable as
  $$ select coalesce((select balance_paise from public.wallets where user_id = tests.uid('cust')), 0) $$;
create function tests.version() returns integer language sql stable as
  $$ select coalesce((select version from public.wallets where user_id = tests.uid('cust')), 0) $$;

-- ------------------------------------------------------------------- schema
select has_table('public', 'wallets', 'wallets exists');
select has_table('public', 'wallet_entries', 'wallet_entries exists');
select ok((select relrowsecurity from pg_class where oid = 'public.wallets'::regclass), 'wallets has RLS');
select ok((select relrowsecurity from pg_class where oid = 'public.wallet_entries'::regclass), 'wallet_entries has RLS');
select ok(not has_table_privilege('authenticated', 'public.wallet_entries', 'insert'), 'clients cannot insert entries');
select ok(not has_table_privilege('service_role', 'public.wallet_entries', 'insert'), 'the service role cannot insert entries');
select ok(not has_table_privilege('authenticated', 'public.wallets', 'update'), 'clients cannot change balances');

-- ------------------------------------------------------------ staff credits
select is(tests.state_as('ops', $$select public.admin_adjust_wallet(tests.uid('cust'), 'credit', 6400, 0, 'W28 ops', null)$$),
  'PT403', 'operations cannot adjust a wallet');
select is(tests.state_as('support', $$select public.admin_adjust_wallet(tests.uid('cust'), 'credit', 6400, 0, 'W28 support', null)$$),
  'PT403', 'support cannot adjust a wallet');
select is(tests.state_as('viewer', $$select public.admin_adjust_wallet(tests.uid('cust'), 'credit', 6400, 0, 'W28 viewer', null)$$),
  'PT403', 'the viewer cannot adjust a wallet');
select is(tests.state_as('cust', $$select public.admin_adjust_wallet(tests.uid('cust'), 'credit', 6400, 0, 'W28 self', null)$$),
  'PT403', 'a customer cannot credit their own wallet');
select is(tests.state_as('fin', $$select public.admin_adjust_wallet(tests.uid('cust'), 'credit', 6400, 0, 'x', null)$$),
  'PT422', 'a credit needs a reason');
select is(tests.state_as('fin', $$select public.admin_adjust_wallet(tests.uid('cust'), 'credit', 0, 0, 'W28 zero', null)$$),
  'PT422', 'a credit needs an amount');
select is(tests.state_as('fin', $$select public.admin_adjust_wallet(tests.uid('cust'), 'gift', 6400, 0, 'W28 kind', null)$$),
  'PT422', 'only credits and payouts');
select is(tests.state_as('fin', $$select public.admin_adjust_wallet(tests.uid('cust'), 'credit', 6400, 3, 'W28 stale', null)$$),
  'PT409', 'a stale wallet version is refused');
select is(tests.state_as('fin', $$select public.admin_adjust_wallet(tests.uid('fin'), 'credit', 6400, 0, 'W28 staff', null)$$),
  'PT404', 'only customers have wallets');
select is(tests.state_as('fin', $$select public.admin_adjust_wallet(tests.uid('gone'), 'credit', 6400, 0, 'W28 deleted', null)$$),
  'PT409', 'a deleted account cannot be adjusted');

select is((tests.adjust('fin', 'credit', 6400, 0, 'Customer was not reachable at 6:52 AM') ->> 'balancePaise')::bigint, 6400::bigint,
  'finance adds a ₹64 credit to a customer without a wallet (version 0)');
select is(tests.balance(), 6400::bigint, 'the balance is ₹64');
select results_eq(
  $$select kind::text, amount_paise, balance_after_paise, reason, created_by, request_id
    from public.wallet_entries where user_id = tests.uid('cust')$$,
  $$values ('staff_credit', 6400::bigint, 6400::bigint, 'Customer was not reachable at 6:52 AM', tests.uid('fin'), 'w28-request')$$,
  'the entry keeps the kind, amount, balance after, reason, actor and request id');
select ok(exists (select 1 from public.audit_logs where entity_type = 'wallet_entries' and reason = 'Customer was not reachable at 6:52 AM'),
  'the credit is in the audit history with its reason');

select is((tests.adjust('super', 'credit', 3400, tests.version()) ->> 'balancePaise')::bigint, 9800::bigint,
  'super_admin adds a credit too');

-- ------------------------------------------------------------------ payouts
select is(tests.state_as('fin', format($$select public.admin_adjust_wallet(tests.uid('cust'), 'payout', 9900, %s, 'W28 too much', null)$$, tests.version())),
  'PT422', 'a payout cannot exceed the balance');
select is((tests.adjust('fin', 'payout', 9800, tests.version(), 'Paid by UPI before the deletion') ->> 'balancePaise')::bigint, 0::bigint,
  'finance records a payout of the whole balance');
select results_eq(
  $$select kind::text, amount_paise, balance_after_paise from public.wallet_entries
    where user_id = tests.uid('cust') order by created_at$$,
  $$values ('staff_credit', 6400::bigint, 6400::bigint), ('staff_credit', 3400::bigint, 9800::bigint), ('payout', -9800::bigint, 0::bigint)$$,
  'the ledger is a running balance: +₹64, +₹34, −₹98');

-- --------------------------------------------------------- posting rules
select is(tests.sqlstate_of($$select private.wallet_post(tests.uid('cust'), 'order_payment', -100)$$), 'PT409',
  'a debit below zero is refused');
select is(tests.sqlstate_of($$select private.wallet_post(tests.uid('cust'), 'order_payment', 100)$$), '23514',
  'a payment entry must be a debit');
select is(tests.sqlstate_of($$select private.wallet_post(tests.uid('cust'), 'staff_credit', 100)$$), '23514',
  'a staff credit needs a reason');
select is((private.wallet_post(tests.uid('cust'), 'milk_day_cancelled', 6400)).balance_after_paise, 6400::bigint,
  'a cancelled milk day credits the wallet');
select is(tests.sqlstate_of($$select private.wallet_post(tests.uid('cust'), 'milk_day_cancelled', -100)$$), '23514',
  'a cancelled day must be a credit');
select is((private.wallet_post(tests.uid('cust'), 'milk_payment', -6400)).balance_after_paise, 0::bigint,
  'a booking can use the whole balance');

-- ---------------------------------------------------------- append-only
select is(tests.sqlstate_of($$update public.wallet_entries set amount_paise = 1 where user_id = tests.uid('cust')$$), '42501',
  'entries cannot be changed, even by the owner role');
select is(tests.sqlstate_of($$delete from public.wallet_entries where user_id = tests.uid('cust')$$), '42501',
  'entries cannot be deleted');
select is(tests.sqlstate_of($$delete from public.wallets where user_id = tests.uid('cust')$$), '42501',
  'wallets cannot be deleted');

-- ---------------------------------------------------------- visibility
select is(tests.visible_rows(tests.uid('cust'), 'wallet_entries'), 5::bigint, 'the customer reads their own entries');
select is(tests.visible_rows(tests.uid('other'), 'wallet_entries'), 0::bigint, 'another customer reads none');
select ok(tests.visible_rows(tests.uid('fin'), 'wallet_entries') >= 5, 'finance reads every wallet');
select is(tests.visible_rows(tests.uid('ops'), 'wallets'), 0::bigint, 'operations reads no wallet rows directly');

-- ------------------------------------------------------------ staff reads
select is(tests.state_as('ops', $$select public.admin_list_wallets()$$), 'PT403', 'operations cannot list wallets');
select is(tests.state_as('ops', $$select public.admin_get_wallet(tests.uid('cust'))$$), 'PT403', 'operations cannot open a ledger');
select tests.authenticate_as(tests.uid('fin'));
select ok((public.admin_list_wallets('W28 Customer') -> 'items' -> 0 ->> 'userId')::uuid = tests.uid('cust'),
  'finance finds the customer by name');
select is((public.admin_list_wallets('2801') -> 'items' -> 0 ->> 'balancePaise')::bigint, 0::bigint,
  'and by the last digits of the phone, with the balance');
select is(jsonb_array_length(public.admin_get_wallet(tests.uid('cust')) -> 'entries'), 5, 'the ledger lists every entry');
select is(public.admin_get_wallet(tests.uid('cust')) -> 'entries' -> 0 ->> 'kind', 'milk_payment', 'newest first');
select is(public.admin_get_wallet(tests.uid('cust')) -> 'entries' -> 2 ->> 'actorName', 'Test w28-fin', 'staff entries name the actor');
select tests.clear_authentication();

-- Customers list and detail (designs 03, 04).
select tests.authenticate_as(tests.uid('ops'));
select is(public.admin_get_customer(tests.uid('cust')) -> 'wallet' ->> 'balancePaise', '0', 'operations sees the balance on the customer');
select is(jsonb_array_length(public.admin_get_customer(tests.uid('cust')) -> 'wallet' -> 'entries'), 3, 'with the 3 newest entries');
select ok(not (public.admin_get_customer(tests.uid('cust')) -> 'wallet' -> 'entries' -> 0 ? 'reason'), 'but no staff reasons');
select tests.clear_authentication();
select private.wallet_post(tests.uid('other'), 'milk_day_cancelled', 3400);
select tests.authenticate_as(tests.uid('support'));
select ok((public.admin_list_customers(null, 1, 100, 'wallet') -> 'items') @> jsonb_build_array(jsonb_build_object('id', tests.uid('other'), 'walletPaise', 3400)),
  'the wallet filter lists a customer with a balance');
select ok(not ((public.admin_list_customers(null, 1, 100, 'wallet') -> 'items') @> jsonb_build_array(jsonb_build_object('id', tests.uid('cust')))),
  'and leaves out a customer at ₹0');
select ok((public.admin_list_customers(null, 1, 100, 'wallet') -> 'summary' ->> 'walletPaise')::bigint >= 3400, 'the summary adds the balances');
select is(tests.sqlstate_of($$select public.admin_list_customers(null, 1, 10, 'milk')$$), 'PT422', 'an unknown filter is refused');
select tests.clear_authentication();

-- ------------------------------------------------------ deletion (decision 82)
select is(private.deletion_blockers(tests.uid('other')), '["wallet_balance"]'::jsonb, 'money in the wallet blocks a deletion');
select is(private.deletion_blockers(tests.uid('cust')), '[]'::jsonb, 'a wallet at ₹0 does not');
select tests.authenticate_as(tests.uid('other'));
select is(public.customer_account_deletion_status() -> 'blockers', '["wallet_balance"]'::jsonb,
  'the app is told why (decision 82)');
select tests.clear_authentication();

-- ------------------------------------------------------------- wallet-check
-- Runs already in the local database are left out (their wallets are real dev data).
create temporary table runs_before as select id from public.scheduled_job_runs where job_name = 'wallet-check';
select is(private.check_wallets() ->> 'mismatched', '0', 'every balance matches its ledger');
select ok(exists (select 1 from public.scheduled_job_runs r where r.job_name = 'wallet-check' and r.status = 'succeeded'
                    and r.id not in (select id from runs_before)), 'the run succeeds');
update public.wallets set balance_paise = balance_paise + 100 where user_id = tests.uid('other');
select is(private.check_wallets() ->> 'mismatched', '1', 'a balance that differs is found');
select ok(exists (select 1 from public.scheduled_job_runs r where r.job_name = 'wallet-check' and r.status = 'failed'
                    and r.error = '1 wallet balance differs from the ledger' and r.id not in (select id from runs_before)),
  'the run fails, so System health shows it');
select ok(exists (select 1 from cron.job where jobname = 'samkrushi-wallet-check' and schedule = '17 * * * *'), 'the job runs hourly');

select * from finish();
rollback;
