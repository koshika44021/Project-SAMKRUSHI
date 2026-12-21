import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Places real orders through the customer API for admin E2E tests (Phase 6):
 * IT zone/slot/product fixtures, a phone-OTP test customer, quote →
 * create-order → hosted session, and payments through tools/razorpay-mock.
 * LOCAL stack only; requires `supabase functions serve` and `pnpm dev:payments`.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? '';
const secret = process.env.SUPABASE_SECRET_KEY ?? '';
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(url)) throw new Error('Local stack only.');
export const MOCK = (process.env.RAZORPAY_API_BASE_URL ?? 'http://127.0.0.1:54399').replace(
  /\/$/,
  '',
);
const admin = createClient(url, secret, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ZONE = '5eed0000-0000-4000-8000-0000000007e1';
const SLOT = '5eed0000-0000-4000-8000-0000000007e2';
const CATEGORY = '5eed0000-0000-4000-8000-0000000007e3';
const PRODUCT = '5eed0000-0000-4000-8000-0000000007e4';
export const SKU = '5eed0000-0000-4000-8000-0000000007e5';
const SUPPLIER = '5eed0000-0000-4000-8000-0000000007e6';
const PIN = '999702';
const PHONE = '+919999900003';
const RETURN_URL = 'samkrushi-dev://checkout/return';

const ok = <T extends { error: unknown }>(r: T) => {
  if (r.error) throw r.error;
  return r;
};

/** Delivery date of the fixture slot (pass it as ?date= to picking/dispatch). */
export const FIXTURE_DATE = new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 10);
/** The fixture slot's window as Picking & packing keys it (?slot=). */
export const FIXTURE_SLOT = '06:00-08:00';

async function fixtures() {
  const tomorrow = FIXTURE_DATE;
  ok(
    await admin
      .from('service_zones')
      .upsert({ id: ZONE, code: 'E2E-P6', name: 'E2E P6 Zone', status: 'active', is_test: true }),
  );
  ok(await admin.from('zone_pin_codes').upsert({ pin_code: PIN, zone_id: ZONE, is_active: true }));
  const slot = {
    zone_id: ZONE,
    slot_date: tomorrow,
    starts_at: '06:00',
    ends_at: '08:00',
    cutoff_at: new Date(Date.now() + 12 * 3600_000).toISOString(),
    capacity: 100000,
    status: 'open',
  };
  const { data: existing } = await admin
    .from('delivery_slots')
    .select('id')
    .eq('id', SLOT)
    .maybeSingle();
  ok(
    existing
      ? await admin.from('delivery_slots').update(slot).eq('id', SLOT)
      : await admin.from('delivery_slots').insert({ id: SLOT, ...slot }),
  );
  ok(await admin.from('categories').upsert({ id: CATEGORY, code: 'e2e-p6', name: 'E2E P6' }));
  ok(
    await admin.from('products').upsert({
      id: PRODUCT,
      product_code: 'E2E-P6-ONION',
      category_id: CATEGORY,
      name: 'E2E P6 Onion (DEV)',
      slug: 'e2e-p6-onion',
      base_unit: 'kg',
      is_listable: true,
      is_active: true,
    }),
  );
  ok(
    await admin.from('product_skus').upsert({
      id: SKU,
      product_id: PRODUCT,
      sku_code: 'E2E-P6-ONI-1KG',
      label: '1 kg',
      pack_quantity: 1,
      sale_unit: 'pack',
      price_paise: 3500,
      is_active: true,
    }),
  );
  ok(
    await admin.from('suppliers').upsert({
      id: SUPPLIER,
      supplier_code: 'SAM-FRM-970002',
      name: 'E2E P6 Farmer',
      supplier_type: 'farmer',
      status: 'active',
    }),
  );
  ok(await admin.from('supply_confirmation_sources').upsert({ code: 'e2e_p6', label: 'E2E P6' }));
  // Active staff only: access.spec deactivates a staff member, and supply needs an active confirmer.
  const { data: staff } = await admin
    .from('staff_profiles')
    .select('user_id')
    .eq('is_active', true)
    .limit(1)
    .single();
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
        confirmation_source: 'e2e_p6',
        confirmed_by: staff?.user_id,
        confirmed_at: new Date().toISOString(),
      }),
    );
  }
}

