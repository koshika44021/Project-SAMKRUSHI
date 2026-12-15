import { randomUUID } from 'node:crypto';
import {
  apiErrorSchema,
  apiSuccessSchema,
  checkoutQuoteSchema,
  createOrderDataSchema,
  createSupportTicketDataSchema,
  createUploadUrlDataSchema,
  customerCancelOrderDataSchema,
  orderStatusDataSchema,
  requestAccountDeletionDataSchema,
  SUPPORT_ATTACHMENT_COLUMNS,
  SUPPORT_MESSAGE_COLUMNS,
  toBusinessDate,
} from '@samkrushi/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type RazorpayMock, startRazorpayMock } from '../../../tools/razorpay-mock/server.ts';
import { admin, anon, functionUrl, SUPABASE_URL, userClient } from './setup.ts';

// Phase 8 end to end (ADR-0016): cancel-order (instant + refund through the
// provider; request + operations approval during picking), support ticket
// with a photo (signed upload → server check strips EXIF → owner read),
// internal notes hidden from the customer, account deletion request with a
// fresh OTP session and staff-approved anonymisation.
// Customer +91 99999 00004 is reserved for this file (anonymised every run).
const MOCK = 'http://127.0.0.1:54399';
const RETURN_URL = 'samkrushi-dev://checkout/return';
const CUSTOMER = '+919999900004';
const ZONE = '5eed0000-0000-4000-8000-0000000008f1';
const SLOT = '5eed0000-0000-4000-8000-0000000008f2';
const CATEGORY = '5eed0000-0000-4000-8000-0000000008f3';
const PRODUCT = '5eed0000-0000-4000-8000-0000000008f4';
const SKU = '5eed0000-0000-4000-8000-0000000008f5';
const SUPPLIER = '5eed0000-0000-4000-8000-0000000008f6';
const PIN = '999704';

let mock: RazorpayMock | null = null;
let customer: { client: SupabaseClient; token: string; userId: string };
let other: { token: string };
let ops: { client: SupabaseClient; userId: string };
let support: { client: SupabaseClient; userId: string };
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

async function status(orderId: string) {
  const response = await fetch(functionUrl('get-order-status', { orderId }), {
    headers: { Authorization: `Bearer ${customer.token}` },
  });
  return apiSuccessSchema(orderStatusDataSchema).parse(await response.json()).data;
}

async function waitFor<T>(
  read: () => Promise<T>,
  done: (v: T) => boolean,
  ms = 15_000,
): Promise<T> {
  const until = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < until) {
    await new Promise((r) => setTimeout(r, 300));
    value = await read();
  }
  return value;
}

