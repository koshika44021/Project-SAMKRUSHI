#!/usr/bin/env node
/**
 * DEV ONLY: places one online order through the REAL customer Edge Functions
 * and prints the hosted payment page link for a desktop browser, then follows
 * the order status until the payment is confirmed or fails.
 *
 *   pnpm dev:checkout [+91 phone, default +919999900002]
 *
 * With `pnpm functions:serve:razorpay-test` + `pnpm --filter @samkrushi/admin-web
 * start:razorpay-test` this exercises Razorpay TEST mode end to end: provider
 * order, Standard Checkout, webhook / status check, confirmation. The address it
 * creates is archived again after the order is placed. Refuses anything but a
 * local stack.
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const url = (process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim();
const publishable = (process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '').trim();
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url) || !publishable) {
  console.error('dev:checkout only runs against a LOCAL Supabase (see apps/admin-web/.env.local).');
  process.exit(1);
}
const phone = process.argv.find((a) => a.startsWith('+')) ?? '+919999900002';
const PIN = '999001';
const RETURN_URL = 'samkrushi-dev://checkout/return';

const client = createClient(url, publishable, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const sent = await client.auth.signInWithOtp({ phone });
if (sent.error) throw new Error(`OTP: ${sent.error.message}`);
const verified = await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' });
if (verified.error || !verified.data.session)
  throw new Error('Sign-in failed (local test numbers only).');
const token = verified.data.session.access_token;

async function call(name, { method = 'GET', query, body } = {}) {
  const target = new URL(`${url}/functions/v1/${name}`);
  for (const [k, v] of Object.entries(query ?? {})) target.searchParams.set(k, String(v));
  const response = await fetch(target, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = await response.json();
  if (!response.ok)
    throw new Error(`${name}: ${response.status} ${JSON.stringify(json.error ?? json)}`);
  return json.data;
}

async function archiveDevAddresses() {
  const { data } = await client
    .from('customer_addresses')
    .select('id, version')
    .eq('recipient_name', 'DEV Checkout')
    .is('archived_at', null);
  for (const row of data ?? []) {
    await call('archive-address', {
      method: 'POST',
      body: { addressId: row.id, expectedVersion: row.version },
    });
  }
}
await archiveDevAddresses();

const serviceability = await call('get-serviceability', { query: { pin: PIN } });
if (!serviceability.zone)
  throw new Error(`PIN ${PIN} is not served. Run pnpm db:reset (dev seed).`);
const zoneId = serviceability.zone.id;
const slots = await call('get-delivery-slots', { query: { zoneId } });
let slot = null;
let date = null;
for (const day of slots.days) {
  slot = day.slots.find((s) => s.state === 'available') ?? null;
  if (slot) {
    date = day.date;
    break;
  }
}
if (!slot) throw new Error('No available delivery slot.');
const catalog = await call('get-catalog', { query: { businessDate: date, zoneId } });
const sku = catalog.products.flatMap((p) => p.skus).find((s) => s.maxOrderable >= s.minOrderPacks);
if (!sku) throw new Error(`Nothing orderable for ${date}. Run pnpm dev:storefront.`);

const address = await call('save-address', {
  method: 'POST',
  body: {
    action: 'create',
    address: {
      label: 'other',
      recipientName: 'DEV Checkout',
      contactPhone: phone.replace('+91', ''),
      line1: 'DEV Flat 9',
      locality: 'DEV Road',
      city: 'DEV City',
      state: 'DEV State',
      pinCode: PIN,
    },
  },
});
const request = {
  packs: [{ packType: 'three_day', lines: [{ skuId: sku.skuId, quantity: sku.minOrderPacks }] }],
  addressId: address.id,
  slotId: slot.id,
  paymentMethod: 'online',
};
try {
  const quote = await call('get-checkout-quote', { method: 'POST', body: request });
  const created = await call('create-order', {
    method: 'POST',
    body: {
      ...request,
      quoteId: quote.quoteId,
      idempotencyKey: randomUUID(),
      returnUrl: RETURN_URL,
    },
  });
  const action = created.paymentAction;
  if (action.type !== 'hosted_checkout') throw new Error(`No payment needed: ${action.reason}`);
  const page = new URL(action.url);
  const desktop = `http://127.0.0.1:3000${page.pathname}`;
  console.log(
    `Order ${created.order.orderNumber}: ${(quote.totalPaise / 100).toFixed(2)} INR, delivery ${date}.`,
  );
  console.log(`Open in a desktop browser (single use, until ${action.expiresAt}):\n  ${desktop}`);
  console.log('After paying, the browser cannot open the app return link; that is expected.');

  await archiveDevAddresses();
  let last = '';
  const until = Date.now() + 20 * 60_000;
  while (Date.now() < until) {
    const status = await call('get-order-status', { query: { orderId: created.order.id } });
    const now = `${status.status} / payment ${status.payment.status}`;
    if (now !== last) console.log(`  ${new Date().toLocaleTimeString()}  ${now}`);
    last = now;
    if (['confirmed', 'cancelled'].includes(status.status)) break;
    await new Promise((r) => setTimeout(r, 5000));
  }
} catch (error) {
  await archiveDevAddresses().catch(() => {});
  throw error;
}
