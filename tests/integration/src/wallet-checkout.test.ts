import { randomUUID } from 'node:crypto';
import {
  apiErrorSchema,
  apiSuccessSchema,
  checkoutQuoteSchema,
  createOrderDataSchema,
  createRefundDataSchema,
  customerCancelOrderDataSchema,
  orderStatusDataSchema,
  toBusinessDate,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RazorpayMock, startRazorpayMock } from '../../../tools/razorpay-mock/server.ts';
import {
  admin,
  anon,
  functionUrl,
  PASSWORD,
  SUPABASE_URL,
  uniqueMobile,
  userClient,
} from './setup.ts';

// M2-6 step 6.3 part 3 (ADR-0022 §6, decision 106): the wallet at pack checkout, end to end.
// "Use wallet balance" makes the wallet pay first and Razorpay the rest (tools/razorpay-mock and
// its signed webhook); an order the wallet covers needs no payment; a cancellation refunds the
// card or UPI first and the rest to the wallet; a refund of a wallet-paid order goes to the
// wallet; a lapsed hold gives the wallet part back. The test has its own customer, zone, slot and
// product, so the balances and amounts are its own.
const MOCK = 'http://127.0.0.1:54399';
const CRON_SECRET = process.env.CRON_SECRET ?? 'dev-only-cron-secret-change-me';
const RETURN_URL = 'samkrushi-dev://checkout/return';
const ZONE = '5eed0000-0000-4000-8000-000000006401';
const SLOT = '5eed0000-0000-4000-8000-000000006402';
const CATEGORY = '5eed0000-0000-4000-8000-000000006403';
const PRODUCT = '5eed0000-0000-4000-8000-000000006404';
const SKU = '5eed0000-0000-4000-8000-000000006405';
const SUPPLIER = '5eed0000-0000-4000-8000-000000006406';
const PIN = '999764';
const PRICE = 4000;

let mock: RazorpayMock | null = null;
let ops: { client: SupabaseClient; userId: string };
let finance: { client: SupabaseClient; userId: string };
let customer: { client: SupabaseClient; token: string; userId: string };
let addressId = '';

async function post(name: string, token: string | null, body: unknown) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(name === 'expire-reservations' ? { 'x-cron-secret': CRON_SECRET } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

async function status(orderId: string) {
  const response = await fetch(functionUrl('get-order-status', { orderId }), {
    headers: { Authorization: `Bearer ${customer.token}` },
  });
  expect(response.status).toBe(200);
  return apiSuccessSchema(orderStatusDataSchema).parse(await response.json()).data;
}

async function waitFor<T>(read: () => Promise<T>, done: (value: T) => boolean, ms = 8000) {
  const until = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 250));
    value = await read();
  }
  return value;
}

async function walletBalance(): Promise<number> {
  const { data } = await admin
    .from('wallets')
    .select('balance_paise')
    .eq('user_id', customer.userId)
    .maybeSingle();
  return Number(data?.balance_paise ?? 0);
}

/** Sets the balance to `paise` with a staff credit or payout, as finance does on Wallets. */
async function setBalance(paise: number) {
  const { data: wallet } = await admin
    .from('wallets')
    .select('version, balance_paise')
    .eq('user_id', customer.userId)
    .maybeSingle();
  const delta = paise - Number(wallet?.balance_paise ?? 0);
  if (delta === 0) return;
  const { error } = await finance.client.rpc('admin_adjust_wallet', {
    p_user_id: customer.userId,
    p_kind: delta > 0 ? 'credit' : 'payout',
    p_amount_paise: Math.abs(delta),
    p_expected_version: Number(wallet?.version ?? 0),
    p_reason: 'IT wallet at checkout',
  });
  if (error) throw error;
}

const request = (quantity: number, useWallet?: boolean) => ({
  packs: [{ packType: 'three_day', lines: [{ skuId: SKU, quantity }] }],
  addressId,
  slotId: SLOT,
  paymentMethod: 'online',
  ...(useWallet === undefined ? {} : { useWallet }),
});

async function quote(body: ReturnType<typeof request>) {
  const result = await post('get-checkout-quote', customer.token, body);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return apiSuccessSchema(checkoutQuoteSchema).parse(result.body).data;
}

async function place(body: ReturnType<typeof request>) {
  const q = await quote(body);
  const result = await post('create-order', customer.token, {
    ...body,
    quoteId: q.quoteId,
    idempotencyKey: randomUUID(),
    returnUrl: RETURN_URL,
  });
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return { quote: q, ...apiSuccessSchema(createOrderDataSchema).parse(result.body).data };
}

/** What the hosted payment page does on the server: exchange the session token. */
async function openSession(url: string) {
  const token = url.split('/pay/')[1] ?? '';
  const { data, error } = await admin.rpc('service_open_checkout_session', { p_token: token });
  if (error) throw error;
  return data as Record<string, unknown> & { state: string; providerOrderId: string };
}

