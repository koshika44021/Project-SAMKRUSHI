import { describe, expect, it } from 'vitest';
import {
  hmacSha256Hex,
  normalizeRazorpayWebhook,
  providerPaymentToEvent,
  refundOutcome,
  verifyRazorpaySignature,
} from './razorpay.ts';

const SECRET = 'dev-webhook-secret';

const captured = {
  entity: 'event',
  event: 'payment.captured',
  created_at: 1764660000,
  payload: {
    payment: {
      entity: {
        id: 'pay_DEV0000001',
        entity: 'payment',
        amount: 9800,
        currency: 'INR',
        status: 'captured',
        order_id: 'order_DEV0000001',
        method: 'upi',
        captured: true,
        email: 'someone@example.invalid',
        contact: '+919999900001',
        vpa: 'someone@upi',
        notes: { samkrushi_order_id: 'x' },
      },
    },
  },
};

describe('Razorpay webhook signature', () => {
  it('verifies the HMAC-SHA256 of the exact raw body', async () => {
    const raw = JSON.stringify(captured);
    const signature = await hmacSha256Hex(SECRET, raw);
    expect(await verifyRazorpaySignature(raw, signature, SECRET)).toBe(true);
    // One changed byte (even whitespace) invalidates it.
    expect(await verifyRazorpaySignature(`${raw} `, signature, SECRET)).toBe(false);
    expect(await verifyRazorpaySignature(raw, signature, 'other-secret')).toBe(false);
    expect(await verifyRazorpaySignature(raw, null, SECRET)).toBe(false);
    expect(await verifyRazorpaySignature(raw, 'not-hex', SECRET)).toBe(false);
  });

  it('known vector', async () => {
    // HMAC-SHA256("key", "The quick brown fox jumps over the lazy dog")
    expect(await hmacSha256Hex('key', 'The quick brown fox jumps over the lazy dog')).toBe(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );
  });
});

describe('normalizeRazorpayWebhook', () => {
  it('extracts ids and amounts and redacts personal data', () => {
    const event = normalizeRazorpayWebhook(captured, 'evt_1', true);
    expect(event).toMatchObject({
      eventId: 'evt_1',
      eventType: 'payment.captured',
      providerOrderId: 'order_DEV0000001',
      providerPaymentId: 'pay_DEV0000001',
      amountPaise: 9800,
      currency: 'INR',
      signatureVerified: true,
    });
    const stored = JSON.stringify(event?.payload);
    expect(stored).not.toContain('someone');
    expect(stored).not.toContain('9999900001');
    expect(stored).not.toContain('notes');
  });

  it('reads refund events and our refund reference from notes', () => {
    const event = normalizeRazorpayWebhook(
      {
        event: 'refund.processed',
        payload: {
          refund: {
            entity: {
              id: 'rfnd_DEV00001',
              amount: 9800,
              currency: 'INR',
              payment_id: 'pay_DEV0000001',
              status: 'processed',
              notes: { samkrushi_refund_id: 'ref-1' },
            },
          },
          payment: { entity: { id: 'pay_DEV0000001', order_id: 'order_DEV0000001' } },
        },
      },
      'evt_2',
      true,
    );
    expect(event).toMatchObject({
      providerRefundId: 'rfnd_DEV00001',
      providerPaymentId: 'pay_DEV0000001',
      refundRef: 'ref-1',
      amountPaise: 9800,
    });
  });

  it('rejects bodies without an event type or id', () => {
    expect(normalizeRazorpayWebhook({}, 'evt', true)).toBeNull();
    expect(normalizeRazorpayWebhook(captured, '', true)).toBeNull();
  });
});

describe('provider lookups', () => {
  it('turns terminal payment states into idempotent events', () => {
    const event = providerPaymentToEvent(
      {
        id: 'pay_X00001',
        status: 'captured',
        amount: 100,
        currency: 'INR',
        order_id: 'order_X00001',
      },
      'reconciliation',
    );
    expect(event?.eventId).toBe('lookup:pay_X00001:payment.captured');
    expect(event?.source).toBe('reconciliation');
    expect(
      providerPaymentToEvent({ id: 'pay_X00001', status: 'created' }, 'status_check'),
    ).toBeNull();
  });

  it('maps refund states', () => {
    expect(refundOutcome('processed')).toBe('processed');
    expect(refundOutcome('pending')).toBe('pending');
    expect(refundOutcome('failed')).toBe('failed');
    expect(refundOutcome('weird')).toBeNull();
  });
});
