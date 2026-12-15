import { randomUUID } from 'node:crypto';
import {
  apiErrorSchema,
  apiSuccessSchema,
  checkoutQuoteSchema,
  createOrderDataSchema,
  deliveryOtpDataSchema,
  orderStatusDataSchema,
  toBusinessDate,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RazorpayMock, startRazorpayMock } from '../../../tools/razorpay-mock/server.ts';
import { admin, anon, functionUrl, SUPABASE_URL, userClient } from './setup.ts';

// Phase 7 end to end (ADR-0015): goods receipt → paid order → picking →
// short pack (stock consumed, shortfall refunded through the provider) →
// dispatch → delivery code (get-delivery-otp, same code on re-view) → rider
// out for delivery → wrong code refused → right code delivers.
const MOCK = 'http://127.0.0.1:54399';
const RETURN_URL = 'samkrushi-dev://checkout/return';
const CUSTOMER = '+919999900003';
const ZONE = '5eed0000-0000-4000-8000-0000000007f1';
const SLOT = '5eed0000-0000-4000-8000-0000000007f2';
const CATEGORY = '5eed0000-0000-4000-8000-0000000007f3';
const PRODUCT = '5eed0000-0000-4000-8000-0000000007f4';
const SKU = '5eed0000-0000-4000-8000-0000000007f5';
const PIN = '999703';

let mock: RazorpayMock | null = null;
let customer: { client: SupabaseClient; token: string };
let ops: { client: SupabaseClient; userId: string };
let dispatch: { client: SupabaseClient; userId: string };
let rider: { client: SupabaseClient; userId: string };
let addressId: string;
let deliveryDate: string;

const ok = <T extends { error: unknown }>(r: T): T => {
  if (r.error) throw r.error;
  return r;
};

async function post(name: string, token: string | null, body: unknown) {
  const response = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

async function getCode(orderId: string, token: string | null = customer.token) {
  const response = await fetch(functionUrl('get-delivery-otp', { orderId }), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return { status: response.status, body: (await response.json()) as unknown };
}

async function status(orderId: string) {
  const response = await fetch(functionUrl('get-order-status', { orderId }), {
    headers: { Authorization: `Bearer ${customer.token}` },
  });
  return apiSuccessSchema(orderStatusDataSchema).parse(await response.json()).data;
}

async function waitFor<T>(
  read: () => Promise<T>,
  done: (v: T) => boolean,
  ms = 10_000,
): Promise<T> {
  const until = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 300));
    value = await read();
  }
  return value;
}

const tokenOf = async (c: SupabaseClient) =>
  (await c.auth.getSession()).data.session?.access_token ?? null;

