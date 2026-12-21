import { describe, expect, it } from 'vitest';
import { apiErrorSchema, fail, httpStatusForErrorCode } from './api.ts';
import {
  CHECKOUT_SETTING_KEYS,
  checkoutRequestSchema,
  createOrderRequestSchema,
  createRefundDataSchema,
  orderListItemSchema,
  parseCheckoutSetting,
  paymentActionSchema,
  quoteChangedPayloadSchema,
  quoteLineIssueMessage,
  REFUND_STATUS_LABELS,
  WALLET_CREDIT_KINDS,
} from './checkout.ts';

const SKU = '00000000-0000-4000-8000-000000000001';
const SKU2 = '00000000-0000-4000-8000-000000000002';
const ID = '00000000-0000-4000-8000-0000000000aa';

const quote = {
  quoteId: ID,
  expiresAt: '2026-12-02T10:00:00Z',
  packs: [
    {
      packType: 'three_day',
      name: '3-day pack',
      days: 3,
      position: 1,
      itemCount: 1,
      subtotalPaise: 4800,
      issues: [],
    },
  ],
  lines: [
    {
      packType: 'three_day',
      skuId: SKU,
      productId: ID,
      productName: 'Tomato (DEV)',
      skuCode: 'DEV-TOMATO-1',
      skuLabel: '500 g',
      packQuantity: '0.5',
      baseUnit: 'kg',
      unitPricePaise: 2400,
      quantity: 2,
      lineTotalPaise: 4800,
      maxOrderable: 10,
      availabilityStatus: 'available',
      issues: [],
    },
  ],
  subtotalPaise: 4800,
  discountPaise: 0,
  deliveryFeePaise: 5000,
  tax: { mode: 'inclusive', amountPaise: 0, configured: false },
  totalPaise: 9800,
  walletBalancePaise: 0,
  useWallet: false,
  walletPaise: 0,
  onlinePaise: 9800,
  currency: 'INR',
  minimumOrderPaise: 0,
  delivery: {
    slotId: ID,
    date: '2026-12-03',
    startsAt: '06:00',
    endsAt: '08:00',
    cutoffAt: '2026-12-02T17:30:00Z',
    state: 'available',
  },
  address: { id: ID, label: 'home', pinCode: '999001', serviceable: true },
  paymentMethod: 'online',
  paymentMethods: [
    { method: 'online', available: true, reason: null },
    { method: 'cod', available: false, reason: 'cod_disabled' },
  ],
  substitutionPreference: 'no_substitution',
  policies: [{ type: 'refund', version: 1, title: 'Refund policy' }],
  issues: [],
  canPlaceOrder: true,
};

