#!/usr/bin/env node
// DEV-ONLY: makes the local customer app look like the designs.
//   1. Uploads the mockup photos (docs/ui/mockups/img, and the m2 milk photo
//      in docs/ui/m2-app/img) to the public `product-images` bucket under
//      dev/ (keys used by seeds 003 and 008).
//   2. Ensures a DEV staff identity (Auth user BANNED: it can never sign in)
//      and a DEV farmer, then records synthetic farmer-confirmed supply for
//      the "(DEV)" produce products for the next 14 business dates.
// Refuses to run against anything but a local stack. Idempotent.
//
// Usage: pnpm dev:storefront   (reads apps/admin-web/.env.local)
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';

const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const secretKey = (process.env.SUPABASE_SECRET_KEY ?? '').trim();
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(url) || !secretKey) {
  console.error(
    'dev:storefront only runs against a LOCAL Supabase (SUPABASE_URL + SUPABASE_SECRET_KEY).',
  );
  process.exit(1);
}
const db = createClient(url, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// 1. Images -------------------------------------------------------------------
const root = 'docs/ui/mockups/img';
let uploaded = 0;
for (const [dir, type] of [
  ['cut', 'image/png'],
  ['raw', 'image/jpeg'],
]) {
  for (const file of await readdir(join(root, dir))) {
    const body = await readFile(join(root, dir, file));
    const { error } = await db.storage
      .from('product-images')
      .upload(`dev/${dir}/${file}`, body, { contentType: type, upsert: true });
    if (error) throw new Error(`upload ${dir}/${file}: ${error.message}`);
    uploaded += 1;
  }
}
// The DEV milk product's photo (seed 008; credits in docs/ui/m2-app/img/CREDITS.md).
{
  const body = await readFile('docs/ui/m2-app/img/raw/milk-bottle.jpg');
  const { error } = await db.storage
    .from('product-images')
    .upload('dev/raw/milk-bottle.jpg', body, { contentType: 'image/jpeg', upsert: true });
  if (error) throw new Error(`upload milk-bottle.jpg: ${error.message}`);
  uploaded += 1;
}

// 2. DEV staff identity (needed because supply must be confirmed by staff) ---
const email = 'dev-storefront@samkrushi.invalid';
const { data: users } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
let staffId = users?.users.find((u) => u.email === email)?.id;
if (!staffId) {
  const { data, error } = await db.auth.admin.createUser({
    email,
    password: `${crypto.randomUUID()}Aa1!`,
    email_confirm: true,
    app_metadata: { staff: true },
  });
  if (error || !data.user) throw new Error(`createUser: ${error?.message}`);
  staffId = data.user.id;
}
// Banned: this identity exists only to sign DEV supply rows.
await db.auth.admin.updateUserById(staffId, { ban_duration: '876000h' });
{
  const { error } = await db
    .from('staff_profiles')
    .upsert({ user_id: staffId, full_name: 'DEV Storefront Seeder', is_active: true });
  if (error) throw new Error(`staff_profiles: ${error.message}`);
  await db
    .from('user_roles')
    .upsert({ user_id: staffId, role: 'operations_admin' }, { onConflict: 'user_id,role' });
}

// 3. DEV farmer ---------------------------------------------------------------
let { data: farmer } = await db
  .from('suppliers')
  .select('id')
  .eq('supplier_code', 'DEV-STOREFRONT-FARM')
  .maybeSingle();
if (!farmer) {
  const { data, error } = await db
    .from('suppliers')
    .insert({
      supplier_code: 'DEV-STOREFRONT-FARM',
      name: 'DEV Storefront Farmer',
      supplier_type: 'farmer',
      status: 'active',
    })
    .select('id')
    .single();
  if (error) throw new Error(`supplier: ${error.message}`);
  farmer = data;
}

// 4. Synthetic supply for the next 14 business dates (Asia/Kolkata) ----------
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const dates = Array.from({ length: 15 }, (_, i) => {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + i);
  return d.toISOString().slice(0, 10);
});
// Produce only: milk has no farmer supply (ADR-0022 §2).
const { data: products, error: productError } = await db
  .from('products')
  .select('id, product_code, base_unit')
  .eq('kind', 'produce')
  .like('product_code', 'DEV-%');
if (productError) throw new Error(`products: ${productError.message}`);
const { data: existing } = await db
  .from('supply_confirmations')
  .select('product_id, business_date')
  .eq('supplier_id', farmer.id)
  .eq('status', 'active')
  .in('business_date', dates);
const have = new Set((existing ?? []).map((r) => `${r.product_id}|${r.business_date}`));
const rows = [];
for (const product of products ?? []) {
  for (const [i, date] of dates.entries()) {
    if (have.has(`${product.id}|${date}`)) continue;
    // DEV variety: grapes are scarce; mango is missing for tomorrow (out-of-stock state).
    if (product.product_code === 'DEV-MANGO' && i === 1) continue;
    const quantity = product.product_code === 'DEV-GRAPES' ? 1 : 40;
    rows.push({
      supplier_id: farmer.id,
      product_id: product.id,
      business_date: date,
      quantity,
      unit: product.base_unit,
      confirmation_source: 'phone_call',
      confirmed_by: staffId,
      confirmed_at: new Date().toISOString(),
      note: 'DEV synthetic supply (dev:storefront)',
    });
  }
}
if (rows.length) {
  const { error } = await db.from('supply_confirmations').insert(rows);
  if (error) throw new Error(`supply: ${error.message}`);
}
console.log(
  `dev:storefront: ${uploaded} images, ${rows.length} supply rows (${products?.length ?? 0} DEV products).`,
);
