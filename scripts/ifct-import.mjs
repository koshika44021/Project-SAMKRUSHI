#!/usr/bin/env node
// DEV-ONLY (decision 69, ADR-0020 §1): loads IFCT 2017 (ICMR–NIN) into
// public.ifct_foods from the npm package @ifct2017/compositions, then
//   1. matches the "(DEV)" storefront products to the closest IFCT foods and
//      approves their values with a DEV reason (a few stay as drafts or
//      unmatched, so the dashboard shows every state), and
//   2. gives their piece, bunch and bottle sizes DEV weights (decision 97).
// Storing IFCT data for a product needs NIN's written permission, so this
// refuses anything but a local stack. Idempotent: foods are upserted on their
// code; products that already have values and sizes that already have a
// weight are left alone.
//
// Usage: pnpm dev:ifct   (reads apps/admin-web/.env.local)
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';

const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const secretKey = (process.env.SUPABASE_SECRET_KEY ?? '').trim();
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url) || !secretKey) {
  console.error(
    'dev:ifct only runs against a LOCAL Supabase (SUPABASE_URL + SUPABASE_SECRET_KEY): ' +
      'IFCT data needs NIN permission before it is stored anywhere else (decision 69).',
  );
  process.exit(1);
}
const db = createClient(url, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ------------------------------------------------------------------ CSV
/** RFC 4180 rows: quoted fields may hold commas, quotes ("") and line breaks. */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.length > 1 || r[0] !== '');
}

const require = createRequire(import.meta.url);
const compositionsPkg = JSON.parse(
  await readFile(require.resolve('@ifct2017/compositions/package.json'), 'utf8'),
);
const dataVersion = `IFCT 2017 (${compositionsPkg.name} ${compositionsPkg.version})`;
const [foodHead, ...foodRows] = parseCsv(
  await readFile(require.resolve('@ifct2017/compositions/index.csv'), 'utf8'),
);
const [, ...unitRows] = parseCsv(
  await readFile(require.resolve('@ifct2017/representations/index.csv'), 'utf8'),
);

// Header cells read "Energy; enerc": the code follows the semicolon.
const col = new Map(foodHead.map((cell, i) => [cell.split(';').pop().trim(), i]));
const units = new Map(
  unitRows.map(([code, , factor, unit]) => [code, { factor: Number(factor), unit }]),
);

// IFCT column → ifct_foods column, the unit it must be in, and the stored decimals.
const COLUMNS = [
  ['enerc', 'energy_kj', 'kJ', 1],
  ['protcnt', 'protein_g', 'g', 2],
  ['fatce', 'fat_g', 'g', 2],
  ['choavldf', 'carbohydrate_g', 'g', 2],
  ['fibtg', 'fibre_g', 'g', 2],
  ['ca', 'calcium_mg', 'mg', 2],
  ['fe', 'iron_mg', 'mg', 2],
  ['mg', 'magnesium_mg', 'mg', 2],
  ['k', 'potassium_mg', 'mg', 2],
  ['vitc', 'vitamin_c_mg', 'mg', 2],
  ['folsum', 'folate_ug', 'ug', 1],
  ['cartb', 'beta_carotene_ug', 'ug', 1],
];
for (const name of ['code', 'name', 'scie', 'lang', 'grup', ...COLUMNS.map(([c]) => c)]) {
  if (!col.has(name)) throw new Error(`IFCT CSV has no column "${name}"`);
}
for (const [ifct, , unit] of COLUMNS) {
  const rep = units.get(ifct);
  if (!rep || rep.unit !== unit || !Number.isFinite(rep.factor)) {
    throw new Error(`IFCT column ${ifct} is not in ${unit} (${JSON.stringify(rep)})`);
  }
}

const round = (value, decimals) =>
  (Math.round(value * 10 ** decimals) / 10 ** decimals).toFixed(decimals);