describe('checkout request contracts', () => {
  it('strips client prices: only sku + quantity cross the wire', () => {
    const parsed = checkoutRequestSchema.parse({
      packs: [
        {
          packType: 'three_day',
          lines: [{ skuId: SKU, quantity: 2, unitPricePaise: 1, lineTotalPaise: 2 }],
        },
      ],
      addressId: ID,
      slotId: ID,
      totalPaise: 1,
    });
    expect(parsed.packs[0]?.lines[0]).toEqual({ skuId: SKU, quantity: 2 });
    expect(parsed).not.toHaveProperty('totalPaise');
    expect(parsed.paymentMethod).toBe('online');
    expect(parsed.substitutionPreference).toBe('no_substitution');
    // An app without the wallet row is priced as before (decision 106).
    expect(parsed.useWallet).toBe(false);
  });

  it('takes "Use wallet balance" as a yes or no (decision 106)', () => {
    const base = {
      packs: [{ packType: 'three_day', lines: [{ skuId: SKU, quantity: 1 }] }],
      addressId: ID,
      slotId: ID,
    };
    expect(checkoutRequestSchema.parse({ ...base, useWallet: true }).useWallet).toBe(true);
    expect(checkoutRequestSchema.safeParse({ ...base, useWallet: 'yes' }).success).toBe(false);
  });

  it('rejects empty carts, duplicate SKUs in a pack and fractional quantities', () => {
    const base = { addressId: ID, slotId: ID };
    const pack = (lines: { skuId: string; quantity: number }[]) => [
      { packType: 'three_day', lines },
    ];
    expect(checkoutRequestSchema.safeParse({ ...base, packs: [] }).success).toBe(false);
    expect(checkoutRequestSchema.safeParse({ ...base, packs: pack([]) }).success).toBe(false);
    expect(
      checkoutRequestSchema.safeParse({
        ...base,
        packs: pack([
          { skuId: SKU, quantity: 1 },
          { skuId: SKU, quantity: 2 },
        ]),
      }).success,
    ).toBe(false);
    expect(
      checkoutRequestSchema.safeParse({ ...base, packs: pack([{ skuId: SKU2, quantity: 1.5 }]) })
        .success,
    ).toBe(false);
  });

  it('takes up to three packs, each type once; a size may be in several packs (ADR-0021)', () => {
    const base = { addressId: ID, slotId: ID };
    const line = [{ skuId: SKU, quantity: 1 }];
    expect(
      checkoutRequestSchema.safeParse({
        ...base,
        packs: [
          { packType: 'three_day', lines: line },
          { packType: 'five_day', lines: line },
        ],
      }).success,
    ).toBe(true);
    expect(
      checkoutRequestSchema.safeParse({
        ...base,
        packs: [
          { packType: 'three_day', lines: line },
          { packType: 'three_day', lines: [{ skuId: SKU2, quantity: 1 }] },
        ],
      }).success,
    ).toBe(false);
    expect(
      checkoutRequestSchema.safeParse({ ...base, packs: [{ packType: 'two_week', lines: line }] })
        .success,
    ).toBe(false);
    // Items without a pack can't be ordered (decision 65).
    expect(checkoutRequestSchema.safeParse({ ...base, lines: line }).success).toBe(false);
  });

  it('requires an idempotency key and a return link for create-order', () => {
    const body = {
      packs: [{ packType: 'three_day', lines: [{ skuId: SKU, quantity: 1 }] }],
      addressId: ID,
      slotId: ID,
      quoteId: ID,
      returnUrl: 'samkrushi-dev://checkout/return',
    };
    expect(createOrderRequestSchema.safeParse(body).success).toBe(false);
    expect(
      createOrderRequestSchema.safeParse({ ...body, idempotencyKey: crypto.randomUUID() }).success,
    ).toBe(true);
    expect(
      createOrderRequestSchema.safeParse({
        ...body,
        idempotencyKey: crypto.randomUUID(),
        returnUrl: 'javascript:alert(1)',
      }).success,
    ).toBe(false);
  });
});

describe('QUOTE_CHANGED envelope', () => {
  it('carries the new quote as a typed payload with HTTP 409', () => {
    const body = fail('QUOTE_CHANGED', 'Your order changed.', 'req-1', undefined, {
      reason: 'changed',
      quote,
    });
    const parsed = apiErrorSchema.parse(body);
    expect(httpStatusForErrorCode('QUOTE_CHANGED')).toBe(409);
    expect(quoteChangedPayloadSchema.parse(parsed.error.payload).quote.totalPaise).toBe(9800);
  });

  it('carries the wallet and online parts of the quote (decision 106)', () => {
    const withWallet = {
      ...quote,
      walletBalancePaise: 3000,
      useWallet: true,
      walletPaise: 3000,
      onlinePaise: 6800,
    };
    const parsed = quoteChangedPayloadSchema.parse({ reason: 'changed', quote: withWallet }).quote;
    expect(parsed.walletPaise + parsed.onlinePaise).toBe(parsed.totalPaise);
    const { walletPaise: _dropped, ...withoutWallet } = withWallet;
    expect(
      quoteChangedPayloadSchema.safeParse({ reason: 'changed', quote: withoutWallet }).success,
    ).toBe(false);
  });
});

describe('refunds split between the card or UPI and the wallet (decision 106)', () => {
  it('describes a refund that went only to the wallet', () => {
    expect(
      createRefundDataSchema.parse({ refundId: null, status: null, walletPaise: 9000 }).walletPaise,
    ).toBe(9000);
    expect(
      createRefundDataSchema.safeParse({ refundId: ID, status: 'pending', walletPaise: 1000 })
        .success,
    ).toBe(true);
    expect(createRefundDataSchema.safeParse({ refundId: ID, status: 'pending' }).success).toBe(
      false,
    );
  });

  it('wallet credits name the ledger kinds', () => {
    expect(WALLET_CREDIT_KINDS).toEqual(['order_refund', 'payment_returned']);
  });
});

