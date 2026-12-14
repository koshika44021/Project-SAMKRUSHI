import { createClient } from '@supabase/supabase-js';

/**
 * Nutrition E2E data (M2-4, ADR-0020): one IFCT food and one bunch product that the test
 * matches, weighs and approves. Reset before each run. LOCAL stack only.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const secret = process.env.SUPABASE_SECRET_KEY ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error('Local stack only.');
const admin = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const CATEGORY = '5eed0000-0000-4000-8000-0000000004c1';
const PRODUCT = '5eed0000-0000-4000-8000-0000000004a1';
const SKU = '5eed0000-0000-4000-8000-0000000004b1';
export const NUTRITION_PRODUCT = { code: 'E2E-NUT-GREENS', name: 'E2E Nutrition Greens (DEV)' };
export const NUTRITION_FOOD = { code: 'Z601', name: 'E2E greens food' };

const ok = <T extends { error: unknown }>(r: T) => {
  if (r.error) throw r.error;
  return r;
};

/** The product without values or a size weight, and the IFCT food it should match. */
export async function resetNutritionFixture(): Promise<void> {
  ok(
    await admin.from('ifct_foods').upsert({
      code: NUTRITION_FOOD.code,
      name: NUTRITION_FOOD.name,
      food_group: 'Green Leafy Vegetables',
      energy_kj: 418.4,
      protein_g: 2,
      fat_g: 0.5,
      carbohydrate_g: 3,
      // The strongest high (9 g ÷ 6 g), so the table's three chips include Fibre.
      fibre_g: 9,
      calcium_mg: 80,
      iron_mg: 2.95,
      magnesium_mg: 50,
      potassium_mg: 400,
      vitamin_c_mg: 30,
      folate_ug: 100,
      beta_carotene_ug: 2000,
      data_version: 'E2E test data',
    }),
  );
  ok(
    await admin
      .from('categories')
      .upsert({ id: CATEGORY, code: 'e2e-nutrition', name: 'E2E Nutrition (DEV)' }),
  );
  ok(
    await admin.from('products').upsert({
      id: PRODUCT,
      product_code: NUTRITION_PRODUCT.code,
      category_id: CATEGORY,
      name: NUTRITION_PRODUCT.name,
      slug: 'e2e-nutrition-greens',
      base_unit: 'bunch',
      is_listable: false,
    }),
  );
  ok(
    await admin.from('product_skus').upsert({
      id: SKU,
      product_id: PRODUCT,
      sku_code: 'E2E-NUT-GREENS-1B',
      label: '1 bunch',
      pack_quantity: 1,
      sale_unit: 'pack',
      price_paise: 1000,
      approx_net_grams: null,
    }),
  );
  ok(await admin.from('product_nutrition').delete().eq('product_id', PRODUCT));
}
