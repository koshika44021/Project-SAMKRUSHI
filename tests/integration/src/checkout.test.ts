import { createHmac, randomUUID } from 'node:crypto';
import {
  apiErrorSchema,
  apiSuccessSchema,
  checkoutQuoteSchema,
  createOrderDataSchema,
  orderStatusDataSchema,
  quoteChangedPayloadSchema,
  resumePaymentDataSchema,
  toBusinessDate,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RazorpayMock, startRazorpayMock } from '../../../tools/razorpay-mock/server.ts';
import { admin, anon, functionUrl, SUPABASE_URL, userClient } from './setup.ts';

// Phase 6 end to end (ADR-0014): quote → create-order (idempotent, atomic
// reservation) → hosted session → provider payment (tools/razorpay-mock) →
// signed webhook → confirmation; delayed webhook (status check), failed
// attempt + resume, compensation when the provider is down, expiry and
// reconciliation jobs, refunds. Requires `supabase functions serve` with the
// payment env from supabase/functions/.env.example.
const MOCK_PORT = 54399;
const MOCK = `http://127.0.0.1:${MOCK_PORT}`;
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET ?? 'dev-mock-webhook-secret';
const CRON_SECRET = process.env.CRON_SECRET ?? 'dev-only-cron-secret-change-me';
const RETURN_URL = 'samkrushi-dev://checkout/return';
const CUSTOMER = '+919999900003'; // config.toml test OTP, reserved for checkout tests

// Fixtures (stable ids; the local DB persists between runs).
const ZONE = '5eed0000-0000-4000-8000-0000000006e1';
const SLOT = '5eed0000-0000-4000-8000-0000000006e2';
const CATEGORY = '5eed0000-0000-4000-8000-0000000006e3';
const PRODUCT = '5eed0000-0000-4000-8000-0000000006e4';
const SKU = '5eed0000-0000-4000-8000-0000000006e5';
const SUPPLIER = '5eed0000-0000-4000-8000-0000000006e6';
const PIN = '999701';

let mock: RazorpayMock | null = null;
let customer: { client: SupabaseClient; token: string };
let addressId: string;
let finance: { client: SupabaseClient; userId: string };
let ops: { client: SupabaseClient; userId: string };
const createdOrders: string[] = [];

