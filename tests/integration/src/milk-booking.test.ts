import { randomUUID } from 'node:crypto';
import {
  addBusinessDays,
  apiErrorSchema,
  apiSuccessSchema,
  createMilkBookingDataSchema,
  milkBookingSummarySchema,
  milkQuoteChangedPayloadSchema,
  milkQuoteSchema,
  resumeMilkPaymentDataSchema,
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

// M2-6 step 6.3 (ADR-0022 §3–§4): milk bookings end to end. get-milk-quote prices on the
// server with the wallet first (decision 106) and no delivery fee (decision 105);
// create-milk-booking takes the bottles and pays the wallet part; the online part goes through
// the hosted page and tools/razorpay-mock's signed webhook; a booking the wallet covers needs no
// payment; a lapsed hold gives back the bottles and the wallet part (expire-reservations); the
// Payments tab lists bookings. The test adds its own milk product and retires it afterwards.
const MOCK = 'http://127.0.0.1:54399';
const CRON_SECRET = process.env.CRON_SECRET ?? 'dev-only-cron-secret-change-me';
const RETURN_URL = 'samkrushi-dev://checkout/return';
const ZONE = '5eed0000-0000-4000-8000-0000000063e1';
const PIN = '999763';

let mock: RazorpayMock | null = null;
let ops: { client: SupabaseClient; userId: string };
let finance: { client: SupabaseClient; userId: string };
let customer: { client: SupabaseClient; token: string; userId: string };
let addressId = '';
let productId = '';
let litre = '';
let half = '';
const productName = `IT Milk Booking ${uniqueMobile()} (DEV)`;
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
    p_reason: 'IT milk booking wallet',
  });
  if (error) throw error;
}

const request = (days: { offset: number; skuId: string; bottles: number }[], useWallet = true) => ({
  productId,
  addressId,
  useWallet,
  days: days.map((d) => ({ date: day(d.offset), skuId: d.skuId, bottles: d.bottles })),
});

async function quote(body: ReturnType<typeof request>) {
  const result = await post('get-milk-quote', customer.token, body);
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return apiSuccessSchema(milkQuoteSchema).parse(result.body).data;
}

async function book(body: ReturnType<typeof request>, key = randomUUID()) {
  const q = await quote(body);
  const result = await post('create-milk-booking', customer.token, {
    ...body,
    quoteId: q.quoteId,
    idempotencyKey: key,
    returnUrl: RETURN_URL,
  });
  expect(result.status, JSON.stringify(result.body)).toBe(200);
  return {
    key,
    quote: q,
    ...apiSuccessSchema(createMilkBookingDataSchema).parse(result.body).data,
  };
}

/** What the hosted payment page does on the server: exchange the session token. */
async function openSession(url: string) {
  const token = url.split('/pay/')[1] ?? '';
  const { data, error } = await admin.rpc('service_open_checkout_session', { p_token: token });
  if (error) throw error;
  return data as Record<string, unknown> & { state: string; providerOrderId: string };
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
  ops = await userClient('it-m63-ops', ['operations_admin']);
  finance = await userClient('it-m63-finance', ['finance_admin']);
  const ok = (r: { error: unknown }) => {
    if (r.error) throw r.error;
  };
  ok(
    await admin
      .from('service_zones')
      .upsert({ id: ZONE, code: 'IT-M63', name: 'IT M63 Zone', status: 'active', is_test: true }),
  );
  ok(await admin.from('zone_pin_codes').upsert({ pin_code: PIN, zone_id: ZONE, is_active: true }));

  const added = await ops.client.rpc('admin_add_milk_size', {
    p_product_id: null as unknown as string,
    p_product_name: productName,
    p_volume_ml: 1000,
    p_price_paise: 6400,
    p_daily_limit: 20,
    p_listed: true,
    p_reason: 'IT milk booking product',
  });
  ok(added);
  ({ productId, skuId: litre } = added.data as { productId: string; skuId: string });
  const second = await ops.client.rpc('admin_add_milk_size', {
    p_product_id: productId,
    p_product_name: null as unknown as string,
    p_volume_ml: 500,
    p_price_paise: 3400,
    p_daily_limit: 20,
    p_listed: true,
    p_reason: 'IT milk booking product, 500 ml',
  });
  ok(second);
  half = (second.data as { skuId: string }).skuId;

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
      recipientName: 'IT Milk',
      contactPhone: phone.slice(3),
      line1: 'IT House 63, IT Street',
      locality: 'IT Locality',
      city: 'IT City',
      state: 'IT State',
      pinCode: PIN,
      makeDefault: true,
    },
  });
  expect(saved.status, JSON.stringify(saved.body)).toBe(200);
  addressId = (saved.body as { data: { id: string } }).data.id;
  await credit(5000);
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

