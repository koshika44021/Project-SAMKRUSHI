-- M2-4 nutrient values (ADR-0020): the IFCT reference table and product
-- nutrition (RLS, no client writes), the admin RPCs (roles, versions, values
-- copied from IFCT, label values checked, approval with a reason, a draft
-- takes values out of the app), the weight of piece and bunch sizes, audit.
-- DEV data only.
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
  ('super',    tests.create_user('nut-super', '{super_admin}', true)),
  ('ops',      tests.create_user('nut-ops', '{operations_admin}', true)),
  ('finance',  tests.create_user('nut-finance', '{finance_admin}', true)),
  ('viewer',   tests.create_user('nut-viewer', '{viewer}', true)),
  ('dispatch', tests.create_user('nut-dispatch', '{dispatch_admin}', true)),
  ('cust',     tests.create_user('nut-cust', '{customer}', false));

-- Fixtures: a mass product with one size, a bunch product with one size, two IFCT foods.
insert into public.categories (id, code, name) values ('00000000-0000-0000-0000-00000000c024', 'nut-cat', 'NUT DEV Category');
insert into public.products (id, product_code, category_id, name, slug, base_unit, is_listable) values
  ('00000000-0000-0000-0000-00000000a241', 'NUT-TOMATO', '00000000-0000-0000-0000-00000000c024', 'NUT Tomato (DEV)', 'nut-tomato', 'kg', true),
  ('00000000-0000-0000-0000-00000000a242', 'NUT-SPINACH', '00000000-0000-0000-0000-00000000c024', 'NUT Spinach (DEV)', 'nut-spinach', 'bunch', true);
insert into public.product_skus (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise) values
  ('00000000-0000-0000-0000-00000000b241', '00000000-0000-0000-0000-00000000a241', 'NUT-TOMATO-500G', '500 g', 0.5, 'pack', 100),
  ('00000000-0000-0000-0000-00000000b242', '00000000-0000-0000-0000-00000000a242', 'NUT-SPINACH-1B', '1 bunch', 1, 'pack', 100);
insert into public.ifct_foods (code, name, food_group, energy_kj, protein_g, fat_g, carbohydrate_g, fibre_g,
  calcium_mg, iron_mg, magnesium_mg, potassium_mg, vitamin_c_mg, folate_ug, beta_carotene_ug, data_version) values
  ('Z241', 'NUT tomato food', 'Other Vegetables', 79, 0.76, 0.25, 3.2, 1.58, 8.9, 0.22, 11.86, 167, 25.27, 15.4, 1513, 'NUT test data'),
  ('Z242', 'NUT spinach food', 'Green Leafy Vegetables', 102, 2.14, 0.64, 2.05, 2.38, 82.29, 2.95, 86.97, 625, 30.28, 142, 2605, 'NUT test data');

-- ------------------------------------------------------------------ schema
select has_table('public', 'ifct_foods', 'ifct_foods exists');
select has_table('public', 'product_nutrition', 'product_nutrition exists');
select has_column('public', 'product_skus', 'approx_net_grams', 'sizes have an approximate weight column');
select is((select relrowsecurity from pg_class where oid = 'public.ifct_foods'::regclass), true, 'ifct_foods has RLS');
select is((select relrowsecurity from pg_class where oid = 'public.product_nutrition'::regclass), true, 'product_nutrition has RLS');
select is((select count(*)::int from pg_trigger where tgrelid = 'public.product_nutrition'::regclass
            and tgname = 'product_nutrition_audit'), 1, 'product_nutrition is audited');
select throws_ok(
  $$insert into public.ifct_foods (code, name, food_group, energy_kj, protein_g, fat_g, carbohydrate_g, fibre_g, calcium_mg,
      iron_mg, magnesium_mg, potassium_mg, vitamin_c_mg, folate_ug, beta_carotene_ug, data_version)
    values ('bad', 'X', 'X', 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 'X')$$,
  '23514', null, 'IFCT codes look like C033');
select throws_ok(
  $$insert into public.product_nutrition (product_id, source, data_version)
    values ('00000000-0000-0000-0000-00000000a241', 'ifct_2017', 'X')$$,
  '23514', null, 'IFCT values name their IFCT food');
select throws_ok(
  $$insert into public.product_nutrition (product_id, source, data_version, status)
    values ('00000000-0000-0000-0000-00000000a241', 'supplier_label', 'X', 'approved')$$,
  '23514', null, 'approved values carry the approval time and reason');
select throws_ok(
  $$update public.product_skus set approx_net_grams = 500 where id = '00000000-0000-0000-0000-00000000b241'$$,
  '23514', null, 'a mass size has no approximate weight');
select lives_ok(
  $$update public.product_skus set approx_net_grams = 250 where id = '00000000-0000-0000-0000-00000000b242'$$,
  'a bunch size can have one');
update public.product_skus set approx_net_grams = null where id = '00000000-0000-0000-0000-00000000b242';

