import { randomUUID } from 'node:crypto';
import {
  addBusinessDays,
  apiErrorSchema,
  apiSuccessSchema,
  cancelMilkDayDataSchema,
  changeMilkDayDataSchema,
  createMilkBookingDataSchema,
  milkBookingSummarySchema,
  milkChangeQuoteChangedPayloadSchema,
  milkChangeQuoteSchema,
  milkQuoteSchema,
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

// M2-6 step 6.4 (ADR-0022 §5; decisions 75, 106, 107, 109): changing and cancelling paid milk
// days end to end. get-milk-change-quote prices a change on the server; change-milk-day credits
// less milk to the wallet at once and pays for more from the wallet first, the rest on the hosted
// page (tools/razorpay-mock's signed webhook applies it); the bottles that stay keep their price
// and added bottles cost today's; an unpaid change lapses and the day keeps its milk;
// cancel-milk-day credits the day. The test adds its own milk product and retires it afterwards.
const MOCK = 'http://127.0.0.1:54399';
const CRON_SECRET = process.env.CRON_SECRET ?? 'dev-only-cron-secret-change-me';
const RETURN_URL = 'samkrushi-dev://checkout/return';
const ZONE = '5eed0000-0000-4000-8000-0000000065e1';
const PIN = '999765';

let mock: RazorpayMock | null = null;
let ops: { client: SupabaseClient; userId: string };
let finance: { client: SupabaseClient; userId: string };
let customer: { client: SupabaseClient; token: string; userId: string };
let addressId = '';
let productId = '';
let litre = '';
let half = '';
let twoLitre = '';
const productName = `IT Milk Change ${uniqueMobile()} (DEV)`;
const today = toBusinessDate(new Date());
const day = (offset: number) => addBusinessDays(today, offset);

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

async function booking(id: string) {
  const response = await fetch(functionUrl('get-milk-booking', { bookingId: id }), {
    headers: { Authorization: `Bearer ${customer.token}` },
  });
  expect(response.status).toBe(200);
  return apiSuccessSchema(milkBookingSummarySchema).parse(await response.json()).data;
}

async function walletBalance(): Promise<number> {
  const { data } = await admin
    .from('wallets')
    .select('balance_paise')
    .eq('user_id', customer.userId)
    .maybeSingle();
  return Number(data?.balance_paise ?? 0);
}

async function credit(paise: number) {
  const { data: wallet } = await admin
    .from('wallets')
    .select('version')
    .eq('user_id', customer.userId)
    .maybeSingle();
  const { error } = await finance.client.rpc('admin_adjust_wallet', {
    p_user_id: customer.userId,
    p_kind: 'credit',
    p_amount_paise: paise,
    p_expected_version: Number(wallet?.version ?? 0),
    p_reason: 'IT milk change wallet',
  });
  if (error) throw error;
}

/** Changes a size's price as Milk › Products & limits does. */
async function setPrice(skuId: string, pricePaise: number) {
  const { data: sku } = await admin.from('product_skus').select('version').eq('id', skuId).single();
  const { error } = await ops.client.rpc('admin_update_milk_size', {
    p_sku_id: skuId,
    p_expected_version: Number(sku?.version),
    p_price_paise: pricePaise,
    p_daily_limit: 20,
    p_listed: true,
    p_reason: 'IT milk change price',
  });
  if (error) throw error;
}

/** A change of one day's line: `{ offset, skuId, newSkuId?, bottles, useWallet? }`. */
const change = (c: {
  offset: number;
  skuId: string;
  newSkuId?: string;
  bottles: number;
  useWallet?: boolean;
}) => ({
  productId,
  date: day(c.offset),
  skuId: c.skuId,
  ...(c.newSkuId ? { newSkuId: c.newSkuId } : {}),
  bottles: c.bottles,
  ...(c.useWallet === undefined ? {} : { useWallet: c.useWallet }),
});

async function changeQuote(body: ReturnType<typeof change>) {
  const result = await post('get-milk-change-quote', customer.token, body);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return apiSuccessSchema(milkChangeQuoteSchema).parse(result.body).data;
}

/** Quotes, then changes with the difference the quote showed. */
async function changeDay(body: ReturnType<typeof change>, key = randomUUID()) {
  const q = await changeQuote(body);
  expect(q.canChange, JSON.stringify(q.issues)).toBe(true);
  const result = await post('change-milk-day', customer.token, {
    ...body,
    expectedDifferencePaise: q.differencePaise,
    idempotencyKey: key,
    returnUrl: RETURN_URL,
  });
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return {
    key,
    quote: q,
    ...apiSuccessSchema(changeMilkDayDataSchema).parse(result.body).data,
  };
}

async function cancelDay(offset: number, skuId: string) {
  return post('cancel-milk-day', customer.token, { productId, date: day(offset), skuId });
}

/** What the hosted payment page does on the server: exchange the session token. */
async function openSession(url: string) {
  const token = url.split('/pay/')[1] ?? '';
  const { data, error } = await admin.rpc('service_open_checkout_session', { p_token: token });
  if (error) throw error;
  return data as Record<string, unknown> & { state: string; providerOrderId: string };
}

async function payOnMock(providerOrderId: string) {
  const paid = await fetch(`${MOCK}/_dev/orders/${providerOrderId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ outcome: 'success' }),
  });
  expect(paid.ok).toBe(true);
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

beforeAll(async () => {
  try {
    await fetch(`${MOCK}/_dev/state`);
  } catch {
    mock = await startRazorpayMock({ port: 54399 });
  }
  ops = await userClient('it-m64-ops', ['operations_admin']);
  finance = await userClient('it-m64-finance', ['finance_admin']);
  const ok = (r: { error: unknown }) => {
    if (r.error) throw r.error;
  };
  ok(
    await admin
      .from('service_zones')
      .upsert({ id: ZONE, code: 'IT-M64', name: 'IT M64 Zone', status: 'active', is_test: true }),
  );
  ok(await admin.from('zone_pin_codes').upsert({ pin_code: PIN, zone_id: ZONE, is_active: true }));

  const sizes: [number, number][] = [
    [1000, 6400],
    [500, 3400],
    [2000, 12400],
  ];
  const ids: string[] = [];
  for (const [volume, price] of sizes) {
    const added = await ops.client.rpc('admin_add_milk_size', {
      p_product_id: (productId || null) as unknown as string,
      p_product_name: (productId ? null : productName) as unknown as string,
      p_volume_ml: volume,
      p_price_paise: price,
      p_daily_limit: 20,
      p_listed: true,
      p_reason: `IT milk change product, ${volume} ml`,
    });
    ok(added);
    const result = added.data as { productId: string; skuId: string };
    productId = result.productId;
    ids.push(result.skuId);
  }
  [litre = '', half = '', twoLitre = ''] = ids;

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
      recipientName: 'IT Milk Change',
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

  // Seven bottles of 1 L at ₹64 over five days, paid from the wallet, which is then empty.
  await credit(44800);
  const request = {
    productId,
    addressId,
    useWallet: true,
    days: [
      { date: day(1), skuId: litre, bottles: 3 },
      { date: day(2), skuId: litre, bottles: 1 },
      { date: day(3), skuId: litre, bottles: 1 },
      { date: day(4), skuId: litre, bottles: 1 },
      { date: day(5), skuId: litre, bottles: 1 },
    ],
  };
  const quoted = await post('get-milk-quote', customer.token, request);
  expect(quoted.status, JSON.stringify(quoted.body)).toBe(200);
  const q = apiSuccessSchema(milkQuoteSchema).parse(quoted.body).data;
  const placed = await post('create-milk-booking', customer.token, {
    ...request,
    quoteId: q.quoteId,
    idempotencyKey: randomUUID(),
    returnUrl: RETURN_URL,
  });
  expect(placed.status, JSON.stringify(placed.body)).toBe(200);
  const booked = apiSuccessSchema(createMilkBookingDataSchema).parse(placed.body).data;
  expect(booked.booking).toMatchObject({ status: 'confirmed', kind: 'booking', creditPaise: 0 });
  expect(await walletBalance()).toBe(0);
});

// Products are never deleted: retire the test product so the app and the Milk page don't show it.
afterAll(async () => {
  if (productId) {
    await admin
      .from('products')
      .update({ is_active: false, is_listable: false })
      .eq('id', productId);
  }
  await mock?.close();
});

describe('get-milk-change-quote', () => {
  it('requires sign-in', async () => {
    const result = await post(
      'get-milk-change-quote',
      null,
      change({ offset: 1, skuId: litre, bottles: 1 }),
    );
    expect(result.status).toBe(401);
  });

  it('names what stops a change: a closed day, a day without milk', async () => {
    const closed = await changeQuote(change({ offset: 0, skuId: litre, bottles: 2 }));
    expect(closed.canChange).toBe(false);
    expect(closed.issues[0]?.type).toBe('date_closed');
    const missing = await changeQuote(change({ offset: 9, skuId: litre, bottles: 2 }));
    expect(missing).toMatchObject({ from: null, canChange: false });
    expect(missing.issues[0]?.type).toBe('day_not_found');
  });
});

describe('change-milk-day', () => {
  it('changes to a cheaper size at once and credits the difference', async () => {
    const changed = await changeDay(
      change({ offset: 3, skuId: litre, newSkuId: half, bottles: 1 }),
    );
    expect(changed.quote).toMatchObject({ creditPaise: 3000, differencePaise: -3000 });
    expect(changed.outcome).toBe('applied');
    expect(changed.paymentAction).toBeNull();
    expect(changed.change).toMatchObject({ status: 'applied', creditPaise: 3000 });
    expect(await walletBalance()).toBe(3000);
    // The change booking holds the new milk, paid by the old.
    const paidBy = await booking(changed.change.bookingId ?? '');
    expect(paidBy).toMatchObject({ kind: 'change', status: 'confirmed', creditPaise: 3400 });
  });

  it('charges added bottles today’s price, the wallet first and the rest on the hosted page (decision 109)', async () => {
    await setPrice(litre, 7000);
    const changed = await changeDay(change({ offset: 1, skuId: litre, bottles: 4 }));
    expect(changed.quote).toMatchObject({
      from: { bottles: 3, amountPaise: 19200 },
      to: { bottles: 4, unitPricePaise: 7000, amountPaise: 26200 },
      payablePaise: 7000,
      walletPaise: 3000,
      onlinePaise: 4000,
    });
    expect(changed.outcome).toBe('pending_payment');
    expect(changed.change.bookingNumber).toMatch(/^SAM-MLK-\d{6}$/);
    if (changed.paymentAction?.type !== 'hosted_checkout') throw new Error('no payment action');
    expect(await walletBalance()).toBe(0);

    // Until the payment arrives the day keeps its old milk and can't change again.
    const blocked = await changeQuote(change({ offset: 1, skuId: litre, bottles: 2 }));
    expect(blocked.issues[0]?.type).toBe('change_pending');
    const cancel = await cancelDay(1, litre);
    expect(cancel.status).toBe(409);
    expect(apiErrorSchema.parse(cancel.body).error.message).toMatch(/waiting for its payment/);

    // The same key returns the same change with a fresh payment page.
    const retry = await post('change-milk-day', customer.token, {
      ...change({ offset: 1, skuId: litre, bottles: 4 }),
      expectedDifferencePaise: changed.quote.differencePaise,
      idempotencyKey: changed.key,
      returnUrl: RETURN_URL,
    });
    const again = apiSuccessSchema(changeMilkDayDataSchema).parse(retry.body).data;
    expect(again.outcome).toBe('existing');
    expect(again.change.id).toBe(changed.change.id);
    if (again.paymentAction?.type !== 'hosted_checkout') throw new Error('no payment action');

    const session = await openSession(again.paymentAction.url);
    expect(session).toMatchObject({
      state: 'ready',
      kind: 'milk',
      orderNumber: changed.change.bookingNumber,
      amountPaise: 4000,
      subtotalPaise: 7000,
      walletPaise: 3000,
      creditPaise: 0,
      daysCount: 1,
      bottlesCount: 1,
    });
    await payOnMock(session.providerOrderId);
    expect(await booking(changed.change.bookingId ?? '')).toMatchObject({
      kind: 'change',
      status: 'confirmed',
      paymentStatus: 'captured',
    });
    const after = await changeQuote(change({ offset: 1, skuId: litre, bottles: 4 }));
    expect(after.from).toMatchObject({ bottles: 4, amountPaise: 26200 });
    expect(after.issues[0]?.type).toBe('unchanged');
  });

  it('credits fewer bottles at once, each at the price it was paid, and keeps the key', async () => {
    // The newest bottle (₹70) goes back first, then two of the ₹64 ones.
    const changed = await changeDay(change({ offset: 1, skuId: litre, bottles: 1 }));
    expect(changed.quote).toMatchObject({ creditPaise: 19800, differencePaise: -19800 });
    expect(changed.outcome).toBe('applied');
    expect(changed.change).toMatchObject({
      status: 'applied',
      from: { bottles: 4, amountPaise: 26200 },
      to: { bottles: 1, amountPaise: 6400 },
      creditPaise: 19800,
      bookingId: null,
    });
    expect(changed.paymentAction).toBeNull();
    expect(await walletBalance()).toBe(19800);

    const retry = await post('change-milk-day', customer.token, {
      ...change({ offset: 1, skuId: litre, bottles: 1 }),
      expectedDifferencePaise: changed.quote.differencePaise,
      idempotencyKey: changed.key,
      returnUrl: RETURN_URL,
    });
    const again = apiSuccessSchema(changeMilkDayDataSchema).parse(retry.body).data;
    expect(again).toMatchObject({ outcome: 'existing', paymentAction: null });
    expect(again.change.id).toBe(changed.change.id);
    expect(await walletBalance()).toBe(19800);

    const reused = await post('change-milk-day', customer.token, {
      ...change({ offset: 1, skuId: litre, bottles: 2 }),
      expectedDifferencePaise: 7000,
      idempotencyKey: changed.key,
      returnUrl: RETURN_URL,
    });
    expect(reused.status).toBe(409);
  });

  it('answers QUOTE_CHANGED with the new quote when the difference is not the one shown', async () => {
    const result = await post('change-milk-day', customer.token, {
      ...change({ offset: 1, skuId: litre, bottles: 2 }),
      expectedDifferencePaise: 6400,
      idempotencyKey: randomUUID(),
      returnUrl: RETURN_URL,
    });
    expect(result.status).toBe(409);
    const error = apiErrorSchema.parse(result.body).error;
    expect(error.code).toBe('QUOTE_CHANGED');
    const payload = milkChangeQuoteChangedPayloadSchema.parse(error.payload);
    expect(payload).toMatchObject({ reason: 'changed', quote: { differencePaise: 7000 } });
    expect(await walletBalance()).toBe(19800);
  });

  it('changes to a dearer size: the old milk pays first, the rest online', async () => {
    const changed = await changeDay(
      change({ offset: 2, skuId: litre, newSkuId: twoLitre, bottles: 1, useWallet: false }),
    );
    expect(changed.quote).toMatchObject({ payablePaise: 6000, walletPaise: 0, onlinePaise: 6000 });
    expect(changed.outcome).toBe('pending_payment');
    if (changed.paymentAction?.type !== 'hosted_checkout') throw new Error('no payment action');
    const session = await openSession(changed.paymentAction.url);
    expect(session).toMatchObject({
      state: 'ready',
      amountPaise: 6000,
      subtotalPaise: 12400,
      creditPaise: 6400,
      walletPaise: 0,
    });
    await payOnMock(session.providerOrderId);
    expect(await booking(changed.change.bookingId ?? '')).toMatchObject({
      kind: 'change',
      status: 'confirmed',
      creditPaise: 6400,
      totalPaise: 12400,
      onlinePaise: 6000,
    });
    const old = await changeQuote(change({ offset: 2, skuId: litre, bottles: 1 }));
    expect(old.issues[0]?.type).toBe('day_not_found');
    const now = await changeQuote(change({ offset: 2, skuId: twoLitre, bottles: 1 }));
    expect(now.from).toMatchObject({ sizeLabel: '2 L', bottles: 1, amountPaise: 12400 });
  });

  it('lets an unpaid change lapse; the day keeps its milk', async () => {
    const changed = await changeDay(
      change({ offset: 5, skuId: litre, bottles: 2, useWallet: false }),
    );
    expect(changed.outcome).toBe('pending_payment');
    const bookingId = changed.change.bookingId ?? '';
    const { error } = await admin
      .from('milk_bookings')
      .update({ hold_expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', bookingId);
    expect(error).toBeNull();
    await runExpiry();
    expect((await booking(bookingId)).status).toBe('cancelled');
    const kept = await changeQuote(change({ offset: 5, skuId: litre, bottles: 2 }));
    expect(kept.from).toMatchObject({ bottles: 1, amountPaise: 6400 });
    expect(kept.canChange).toBe(true);
  });
});

describe('cancel-milk-day', () => {
  it('requires sign-in', async () => {
    const result = await post('cancel-milk-day', null, {
      productId,
      date: day(4),
      skuId: litre,
    });
    expect(result.status).toBe(401);
  });

  it('credits the day to the wallet at once and answers already_cancelled after', async () => {
    const result = await cancelDay(4, litre);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    expect(apiSuccessSchema(cancelMilkDayDataSchema).parse(result.body).data).toEqual({
      outcome: 'cancelled',
      date: day(4),
      skuId: litre,
      bottles: 1,
      creditedPaise: 6400,
      balancePaise: 26200,
    });
    expect(await walletBalance()).toBe(26200);
    const again = await cancelDay(4, litre);
    expect(apiSuccessSchema(cancelMilkDayDataSchema).parse(again.body).data).toMatchObject({
      outcome: 'already_cancelled',
      balancePaise: 26200,
    });
  });

  it('refuses a closed day and a day without milk', async () => {
    const closed = await cancelDay(0, litre);
    expect(closed.status).toBe(409);
    expect(apiErrorSchema.parse(closed.body).error.message).toBe(
      'This day can no longer be changed.',
    );
    const missing = await cancelDay(9, litre);
    expect(missing.status).toBe(404);
  });
});
