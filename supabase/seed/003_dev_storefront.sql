-- =============================================================================
-- DEV-ONLY storefront catalog for the customer app designs (2026-12-01).
-- NEVER load in staging/production. Everything is SYNTHETIC:
--   * product names carry "(DEV)"; prices are placeholders, not proposals;
--   * category names/groups mirror the design mockups only (the launch
--     catalog is a founder decision);
--   * images are Wikimedia Commons photos from docs/ui/mockups/img (credits in
--     docs/ui/mockups/img/CREDITS.md), uploaded by `pnpm dev:storefront`.
-- Supply for these products is NOT seeded here (no suppliers/staff in seeds);
-- `pnpm dev:storefront` adds a DEV farmer and dated supply so they show up.
-- =============================================================================

-- Category groups (one level) ------------------------------------------------
insert into public.categories (id, code, name, display_order, image_storage_key) values
  ('5eed0000-0000-4000-8003-000000000001', 'vegetables', 'Vegetables', 10, 'dev/cut/tomato.png'),
  ('5eed0000-0000-4000-8003-000000000002', 'fruits',     'Fruits',     20, 'dev/cut/mango.png')
on conflict (id) do nothing;

-- Existing seed categories join the groups.
update public.categories set parent_id = '5eed0000-0000-4000-8003-000000000001'
 where code in ('seed-greens', 'seed-vegetables') and parent_id is null;
update public.categories set parent_id = '5eed0000-0000-4000-8003-000000000002'
 where code = 'seed-fruits' and parent_id is null;
update public.categories set image_storage_key = v.key
from (values ('seed-greens', 'dev/raw/methi.jpg'), ('seed-vegetables', 'dev/cut/potato.png'),
             ('seed-fruits', 'dev/cut/banana.png')) as v(code, key)
where categories.code = v.code and categories.image_storage_key is null;