describe('get-milk-quote', () => {
  it('requires sign-in', async () => {
    const result = await post(
      'get-milk-quote',
      null,
      request([{ offset: 1, skuId: litre, bottles: 1 }]),
    );
    expect(result.status).toBe(401);
  });

  it('prices on the server, the wallet first and no delivery fee', async () => {
    const q = await quote(
      request([
        { offset: 1, skuId: litre, bottles: 1 },
        { offset: 2, skuId: half, bottles: 2 },
      ]),
    );
    expect(q.canBook).toBe(true);
    expect(q).toMatchObject({
      subtotalPaise: 13200,
      deliveryFeePaise: 0,
      totalPaise: 13200,
      walletBalancePaise: 5000,
      walletPaise: 5000,
      onlinePaise: 8200,
      daysCount: 2,
      bottlesCount: 3,
      windowFirstDate: day(1),
    });
    const unticked = await quote(request([{ offset: 1, skuId: litre, bottles: 1 }], false));
    expect(unticked).toMatchObject({ walletPaise: 0, onlinePaise: 6400 });
  });

  it('refuses a day past its cutoff', async () => {
    const q = await quote(request([{ offset: 0, skuId: litre, bottles: 1 }]));
    expect(q.canBook).toBe(false);
    expect(q.days[0]?.issues[0]?.type).toBe('date_closed');
  });
});

