#!/usr/bin/env node
/**
 * DEV ONLY: moves a customer's latest confirmed order to "rider assigned" through the REAL
 * Phase 7 RPCs, so the customer app can show the delivery code (Maestro 07, manual checks).
 *
 *   pnpm dev:fulfil [+91 phone, default +919999900002] [--out]
 *
 * Creates (once) DEV staff accounts `dev-ops@samkrushi.invalid` and
 * `dev-rider@samkrushi.invalid` (password below, local only), receives stock
 * for the order's products (DEV supplier → PO from supply → posted receipt),
 * packs the order in full and assigns the DEV rider. `--out` also marks it
 * out for delivery as the rider. Refuses anything but a local stack.
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const secretKey = (process.env.SUPABASE_SECRET_KEY ?? '').trim();
const publishable = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url) || !secretKey || !publishable) {
  console.error('dev:fulfil only runs against a LOCAL Supabase (see apps/admin-web/.env.local).');
  process.exit(1);
}
const phone = process.argv.find((a) => a.startsWith('+')) ?? '+919999900002';
const out = process.argv.includes('--out');
const PASSWORD = 'Dev-Local-Only-Passw0rd!';
const db = createClient(url, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const must = (r, what) => {
  if (r.error) throw new Error(`${what}: ${r.error.message}`);
  return r.data;
};

async function staff(email, name, role) {
  const { data: list } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
  let id = list?.users.find((u) => u.email === email)?.id;
  if (!id) {
    const created = must(
      await db.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true }),
      'createUser',
    );
    id = created.user.id;
  } else {
    must(
      await db.auth.admin.updateUserById(id, { password: PASSWORD, ban_duration: 'none' }),
      'updateUser',
    );
  }
  must(
    await db.from('staff_profiles').upsert({ user_id: id, full_name: name, is_active: true }),
    'staff_profiles',
  );
  await db.from('user_roles').delete().eq('user_id', id);
  must(await db.from('user_roles').insert({ user_id: id, role }), 'user_roles');
  const client = createClient(url, publishable, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  must(await client.auth.signInWithPassword({ email, password: PASSWORD }), `sign in ${email}`);
  return { id, client };
}

const ops = await staff('dev-ops@samkrushi.invalid', 'DEV Operations', 'operations_admin');
const rider = await staff('dev-rider@samkrushi.invalid', 'Ravi (DEV rider)', 'rider');

const { data: profile } = await db
  .from('profiles')
  .select('id')
  .eq('phone_e164', phone)
  .maybeSingle();
if (!profile) throw new Error(`No customer with phone ${phone}`);
const order = must(
  await db
    .from('orders')
    .select('id, order_number, version, delivery_date')
    .eq('user_id', profile.id)
    .in('status', ['confirmed', 'processing'])
    .order('placed_at', { ascending: false })
    .limit(1)
    .maybeSingle(),
  'orders',
);
if (!order) throw new Error(`No confirmed order for ${phone}. Place one in the app first.`);
const items = must(
  await db
    .from('order_items')
    .select('id, product_id, quantity, pack_quantity_snapshot, base_unit_snapshot')
    .eq('order_id', order.id),
  'items',
);

// Receive enough stock for every product of the order (DEV supplier per run).
const supplierId = randomUUID();
must(
  await db.from('suppliers').insert({
    id: supplierId,
    supplier_code: `SAM-FRM-${String(Math.floor(Math.random() * 900000) + 100000)}`,
    name: 'DEV fulfil supplier',
    supplier_type: 'farmer',
    status: 'active',
  }),
  'supplier',
);
must(
  await db
    .from('supply_confirmation_sources')
    .upsert({ code: 'dev_fulfil', label: 'DEV fulfil script' }),
  'source',
);
// One supply record per product: since packs (M2-5) a size can be on several
// lines of one order (decision 101), and a supplier has one active record per
// product and date.
const needed = new Map();
for (const item of items) {
  const entry = needed.get(item.product_id) ?? { quantity: 0, unit: item.base_unit_snapshot };
  entry.quantity += Number(item.pack_quantity_snapshot) * item.quantity;
  needed.set(item.product_id, entry);
}
for (const [productId, { quantity, unit }] of needed) {
  must(
    await db.from('supply_confirmations').insert({
      supplier_id: supplierId,
      product_id: productId,
      business_date: order.delivery_date,
      quantity: Math.round(quantity * 1000) / 1000,
      unit,
      confirmation_source: 'dev_fulfil',
      confirmed_by: ops.id,
      confirmed_at: new Date().toISOString(),
    }),
    'supply',
  );
}
const po = must(
  await ops.client.rpc('admin_create_po_from_supply', {
    p_supplier_id: supplierId,
    p_business_date: order.delivery_date,
  }),
  'PO',
);
must(
  await ops.client.rpc('admin_set_purchase_order_status', {
    p_po_id: po.id,
    p_expected_version: 1,
    p_action: 'send',
  }),
  'send PO',
);
const lines = must(
  await db
    .from('purchase_order_lines')
    .select('id, ordered_quantity')
    .eq('purchase_order_id', po.id),
  'PO lines',
);
const grn = must(
  await ops.client.rpc('admin_create_goods_receipt', {
    p_po_id: po.id,
    p_lines: lines.map((l) => ({
      poLineId: l.id,
      received: String(l.ordered_quantity),
      accepted: String(l.ordered_quantity),
      rejected: '0',
      damaged: '0',
    })),
  }),
  'receipt',
);
must(
  await ops.client.rpc('admin_post_goods_receipt', { p_receipt_id: grn.id, p_expected_version: 1 }),
  'post receipt',
);

const { data: fresh } = await db.from('orders').select('version').eq('id', order.id).single();
must(
  await ops.client.rpc('admin_pack_order', {
    p_order_id: order.id,
    p_lines: items.map((i) => ({ orderItemId: i.id, packedQuantity: i.quantity })),
    p_expected_version: fresh.version,
  }),
  'pack',
);
must(
  await ops.client.rpc('admin_assign_delivery', {
    p_order_id: order.id,
    p_rider_user_id: rider.id,
  }),
  'assign',
);
if (out) {
  const deliveries = must(await rider.client.rpc('rider_deliveries'), 'rider deliveries');
  const mine = deliveries.find((d) => d.orderId === order.id);
  must(
    await rider.client.rpc('rider_mark_out_for_delivery', { p_assignment_id: mine.assignmentId }),
    'out for delivery',
  );
}
console.log(
  `dev:fulfil: ${order.order_number} packed and assigned to the DEV rider${out ? ', out for delivery' : ''}.`,
);