-- Leaf categories ------------------------------------------------------------
insert into public.categories (id, code, name, display_order, parent_id, image_storage_key) values
  ('5eed0000-0000-4000-8003-000000000011', 'dev-fresh-veg',     'Fresh vegetables',        11, '5eed0000-0000-4000-8003-000000000001', 'dev/cut/tomato.png'),
  ('5eed0000-0000-4000-8003-000000000012', 'dev-onion-potato',  'Onion, potato & garlic',  12, '5eed0000-0000-4000-8003-000000000001', 'dev/cut/onion.png'),
  ('5eed0000-0000-4000-8003-000000000013', 'dev-roots',         'Roots & tubers',          13, '5eed0000-0000-4000-8003-000000000001', 'dev/cut/carrot.png'),
  ('5eed0000-0000-4000-8003-000000000014', 'dev-leafy',         'Leafy greens',            14, '5eed0000-0000-4000-8003-000000000001', 'dev/raw/spinach.jpg'),
  ('5eed0000-0000-4000-8003-000000000015', 'dev-exotic',        'Exotic veggies',          15, '5eed0000-0000-4000-8003-000000000001', 'dev/cut/broccoli.png'),
  ('5eed0000-0000-4000-8003-000000000016', 'dev-chilli-lemon',  'Chilli, ginger & lemon',  16, '5eed0000-0000-4000-8003-000000000001', 'dev/cut/chilli.png'),
  ('5eed0000-0000-4000-8003-000000000021', 'dev-seasonal-fruit','Seasonal fruits',         21, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/mango.png'),
  ('5eed0000-0000-4000-8003-000000000022', 'dev-apples',        'Apples & pears',          22, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/apple.png'),
  ('5eed0000-0000-4000-8003-000000000023', 'dev-bananas',       'Bananas',                 23, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/banana.png'),
  ('5eed0000-0000-4000-8003-000000000024', 'dev-citrus',        'Citrus',                  24, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/orange.png'),
  ('5eed0000-0000-4000-8003-000000000025', 'dev-grapes',        'Grapes & berries',        25, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/grapes.png'),
  ('5eed0000-0000-4000-8003-000000000026', 'dev-melons',        'Melons',                  26, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/watermelon.png'),
  ('5eed0000-0000-4000-8003-000000000027', 'dev-pomegranate',   'Pomegranate',             27, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/pomegranate.png'),
  ('5eed0000-0000-4000-8003-000000000028', 'dev-coconut',       'Coconut',                 28, '5eed0000-0000-4000-8003-000000000002', 'dev/cut/coconut.png')
on conflict (id) do nothing;

-- Products, SKUs and images --------------------------------------------------
-- (n, code suffix, category code, name, base unit, precision, image key, pack label, pack qty, DEV price paise)
create temporary table dev_storefront (
  n integer, code text, category text, name text, unit text, prec smallint, image text,
  pack_label text, pack_qty numeric, price integer
);
insert into dev_storefront values
  ( 1, 'TOMATO',      'dev-fresh-veg',      'Tomato (DEV)',          'kg',    3, 'dev/cut/tomato.png',      '500 g',  0.5,   2400),
  ( 2, 'CAPSICUM',    'dev-fresh-veg',      'Capsicum (DEV)',        'kg',    3, 'dev/cut/capsicum.png',    '250 g',  0.25,  2200),
  ( 3, 'CAULIFLOWER', 'dev-fresh-veg',      'Cauliflower (DEV)',     'piece', 0, 'dev/cut/cauliflower.png', '1 pc',   1,     3500),
  ( 4, 'CUCUMBER',    'dev-fresh-veg',      'Cucumber (DEV)',        'kg',    3, 'dev/cut/cucumber.png',    '500 g',  0.5,   2000),
  ( 5, 'BRINJAL',     'dev-fresh-veg',      'Brinjal (DEV)',         'kg',    3, 'dev/cut/brinjal.png',     '500 g',  0.5,   2800),
  ( 6, 'OKRA',        'dev-fresh-veg',      'Okra (DEV)',            'kg',    3, 'dev/cut/okra.png',        '250 g',  0.25,  1800),
  ( 7, 'CABBAGE',     'dev-fresh-veg',      'Cabbage (DEV)',         'piece', 0, 'dev/cut/cabbage.png',     '1 pc',   1,     3000),
  ( 8, 'ONION',       'dev-onion-potato',   'Onion (DEV)',           'kg',    3, 'dev/cut/onion.png',       '1 kg',   1,     3800),
  ( 9, 'POTATO',      'dev-onion-potato',   'Potato (DEV)',          'kg',    3, 'dev/cut/potato.png',      '1 kg',   1,     3200),
  (10, 'GARLIC',      'dev-onion-potato',   'Garlic (DEV)',          'kg',    3, 'dev/cut/garlic.png',      '100 g',  0.1,   2500),
  (11, 'CARROT',      'dev-roots',          'Carrot (DEV)',          'kg',    3, 'dev/cut/carrot.png',      '500 g',  0.5,   3000),
  (12, 'BEETROOT',    'dev-roots',          'Beetroot (DEV)',        'kg',    3, 'dev/cut/beetroot.png',    '500 g',  0.5,   2600),
  (13, 'GINGER',      'dev-chilli-lemon',   'Ginger (DEV)',          'kg',    3, 'dev/cut/ginger.png',      '100 g',  0.1,   1400),
  (14, 'CHILLI',      'dev-chilli-lemon',   'Green Chilli (DEV)',    'kg',    3, 'dev/cut/chilli.png',      '100 g',  0.1,   1000),
  (15, 'LEMON',       'dev-chilli-lemon',   'Lemon (DEV)',           'piece', 0, 'dev/cut/lemon.png',       '4 pcs',  4,     1600),
  (16, 'SPINACH',     'dev-leafy',          'Spinach (DEV)',         'bunch', 0, 'dev/raw/spinach.jpg',     '1 bunch', 1,    1500),
  (17, 'CORIANDER',   'dev-leafy',          'Coriander Leaves (DEV)','bunch', 0, 'dev/raw/coriander.jpg',   '1 bunch', 1,    1200),
  (18, 'METHI',       'dev-leafy',          'Methi (DEV)',           'bunch', 0, 'dev/raw/methi.jpg',       '1 bunch', 1,    1500),
  (19, 'BROCCOLI',    'dev-exotic',         'Broccoli (DEV)',        'piece', 0, 'dev/cut/broccoli.png',    '1 pc',   1,     6000),
  (20, 'PEAS',        'dev-exotic',         'Green Peas (DEV)',      'kg',    3, 'dev/cut/peas.png',        '250 g',  0.25,  3000),
  (21, 'MANGO',       'dev-seasonal-fruit', 'Mango (DEV)',           'kg',    3, 'dev/cut/mango.png',       '1 kg',   1,     14000),
  (22, 'APPLE',       'dev-apples',         'Apple (DEV)',           'kg',    3, 'dev/cut/apple.png',       '1 kg',   1,     18000),
  (23, 'BANANA',      'dev-bananas',        'Banana (DEV)',          'piece', 0, 'dev/cut/banana.png',      '6 pcs',  6,     4200),
  (24, 'ORANGE',      'dev-citrus',         'Orange (DEV)',          'kg',    3, 'dev/cut/orange.png',      '1 kg',   1,     9000),
  (25, 'GRAPES',      'dev-grapes',         'Green Grapes (DEV)',    'kg',    3, 'dev/cut/grapes.png',      '500 g',  0.5,   7000),
  (26, 'WATERMELON',  'dev-melons',         'Watermelon (DEV)',      'piece', 0, 'dev/cut/watermelon.png',  '1 pc',   1,     6000),
  (27, 'POMEGRANATE', 'dev-pomegranate',    'Pomegranate (DEV)',     'piece', 0, 'dev/cut/pomegranate.png', '2 pcs',  2,     11000),
  (28, 'COCONUT',     'dev-coconut',        'Coconut (DEV)',         'piece', 0, 'dev/cut/coconut.png',     '1 pc',   1,     4000);

insert into public.products
  (id, product_code, category_id, name, slug, description, base_unit, quantity_precision, low_supply_threshold, is_listable, display_order)
select ('5eed0000-0000-4000-8001-' || lpad(d.n::text, 12, '0'))::uuid, 'DEV-' || d.code, c.id, d.name,
       'dev-' || lower(d.code), 'DEV sample product for the customer app designs. Not a real listing.',
       d.unit, d.prec, null, true, 100 + d.n
from dev_storefront d join public.categories c on c.code = d.category
on conflict (id) do nothing;

insert into public.product_skus
  (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise, min_order_packs, max_order_packs, order_step_packs, display_order)
select ('5eed0000-0000-4000-8002-' || lpad(d.n::text, 12, '0'))::uuid,
       ('5eed0000-0000-4000-8001-' || lpad(d.n::text, 12, '0'))::uuid,
       'DEV-' || d.code || '-1', d.pack_label, d.pack_qty, 'pack', d.price, 1, 10, 1, 1
from dev_storefront d
on conflict (id) do nothing;

-- A second, larger pack for tomato (the design shows several pack sizes).
insert into public.product_skus
  (id, product_id, sku_code, label, pack_quantity, sale_unit, price_paise, min_order_packs, max_order_packs, order_step_packs, display_order)
values ('5eed0000-0000-4000-8002-000000000101', '5eed0000-0000-4000-8001-000000000001', 'DEV-TOMATO-2', '1 kg', 1, 'pack', 4600, 1, 10, 1, 2)
on conflict (id) do nothing;

insert into public.product_images (id, product_id, storage_key, alt_text, is_primary, display_order)
select ('5eed0000-0000-4000-8004-' || lpad(d.n::text, 12, '0'))::uuid,
       ('5eed0000-0000-4000-8001-' || lpad(d.n::text, 12, '0'))::uuid,
       d.image, d.name, true, 1
from dev_storefront d
on conflict (id) do nothing;

-- Home content (customer-visible app setting; DEV copy, no delivery promises).
insert into public.app_settings (key, value, description, is_customer_visible) values
  ('home.banners',
   '[{"id":"dev-hero-1","style":"hero","eyebrow":"DEV BANNER","title":"Fresh vegetables (DEV sample banner)","ctaLabel":"Shop now","imageKey":"dev/raw/hero-veg-basket.jpg","categoryCode":"vegetables"},
     {"id":"dev-hero-2","style":"hero","eyebrow":"DEV BANNER","title":"Fruits (DEV sample banner)","ctaLabel":"Shop now","imageKey":"dev/raw/hero-fruits.jpg","categoryCode":"fruits"},
     {"id":"dev-story-1","style":"story","eyebrow":"DEV STORY","title":"Grown by local farmers (DEV sample)","imageKey":"dev/raw/hero-farmer.jpg"}]',
   'DEV placeholder home banners (staff-managed content; founder decision pending).', true)
on conflict (key) do nothing;

-- M2-5 (ADR-0021 §7): the DEV groups count as vegetables and fruit for the pack meter and "Fill my pack".
update public.app_settings
   set value = jsonb_set(jsonb_set(value, '{vegetableCategoryCodes}', '["vegetables"]'), '{fruitCategoryCodes}', '["fruits"]')
 where key = 'packs.suggestions';
