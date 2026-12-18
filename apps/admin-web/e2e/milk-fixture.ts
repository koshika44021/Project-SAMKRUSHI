import { createClient } from '@supabase/supabase-js';

/**
 * Milk E2E data (M2-6 step 6.2, ADR-0022 §2). The spec creates its milk product through
 * "Add milk product"; products are never deleted, so afterwards the run's product is retired
 * (inactive and unlisted) and leaves the Milk page and the app. LOCAL stack only.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const secret = process.env.SUPABASE_SECRET_KEY ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error('Local stack only.');
const admin = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
});

/** The milk product with this name, with its sizes, or null. */
export async function milkProductByName(name: string) {
  const { data, error } = await admin
    .from('products')
    .select(
      'id, kind, is_active, is_listable, images:product_images(storage_key), skus:product_skus(id, label, price_paise, is_active, limit:milk_size_limits(daily_limit))',
    )
    .eq('name', name)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function retireMilkProduct(name: string): Promise<void> {
  const { error } = await admin
    .from('products')
    .update({ is_active: false, is_listable: false })
    .eq('name', name)
    .eq('kind', 'milk');
  if (error) throw error;
}