-- ------------------------------------------------------- save from IFCT
select tests.authenticate_as(tests.uid('ops'));
select tests.put('t1', public.admin_save_product_nutrition(
  '00000000-0000-0000-0000-00000000a241', null, 'ifct_2017', 'Z241', null, 'Matched to the IFCT food', 'req-nut-1'));
select is(tests.ctx('t1') ->> 'status', 'draft', 'a new match is a draft');
select is((tests.ctx('t1') ->> 'version')::int, 1, 'the first save is version 1');
select is((select energy_kcal from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  18.9::numeric, 'energy is kJ ÷ 4.184, to one decimal (79 kJ → 18.9 kcal)');
select is((select vitamin_c_mg from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  25.27::numeric, 'values are copied from the IFCT food');
select is((select beta_carotene_ug from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  1513.0::numeric, 'β-carotene is copied in µg');
select is((select vitamin_b12_ug from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  null::numeric, 'vitamin B12 is not in IFCT 2017, so it is not reported');
select is((select data_version from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  'NUT test data', 'the IFCT data version is kept');
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a241', null, 'ifct_2017', 'Z241', null, 'Again', null)$$,
  'PT409', 'version_conflict', 'saving over existing values needs their version');
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a241', 1, 'ifct_2017', 'Z999', null, 'Unknown food', null)$$,
  'PT422', 'Choose an IFCT food', 'the IFCT food must exist');
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a241', 1, 'guess', null, null, 'Bad source', null)$$,
  'PT422', 'Choose IFCT 2017 or the supplier label', 'the source is checked');
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a241', 1, 'ifct_2017', 'Z241', null, 'x', null)$$,
  'PT422', null, 'a reason of at least 3 characters is required');
select throws_ok($$select public.admin_save_product_nutrition(gen_random_uuid(), null, 'ifct_2017', 'Z241', null, 'No product', null)$$,
  'PT404', 'product not found', 'the product must exist');
select throws_ok($$update public.product_nutrition set status = 'approved', approved_at = now(), approval_reason = 'Hacked'$$,
  '42501', null, 'staff cannot change values directly');

-- ------------------------------------------------------------ approval
select throws_ok($$select public.admin_approve_product_nutrition('00000000-0000-0000-0000-00000000a241', 1, '', null)$$,
  'PT422', null, 'approving needs a reason');
select throws_ok($$select public.admin_approve_product_nutrition('00000000-0000-0000-0000-00000000a241', 7, 'Checked', null)$$,
  'PT409', 'version_conflict', 'approving needs the current version');
select tests.put('t2', public.admin_approve_product_nutrition(
  '00000000-0000-0000-0000-00000000a241', 1, 'Checked against the IFCT 2017 PDF', 'req-nut-2'));
select is(tests.ctx('t2') ->> 'status', 'approved', 'the values are approved');
select is((tests.ctx('t2') ->> 'version')::int, 2, 'approval moves the version on');
select is((select approved_by from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  tests.uid('ops'), 'the approver is recorded');
select is((select approval_reason from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  'Checked against the IFCT 2017 PDF', 'and the reason');
select throws_ok($$select public.admin_approve_product_nutrition('00000000-0000-0000-0000-00000000a241', 2, 'Again', null)$$,
  'PT409', 'These values are already approved', 'approved values are not approved twice');
select throws_ok($$select public.admin_approve_product_nutrition('00000000-0000-0000-0000-00000000a242', 1, 'Nothing yet', null)$$,
  'PT404', 'nutrition not found', 'a product without values cannot be approved');

-- A new draft over approved values takes them out of the app until approved again.
-- (Each call sets its own request id: the setting lasts for the whole test transaction.)
select tests.put('t3', public.admin_save_product_nutrition(
  '00000000-0000-0000-0000-00000000a241', 2, 'ifct_2017', 'Z242', null, 'Wrong food chosen before', 'req-nut-3'));
select is(tests.ctx('t3') ->> 'status', 'draft', 'saving over approved values makes a draft again');
select is((select approved_at from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  null::timestamptz, 'and clears the approval');
select is((select ifct_code from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a241'),
  'Z242', 'the new food is saved');
select tests.clear_authentication();

-- ------------------------------------------------------- supplier label
select tests.authenticate_as(tests.uid('super'));
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a242', null, 'supplier_label', null, '{"energyKcal": "24"}', 'From the label', null)$$,
  'PT422', 'Enter the protein from the label', 'label values need energy, protein, fat and carbohydrate');
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a242', null, 'supplier_label', null, '{"energyKcal": "24", "proteinG": "abc", "fatG": 0.6, "carbohydrateG": 2}', 'From the label', null)$$,
  'PT422', 'The protein value must be a number', 'label values must be numbers');
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a242', null, 'supplier_label', null, '{"energyKcal": "24", "proteinG": 2, "fatG": 0.6, "carbohydrateG": 2, "ironMg": 900}', 'From the label', null)$$,
  'PT422', 'The iron value can be at most 500', 'label values are range-checked');
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a242', null, 'supplier_label', null, '{"energyKcal": "24.25", "proteinG": 2, "fatG": 0.6, "carbohydrateG": 2}', 'From the label', null)$$,
  'PT422', 'The energy value has too many decimals', 'label values keep the stored precision');
select tests.put('s1', public.admin_save_product_nutrition(
  '00000000-0000-0000-0000-00000000a242', null, 'supplier_label', null,
  '{"energyKcal": "24", "proteinG": 2.1, "fatG": "0.6", "carbohydrateG": 2, "vitaminB12Ug": "", "calciumMg": null}',
  'Typed from the supplier label', null));
select is(tests.ctx('s1') ->> 'status', 'draft', 'label values are saved as a draft');
select is((select data_version from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a242'),
  'Supplier label', 'their source is the supplier label');
select is((select ifct_code from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a242'),
  null::text, 'label values name no IFCT food');
select is((select calcium_mg from public.product_nutrition where product_id = '00000000-0000-0000-0000-00000000a242'),
  null::numeric, 'empty label values are not reported');

-- ------------------------------------------------------------ weights
select throws_ok($$select public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b241', 1, 500, 'Weighed', null)$$,
  'PT422', 'This size is sold by weight, so its weight is already known', 'mass sizes need no weight');
select throws_ok($$select public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b242', 9, 250, 'Weighed', null)$$,
  'PT409', 'version_conflict', 'setting a weight needs the size version');
select throws_ok(format($$select public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b242', %s, 0, 'Weighed', null)$$,
    (select version from public.product_skus where id = '00000000-0000-0000-0000-00000000b242')),
  'PT422', null, 'the weight must be more than 0');
select throws_ok(format($$select public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b242', %s, 250.25, 'Weighed', null)$$,
    (select version from public.product_skus where id = '00000000-0000-0000-0000-00000000b242')),
  'PT422', null, 'the weight has at most one decimal');
select tests.put('w1', public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b242',
  (select version from public.product_skus where id = '00000000-0000-0000-0000-00000000b242'), 250, 'Weighed five bunches', 'req-nut-w1'));
select is((tests.ctx('w1') ->> 'approxNetGrams')::numeric, 250::numeric, 'a bunch size gets its weight');
select tests.put('w2', public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b242',
  (tests.ctx('w1') ->> 'version')::int, null, 'Weight was wrong', 'req-nut-w2'));
select is(tests.ctx('w2') ->> 'approxNetGrams', null, 'and it can be cleared');
select tests.clear_authentication();

-- ------------------------------------------------------------- roles
select tests.authenticate_as(tests.uid('finance'));
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a242', 1, 'ifct_2017', 'Z242', null, 'Finance tries', null)$$,
  'PT403', 'not authorized', 'finance_admin cannot save nutrient values');