beforeAll(async () => {
  try {
    await fetch(`${MOCK}/_dev/state`);
  } catch {
    mock = await startRazorpayMock({ port: 54399 });
  }
  ops = await userClient('it-p7-ops', ['operations_admin']);
  dispatch = await userClient('it-p7-dispatch', ['dispatch_admin']);
  rider = await userClient('it-p7-rider', ['rider']);

  const tomorrow = new Date(`${toBusinessDate(new Date())}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  deliveryDate = tomorrow.toISOString().slice(0, 10);

  ok(
    await admin
      .from('service_zones')
      .upsert({ id: ZONE, code: 'IT-P7', name: 'IT P7 Zone', status: 'active', is_test: true }),
  );
  ok(await admin.from('zone_pin_codes').upsert({ pin_code: PIN, zone_id: ZONE, is_active: true }));
  const slot = {
    zone_id: ZONE,
    slot_date: deliveryDate,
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
  ok(await admin.from('categories').upsert({ id: CATEGORY, code: 'it-p7', name: 'IT P7' }));
  ok(
    await admin.from('products').upsert({
      id: PRODUCT,
      product_code: 'IT-P7-POTATO',
      category_id: CATEGORY,
      name: 'IT P7 Potato (DEV)',
      slug: 'it-p7-potato',
      base_unit: 'kg',
      is_listable: true,
      is_active: true,
    }),
  );
  ok(
    await admin.from('product_skus').upsert({
      id: SKU,
      product_id: PRODUCT,
      sku_code: 'IT-P7-POT-1KG',
      label: '1 kg',
      pack_quantity: 1,
      sale_unit: 'pack',
      price_paise: 3000,
      is_active: true,
    }),
  );
  // A fresh supplier per run: its supply is received below (PO → goods receipt → post).
  const supplierId = randomUUID();
  ok(
    await admin.from('suppliers').insert({
      id: supplierId,
      supplier_code: `SAM-FRM-${String(Math.floor(Math.random() * 900000) + 100000)}`,
      name: 'IT P7 Farmer (DEV)',
      supplier_type: 'farmer',
      status: 'active',
    }),
  );
  ok(await admin.from('supply_confirmation_sources').upsert({ code: 'it_p7', label: 'IT P7' }));
  ok(
    await admin.from('supply_confirmations').insert({
      supplier_id: supplierId,
      product_id: PRODUCT,
      business_date: deliveryDate,
      quantity: 10,
      unit: 'kg',
      confirmation_source: 'it_p7',
      confirmed_by: ops.userId,
      confirmed_at: new Date().toISOString(),
    }),
  );
  const po = ok(
    await ops.client.rpc('admin_create_po_from_supply', {
      p_supplier_id: supplierId,
      p_business_date: deliveryDate,
    }),
  ).data as { id: string };
  ok(
    await ops.client.rpc('admin_set_purchase_order_status', {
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
    await ops.client.rpc('admin_create_goods_receipt', {
      p_po_id: po.id,
      p_lines: [
        { poLineId: line?.id, received: '10', accepted: '10', rejected: '0', damaged: '0' },
      ],
    }),
  ).data as { id: string };
  ok(
    await ops.client.rpc('admin_post_goods_receipt', {
      p_receipt_id: grn.id,
      p_expected_version: 1,
    }),
  );

  const signIn = anon();
  ok(await signIn.auth.signInWithOtp({ phone: CUSTOMER }));
  const verified = ok(
    await signIn.auth.verifyOtp({ phone: CUSTOMER, token: '123456', type: 'sms' }),
  );
  customer = { client: signIn, token: verified.data.session?.access_token ?? '' };
  const saved = await post('save-address', customer.token, {
    action: 'create',
    address: {
      label: 'home',
      recipientName: 'IT Fulfilment Customer',
      contactPhone: '99999 00003',
      line1: 'IT House 7',
      locality: 'IT Locality',
      city: 'IT City',
      state: 'IT State',
      pinCode: PIN,
      makeDefault: true,
    },
  });
  addressId = (saved.body as { data: { id: string } }).data.id;
});

afterAll(async () => {
  await mock?.close();
});

describe('fulfilment end to end', () => {
  let orderId = '';

  it('places and pays an order for 2 kg', async () => {
    const request = {
      packs: [{ packType: 'three_day', lines: [{ skuId: SKU, quantity: 2 }] }],
      addressId,
      slotId: SLOT,
      paymentMethod: 'online',
    };
    const quote = apiSuccessSchema(checkoutQuoteSchema).parse(
      (await post('get-checkout-quote', customer.token, request)).body,
    ).data;
    const created = await post('create-order', customer.token, {
      ...request,
      quoteId: quote.quoteId,
      idempotencyKey: randomUUID(),
      returnUrl: RETURN_URL,
    });
    const data = apiSuccessSchema(createOrderDataSchema).parse(created.body).data;
    orderId = data.order.id;
    if (data.paymentAction.type !== 'hosted_checkout') throw new Error('expected hosted checkout');
    const token = data.paymentAction.url.split('/pay/')[1];
    const { data: session } = await admin.rpc('service_open_checkout_session', { p_token: token });
    await fetch(
      `${MOCK}/_dev/orders/${(session as { providerOrderId: string }).providerOrderId}/pay`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome: 'success' }),
      },
    );
    expect(
      (
        await waitFor(
          () => status(orderId),
          (s) => s.status === 'confirmed',
        )
      ).paymentStatus,
    ).toBe('captured');
  });

  it('has no delivery code before a rider is assigned', async () => {
    expect((await getCode(orderId)).status).toBe(409);
    expect((await getCode(orderId, null)).status).toBe(401);
  });

  it('packs short: 1 kg consumed from the received batch, the missing kilogram refunded through Razorpay', async () => {
    const { data: row } = await admin.from('orders').select('version').eq('id', orderId).single();
    ok(
      await ops.client.rpc('admin_start_picking', {
        p_order_id: orderId,
        p_expected_version: row?.version,
      }),
    );
    const { data: item } = await admin
      .from('order_items')
      .select('id')
      .eq('order_id', orderId)
      .single();
    const { data: row2 } = await admin.from('orders').select('version').eq('id', orderId).single();
    const packed = ok(
      await ops.client.rpc('admin_pack_order', {
        p_order_id: orderId,
        p_lines: [{ orderItemId: item?.id, packedQuantity: 1 }],
        p_expected_version: row2?.version,
      }),
    ).data as { refundId: string; shortfallPaise: number };
    expect(packed.shortfallPaise).toBe(3000);
    const { data: moves } = await admin
      .from('inventory_movements')
      .select('quantity_delta')
      .eq('reference_id', orderId)
      .eq('movement_type', 'sale');
    expect(moves?.map((m) => Number(m.quantity_delta))).toEqual([-1]);

    const submitted = await post('create-refund', await tokenOf(ops.client), {
      refundId: packed.refundId,
    });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const after = await waitFor(
      () => status(orderId),
      (s) => s.paymentStatus === 'partially_refunded',
    );
    expect(after.status).toBe('packed');
    expect(after.fulfilment.adjustmentPaise).toBe(3000);
    expect(after.refunds[0]?.status).toBe('processed');
  });

  it('dispatches to a rider and shows the customer the same code on every view', async () => {
    ok(
      await dispatch.client.rpc('admin_assign_delivery', {
        p_order_id: orderId,
        p_rider_user_id: rider.userId,
      }),
    );
    const current = await status(orderId);
    expect(current.fulfilment.codeAvailable).toBe(true);
    expect(current.fulfilment.riderName).toBe('IT');
    const first = apiSuccessSchema(deliveryOtpDataSchema).parse((await getCode(orderId)).body).data;
    expect(first.code).toMatch(/^\d{4}$/);
    const again = apiSuccessSchema(deliveryOtpDataSchema).parse((await getCode(orderId)).body).data;
    expect(again.code).toBe(first.code);

    const { data: deliveries } = await rider.client.rpc('rider_deliveries');
    const mine = (
      deliveries as { assignmentId: string; orderId: string; codDuePaise: number }[]
    ).find((d) => d.orderId === orderId);
    expect(mine?.codDuePaise).toBe(0);
    ok(
      await rider.client.rpc('rider_mark_out_for_delivery', {
        p_assignment_id: mine?.assignmentId,
      }),
    );
    expect((await status(orderId)).status).toBe('out_for_delivery');

    const wrong = first.code === '0000' ? '1111' : '0000';
    const refused = ok(
      await rider.client.rpc('rider_confirm_delivery', {
        p_assignment_id: mine?.assignmentId,
        p_code: wrong,
      }),
    ).data as { result: string };
    expect(refused.result).toBe('wrong_code');
    const delivered = ok(
      await rider.client.rpc('rider_confirm_delivery', {
        p_assignment_id: mine?.assignmentId,
        p_code: first.code,
      }),
    ).data as { result: string };
    expect(delivered.result).toBe('delivered');

    const done = await status(orderId);
    expect(done.status).toBe('delivered');
    expect(done.timeline.find((t) => t.key === 'delivered')?.state).toBe('done');
    const afterDelivery = await getCode(orderId);
    expect(afterDelivery.status).toBe(409);
    expect(apiErrorSchema.parse(afterDelivery.body).error.code).toBe('CONFLICT');
  });
});
