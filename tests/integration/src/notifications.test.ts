import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { type NotifyMock, startNotifyMock } from '../../../tools/notify-mock/server.ts';
import { admin, anon, SUPABASE_URL } from './setup.ts';

// Phase 9 (ADR-0017): push-token functions and the notification dispatcher
// against tools/notify-mock (functions served with EXPO_PUSH_URL / SMS_API_URL
// pointing at it). pg_cron may run the dispatcher too, so results are read
// from the outbox, not from one call's counts.
const MOCK = 'http://127.0.0.1:54398';
const CRON_SECRET = process.env.CRON_SECRET ?? 'dev-only-cron-secret-change-me';
const CUSTOMER = '+919999900001';
const run = randomUUID().slice(0, 8);

let mock: NotifyMock | undefined;
let customer: { token: string; userId: string };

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
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

async function signIn(phone: string) {
  const client = anon();
  ok(await client.auth.signInWithOtp({ phone }));
  const verified = ok(await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' }));
  return { token: verified.data.session?.access_token ?? '', userId: verified.data.user?.id ?? '' };
}

async function enqueue(
  event: string,
  channel: 'push' | 'sms',
  userId: string,
  orderNumber: string,
): Promise<string> {
  const { data } = ok(
    await admin
      .from('notification_outbox')
      .insert({
        event_type: event,
        channel,
        user_id: userId,
        dedupe_key: `it:${event}:${orderNumber}:${channel}`,
        payload: { orderId: randomUUID(), orderNumber },
      })
      .select('id')
      .single(),
  );
  return (data as { id: string }).id;
}

async function dispatch() {
  return fetch(`${SUPABASE_URL}/functions/v1/dispatch-outbox`, {
    method: 'POST',
    headers: { 'x-cron-secret': CRON_SECRET },
  });
}

/** Runs the dispatcher until the rows leave `pending`/`processing`. */
async function settle(ids: string[]) {
  const until = Date.now() + 90_000;
  for (;;) {
    await dispatch();
    const { data } = ok(
      await admin
        .from('notification_outbox')
        .select('id, status, last_error, attempt_count, next_attempt_at')
        .in('id', ids),
    );
    const rows = (data ?? []) as {
      id: string;
      status: string;
      last_error: string | null;
      attempt_count: number;
      next_attempt_at: string;
    }[];
    const settled = rows.every(
      (r) =>
        !['pending', 'processing'].includes(r.status) ||
        (r.status === 'pending' && r.attempt_count > 0),
    );
    if (settled || Date.now() > until) return new Map(rows.map((r) => [r.id, r]));
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function messages() {
  return (await (await fetch(`${MOCK}/_dev/messages`)).json()) as {
    pushes: {
      to: string;
      title: string;
      body: string;
      data: Record<string, unknown>;
      channelId?: string;
    }[];
    sms: { to: string; templateId: string; text: string }[];
  };
}

beforeAll(async () => {
  try {
    await fetch(`${MOCK}/_dev/messages`);
  } catch {
    mock = await startNotifyMock({ port: 54398 });
  }
  await fetch(`${MOCK}/_dev/reset`, { method: 'POST' });
  customer = await signIn(CUSTOMER);
  // Earlier runs left tokens on this test customer: start from none.
  await admin
    .from('notification_tokens')
    .update({
      is_active: false,
      deactivated_at: new Date().toISOString(),
      deactivation_reason: 'logout',
    })
    .eq('user_id', customer.userId)
    .eq('is_active', true);
}, 30_000);

afterAll(async () => {
  await mock?.close();
});

describe('push tokens', () => {
  it('registers a token for the signed-in customer and rejects anything else', async () => {
    const token = `ExponentPushToken[it-p9-${run}]`;
    const registered = await post('register-push-token', customer.token, {
      token,
      platform: 'android',
    });
    expect(registered.status).toBe(200);
    expect(registered.body.data).toEqual({ registered: true });
    expect(
      (await post('register-push-token', customer.token, { token: 'abc', platform: 'android' }))
        .status,
    ).toBe(400);
    expect((await post('register-push-token', null, { token, platform: 'android' })).status).toBe(
      401,
    );
  });

  it("revokes only the caller's own token", async () => {
    const token = `ExponentPushToken[it-p9-revoke-${run}]`;
    await post('register-push-token', customer.token, { token, platform: 'android' });
    const revoked = await post('revoke-push-token', customer.token, { token, reason: 'logout' });
    expect(revoked.body.data).toEqual({ revoked: true });
    const again = await post('revoke-push-token', customer.token, { token, reason: 'logout' });
    expect(again.body.data).toEqual({ revoked: false });
  });
});

describe('dispatch-outbox', () => {
  it('refuses calls without the cron secret', async () => {
    const response = await fetch(`${SUPABASE_URL}/functions/v1/dispatch-outbox`, {
      method: 'POST',
    });
    expect(response.status).toBe(401);
  });

  it("sends a push to the customer's device and a templated SMS to their phone", async () => {
    const orderNumber = `SAM-ORD-IT${run}`;
    const pushId = await enqueue('order_confirmed', 'push', customer.userId, orderNumber);
    const smsId = await enqueue('order_confirmed', 'sms', customer.userId, orderNumber);
    const rows = await settle([pushId, smsId]);
    expect(rows.get(pushId)?.status).toBe('sent');
    expect(rows.get(smsId)?.status).toBe('sent');

    const sent = await messages();
    const push = sent.pushes.find((p) => p.body.includes(orderNumber));
    expect(push).toMatchObject({
      to: `ExponentPushToken[it-p9-${run}]`,
      title: 'Order confirmed',
      channelId: 'orders',
      data: { type: 'order_confirmed' },
    });
    const sms = sent.sms.find((s) => s.text.includes(orderNumber));
    expect(sms).toEqual({
      to: CUSTOMER,
      templateId: 'DEV-TPL-ORDER-CONFIRMED',
      text: `DEV: SAMKRUSHI order ${orderNumber} is confirmed.`,
    });
  });

  it('deactivates a device the push service no longer knows and skips the message', async () => {
    const other = await signIn('+919999900002');
    await admin
      .from('notification_tokens')
      .update({
        is_active: false,
        deactivated_at: new Date().toISOString(),
        deactivation_reason: 'logout',
      })
      .eq('user_id', other.userId)
      .eq('is_active', true);
    const token = `ExponentPushToken[it-Unregistered-${run}]`;
    await post('register-push-token', other.token, { token, platform: 'android' });
    const id = await enqueue('out_for_delivery', 'push', other.userId, `SAM-ORD-IU${run}`);
    const rows = await settle([id]);
    expect(rows.get(id)).toMatchObject({ status: 'skipped', last_error: 'no active device' });
    const { data } = ok(
      await admin
        .from('notification_tokens')
        .select('is_active, deactivation_reason')
        .eq('token', token)
        .single(),
    );
    expect(data).toEqual({ is_active: false, deactivation_reason: 'device_not_registered' });
  });

  it('backs off when the provider fails, and fails at once without an SMS template', async () => {
    await fetch(`${MOCK}/_dev/fail-next`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ target: 'push', status: 503, times: 1 }),
    });
    const pushId = await enqueue('delivered', 'push', customer.userId, `SAM-ORD-IB${run}`);
    const smsId = await enqueue('delivery_failed', 'sms', customer.userId, `SAM-ORD-IT${run}F`);
    const rows = await settle([pushId, smsId]);
    expect(rows.get(pushId)).toMatchObject({
      status: 'pending',
      attempt_count: 1,
      last_error: 'push service HTTP 503',
    });
    expect(Date.parse(rows.get(pushId)?.next_attempt_at ?? '')).toBeGreaterThan(Date.now());
    expect(rows.get(smsId)).toMatchObject({
      status: 'failed',
      last_error: 'no SMS template for this event',
    });
  });
});