describe('create-milk-booking → hosted checkout → webhook', () => {
  let pendingId = '';

  it('books, pays the online part on the hosted page and confirms on the webhook', async () => {
    const placed = await book(
      request([
        { offset: 1, skuId: litre, bottles: 1 },
        { offset: 2, skuId: half, bottles: 2 },
      ]),
    );
    expect(placed.outcome).toBe('created');
    expect(placed.booking.bookingNumber).toMatch(/^SAM-MLK-\d{6}$/);
    expect(placed.booking).toMatchObject({
      status: 'pending_payment',
      walletPaise: 5000,
      onlinePaise: 8200,
      paymentStatus: 'pending',
    });
    expect(await walletBalance()).toBe(0);
    if (placed.paymentAction.type !== 'hosted_checkout') throw new Error('no payment action');

    const retry = await post('create-milk-booking', customer.token, {
      ...request([
        { offset: 1, skuId: litre, bottles: 1 },
        { offset: 2, skuId: half, bottles: 2 },
      ]),
      quoteId: placed.quote.quoteId,
      idempotencyKey: placed.key,
      returnUrl: RETURN_URL,
    });
    const again = apiSuccessSchema(createMilkBookingDataSchema).parse(retry.body).data;
    expect(again.outcome).toBe('existing');
    expect(again.booking.id).toBe(placed.booking.id);
    if (again.paymentAction.type !== 'hosted_checkout') throw new Error('no payment action');

    const session = await openSession(again.paymentAction.url);
    expect(session).toMatchObject({
      state: 'ready',
      kind: 'milk',
      bookingId: placed.booking.id,
      orderNumber: placed.booking.bookingNumber,
      amountPaise: 8200,
      walletPaise: 5000,
      daysCount: 2,
      bottlesCount: 3,
    });
    const paid = await fetch(`${MOCK}/_dev/orders/${session.providerOrderId}/pay`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome: 'success' }),
    });
    expect(paid.ok).toBe(true);
    const confirmed = await booking(placed.booking.id);
    expect(confirmed).toMatchObject({ status: 'confirmed', paymentStatus: 'captured' });

    // Finance sees the booking's payment on Payments & refunds.
    const { data: list, error } = await finance.client.rpc('admin_list_payments', {
      p_page_size: 100,
    });
    expect(error).toBeNull();
    const row = (
      list as { items: { bookingNumber: string | null; orderId: string | null }[] }
    ).items.find((item) => item.bookingNumber === placed.booking.bookingNumber);
    expect(row?.orderId).toBeNull();
  });

  it('books from the wallet alone without an online payment (decision 106)', async () => {
    await credit(6400);
    const placed = await book(request([{ offset: 3, skuId: litre, bottles: 1 }]));
    expect(placed.paymentAction).toEqual({ type: 'none', reason: 'wallet_paid' });
    expect(placed.booking).toMatchObject({
      status: 'confirmed',
      walletPaise: 6400,
      onlinePaise: 0,
      paymentStatus: 'not_required',
    });
    const resumed = await post('resume-milk-payment', customer.token, {
      bookingId: placed.booking.id,
      returnUrl: RETURN_URL,
    });
    expect(resumed.status).toBe(409);
    expect(apiErrorSchema.parse(resumed.body).error.message).toMatch(/paid from your wallet/);
  });

  it('answers a changed request with QUOTE_CHANGED and the new quote', async () => {
    const q = await quote(request([{ offset: 4, skuId: litre, bottles: 1 }]));
    const result = await post('create-milk-booking', customer.token, {
      ...request([{ offset: 4, skuId: litre, bottles: 2 }]),
      quoteId: q.quoteId,
      idempotencyKey: randomUUID(),
      returnUrl: RETURN_URL,
    });
    expect(result.status).toBe(409);
    const error = apiErrorSchema.parse(result.body).error;
    expect(error.code).toBe('QUOTE_CHANGED');
    const payload = milkQuoteChangedPayloadSchema.parse(error.payload);
    expect(payload.reason).toBe('changed');
    expect(payload.quote.subtotalPaise).toBe(12800);
  });

  it('resumes the payment of a booking that still waits for it', async () => {
    await credit(2000);
    const placed = await book(request([{ offset: 5, skuId: litre, bottles: 1 }]));
    pendingId = placed.booking.id;
    expect(placed.booking).toMatchObject({
      status: 'pending_payment',
      walletPaise: 2000,
      onlinePaise: 4400,
    });
    const resumed = await post('resume-milk-payment', customer.token, {
      bookingId: pendingId,
      returnUrl: RETURN_URL,
    });
    expect(resumed.status, JSON.stringify(resumed.body)).toBe(200);
    const data = apiSuccessSchema(resumeMilkPaymentDataSchema).parse(resumed.body).data;
    expect(data.paymentAction.type).toBe('hosted_checkout');
  });

  it('expire-reservations gives back the bottles and the wallet part of a lapsed hold', async () => {
    const { error } = await admin
      .from('milk_bookings')
      .update({ hold_expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq('id', pendingId);
    expect(error).toBeNull();
    const counts = await runExpiry();
    expect(Number(counts.milkCandidates)).toBeGreaterThanOrEqual(1);
    const lapsed = await booking(pendingId);
    expect(lapsed.status).toBe('cancelled');
    expect(lapsed.days.every((d) => d.status === 'cancelled')).toBe(true);
    expect(await walletBalance()).toBe(2000);
    const { data: count } = await admin
      .from('milk_daily_counts')
      .select('booked_bottles')
      .eq('sku_id', litre)
      .eq('delivery_date', day(5))
      .maybeSingle();
    expect(Number(count?.booked_bottles ?? 0)).toBe(0);
  });
});