const text = (value, max) => {
  const t = value.replace(/\s+/g, ' ').trim();
  return t === '' ? null : t.slice(0, max);
};

const loadedAt = new Date().toISOString();
const foods = foodRows.map((r) => {
  const food = {
    code: r[col.get('code')].trim(),
    name: text(r[col.get('name')], 120),
    scientific_name: text(r[col.get('scie')], 120),
    local_names: text(r[col.get('lang')], 2000),
    food_group: text(r[col.get('grup')], 80),
    data_version: dataVersion,
    loaded_at: loadedAt,
  };
  for (const [ifct, column, , decimals] of COLUMNS) {
    // The CSV stores grams (energy in kJ); the factor converts to the column's unit.
    const value = Number(r[col.get(ifct)]) * units.get(ifct).factor;
    if (!Number.isFinite(value) || value < 0) throw new Error(`${food.code} ${ifct}: bad value`);
    food[column] = round(value, decimals);
  }
  return food;
});

for (let i = 0; i < foods.length; i += 200) {
  const { error } = await db
    .from('ifct_foods')
    .upsert(foods.slice(i, i + 200), { onConflict: 'code' });
  if (error) throw new Error(`ifct_foods: ${error.message}`);
}
const byCode = new Map(foods.map((f) => [f.code, f]));

// ------------------------------------------------------ DEV products
// The closest IFCT food for each DEV storefront product. Lemon (IFCT has only
// the juice), coconut (a whole coconut isn't the kernel) and broccoli (not in
// IFCT) stay unmatched; cauliflower and grapes stay drafts.
const DEV_MATCHES = {
  'DEV-APPLE': 'E001', // Apple, big
  'DEV-BANANA': 'E012', // Banana, ripe, robusta
  'DEV-GINGER': 'G014', // Ginger, fresh
  'DEV-CHILLI': 'G008', // Chillies, green - all varieties
  'DEV-ORANGE': 'E047', // Orange, pulp
  'DEV-PEAS': 'D061', // Peas, fresh
  'DEV-TOMATO': 'D075', // Tomato, ripe, hybrid
  'DEV-CAPSICUM': 'D033', // Capsicum, green
  'DEV-CAULIFLOWER': 'D036', // Cauliflower
  'DEV-CUCUMBER': 'D043', // Cucumber, green, elongate
  'DEV-BRINJAL': 'D031', // Brinjal - all varieties
  'DEV-OKRA': 'D056', // Ladies finger
  'DEV-CABBAGE': 'C015', // Cabbage, green
  'DEV-GRAPES': 'E026', // Grapes, seedless, round, green
  'DEV-SPINACH': 'C033', // Spinach
  'DEV-CORIANDER': 'G009', // Coriander leaves
  'DEV-METHI': 'C020', // Fenugreek leaves
  'DEV-WATERMELON': 'E065', // Water melon, dark green (sugar baby)
  'DEV-ONION': 'G017', // Onion, big
  'DEV-POTATO': 'F006', // Potato, brown skin, big
  'DEV-GARLIC': 'G011', // Garlic, big clove
  'DEV-POMEGRANATE': 'E055', // Pomegranate, maroon seeds
  'DEV-CARROT': 'F002', // Carrot, orange
  'DEV-BEETROOT': 'F001', // Beet root
  'DEV-MANGO': 'E036', // Mango, ripe, banganapalli
  'DEV-MILK-COW': 'L002', // Milk, whole, Cow (M2-6, seed 008)
};
const DEV_DRAFTS = new Set(['DEV-CAULIFLOWER', 'DEV-GRAPES']);
// DEV weights for piece and bunch sizes (synthetic, decision 97). Coriander is left
// without one, so the dashboard shows "Weight missing".
const DEV_WEIGHTS = {
  'DEV-BANANA-1': 720,
  'DEV-LEMON-1': 200,
  'DEV-COCONUT-1': 500,
  'DEV-BROCCOLI-1': 300,
  'DEV-CAULIFLOWER-1': 600,
  'DEV-CABBAGE-1': 800,
  'DEV-SPINACH-1': 250,
  'DEV-METHI-1': 200,
  'DEV-WATERMELON-1': 2500,
  'DEV-POMEGRANATE-1': 500,
  // Milk bottles (ADR-0022 §2): the weight of the milk in the bottle, DEV at 1.03 g per ml.
  'DEV-MILK-COW-500': 515,
  'DEV-MILK-COW-1000': 1030,
  'DEV-MILK-COW-2000': 2060,
};