select is((select count(*)::int from public.product_nutrition
            where product_id in ('00000000-0000-0000-0000-00000000a241', '00000000-0000-0000-0000-00000000a242')), 2,
  'finance_admin reads nutrient values (catalog view)');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('viewer'));
select throws_ok($$select public.admin_approve_product_nutrition('00000000-0000-0000-0000-00000000a242', 1, 'Viewer tries', null)$$,
  'PT403', 'not authorized', 'viewer cannot approve nutrient values');
select is((select count(*)::int from public.ifct_foods where code like 'Z24_'), 2, 'viewer reads IFCT foods (catalog view)');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('dispatch'));
select throws_ok($$select public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b242', 1, 250, 'Dispatch tries', null)$$,
  'PT403', 'not authorized', 'dispatch_admin cannot set weights');
select is((select count(*)::int from public.product_nutrition), 0, 'dispatch_admin reads no nutrient values');
select tests.clear_authentication();
select tests.authenticate_as(tests.uid('cust'));
select throws_ok($$select public.admin_save_product_nutrition('00000000-0000-0000-0000-00000000a242', 1, 'ifct_2017', 'Z242', null, 'Customer tries', null)$$,
  'PT403', 'not authorized', 'customers cannot save nutrient values');
select is((select count(*)::int from public.product_nutrition), 0, 'customers read no nutrient values directly');
select is((select count(*)::int from public.ifct_foods), 0, 'customers read no IFCT foods');
select tests.clear_authentication();
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.ifct_foods$$, '42501', null, 'anon cannot read IFCT foods');
select throws_ok($$select public.admin_set_sku_net_weight('00000000-0000-0000-0000-00000000b242', 1, 250, 'Anon tries', null)$$,
  '42501', null, 'anon cannot call the admin RPCs');
select tests.clear_authentication();

-- ------------------------------------------------------------- audit
select is((select count(*)::int from public.audit_logs
            where entity_type = 'product_nutrition' and entity_id = '00000000-0000-0000-0000-00000000a241'), 3,
  'every save and approval of the values is audited');
select is((select reason from public.audit_logs
            where entity_type = 'product_nutrition' and request_id = 'req-nut-2'), 'Checked against the IFCT 2017 PDF',
  'the approval reason is in the audit log');
select is((select (after_data ->> 'approx_net_grams')::numeric from public.audit_logs
            where entity_type = 'product_skus' and request_id = 'req-nut-w1'), 250::numeric,
  'weight changes are audited with their request id');

select * from finish();
rollback;