async function signIn(phone: string) {
  const client = anon();
  ok(await client.auth.signInWithOtp({ phone }));
  const verified = ok(await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' }));
  return {
    client,
    token: verified.data.session?.access_token ?? '',
    userId: verified.data.user?.id ?? '',
  };
}

async function placePaidOrder(quantity = 1) {
  const request = {
    packs: [{ packType: 'three_day', lines: [{ skuId: SKU, quantity }] }],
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
  const paid = await waitFor(
    () => status(data.order.id),
    (s) => s.status === 'confirmed',
  );
  expect(paid.status).toBe('confirmed');
  return data.order.id;
}

/** A tiny JPEG with an APP1 EXIF segment carrying a fake location. */
function jpegWithExif(): Uint8Array {
  const exif = 'Exif\0\0GPS-17.385N-78.486E';
  const seg = (marker: number, payload: number[]) => [
    0xff,
    marker,
    ((payload.length + 2) >> 8) & 0xff,
    (payload.length + 2) & 0xff,
    ...payload,
  ];
  const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
  return Uint8Array.from([
    0xff,
    0xd8,
    ...seg(0xe0, text('JFIF\0')),
    ...seg(0xe1, text(exif)),
    ...seg(0xdb, [0, 1, 2, 3]),
    ...seg(0xda, [0, 0]),
    0x12,
    0x34,
    0x56,
    0xff,
    0xd9,
  ]);
}

beforeAll(async () => {
  try {
    await fetch(`${MOCK}/_dev/state`);
  } catch {
    mock = await startRazorpayMock({ port: 54399 });
  }
  ops = await userClient('it-p8-ops', ['operations_admin']);
  support = await userClient('it-p8-support', ['support_agent']);
  const tomorrow = new Date(`${toBusinessDate(new Date())}T00:00:00Z`);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  deliveryDate = tomorrow.toISOString().slice(0, 10);

  ok(
    await admin
      .from('service_zones')
      .upsert({ id: ZONE, code: 'IT-P8', name: 'IT P8 Zone', status: 'active', is_test: true }),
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
  ok(await admin.from('categories').upsert({ id: CATEGORY, code: 'it-p8', name: 'IT P8' }));
  ok(
    await admin.from('products').upsert({
      id: PRODUCT,
      product_code: 'IT-P8-OKRA',
      category_id: CATEGORY,
      name: 'IT P8 Okra (DEV)',
      slug: 'it-p8-okra',
      base_unit: 'kg',
      is_listable: true,
      is_active: true,
    }),
  );
  ok(
    await admin.from('product_skus').upsert({
      id: SKU,
      product_id: PRODUCT,
      sku_code: 'IT-P8-OKR-1KG',
      label: '1 kg',
      pack_quantity: 1,
      sale_unit: 'pack',
      price_paise: 2500,
      is_active: true,
    }),
  );
  ok(
    await admin.from('suppliers').upsert({
      id: SUPPLIER,
      supplier_code: 'SAM-FRM-970802',
      name: 'IT P8 Farmer (DEV)',
      supplier_type: 'farmer',
      status: 'active',
    }),
  );
  ok(await admin.from('supply_confirmation_sources').upsert({ code: 'it_p8', label: 'IT P8' }));
  const { data: supply } = await admin
    .from('supply_confirmations')
    .select('id')
    .eq('supplier_id', SUPPLIER)
    .eq('product_id', PRODUCT)
    .eq('business_date', deliveryDate)
    .eq('status', 'active');
  if (!supply?.length) {
    ok(
      await admin.from('supply_confirmations').insert({
        supplier_id: SUPPLIER,
        product_id: PRODUCT,
        business_date: deliveryDate,
        quantity: 1000,
        unit: 'kg',
        confirmation_source: 'it_p8',
        confirmed_by: ops.userId,
        confirmed_at: new Date().toISOString(),
      }),
    );
  }

  customer = await signIn(CUSTOMER);
  // A second customer without OTP (test numbers are shared with other files).
  const second = await userClient('it-p8-other-customer', ['customer'], { staff: false });
  other = { token: (await second.client.auth.getSession()).data.session?.access_token ?? '' };
  const saved = await post('save-address', customer.token, {
    action: 'create',
    address: {
      label: 'home',
      recipientName: 'IT Support Customer',
      contactPhone: '99999 00004',
      line1: 'IT House 8',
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

describe('customer cancellation', () => {
  it('cancels before picking and refunds through the provider', async () => {
    const orderId = await placePaidOrder();
    expect((await status(orderId)).cancellationEligibility).toMatchObject({
      allowed: true,
      requiresApproval: false,
    });
    const refused = await post('cancel-order', customer.token, { orderId, reasonCode: 'other' });
    expect(refused.status).toBe(400);
    const notMine = await post('cancel-order', other.token, {
      orderId,
      reasonCode: 'ordered_by_mistake',
    });
    expect(notMine.status).toBe(404);

    const result = await post('cancel-order', customer.token, {
      orderId,
      reasonCode: 'ordered_by_mistake',
    });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    const data = apiSuccessSchema(customerCancelOrderDataSchema).parse(result.body).data;
    expect(data.outcome).toBe('cancelled');
    if (data.outcome !== 'cancelled') return;
    expect(['pending', 'processed']).toContain(data.refundStatus);
    const after = await waitFor(
      () => status(orderId),
      (s) => s.refunds[0]?.status === 'processed',
    );
    expect(after.status).toBe('cancelled');
    expect(after.refunds[0]?.status).toBe('processed');
  });

  it('becomes a request once picking started, and operations approve it', async () => {
    const orderId = await placePaidOrder();
    const { data: order } = await admin.from('orders').select('version').eq('id', orderId).single();
    ok(
      await ops.client.rpc('admin_start_picking', {
        p_order_id: orderId,
        p_expected_version: order?.version,
      }),
    );

    const result = await post('cancel-order', customer.token, {
      orderId,
      reasonCode: 'other',
      reasonText: 'IT changed plans',
    });
    const data = apiSuccessSchema(customerCancelOrderDataSchema).parse(result.body).data;
    expect(data.outcome).toBe('requested');
    const pending = await status(orderId);
    expect(pending.status).toBe('processing');
    expect(pending.cancellationEligibility.reason).toBe('request_pending');
    expect(pending.cancellationRequest?.status).toBe('requested');
    const again = await post('cancel-order', customer.token, {
      orderId,
      reasonCode: 'change_items',
    });
    expect(again.status).toBe(409);

    if (data.outcome !== 'requested') return;
    const { data: request } = await admin
      .from('order_cancellation_requests')
      .select('version')
      .eq('id', data.requestId)
      .single();
    const decided = ok(
      await ops.client.rpc('admin_decide_cancellation_request', {
        p_cancellation_id: data.requestId,
        p_decision: 'approve',
        p_note: null,
        p_expected_version: request?.version,
      }),
    ).data as { refundId: string | null };
    // admin-web submits the refund right after approving (operations may submit cancellation refunds).
    const opsToken = (await ops.client.auth.getSession()).data.session?.access_token ?? null;
    const submitted = await post('create-refund', opsToken, { refundId: decided.refundId });
    expect(submitted.status, JSON.stringify(submitted.body)).toBe(200);
    const done = await status(orderId);
    expect(done.status).toBe('cancelled');
    expect(done.cancellationRequest?.status).toBe('approved');
    expect(done.refunds).toHaveLength(1);
  });
});

describe('support tickets', () => {
  let ticketId = '';

  it('creates a ticket with a photo whose metadata is removed', async () => {
    const photo = jpegWithExif();
    const slot = await post('create-upload-url', customer.token, {
      contentType: 'image/jpeg',
      sizeBytes: photo.length,
    });
    expect(slot.status, JSON.stringify(slot.body)).toBe(200);
    const upload = apiSuccessSchema(createUploadUrlDataSchema).parse(slot.body).data;
    expect(upload.path.startsWith(`${customer.userId}/`)).toBe(true);
    ok(
      await customer.client.storage
        .from(upload.bucket)
        .uploadToSignedUrl(upload.path, upload.token, photo, {
          contentType: 'image/jpeg',
        }),
    );

    const created = await post('create-support-ticket', customer.token, {
      topic: 'missing_damaged',
      body: 'IT one bunch of coriander was missing',
      attachmentIds: [upload.attachmentId],
    });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const ticket = apiSuccessSchema(createSupportTicketDataSchema).parse(created.body).data;
    expect(ticket.ticketNumber).toMatch(/^SAM-TKT-\d{6}$/);
    ticketId = ticket.ticketId;

    // The owner reads the cleaned photo: no EXIF left, image data intact.
    const { data: attachments } = ok(
      await customer.client
        .from('support_attachments')
        .select(SUPPORT_ATTACHMENT_COLUMNS)
        .eq('id', upload.attachmentId),
    );
    expect(attachments).toHaveLength(1);
    const { data: blob } = ok(
      await customer.client.storage.from('support-attachments').download(upload.path),
    );
    if (!blob) throw new Error('attachment not readable by its owner');
    const stored = new Uint8Array(await blob.arrayBuffer());
    expect(String.fromCharCode(...stored).includes('GPS')).toBe(false);
    expect(String.fromCharCode(...stored).includes('JFIF')).toBe(true);
  });

  it('refuses a file that is not what it claims to be', async () => {
    const fake = new TextEncoder().encode('%PDF-1.7 not a photo');
    const slot = apiSuccessSchema(createUploadUrlDataSchema).parse(
      (
        await post('create-upload-url', customer.token, {
          contentType: 'image/jpeg',
          sizeBytes: fake.length,
        })
      ).body,
    ).data;
    ok(
      await customer.client.storage
        .from(slot.bucket)
        .uploadToSignedUrl(slot.path, slot.token, fake, {
          contentType: 'image/jpeg',
        }),
    );
    const result = await post('add-support-message', customer.token, {
      ticketId,
      body: 'IT another photo',
      attachmentIds: [slot.attachmentId],
    });
    expect(result.status).toBe(400);
    expect(apiErrorSchema.parse(result.body).error.message).toMatch(/JPEG, PNG or WebP/);
  });

  it('hides internal notes from the customer and keeps tickets private', async () => {
    ok(
      await support.client.rpc('admin_reply_support_ticket', {
        p_ticket_id: ticketId,
        p_body: 'IT packing log check',
        p_internal: true,
      }),
    );
    ok(
      await support.client.rpc('admin_reply_support_ticket', {
        p_ticket_id: ticketId,
        p_body: 'IT sorry, checking now',
        p_internal: false,
      }),
    );
    const { data: messages } = ok(
      await customer.client
        .from('support_messages')
        .select(SUPPORT_MESSAGE_COLUMNS)
        .eq('ticket_id', ticketId)
        .order('created_at'),
    );
    expect(messages?.map((m) => m.author_kind)).toEqual(['customer', 'staff']);
    expect(messages?.some((m) => m.body.includes('packing log'))).toBe(false);

    const reply = await post('add-support-message', customer.token, {
      ticketId,
      body: 'IT thanks',
    });
    expect(reply.status).toBe(200);
    const intruder = await post('add-support-message', other.token, {
      ticketId,
      body: 'IT not mine',
    });
    expect(intruder.status).toBe(404);
  });
});

describe('account deletion', () => {
  it('asks for a fresh OTP, then staff approval anonymises the customer', async () => {
    // Refunds from the cancellations above must be complete first (blocker).
    // Leftovers of an interrupted run are submitted as reconciliation would.
    const opsToken = (await ops.client.auth.getSession()).data.session?.access_token ?? null;
    const { data: leftovers } = await admin
      .from('refunds')
      .select('id, orders!inner(user_id)')
      .eq('orders.user_id', customer.userId)
      .eq('status', 'requested');
    for (const refund of leftovers ?? [])
      await post('create-refund', opsToken, { refundId: refund.id });
    await waitFor(
      async () =>
        (
          await admin
            .from('refunds')
            .select('status, orders!inner(user_id)')
            .eq('orders.user_id', customer.userId)
        ).data ?? [],
      (rows) => rows.every((r) => r.status === 'processed'),
    );
    const result = await post('request-account-deletion', customer.token, { reason: 'IT test' });
    expect(result.status, JSON.stringify(result.body)).toBe(200);
    const data = apiSuccessSchema(requestAccountDeletionDataSchema).parse(result.body).data;
    expect(['requested', 'existing']).toContain(data.outcome);

    const { data: open } = await admin
      .from('account_deletion_requests')
      .select('id, version')
      .eq('user_id', customer.userId)
      .eq('status', 'requested')
      .single();
    const decided = ok(
      await support.client.rpc('admin_decide_deletion_request', {
        p_deletion_id: open?.id,
        p_decision: 'approve',
        p_note: null,
        p_expected_version: open?.version,
      }),
    ).data as { status: string; storagePaths: string[] };
    expect(decided.status).toBe('processing');
    expect(decided.storagePaths.length).toBeGreaterThanOrEqual(1);
    ok(await support.client.rpc('admin_complete_deletion_request', { p_deletion_id: open?.id }));

    const { data: profile } = await admin
      .from('profiles')
      .select('full_name, phone_e164, anonymised_at')
      .eq('id', customer.userId)
      .single();
    expect(profile).toMatchObject({ full_name: null, phone_e164: null });
    expect(profile?.anonymised_at).not.toBeNull();
    const { data: snapshot } = await admin
      .from('orders')
      .select('shipping_address_snapshot')
      .eq('user_id', customer.userId)
      .limit(1)
      .single();
    expect(snapshot?.shipping_address_snapshot).not.toHaveProperty('recipientName');
  });

  it('refuses a session without a recent OTP', async () => {
    const staffLike = await userClient('it-p8-nootp', ['customer'], { staff: false });
    const token = (await staffLike.client.auth.getSession()).data.session?.access_token ?? null;
    const result = await post('request-account-deletion', token, {});
    expect(result.status).toBe(401);
  });
});