const dev = async (path: string, body: unknown = {}) => {
  const response = await fetch(`${MOCK}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await response.json()) as Record<string, unknown>;
};

async function post(name: string, token: string | null, body: unknown, query = '') {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}${query}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(name === 'expire-reservations' || name === 'reconcile-payments'
        ? { 'x-cron-secret': CRON_SECRET }
        : {}),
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

/** Jobs are single-flight and pg_cron also runs them: retry while another run is active. */
async function runJob(name: 'expire-reservations' | 'reconcile-payments', query = '') {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const result = await post(name, null, {}, query);
    expect(result.status).toBe(200);
    const data = (result.body as { data: Record<string, unknown> }).data;
    if (!data.skipped) return data;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`${name} stayed busy`);
}

async function waitFor<T>(
  read: () => Promise<T>,
  done: (value: T) => boolean,
  ms = 8000,
): Promise<T> {
  const until = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 250));
    value = await read();
  }
  return value;
}

const lines = (quantity = 2) => [{ skuId: SKU, quantity }];
const checkout = (quantity = 2, paymentMethod: 'online' | 'cod' = 'online') => ({
  packs: [{ packType: 'three_day', lines: lines(quantity) }],
  addressId,
  slotId: SLOT,
  paymentMethod,
});

async function quote(quantity = 2) {
  const result = await post('get-checkout-quote', customer.token, checkout(quantity));
  expect(result.status).toBe(200);
  return apiSuccessSchema(checkoutQuoteSchema).parse(result.body).data;
}

async function placeOrder(quantity = 2, key = randomUUID()) {
  const q = await quote(quantity);
  const result = await post('create-order', customer.token, {
    ...checkout(quantity),
    quoteId: q.quoteId,
    idempotencyKey: key,
    returnUrl: RETURN_URL,
  });
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  const data = apiSuccessSchema(createOrderDataSchema).parse(result.body).data;
  if (!createdOrders.includes(data.order.id)) createdOrders.push(data.order.id);
  return { quote: q, key, ...data };
}

/** What the hosted payment page does on the server: exchange the session token. */
async function openSession(url: string) {
  const token = url.split('/pay/')[1] ?? '';
  const { data, error } = await admin.rpc('service_open_checkout_session', { p_token: token });
  if (error) throw error;
  return data as { state: string; providerOrderId: string; amountPaise: number; returnUrl: string };
}

async function signInWithPhone(phone: string) {
  const client = anon();
  const sent = await client.auth.signInWithOtp({ phone });
  if (sent.error) throw sent.error;
  const verified = await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' });
  if (verified.error || !verified.data.session) throw verified.error ?? new Error('no session');
  return { client, token: verified.data.session.access_token };
}

async function ensureFixtures(staffId: string) {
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
      .upsert({ id: ZONE, code: 'IT-P6', name: 'IT P6 Zone', status: 'active', is_test: true }),
  );
  ok(await admin.from('zone_pin_codes').upsert({ pin_code: PIN, zone_id: ZONE, is_active: true }));
  const { data: slot } = await admin
    .from('delivery_slots')
    .select('id')
    .eq('id', SLOT)
    .maybeSingle();
  const slotRow = {
    zone_id: ZONE,
    slot_date: tomorrow,
    starts_at: '06:00',
    ends_at: '08:00',
    cutoff_at: new Date(Date.now() + 12 * 3600_000).toISOString(),
    capacity: 100000,
    status: 'open',
  };
  ok(
    slot
      ? await admin.from('delivery_slots').update(slotRow).eq('id', SLOT)
      : await admin.from('delivery_slots').insert({ id: SLOT, ...slotRow }),
  );
  ok(await admin.from('categories').upsert({ id: CATEGORY, code: 'it-p6', name: 'IT P6' }));
  ok(
    await admin.from('products').upsert({
      id: PRODUCT,
      product_code: 'IT-P6-TOMATO',
      category_id: CATEGORY,
      name: 'IT P6 Tomato (DEV)',
      slug: 'it-p6-tomato',
      base_unit: 'kg',
      is_listable: true,
      is_active: true,
    }),
  );
  ok(
    await admin.from('product_skus').upsert({
      id: SKU,
      product_id: PRODUCT,
      sku_code: 'IT-P6-TOM-1KG',
      label: '1 kg',
      pack_quantity: 1,
      sale_unit: 'pack',
      price_paise: 4000,
      is_active: true,
    }),
  );
  ok(
    await admin.from('suppliers').upsert({
      id: SUPPLIER,
      supplier_code: 'SAM-FRM-970001',
      name: 'IT P6 Farmer',
      supplier_type: 'farmer',
      status: 'active',
    }),
  );
  ok(await admin.from('supply_confirmation_sources').upsert({ code: 'it_p6', label: 'IT P6' }));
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
        confirmation_source: 'it_p6',
        confirmed_by: staffId,
        confirmed_at: new Date().toISOString(),
      }),
    );
  }
}

beforeAll(async () => {
  try {
    await fetch(`${MOCK}/_dev/state`);
  } catch {
    mock = await startRazorpayMock({ port: MOCK_PORT });
  }
  await dev('/_dev/reset');
  ops = await userClient('it-p6-ops', ['operations_admin']);
  finance = await userClient('it-p6-finance', ['finance_admin']);
  await ensureFixtures(ops.userId);
  customer = await signInWithPhone(CUSTOMER);
  const saved = await post('save-address', customer.token, {
    action: 'create',
    address: {
      label: 'home',
      recipientName: 'IT Checkout',
      contactPhone: '99999 00003',
      line1: 'IT House 6, IT Street',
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
  // Open exceptions block cancellation: close them first, then release holds.
  const { data: open } = await admin
    .from('payment_exceptions')
    .select('id')
    .eq('status', 'open')
    .in('order_id', createdOrders);
  for (const row of open ?? []) {
    await finance.client.rpc('admin_resolve_payment_exception', {
      p_exception_id: row.id,
      p_action: 'resolve',
      p_note: 'IT cleanup',
    });
  }
  // Release what this run still holds so stock and slots stay reusable.
  for (const orderId of createdOrders) {
    const { data } = await admin
      .from('orders')
      .select('status, version')
      .eq('id', orderId)
      .single();
    if (data && ['pending_payment', 'confirmed'].includes(data.status as string)) {
      await ops.client.rpc('admin_cancel_order', {
        p_order_id: orderId,
        p_reason: 'IT cleanup',
        p_expected_version: data.version,
      });
    }
  }
  await mock?.close();
});

describe('get-checkout-quote', () => {
  it('requires sign-in', async () => {
    expect((await post('get-checkout-quote', null, checkout())).status).toBe(401);
  });

  it('prices on the server and ignores client prices', async () => {
    const result = await post('get-checkout-quote', customer.token, {
      ...checkout(2),
      packs: [{ packType: 'three_day', lines: [{ skuId: SKU, quantity: 2, unitPricePaise: 1 }] }],
      totalPaise: 1,
    });
    const q = apiSuccessSchema(checkoutQuoteSchema).parse(result.body).data;
    expect(q.subtotalPaise).toBe(8000);
    expect(q.deliveryFeePaise).toBe(5000);
    expect(q.totalPaise).toBe(13000);
    expect(q.tax).toEqual({ mode: 'inclusive', amountPaise: 0, configured: false });
    expect(q.paymentMethods.find((m) => m.method === 'cod')).toMatchObject({
      available: false,
      reason: 'cod_disabled',
    });
    expect(q.canPlaceOrder).toBe(true);
  });
});

describe('create-order → hosted checkout → webhook', () => {
  it('creates once per idempotency key and opens a single-use session', async () => {
    const placed = await placeOrder(2);
    expect(placed.outcome).toBe('created');
    expect(placed.order.status).toBe('pending_payment');
    expect(placed.paymentAction.type).toBe('hosted_checkout');

    const retry = await post('create-order', customer.token, {
      ...checkout(2),
      quoteId: placed.quote.quoteId,
      idempotencyKey: placed.key,
      returnUrl: RETURN_URL,
    });
    const again = apiSuccessSchema(createOrderDataSchema).parse(retry.body).data;
    expect(again.outcome).toBe('existing');
    expect(again.order.id).toBe(placed.order.id);

    // The retry revoked the first session; the newest one opens once.
    if (
      placed.paymentAction.type !== 'hosted_checkout' ||
      again.paymentAction.type !== 'hosted_checkout'
    )
      throw new Error();
    expect((await openSession(placed.paymentAction.url)).state).not.toBe('ready');
    const session = await openSession(again.paymentAction.url);
    expect(session).toMatchObject({ state: 'ready', amountPaise: 13000, returnUrl: RETURN_URL });
    expect((await openSession(again.paymentAction.url)).state).toBe('used');

    // Customer pays on the provider page → signed webhooks (captured + order.paid).
    const paid = await dev(`/_dev/orders/${session.providerOrderId}/pay`, {
      outcome: 'success',
      duplicateWebhook: true,
    });
    expect((paid.webhooks as { status: number }[]).every((w) => w.status === 200)).toBe(true);
    const confirmed = await status(placed.order.id);
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.paymentStatus).toBe('captured');
    expect(confirmed.timeline.map((t) => t.key)).toContain('payment');

    const { count } = await admin
      .from('order_status_history')
      .select('id', { count: 'exact', head: true })
      .eq('order_id', placed.order.id)
      .eq('new_status', 'confirmed');
    expect(count).toBe(1);
  });

  it('rejects a changed request with QUOTE_CHANGED and the new quote', async () => {
    const q = await quote(2);
    const result = await post('create-order', customer.token, {
      ...checkout(3),
      quoteId: q.quoteId,
      idempotencyKey: randomUUID(),
      returnUrl: RETURN_URL,
    });
    expect(result.status).toBe(409);
    const error = apiErrorSchema.parse(result.body).error;
    expect(error.code).toBe('QUOTE_CHANGED');
    const payload = quoteChangedPayloadSchema.parse(error.payload);
    expect(payload.reason).toBe('changed');
    expect(payload.quote.subtotalPaise).toBe(12000);
  });

  it('orders two packs as one order with one delivery fee (ADR-0021, decision 78)', async () => {
    const body = {
      ...checkout(1),
      packs: [
        { packType: 'three_day', lines: lines(1) },
        { packType: 'five_day', lines: lines(2) },
      ],
    };
    const quoted = await post('get-checkout-quote', customer.token, body);
    expect(quoted.status, JSON.stringify(quoted.body)).toBe(200);
    const q = apiSuccessSchema(checkoutQuoteSchema).parse(quoted.body).data;
    expect(q.packs.map((p) => [p.packType, p.position, p.subtotalPaise])).toEqual([
      ['three_day', 1, 4000],
      ['five_day', 2, 8000],
    ]);
    expect(q.subtotalPaise).toBe(12000);
    expect(q.deliveryFeePaise).toBe(5000);

    const result = await post('create-order', customer.token, {
      ...body,
      quoteId: q.quoteId,
      idempotencyKey: randomUUID(),
      returnUrl: RETURN_URL,
    });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    const data = apiSuccessSchema(createOrderDataSchema).parse(result.body).data;
    if (!createdOrders.includes(data.order.id)) createdOrders.push(data.order.id);
    expect(data.order.packs.map((p) => p.packType)).toEqual(['three_day', 'five_day']);
    expect(data.order.items.map((i) => i.packType)).toEqual(['three_day', 'five_day']);
    expect(data.order.totalPaise).toBe(17000);
    const { count } = await admin
      .from('order_day_packs')
      .select('id', { count: 'exact', head: true })
      .eq('order_id', data.order.id);
    expect(count).toBe(2);
  });

  it('refuses return links outside the allow-list', async () => {
    const q = await quote(1);
    const result = await post('create-order', customer.token, {
      ...checkout(1),
      quoteId: q.quoteId,
      idempotencyKey: randomUUID(),
      returnUrl: 'evil-app://steal',
    });
    expect(result.status).toBe(400);
  });

  it('refuses COD while it is disabled', async () => {
    const result = await post('get-checkout-quote', customer.token, checkout(1, 'cod'));
    const q = apiSuccessSchema(checkoutQuoteSchema).parse(result.body).data;
    expect(q.canPlaceOrder).toBe(false);
    expect(q.issues.map((i) => i.type)).toContain('payment_method_unavailable');
  });
});

describe('razorpay-webhook', () => {
  it('rejects a bad signature and missing event ids', async () => {
    const body = JSON.stringify({ event: 'payment.captured', payload: {} });
    const bad = await fetch(`${SUPABASE_URL}/functions/v1/razorpay-webhook`, {
      method: 'POST',
      headers: { 'X-Razorpay-Signature': 'f'.repeat(64), 'X-Razorpay-Event-Id': 'evt_it_bad' },
      body,
    });
    expect(bad.status).toBe(401);
    const noId = await fetch(`${SUPABASE_URL}/functions/v1/razorpay-webhook`, {
      method: 'POST',
      headers: {
        'X-Razorpay-Signature': createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex'),
      },
      body,
    });
    expect(noId.status).toBe(400);
  });

  it('quarantines an amount mismatch instead of confirming', async () => {
    const placed = await placeOrder(1);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error();
    const session = await openSession(placed.paymentAction.url);
    await dev(`/_dev/orders/${session.providerOrderId}/pay`, { outcome: 'success', amount: 100 });
    const current = await status(placed.order.id);
    expect(current.status).toBe('pending_payment');
    expect(current.payment.underReview).toBe(true);
    const { data } = await finance.client
      .from('payment_exceptions')
      .select('exception_type')
      .eq('order_id', placed.order.id);
    expect(data?.map((e) => e.exception_type)).toContain('amount_mismatch');
  });
});

describe('payment recovery', () => {
  it('confirms a payment whose webhook never arrived (server-side status check)', async () => {
    const placed = await placeOrder(1);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error();
    const session = await openSession(placed.paymentAction.url);
    await dev(`/_dev/orders/${session.providerOrderId}/pay`, { outcome: 'success_no_webhook' });
    const current = await waitFor(
      () => status(placed.order.id),
      (s) => s.status === 'confirmed',
    );
    expect(current.paymentStatus).toBe('captured');
  });

  it('keeps a failed attempt payable and resumes with a new session (no new order)', async () => {
    const placed = await placeOrder(1);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error();
    const session = await openSession(placed.paymentAction.url);
    await dev(`/_dev/orders/${session.providerOrderId}/pay`, { outcome: 'failure' });
    const failed = await status(placed.order.id);
    expect(failed.payment.attempt).toBe('failed');
    expect(failed.payment.canResume).toBe(true);

    const resumed = await post('resume-payment', customer.token, {
      orderId: placed.order.id,
      returnUrl: RETURN_URL,
    });
    expect(resumed.status).toBe(200);
    const action = apiSuccessSchema(resumePaymentDataSchema).parse(resumed.body).data.paymentAction;
    if (action.type !== 'hosted_checkout') throw new Error();
    const reopened = await openSession(action.url);
    expect(reopened.providerOrderId).toBe(session.providerOrderId);
    expect((await status(placed.order.id)).payment.attempt).toBe('none');
  });

  it('cancels and releases a new order when the provider is down (compensation)', async () => {
    await dev('/_dev/fail-next', { pathPattern: '^POST /v1/orders$', status: 503 });
    const q = await quote(1);
    const key = randomUUID();
    const result = await post('create-order', customer.token, {
      ...checkout(1),
      quoteId: q.quoteId,
      idempotencyKey: key,
      returnUrl: RETURN_URL,
    });
    expect(result.status).toBe(503);
    const { data } = await admin
      .from('orders')
      .select('id, status, payment_status')
      .eq('idempotency_key', key)
      .single();
    expect(data).toMatchObject({ status: 'cancelled', payment_status: 'voided' });
    const { count } = await admin
      .from('inventory_reservations')
      .select('id', { count: 'exact', head: true })
      .eq('reference_id', data?.id ?? '')
      .eq('status', 'active');
    expect(count).toBe(0);
  });
});

describe('scheduled jobs', () => {
  it('refuse calls without the cron secret', async () => {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/expire-reservations`, {
      method: 'POST',
    });
    expect(response.status).toBe(401);
  });

  it('expire-reservations releases an unpaid order but confirms one the provider captured', async () => {
    const unpaid = await placeOrder(1);
    const paidLate = await placeOrder(1);
    if (paidLate.paymentAction.type !== 'hosted_checkout') throw new Error();
    const session = await openSession(paidLate.paymentAction.url);
    await dev(`/_dev/orders/${session.providerOrderId}/pay`, { outcome: 'success_no_webhook' });
    await admin
      .from('orders')
      .update({ reservation_expires_at: new Date(Date.now() - 1000).toISOString() })
      .in('id', [unpaid.order.id, paidLate.order.id]);

    await runJob('expire-reservations');
    const expired = await waitFor(
      () => status(unpaid.order.id),
      (s) => s.status === 'cancelled',
    );
    expect(expired.paymentStatus).toBe('voided');
    const { count } = await admin
      .from('inventory_reservations')
      .select('id', { count: 'exact', head: true })
      .eq('reference_id', unpaid.order.id)
      .eq('status', 'expired');
    expect(count).toBeGreaterThan(0);
    const confirmed = await waitFor(
      () => status(paidLate.order.id),
      (s) => s.status === 'confirmed',
    );
    expect(confirmed.paymentStatus).toBe('captured');
  });

  it('reconcile-payments records a capture the webhook missed', async () => {
    const placed = await placeOrder(1);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error();
    const session = await openSession(placed.paymentAction.url);
    await dev(`/_dev/orders/${session.providerOrderId}/pay`, { outcome: 'success_no_webhook' });
    await runJob('reconcile-payments', '?minAgeSeconds=0');
    const { data } = await admin
      .from('orders')
      .select('status, payment_status')
      .eq('id', placed.order.id)
      .single();
    expect(data).toMatchObject({ status: 'confirmed', payment_status: 'captured' });
  });
});