describe('payment actions and labels', () => {
  it('accepts hosted checkout and no-action outcomes only', () => {
    expect(
      paymentActionSchema.safeParse({
        type: 'hosted_checkout',
        url: 'https://pay.example.invalid/pay/abc',
        expiresAt: '2026-12-02T10:00:00Z',
      }).success,
    ).toBe(true);
    expect(paymentActionSchema.safeParse({ type: 'none', reason: 'cod_confirmed' }).success).toBe(
      true,
    );
    expect(paymentActionSchema.safeParse({ type: 'native_sdk' }).success).toBe(false);
  });

  it('uses the approved refund labels', () => {
    expect(REFUND_STATUS_LABELS.requested).toBe('Refund request received');
    expect(REFUND_STATUS_LABELS.manual_review).toBe('Refund is being processed');
    expect(REFUND_STATUS_LABELS.processed).toBe('Refund completed');
    expect(REFUND_STATUS_LABELS.failed).toBe('Refund could not be processed');
  });

  it('fills in server numbers for line issues', () => {
    expect(quoteLineIssueMessage({ type: 'quantity_above_max', maxOrderable: 2 })).toBe(
      'Only 2 left for this date. Reduce quantity.',
    );
    expect(quoteLineIssueMessage({ type: 'quantity_above_max', maxOrderable: 0 })).toMatch(
      /Out of stock/,
    );
  });
});

describe('checkout settings', () => {
  it('validates each setting with the same rules as the database', () => {
    expect(
      parseCheckoutSetting('checkout.delivery_fee', '{"mode":"flat","amountPaise":5000}'),
    ).toEqual({
      ok: true,
      value: { mode: 'flat', amountPaise: 5000 },
    });
    expect(
      parseCheckoutSetting('checkout.delivery_fee', '{"mode":"flat","amountPaise":-1}').ok,
    ).toBe(false);
    expect(
      parseCheckoutSetting('checkout.delivery_fee', '{"mode":"flat","amountPaise":1.5}').ok,
    ).toBe(false);
    expect(
      parseCheckoutSetting('tax.configuration', '{"pricesIncludeTax":true,"taxConfigured":true}')
        .ok,
    ).toBe(false);
    expect(parseCheckoutSetting('checkout.reservation_hold_seconds', '900').ok).toBe(true);
    expect(parseCheckoutSetting('checkout.reservation_hold_seconds', '30').ok).toBe(false);
    expect(parseCheckoutSetting('feature.cod_enabled', 'nope').ok).toBe(false);
  });

  it('covers every key the checkout reads', () => {
    expect(CHECKOUT_SETTING_KEYS).toEqual(
      expect.arrayContaining([
        'checkout.delivery_fee',
        'checkout.minimum_order_paise',
        'tax.configuration',
        'checkout.reservation_hold_seconds',
        'order.cancellation_policy',
        'refund.policy',
        'feature.cod_enabled',
        'rate_limit.checkout',
      ]),
    );
  });
});

describe('order list row', () => {
  const row = {
    id: ID,
    orderNumber: 'SAM-ORD-000123',
    status: 'delivered',
    paymentStatus: 'captured',
    paymentMethod: 'online',
    totalPaise: 30400,
    delivery: { date: '2026-12-16', startsAt: '06:00', endsAt: '08:00' },
    placedAt: '2026-12-15T14:42:00Z',
    cancelledAt: null,
    deliveredAt: '2026-12-16T01:42:00Z',
    itemCount: 9,
    imageKeys: [],
    packs: [
      { packType: 'three_day', name: '3-day pack', itemCount: 6 },
      { packType: 'five_day', name: '5-day pack', itemCount: 2 },
    ],
    refundStatus: null,
  };

  it('carries the packs of the order in label order (design m2-app 13)', () => {
    const parsed = orderListItemSchema.parse(row);
    expect(parsed.packs.map((p) => `${p.name} · ${p.itemCount}`)).toEqual([
      '3-day pack · 6',
      '5-day pack · 2',
    ]);
    expect(orderListItemSchema.safeParse({ ...row, packs: [] }).success).toBe(true);
    expect(
      orderListItemSchema.safeParse({ ...row, packs: [{ ...row.packs[0], packType: 'two_day' }] })
        .success,
    ).toBe(false);
  });
});