let customer: { client: SupabaseClient; token: string; addressId: string } | null = null;

async function call(name: string, token: string, body: unknown) {
  const response = await fetch(`${url}/functions/v1/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const json = (await response.json()) as { data?: Record<string, unknown>; error?: unknown };
  if (!response.ok) throw new Error(`${name} ${response.status}: ${JSON.stringify(json.error)}`);
  return json.data as Record<string, unknown>;
}

async function signedInCustomer() {
  if (customer) return customer;
  await fixtures();
  const client = createClient(url, publishable, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  ok(await client.auth.signInWithOtp({ phone: PHONE }));
  const verified = ok(await client.auth.verifyOtp({ phone: PHONE, token: '123456', type: 'sms' }));
  const token = verified.data.session?.access_token ?? '';
  const saved = await call('save-address', token, {
    action: 'create',
    address: {
      label: 'home',
      recipientName: 'E2E Checkout Customer',
      contactPhone: '99999 00003',
      line1: 'E2E House 7',
      locality: 'E2E Locality',
      city: 'E2E City',
      state: 'E2E State',
      pinCode: PIN,
      makeDefault: true,
    },
  });
  customer = { client, token, addressId: saved.id as string };
  return customer;
}

export interface PlacedOrder {
  orderId: string;
  orderNumber: string;
  paymentUrl: string;
  token: string;
}

/**
 * quote → create-order (online). Returns the hosted payment page URL. Each pack
 * type gets one line of the fixture size (decision 101 allows a size in several packs).
 */
export async function placeOrder(
  quantity = 1,
  packTypes: readonly string[] = ['three_day'],
  { useWallet = false }: { useWallet?: boolean } = {},
): Promise<PlacedOrder> {
  const c = await signedInCustomer();
  const request = {
    packs: packTypes.map((packType) => ({ packType, lines: [{ skuId: SKU, quantity }] })),
    addressId: c.addressId,
    slotId: SLOT,
    paymentMethod: 'online',
    // "Use wallet balance" (decision 106): the wallet pays first, the payment page the rest.
    ...(useWallet ? { useWallet } : {}),
  };
  const quote = await call('get-checkout-quote', c.token, request);
  const created = await call('create-order', c.token, {
    ...request,
    quoteId: quote.quoteId,
    idempotencyKey: randomUUID(),
    returnUrl: RETURN_URL,
  });
  const order = created.order as { id: string; orderNumber: string };
  const action = created.paymentAction as { type: string; url: string };
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    paymentUrl: action.url,
    token: action.url.split('/pay/')[1] ?? '',
  };
}

/** What a customer paying on Razorpay produces (signed webhooks from the mock). */
export async function payOrder(order: PlacedOrder): Promise<void> {
  const { data, error } = await admin.rpc('service_open_checkout_session', {
    p_token: order.token,
  });
  if (error) throw error;
  const providerOrderId = (data as { providerOrderId: string }).providerOrderId;
  const response = await fetch(`${MOCK}/_dev/orders/${providerOrderId}/pay`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ outcome: 'success' }),
  });
  if (!response.ok) throw new Error('mock payment failed');
  await waitForOrder(order.orderId, (o) => o.payment_status === 'captured');
}

export async function waitForOrder(
  orderId: string,
  done: (o: { status: string; payment_status: string }) => boolean,
  ms = 15_000,
): Promise<{ status: string; payment_status: string }> {
  const until = Date.now() + ms;
  for (;;) {
    const { data } = await admin
      .from('orders')
      .select('status, payment_status')
      .eq('id', orderId)
      .single();
    if (data && (done(data) || Date.now() > until)) return data;
    await new Promise((r) => setTimeout(r, 300));
  }
}

/**
 * Receives fresh stock for the fixture product (Phase 7 packing needs
 * batches): a new DEV supplier + confirmed supply, PO from supply, posted
 * goods receipt — through the real RPCs as the E2E operations user.
 */
export async function receiveStock(
  quantity: number,
  opsEmail: string,
  password: string,
): Promise<void> {
  await fixtures();
  const opsClient = createClient(url, publishable, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  ok(await opsClient.auth.signInWithPassword({ email: opsEmail, password }));
  const { data: user } = await opsClient.auth.getUser();
  const supplierId = randomUUID();
  ok(
    await admin.from('suppliers').insert({
      id: supplierId,
      supplier_code: `SAM-FRM-${String(Math.floor(Math.random() * 900000) + 100000)}`,
      name: 'E2E P7 Farmer (DEV)',
      supplier_type: 'farmer',
      status: 'active',
    }),
  );
  ok(
    await admin.from('supply_confirmations').insert({
      supplier_id: supplierId,
      product_id: PRODUCT,
      business_date: FIXTURE_DATE,
      quantity,
      unit: 'kg',
      confirmation_source: 'e2e_p6',
      confirmed_by: user.user?.id,
      confirmed_at: new Date().toISOString(),
    }),
  );
  const po = ok(
    await opsClient.rpc('admin_create_po_from_supply', {
      p_supplier_id: supplierId,
      p_business_date: FIXTURE_DATE,
    }),
  ).data as { id: string };
  ok(
    await opsClient.rpc('admin_set_purchase_order_status', {
      p_po_id: po.id,
      p_expected_version: 1,
      p_action: 'send',
    }),
  );
  const { data: line } = await admin
    .from('purchase_order_lines')
    .select('id')
    .eq('purchase_order_id', po.id)
    .single();
  const grn = ok(
    await opsClient.rpc('admin_create_goods_receipt', {
      p_po_id: po.id,
      p_lines: [
        {
          poLineId: line?.id,
          received: String(quantity),
          accepted: String(quantity),
          rejected: '0',
          damaged: '0',
        },
      ],
    }),
  ).data as { id: string };
  ok(
    await opsClient.rpc('admin_post_goods_receipt', {
      p_receipt_id: grn.id,
      p_expected_version: 1,
    }),
  );
}

/** The fixture customer's user id; signing in first creates the profile. */
export async function fixtureCustomerId(): Promise<string> {
  const c = await signedInCustomer();
  const { data } = await c.client.auth.getUser();
  return data.user?.id ?? '';
}

/** A customer's wallet balance in paise (0 before the first entry). */
export async function walletBalance(userId: string): Promise<number> {
  const { data } = ok(
    await admin.from('wallets').select('balance_paise').eq('user_id', userId).maybeSingle(),
  );
  return data?.balance_paise ?? 0;
}

/**
 * Sets a customer's wallet balance with a staff credit or payout through the real RPC, as the
 * E2E finance user (the ledger is append-only, so tests put the balance back this way).
 */
export async function setWalletBalance(
  userId: string,
  paise: number,
  financeEmail: string,
  password: string,
): Promise<void> {
  const { data: wallet } = ok(
    await admin
      .from('wallets')
      .select('version, balance_paise')
      .eq('user_id', userId)
      .maybeSingle(),
  );
  const delta = paise - (wallet?.balance_paise ?? 0);
  if (delta === 0) return;
  const financeClient = createClient(url, publishable, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  ok(await financeClient.auth.signInWithPassword({ email: financeEmail, password }));
  ok(
    await financeClient.rpc('admin_adjust_wallet', {
      p_user_id: userId,
      p_kind: delta > 0 ? 'credit' : 'payout',
      p_amount_paise: Math.abs(delta),
      p_expected_version: wallet?.version ?? 0,
      p_reason: 'E2E wallet at checkout',
    }),
  );
}

// The DEV milk of seed 008: Fresh cow milk (DEV), 1 L at ₹64.
const MILK_PRODUCT = '5eed0000-0000-4000-8001-000000000201';
const MILK_LITRE = '5eed0000-0000-4000-8002-000000000202';

export interface PlacedMilkBooking {
  bookingId: string;
  bookingNumber: string;
  paymentUrl: string;
}

/**
 * quote → create-milk-booking (ADR-0022 §3–§4): one 1 L bottle tomorrow, paid online without
 * the wallet. An unpaid booking lapses with its hold, which gives the bottle back.
 */
export async function bookMilk(): Promise<PlacedMilkBooking> {
  const c = await signedInCustomer();
  const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(
    new Date(Date.now() + 24 * 3600_000),
  );
  const request = {
    productId: MILK_PRODUCT,
    addressId: c.addressId,
    useWallet: false,
    days: [{ date: tomorrow, skuId: MILK_LITRE, bottles: 1 }],
  };
  const quote = await call('get-milk-quote', c.token, request);
  const created = await call('create-milk-booking', c.token, {
    ...request,
    quoteId: quote.quoteId,
    idempotencyKey: randomUUID(),
    returnUrl: RETURN_URL,
  });
  const booking = created.booking as { id: string; bookingNumber: string };
  const action = created.paymentAction as { type: string; url: string };
  return { bookingId: booking.id, bookingNumber: booking.bookingNumber, paymentUrl: action.url };
}

export async function waitForMilkBooking(
  bookingId: string,
  status: string,
  ms = 15_000,
): Promise<string> {
  const until = Date.now() + ms;
  for (;;) {
    const { data } = await admin
      .from('milk_bookings')
      .select('status')
      .eq('id', bookingId)
      .single();
    if (data && (data.status === status || Date.now() > until)) return data.status as string;
    await new Promise((r) => setTimeout(r, 300));
  }
}

/** A customer Edge Function call as the fixture customer (Phase 8: cancel-order, tickets). */
export async function customerCall(name: string, body: unknown): Promise<Record<string, unknown>> {
  const c = await signedInCustomer();
  return call(name, c.token, body);
}

/** Operations start picking (so a customer cancellation becomes a request). */
export async function startPicking(
  orderId: string,
  opsEmail: string,
  password: string,
): Promise<void> {
  const opsClient = createClient(url, publishable, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  ok(await opsClient.auth.signInWithPassword({ email: opsEmail, password }));
  const { data } = await admin.from('orders').select('version').eq('id', orderId).single();
  ok(
    await opsClient.rpc('admin_start_picking', {
      p_order_id: orderId,
      p_expected_version: data?.version,
    }),
  );
}

/** Random password that meets the Auth policy (lower, upper, digit); never used to sign in. */
const throwawayPassword = () => `Aa1-${randomUUID()}`;

/**
 * A fresh DEV rider (closed COD days stay closed, so each run needs its own)
 * with a delivered COD assignment today, as rider_confirm_delivery records it.
 */
export async function codDeliveryForNewRider(
  orderId: string,
  label: string,
  collectedPaise: number,
): Promise<string> {
  const name = `E2E Cash Rider ${label}`;
  const created = ok(
    await admin.auth.admin.createUser({
      email: `cash-rider-${label}-${randomUUID().slice(0, 8)}@e2e.samkrushi.invalid`,
      password: throwawayPassword(),
      email_confirm: true,
    }),
  );
  const riderId = created.data.user?.id ?? '';
  ok(
    await admin
      .from('staff_profiles')
      .insert({ user_id: riderId, full_name: name, is_active: true }),
  );
  ok(await admin.from('user_roles').insert({ user_id: riderId, role: 'rider' }));
  const now = new Date().toISOString();
  ok(
    await admin.from('delivery_assignments').insert({
      order_id: orderId,
      rider_user_id: riderId,
      status: 'delivered',
      cod_due_paise: collectedPaise,
      cod_collected_paise: collectedPaise,
      delivered_at: now,
      proof_type: 'otp',
      closed_at: now,
    }),
  );
  return name;
}

/** A disposable customer with an open account deletion request (decision 46). */
export async function deletionRequestForNewCustomer(
  label: string,
): Promise<{ userId: string; name: string }> {
  const name = `E2E Leaving ${label}`;
  const created = ok(
    await admin.auth.admin.createUser({
      email: `leaving-${label}-${randomUUID().slice(0, 8)}@e2e.samkrushi.invalid`,
      password: throwawayPassword(),
      email_confirm: true,
    }),
  );
  const userId = created.data.user?.id ?? '';
  ok(await admin.from('user_roles').insert({ user_id: userId, role: 'customer' }));
  ok(await admin.from('profiles').upsert({ id: userId, full_name: name }));
  ok(await admin.from('account_deletion_requests').insert({ user_id: userId, reason_text: 'E2E' }));
  return { userId, name };
}

/**
 * A disposable customer with an open support chat (notifications bell and Customers, M2-2
 * steps 2.4 and 2.5).
 */
export async function openTicketForNewCustomer(
  label: string,
): Promise<{ id: string; ticketNumber: string; userId: string; name: string }> {
  const created = ok(
    await admin.auth.admin.createUser({
      email: `chat-${label}-${randomUUID().slice(0, 8)}@e2e.samkrushi.invalid`,
      password: throwawayPassword(),
      email_confirm: true,
    }),
  );
  const userId = created.data.user?.id ?? '';
  const name = `E2E Chat ${label} ${randomUUID().slice(0, 6)}`;
  ok(await admin.from('user_roles').insert({ user_id: userId, role: 'customer' }));
  ok(await admin.from('profiles').upsert({ id: userId, full_name: name }));
  // 9 digits: never collides with the 6-digit numbers the sequence hands out.
  const ticketNumber = `SAM-TKT-9${String(Date.now()).slice(-8)}`;
  const { data } = ok(
    await admin
      .from('support_tickets')
      .insert({
        ticket_number: ticketNumber,
        user_id: userId,
        topic: 'other',
        last_customer_message_at: new Date().toISOString(),
      })
      .select('id')
      .single(),
  );
  return { id: data?.id ?? '', ticketNumber, userId, name };
}

/** Closes a test chat again, so open items don't pile up in the local database. */
export async function closeTicket(id: string): Promise<void> {
  ok(
    await admin
      .from('support_tickets')
      .update({ status: 'closed', closed_at: new Date().toISOString() })
      .eq('id', id),
  );
}

/** A failed scheduled job run (a System health problem); returns its id. */
export async function failedJobRun(label: string): Promise<string> {
  const { data } = ok(
    await admin
      .from('scheduled_job_runs')
      .insert({
        job_name: `e2e-${label}`,
        status: 'failed',
        finished_at: new Date().toISOString(),
        error: 'E2E job failure',
      })
      .select('id')
      .single(),
  );
  return data?.id ?? '';
}

/** Marks the test run as succeeded, which clears the problem again. */
export async function clearJobRun(id: string): Promise<void> {
  ok(await admin.from('scheduled_job_runs').update({ status: 'succeeded' }).eq('id', id));
}

/** An active DEV test zone for the Settings tests. */
export async function devZone(): Promise<{ id: string; name: string }> {
  const { data } = ok(
    await admin
      .from('service_zones')
      .select('id, name')
      .eq('is_test', true)
      .eq('status', 'active')
      .order('code')
      .limit(1)
      .single(),
  );
  return { id: data?.id ?? '', name: data?.name ?? '' };
}

const SETTINGS_ZONE = { code: 'E2E-ZONE-SET', name: 'E2E Settings Zone' };

/** A zone of its own for the zone and pause tests: no slots, never used by checkout. */
export async function settingsZone(): Promise<{ id: string; code: string; name: string }> {
  const { data: found } = await admin
    .from('service_zones')
    .select('id, code, name')
    .eq('code', SETTINGS_ZONE.code)
    .maybeSingle();
  if (found) return found;
  const { data } = ok(
    await admin
      .from('service_zones')
      .insert({ ...SETTINGS_ZONE, status: 'active', is_test: true })
      .select('id, code, name')
      .single(),
  );
  return { id: data?.id ?? '', code: SETTINGS_ZONE.code, name: SETTINGS_ZONE.name };
}

/** Puts the settings zone back: its name, taking orders, no PINs. */
export async function resetSettingsZone(id: string): Promise<void> {
  ok(
    await admin
      .from('service_zones')
      .update({ name: SETTINGS_ZONE.name, status: 'active', suspension_message: null })
      .eq('id', id),
  );
  ok(await admin.from('zone_pin_codes').update({ is_active: false }).eq('zone_id', id));
}

/** Removes the slots a Settings test added on its own far-future date (best effort). */
export async function removeSlots(zoneId: string, date: string): Promise<void> {
  await admin.from('delivery_slots').delete().eq('zone_id', zoneId).eq('slot_date', date);
}

/**
 * A failed refund on a paid order (the Refunds tab test). Failed is final, so no job or the
 * provider mock ever picks it up.
 */
export async function failedRefundFor(orderId: string): Promise<void> {
  const { data: payment } = ok(
    await admin.from('payments').select('id').eq('order_id', orderId).single(),
  );
  ok(
    await admin.from('refunds').insert({
      order_id: orderId,
      payment_id: payment?.id ?? '',
      amount_paise: 100,
      reason: 'E2E failed refund',
      status: 'failed',
      source: 'admin',
      idempotency_key: `e2e-refund-${randomUUID()}`,
      failure_reason: 'E2E provider error',
    }),
  );
}

/** A setting's current value (Settings tests restore what they change). */
export async function settingValue(key: string): Promise<unknown> {
  const { data } = ok(await admin.from('app_settings').select('value').eq('key', key).single());
  return data?.value ?? null;
}

/** Puts a setting back to the value it had before a test changed it. */
export async function restoreSetting(key: string, value: unknown): Promise<void> {
  ok(
    await admin
      .from('app_settings')
      .update({ value: value as never })
      .eq('key', key),
  );
}

interface PackTypeState {
  is_default: boolean;
  is_visible: boolean;
  suggestions_enabled: boolean;
}

/** A pack type's switches (the Settings › Packs test restores what it changes). */
export async function packTypeState(code: string): Promise<PackTypeState> {
  const { data } = ok(
    await admin
      .from('day_pack_types')
      .select('is_default, is_visible, suggestions_enabled')
      .eq('code', code)
      .single(),
  );
  return data as PackTypeState;
}

export async function restorePackType(code: string, state: PackTypeState): Promise<void> {
  ok(await admin.from('day_pack_types').update(state).eq('code', code));
}

interface NutritionTargetState {
  vegetables_g: number;
  fruit_g: number;
  milk_ml: number;
}

/** One age group's daily amounts (the Nutrition targets test restores them). */
export async function nutritionTargetState(ageGroup: string): Promise<NutritionTargetState> {
  const { data } = ok(
    await admin
      .from('nutrition_targets')
      .select('vegetables_g, fruit_g, milk_ml')
      .eq('age_group', ageGroup)
      .single(),
  );
  return data as NutritionTargetState;
}

export async function restoreNutritionTarget(
  ageGroup: string,
  state: NutritionTargetState,
): Promise<void> {
  ok(await admin.from('nutrition_targets').update(state).eq('age_group', ageGroup));
}

export async function deletionState(userId: string) {
  const [{ data: request }, { data: profile }] = await Promise.all([
    admin
      .from('account_deletion_requests')
      .select('status')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .single(),
    admin.from('profiles').select('full_name, anonymised_at').eq('id', userId).single(),
  ]);
  return {
    status: request?.status,
    name: profile?.full_name,
    anonymised: Boolean(profile?.anonymised_at),
  };
}

/** Withdraws open deletion requests of a test phone after the public-page test. */
export async function withdrawDeletionRequests(phone: string): Promise<void> {
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  const userId = list?.users.find((u) => u.phone === phone.replace('+', ''))?.id;
  if (userId) {
    await admin
      .from('account_deletion_requests')
      .update({ status: 'withdrawn' })
      .eq('user_id', userId)
      .eq('status', 'requested');
  }
}

/** What the customer sees in the app (get-delivery-otp). */
export async function deliveryCode(orderId: string): Promise<string> {
  const c = await signedInCustomer();
  const response = await fetch(`${url}/functions/v1/get-delivery-otp?orderId=${orderId}`, {
    headers: { Authorization: `Bearer ${c.token}` },
  });
  const json = (await response.json()) as { data?: { code: string }; error?: unknown };
  if (!response.ok || !json.data)
    throw new Error(`get-delivery-otp ${response.status}: ${JSON.stringify(json.error)}`);
  return json.data.code;
}

async function staffClient(email: string, password: string) {
  const client = createClient(url, publishable, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  ok(await client.auth.signInWithPassword({ email, password }));
  return client;
}

/**
 * Takes a paid order to delivered through the real RPCs (Phase 9 reports):
 * operations start picking, pack every item and assign the rider; the rider
 * starts the delivery and confirms it with the customer's code.
 */
export async function deliverOrder(
  orderId: string,
  opsEmail: string,
  riderEmail: string,
  password: string,
): Promise<void> {
  const ops = await staffClient(opsEmail, password);
  const rider = await staffClient(riderEmail, password);
  const version = async () =>
    (await admin.from('orders').select('version').eq('id', orderId).single()).data?.version ?? 0;
  ok(
    await ops.rpc('admin_start_picking', {
      p_order_id: orderId,
      p_expected_version: await version(),
    }),
  );
  const { data: items } = await admin
    .from('order_items')
    .select('id, quantity')
    .eq('order_id', orderId);
  ok(
    await ops.rpc('admin_pack_order', {
      p_order_id: orderId,
      p_lines: (items ?? []).map((i) => ({ orderItemId: i.id, packedQuantity: i.quantity })),
      p_expected_version: await version(),
    }),
  );
  const riderId = (await rider.auth.getUser()).data.user?.id ?? '';
  ok(await ops.rpc('admin_assign_delivery', { p_order_id: orderId, p_rider_user_id: riderId }));
  const { data: assignment } = await admin
    .from('delivery_assignments')
    .select('id')
    .eq('order_id', orderId)
    .eq('rider_user_id', riderId)
    .order('created_at', { ascending: false })
    .limit(1)
    .single();
  const assignmentId = assignment?.id ?? '';
  ok(await rider.rpc('rider_mark_out_for_delivery', { p_assignment_id: assignmentId }));
  ok(
    await rider.rpc('rider_confirm_delivery', {
      p_assignment_id: assignmentId,
      p_code: await deliveryCode(orderId),
    }),
  );
  await waitForOrder(orderId, (o) => o.status === 'delivered');
}

/** A failed notification for an order (System health alert); returns its id. */
export async function failedNotification(orderId: string, label: string): Promise<string> {
  const { data: order } = await admin.from('orders').select('user_id').eq('id', orderId).single();
  const { data } = ok(
    await admin
      .from('notification_outbox')
      .insert({
        event_type: 'order_confirmed',
        channel: 'sms',
        user_id: order?.user_id ?? '',
        order_id: orderId,
        dedupe_key: `e2e:${label}:${randomUUID()}`,
        status: 'failed',
        attempt_count: 5,
        last_error: 'E2E provider error',
      })
      .select('id')
      .single(),
  );
  return data?.id ?? '';
}

/** Clears the test alert again (the outbox is never deleted from). */
export async function skipNotification(id: string): Promise<void> {
  ok(await admin.from('notification_outbox').update({ status: 'skipped' }).eq('id', id));
}