async function pay(url: string) {
  const session = await openSession(url);
  const paid = await fetch(`${MOCK}/_dev/orders/${session.providerOrderId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ outcome: 'success' }),
  });
  expect(paid.ok).toBe(true);
  return session;
}

/** Jobs are single-flight and pg_cron also runs them: retry while another run is active. */
async function runExpiry() {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const result = await post('expire-reservations', null, {});
    expect(result.status).toBe(200);
    const data = (result.body as { data: Record<string, unknown> }).data;
    if (!data.skipped) return data;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error('expire-reservations stayed busy');
}

async function ensureFixtures() {
  const tomorrow = (() => {
    const d = new Date(`${toBusinessDate(new Date())}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  })();
  const ok = (r: { error: unknown }) => {
    if (r.error) throw r.error;
  };
  ok(
    await admin
      .from('service_zones')
      .upsert({ id: ZONE, code: 'IT-W64', name: 'IT W64 Zone', status: 'active', is_test: true }),
  );
  ok(await admin.from('zone_pin_codes').upsert({ pin_code: PIN, zone_id: ZONE, is_active: true }));
  const slotRow = {
    zone_id: ZONE,
    slot_date: tomorrow,
    starts_at: '06:00',
    ends_at: '08:00',
    cutoff_at: new Date(Date.now() + 12 * 3600_000).toISOString(),
    capacity: 100000,
    status: 'open',
  };
  const { data: slot } = await admin
    .from('delivery_slots')
    .select('id')
    .eq('id', SLOT)
    .maybeSingle();
  ok(
    slot
      ? await admin.from('delivery_slots').update(slotRow).eq('id', SLOT)
      : await admin.from('delivery_slots').insert({ id: SLOT, ...slotRow }),
  );
  ok(await admin.from('categories').upsert({ id: CATEGORY, code: 'it-w64', name: 'IT W64' }));
  ok(
    await admin.from('products').upsert({
      id: PRODUCT,
      product_code: 'IT-W64-TOMATO',
      category_id: CATEGORY,
      name: 'IT W64 Tomato (DEV)',
      slug: 'it-w64-tomato',
      base_unit: 'kg',
      is_listable: true,
      is_active: true,
    }),
  );
  ok(
    await admin.from('product_skus').upsert({
      id: SKU,
      product_id: PRODUCT,
      sku_code: 'IT-W64-TOM-1KG',
      label: '1 kg',
      pack_quantity: 1,
      sale_unit: 'pack',
      price_paise: PRICE,
      is_active: true,
    }),
  );
  ok(
    await admin.from('suppliers').upsert({
      id: SUPPLIER,
      supplier_code: 'SAM-FRM-976401',
      name: 'IT W64 Farmer',
      supplier_type: 'farmer',
      status: 'active',
    }),
  );
  ok(await admin.from('supply_confirmation_sources').upsert({ code: 'it_w64', label: 'IT W64' }));
  const { data: supply } = await admin
    .from('supply_confirmations')
    .select('id')
    .eq('supplier_id', SUPPLIER)
    .eq('product_id', PRODUCT)
    .eq('business_date', tomorrow)
    .eq('status', 'active');
  if (!supply?.length) {
    ok(
      await admin.from('supply_confirmations').insert({
        supplier_id: SUPPLIER,
        product_id: PRODUCT,
        business_date: tomorrow,
        quantity: 100000,
        unit: 'kg',
        confirmation_source: 'it_w64',
        confirmed_by: ops.userId,
        confirmed_at: new Date().toISOString(),
      }),
    );
  }
}

beforeAll(async () => {
  try {
    await fetch(`${MOCK}/_dev/state`);
  } catch {
    mock = await startRazorpayMock({ port: 54399 });
  }
  ops = await userClient('it-w64-ops', ['operations_admin']);
  finance = await userClient('it-w64-finance', ['finance_admin']);
  await ensureFixtures();

  const phone = `+91${uniqueMobile()}`;
  const created = await admin.auth.admin.createUser({
    phone,
    password: PASSWORD,
    phone_confirm: true,
  });
  if (created.error || !created.data.user) throw created.error ?? new Error('createUser failed');
  const client = anon();
  const signedIn = await client.auth.signInWithPassword({ phone, password: PASSWORD });
  if (signedIn.error || !signedIn.data.session) throw signedIn.error ?? new Error('no session');
  customer = { client, token: signedIn.data.session.access_token, userId: created.data.user.id };

  const saved = await post('save-address', customer.token, {
    action: 'create',
    address: {
      label: 'home',
      recipientName: 'IT Wallet',
      contactPhone: phone.slice(3),
      line1: 'IT House 64, IT Street',
      locality: 'IT Locality',
      city: 'IT City',
      state: 'IT State',
      pinCode: PIN,
      makeDefault: true,
    },
  });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  addressId = (saved.body as { data: { id: string } }).data.id;
});

