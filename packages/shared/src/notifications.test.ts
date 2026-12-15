import { describe, expect, it } from 'vitest';
import { checkoutSettingUpdateSchema, parseCheckoutSetting } from './checkout.ts';
import {
  classifyExpoTicket,
  NOTIFICATION_EVENTS,
  pushMessage,
  registerPushTokenSchema,
  renderSmsTemplate,
} from './notifications.ts';

const payload = { orderId: '3f0b8f5e-4c1d-4a7b-9a51-0d5d1b7c9e21', orderNumber: 'SAM-ORD-000123' };

describe('push copy (decision 50)', () => {
  it('names the order and carries only what the app needs to open it', () => {
    for (const event of NOTIFICATION_EVENTS.filter((e) => e !== 'pack_ending')) {
      const message = pushMessage(event, payload);
      expect(message.body).toContain('SAM-ORD-000123');
      // Nothing numeric beyond the order number: no amounts, codes or phones.
      expect(`${message.title} ${message.body}`.replaceAll('SAM-ORD-000123', '')).not.toMatch(
        /\d|₹/,
      );
      expect(message.data).toEqual({ type: event, orderId: payload.orderId });
      expect(message.channelId).toBe('orders');
    }
  });

  it('the pack reminder uses the Settings › Packs text, filled in when it was queued (ADR-0021)', () => {
    const queued = pushMessage('pack_ending', {
      ...payload,
      title: 'Your 3-day pack ends today',
      body: 'Running low on fresh produce? Order your next pack for tomorrow morning.',
    });
    expect(queued.title).toBe('Your 3-day pack ends today');
    expect(queued.body).toBe(
      'Running low on fresh produce? Order your next pack for tomorrow morning.',
    );
    expect(queued.data).toEqual({ type: 'pack_ending', orderId: payload.orderId });
    // Without queued text it falls back to the design's copy, never to an order event's.
    expect(pushMessage('pack_ending', payload).title).toBe('Your pack ends today');
    // Other events ignore a stray text.
    expect(pushMessage('delivered', { ...payload, title: 'x', body: 'y' }).title).toBe('Delivered');
  });
});

describe('SMS templates (decision 51)', () => {
  it('fills only the order number', () => {
    expect(renderSmsTemplate('Order {orderNumber} is confirmed.', payload)).toBe(
      'Order SAM-ORD-000123 is confirmed.',
    );
  });

  it('refuses any other variable, so nothing else can leak into an SMS', () => {
    expect(() => renderSmsTemplate('Your code is {deliveryCode}', payload)).toThrow(/deliveryCode/);
  });

  it('the settings editor validates the channel policy and templates', () => {
    const policy = Object.fromEntries(
      NOTIFICATION_EVENTS.map((e) => [e, { push: true, sms: false }]),
    );
    expect(parseCheckoutSetting('notification.policy', JSON.stringify(policy)).ok).toBe(true);
    // The pack reminder is push only (decision 68).
    expect(
      parseCheckoutSetting(
        'notification.policy',
        JSON.stringify({ ...policy, pack_ending: { push: true, sms: true } }),
      ).ok,
    ).toBe(false);
    expect(
      parseCheckoutSetting(
        'notification.policy',
        JSON.stringify({ order_confirmed: { push: true, sms: true } }),
      ).ok,
    ).toBe(false);
    expect(
      parseCheckoutSetting(
        'notification.sms_templates',
        '{"marketing": {"templateId": "X", "text": "Hi"}}',
      ).ok,
    ).toBe(false);
    expect(checkoutSettingUpdateSchema.shape.value.safeParse('x'.repeat(8001)).success).toBe(false);
  });
});

describe('Expo push tickets', () => {
  it('maps provider errors to what the dispatcher does', () => {
    expect(classifyExpoTicket({ status: 'ok', id: 'ticket-1' })).toBe('sent');
    expect(classifyExpoTicket({ status: 'error', details: { error: 'DeviceNotRegistered' } })).toBe(
      'device_not_registered',
    );
    expect(classifyExpoTicket({ status: 'error', details: { error: 'MessageRateExceeded' } })).toBe(
      'retry',
    );
    expect(classifyExpoTicket({ status: 'error', details: { error: 'InvalidCredentials' } })).toBe(
      'failed',
    );
    expect(classifyExpoTicket({ status: 'error', message: 'unknown' })).toBe('retry');
  });

  it('accepts Expo push tokens only', () => {
    expect(
      registerPushTokenSchema.safeParse({
        token: 'ExponentPushToken[abcdEFGH1234]',
        platform: 'android',
      }).success,
    ).toBe(true);
    expect(
      registerPushTokenSchema.safeParse({ token: 'fcm:abcdEFGH1234', platform: 'android' }).success,
    ).toBe(false);
  });
});
