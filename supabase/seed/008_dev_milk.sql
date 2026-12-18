-- =============================================================================
-- DEV-ONLY milk catalog (M2-6 step 6.2, ADR-0022 §2). NEVER load in staging or
-- production. Milk types, bottle sizes, prices, daily limits and the dairy are
-- open decisions (M2 spec §6.1): the product carries "(DEV)", and the prices
-- and limits are the placeholders of the approved designs (m2-admin 11, 12),
-- not proposals. `pnpm dev:storefront` uploads the photo; `pnpm dev:ifct`
-- matches the product to IFCT whole cow milk and gives the bottles DEV weights.
-- =============================================================================
insert into public.products
  (id, product_code, category_id, name, slug, description, base_unit, quantity_precision, kind, is_listable, display_order)
select '5eed0000-0000-4000-8001-000000000201', 'DEV-MILK-COW', c.id, 'Fresh cow milk (DEV)', 'dev-fresh-cow-milk',
       'DEV product · whole milk', 'ml', 0, 'milk', true, 10
from public.categories c
where c.code = 'milk'
on conflict (id) do nothing;

insert into public.product_skus
  (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise, min_order_packs, max_order_packs, order_step_packs, display_order)
values
  ('5eed0000-0000-4000-8002-000000000201', '5eed0000-0000-4000-8001-000000000201', 'DEV-MILK-COW-500',  '500 ml',  500, 'bottle',  3400, 1, null, 1,  500),
  ('5eed0000-0000-4000-8002-000000000202', '5eed0000-0000-4000-8001-000000000201', 'DEV-MILK-COW-1000', '1 L',    1000, 'bottle',  6400, 1, null, 1, 1000),
  ('5eed0000-0000-4000-8002-000000000203', '5eed0000-0000-4000-8001-000000000201', 'DEV-MILK-COW-2000', '2 L',    2000, 'bottle', 12400, 1, null, 1, 2000)
on conflict (id) do nothing;

-- DEV daily limits (bottles per date, all zones together; design 11).
insert into public.milk_size_limits (sku_id, daily_limit) values
  ('5eed0000-0000-4000-8002-000000000201', 150),
  ('5eed0000-0000-4000-8002-000000000202', 300),
  ('5eed0000-0000-4000-8002-000000000203', 150)
on conflict (sku_id) do nothing;

insert into public.product_images (id, product_id, storage_key, alt_text, is_primary, display_order)
values ('5eed0000-0000-4000-8004-000000000201', '5eed0000-0000-4000-8001-000000000201', 'dev/raw/milk-bottle.jpg',
        'Fresh cow milk (DEV)', true, 1)
on conflict (id) do nothing;