afterAll(async () => {
  await mock?.close();
});

describe('get-checkout-quote with the wallet', () => {
  it('pays from the wallet first only when the box is ticked', async () => {
    await setBalance(3000);
    const ticked = await quote(request(2, true));
    expect(ticked.canPlaceOrder).toBe(true);
    expect(ticked).toMatchObject({
      walletBalancePaise: 3000,
      useWallet: true,
      walletPaise: 3000,
      onlinePaise: ticked.totalPaise - 3000,
    });
    // An app without the wallet row sends no useWallet: priced as before.
    const plain = await quote(request(2));
    expect(plain).toMatchObject({
      walletBalancePaise: 3000,
      useWallet: false,
      walletPaise: 0,
      onlinePaise: plain.totalPaise,
    });
  });
});

describe('create-order with the wallet', () => {
  it('charges the rest on the hosted page; a cancellation refunds the card first, the wallet at once', async () => {
    await setBalance(3000);
    const placed = await place(request(2, true));
    expect(placed.order).toMatchObject({
      status: 'pending_payment',
      paymentStatus: 'pending',
      walletPaise: 3000,
      onlinePaise: placed.quote.totalPaise - 3000,
    });
    expect(await walletBalance()).toBe(0);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error('no payment action');
    const session = await pay(placed.paymentAction.url);
    expect(session).toMatchObject({
      state: 'ready',
      kind: 'order',
      amountPaise: placed.quote.totalPaise - 3000,
      walletPaise: 3000,
    });
    const paid = await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'captured',
    );
    expect(paid.status).toBe('confirmed');

    const cancelled = await post('cancel-order', customer.token, {
      orderId: placed.order.id,
      reasonCode: 'ordered_by_mistake',
    });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    const data = apiSuccessSchema(customerCancelOrderDataSchema).parse(cancelled.body).data;
    if (data.outcome !== 'cancelled') throw new Error('not cancelled');
    expect(data.walletPaise).toBe(3000);
    expect(data.refundId).toBeTruthy();
    expect(await walletBalance()).toBe(3000);
    const after = await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'refunded',
    );
    expect(after.walletCredits).toEqual([
      expect.objectContaining({ kind: 'order_refund', amountPaise: 3000 }),
    ]);
    expect(after.refunds.map((r) => [r.amountPaise, r.status])).toEqual([
      [placed.quote.totalPaise - 3000, 'processed'],
    ]);
  });

  it('confirms an order the wallet covers without an online payment', async () => {
    const q = await quote(request(1, true));
    await setBalance(q.totalPaise + 500);
    const placed = await place(request(1, true));
    expect(placed.paymentAction).toEqual({ type: 'none', reason: 'wallet_paid' });
    expect(placed.order).toMatchObject({
      status: 'confirmed',
      paymentStatus: 'captured',
      walletPaise: q.totalPaise,
      onlinePaise: 0,
    });
    expect(await walletBalance()).toBe(500);
    const resumed = await post('resume-payment', customer.token, {
      orderId: placed.order.id,
      returnUrl: RETURN_URL,
    });
    expect(resumed.status).toBe(409);
    expect(apiErrorSchema.parse(resumed.body).error.message).toMatch(
      /does not need an online payment/,
    );

    // Finance refunds it: the money goes back to the wallet, nothing to Razorpay.
    const token = (await finance.client.auth.getSession()).data.session?.access_token ?? null;
    const refund = await post('create-refund', token, {
      orderId: placed.order.id,
      reason: 'IT refund of a wallet order',
      idempotencyKey: `it-wallet-refund-${randomUUID()}`,
    });
    expect(refund.status, JSON.stringify(refund.body)).toBe(200);
    expect(apiSuccessSchema(createRefundDataSchema).parse(refund.body).data).toEqual({
      refundId: null,
      status: null,
      walletPaise: q.totalPaise,
    });
    expect(await walletBalance()).toBe(q.totalPaise + 500);
    expect((await status(placed.order.id)).paymentStatus).toBe('refunded');
  });

  it('gives the wallet part back when the hold lapses', async () => {
    await setBalance(2000);
    const placed = await place(request(1, true));
    expect(placed.order.walletPaise).toBe(2000);
    expect(await walletBalance()).toBe(0);
    const { error } = await admin
      .from('orders')
      .update({ reservation_expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', placed.order.id);
    expect(error).toBeNull();
    await runExpiry();
    const lapsed = await status(placed.order.id);
    expect(lapsed).toMatchObject({ status: 'cancelled', paymentStatus: 'voided' });
    expect(lapsed.walletCredits).toEqual([
      expect.objectContaining({ kind: 'payment_returned', amountPaise: 2000 }),
    ]);
    expect(await walletBalance()).toBe(2000);
  });
});