const { data: products, error: productError } = await db
  .from('products')
  .select(
    'id, product_code, nutrition:product_nutrition(product_id), skus:product_skus(id, sku_code, approx_net_grams)',
  )
  .like('product_code', 'DEV-%');
if (productError) throw new Error(`products: ${productError.message}`);

const reason =
  'DEV seed (pnpm dev:ifct): the closest IFCT 2017 food. Dev and test only (decision 69).';
const nutritionRows = [];
let weights = 0;
for (const product of products ?? []) {
  const food = byCode.get(DEV_MATCHES[product.product_code]);
  // One-to-one embeds arrive as an object or null (older PostgREST: an array).
  const hasValues = Array.isArray(product.nutrition)
    ? product.nutrition.length > 0
    : Boolean(product.nutrition);
  if (food && !hasValues) {
    const approved = !DEV_DRAFTS.has(product.product_code);
    nutritionRows.push({
      product_id: product.id,
      source: 'ifct_2017',
      ifct_code: food.code,
      // Same rule as admin_save_product_nutrition: kcal = kJ ÷ 4.184, one decimal.
      energy_kcal: round(Number(food.energy_kj) / 4.184, 1),
      protein_g: food.protein_g,
      fat_g: food.fat_g,
      carbohydrate_g: food.carbohydrate_g,
      fibre_g: food.fibre_g,
      calcium_mg: food.calcium_mg,
      iron_mg: food.iron_mg,
      magnesium_mg: food.magnesium_mg,
      potassium_mg: food.potassium_mg,
      vitamin_c_mg: food.vitamin_c_mg,
      folate_ug: food.folate_ug,
      beta_carotene_ug: food.beta_carotene_ug,
      vitamin_b12_ug: null,
      data_version: food.data_version,
      status: approved ? 'approved' : 'draft',
      approved_at: approved ? new Date().toISOString() : null,
      approval_reason: approved ? reason : null,
    });
  }
  for (const sku of product.skus ?? []) {
    const grams = DEV_WEIGHTS[sku.sku_code];
    if (grams && sku.approx_net_grams === null) {
      const { error } = await db
        .from('product_skus')
        .update({ approx_net_grams: grams })
        .eq('id', sku.id);
      if (error) throw new Error(`weight ${sku.sku_code}: ${error.message}`);
      weights += 1;
    }
  }
}
if (nutritionRows.length) {
  const { error } = await db.from('product_nutrition').insert(nutritionRows);
  if (error) throw new Error(`product_nutrition: ${error.message}`);
}

console.log(
  `dev:ifct: ${foods.length} IFCT foods (${dataVersion}); ${nutritionRows.length} DEV products matched; ${weights} DEV weights.`,
);
// Spot check against the IFCT 2017 book (M2 spec §4.1).
for (const code of ['D075', 'C033', 'F002']) {
  const f = byCode.get(code);
  if (f) {
    console.log(
      `  ${f.code} ${f.name}: ${f.energy_kj} kJ, protein ${f.protein_g} g, fibre ${f.fibre_g} g, ` +
        `iron ${f.iron_mg} mg, vitamin C ${f.vitamin_c_mg} mg, folate ${f.folate_ug} µg, β-carotene ${f.beta_carotene_ug} µg`,
    );
  }
}