describe('refunds and cancellation', () => {
  it('finance refunds through the provider; the webhook completes it', async () => {
    const placed = await placeOrder(1);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error();
    await dev(`/_dev/orders/${(await openSession(placed.paymentAction.url)).providerOrderId}/pay`, {
      outcome: 'success',
    });
    await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'captured',
    );

    const { data: session } = await finance.client.auth.getSession();
    const token = session.session?.access_token ?? null;
    const tooMuch = await post('create-refund', token, {
      orderId: placed.order.id,
      amountPaise: 999999,
      reason: 'IT refund',
      idempotencyKey: `it-refund-${randomUUID()}`,
    });
    expect(tooMuch.status).toBe(400);
    const opsToken = (await ops.client.auth.getSession()).data.session?.access_token ?? null;
    const forbidden = await post('create-refund', opsToken, {
      orderId: placed.order.id,
      reason: 'IT refund',
      idempotencyKey: `it-refund-${randomUUID()}`,
    });
    expect(forbidden.status).toBe(403);

    const refund = await post('create-refund', token, {
      orderId: placed.order.id,
      amountPaise: 4000,
      reason: 'IT partial refund',
      idempotencyKey: `it-refund-${randomUUID()}`,
    });
    expect(refund.status, JSON.stringify(refund.body)).toBe(200);
    expect((refund.body as { data: { status: string } }).data.status).toBe('pending');
    const after = await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'partially_refunded',
    );
    expect(after.refunds[0]?.status).toBe('processed');
  });

  it('staff cancellation of a paid order refunds the rest automatically', async () => {
    const placed = await placeOrder(1);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error();
    await dev(`/_dev/orders/${(await openSession(placed.paymentAction.url)).providerOrderId}/pay`, {
      outcome: 'success',
    });
    await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'captured',
    );
    const { data: row } = await admin
      .from('orders')
      .select('version')
      .eq('id', placed.order.id)
      .single();
    const { data, error } = await ops.client.rpc('admin_cancel_order', {
      p_order_id: placed.order.id,
      p_reason: 'IT customer request',
      p_expected_version: row?.version,
    });
    expect(error).toBeNull();
    const refundId = (data as { refundId: string }).refundId;
    expect(refundId).toBeTruthy();
    // The canceller (operations) may submit the policy refund their cancellation created…
    const token = (await ops.client.auth.getSession()).data.session?.access_token ?? null;
    const submitted = await post('create-refund', token, { refundId });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const after = await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'refunded',
    );
    expect(after.status).toBe('cancelled');
    expect(after.cancellationEligibility.reason).toBe('already_cancelled');
  });
  it('reconcile-payments submits a cancellation refund that was never submitted', async () => {
    const placed = await placeOrder(1);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error();
    await dev(`/_dev/orders/${(await openSession(placed.paymentAction.url)).providerOrderId}/pay`, {
      outcome: 'success',
    });
    await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'captured',
    );
    const { data: row } = await admin
      .from('orders')
      .select('version')
      .eq('id', placed.order.id)
      .single();
    const { data } = await ops.client.rpc('admin_cancel_order', {
      p_order_id: placed.order.id,
      p_reason: 'IT cancel, refund submission lost',
      p_expected_version: row?.version,
    });
    const refundId = (data as { refundId: string }).refundId;
    const { data: before } = await admin
      .from('refunds')
      .select('status')
      .eq('id', refundId)
      .single();
    expect(before?.status).toBe('requested');
    await runJob('reconcile-payments', '?minAgeSeconds=0');
    const after = await waitFor(
      () => status(placed.order.id),
      (s) => s.paymentStatus === 'refunded',
    );
    expect(after.refunds.map((r) => r.status)).toEqual(['processed']);
  });

  it('operations cannot submit refunds they did not create by cancelling', async () => {
    const opsToken = (await ops.client.auth.getSession()).data.session?.access_token ?? null;
    const { data: anyRefund } = await admin
      .from('refunds')
      .select('id')
      .eq('source', 'admin')
      .limit(1)
      .single();
    const result = await post('create-refund', opsToken, { refundId: anyRefund?.id });
    expect(result.status).toBe(403);
  });
});
