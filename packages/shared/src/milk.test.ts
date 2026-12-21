import { describe, expect, it } from 'vitest';
import {
  buildMilkCatalog,
  cancelMilkDayDataSchema,
  changeMilkDayDataSchema,
  changeMilkDayRequestSchema,
  isMilkBaseUnit,
  MILK_CHANGE_ISSUE_MESSAGES,
  MILK_CHANGE_ISSUE_TYPES,
  type MilkAvailability,
  milkBookedPercent,
  milkCatalogDataSchema,
  milkChangeQuoteChangedPayloadSchema,
  milkChangeQuoteSchema,
  milkDayChangeRequestSchema,
  milkSizeAddSchema,
  milkSizeLabel,
  milkSizeUpdateSchema,
  type MilkSourceProduct,
} from './milk.ts';

const SKU_500 = '00000000-0000-4000-8000-000000000501';
const SKU_1000 = '00000000-0000-4000-8000-000000001001';
const SKU_2000 = '00000000-0000-4000-8000-000000002001';
const PRODUCT = '00000000-0000-4000-8000-0000000000a1';

const availability: MilkAvailability = {
  businessDate: '2026-12-18',
  firstDate: '2026-12-19',
  lastDate: '2027-01-18',
  firstCutoffAt: '2026-12-18T18:30:00+00:00',
  sizes: [
    {
      skuId: SKU_500,
      days: [
        { date: '2026-12-19', maxBottles: 0 },
        { date: '2026-12-20', maxBottles: 150 },
      ],
    },
    { skuId: SKU_1000, days: [{ date: '2026-12-19', maxBottles: 3 }] },
  ],
};

const sku = (id: string, ml: number, extra: Partial<MilkSourceProduct['skus'][number]> = {}) => ({
  id,
  sku_code: `DEV-MILK-${ml}`,
  label: milkSizeLabel(ml),
  pack_quantity: ml,
  price_paise: ml * 6,
  min_order_packs: 1,
  max_order_packs: null,
  order_step_packs: 1,
  is_active: true,
  display_order: ml,
  approx_net_grams: null,
  ...extra,
});

const product: MilkSourceProduct = {
  id: PRODUCT,
  product_code: 'DEV-MILK-COW',
  slug: 'dev-fresh-cow-milk',
  name: 'Fresh cow milk (DEV)',
  local_name: null,
  description: 'DEV product · whole milk',
  is_active: true,
  is_listable: true,
  display_order: 10,
  images: [
    { storage_key: 'dev/raw/side.jpg', alt_text: 'Side', is_primary: false, display_order: 2 },
    {
      storage_key: 'dev/raw/milk-bottle.jpg',
      alt_text: 'Milk',
      is_primary: true,
      display_order: 1,
    },
  ],
  // Listed out of order; the 2 L size is hidden (no availability row).
  skus: [
    sku(SKU_1000, 1000, { approx_net_grams: '1030.0', max_order_packs: 3 }),
    sku(SKU_500, 500),
    sku(SKU_2000, 2000, { is_active: false }),
  ],
  nutrition: null,
};

describe('milk sizes (decision 72)', () => {
  it('reads sizes in ml below a litre and in litres from one', () => {
    expect([500, 750, 1000, 1250, 1500, 2000].map(milkSizeLabel)).toEqual([
      '500 ml',
      '750 ml',
      '1 L',
      '1.25 L',
      '1.5 L',
      '2 L',
    ]);
  });

  it('knows milk by its unit', () => {
    expect(isMilkBaseUnit('ml')).toBe(true);
    expect(isMilkBaseUnit('kg')).toBe(false);
  });

  it('fills the meter against the daily limit', () => {
    expect(milkBookedPercent(282, 300)).toBe(94);
    expect(milkBookedPercent(0, 150)).toBe(0);
    expect(milkBookedPercent(5, 0)).toBe(100);
    expect(milkBookedPercent(400, 300)).toBe(100);
  });
});

describe('buildMilkCatalog (ADR-0022 §2–§3)', () => {
  const catalog = buildMilkCatalog([product], availability, {
    imageUrl: (key) => `https://images.example/${key}`,
  });

  it('keeps the window and cutoff the server decided', () => {
    expect(catalog).toMatchObject({
      businessDate: '2026-12-18',
      firstDate: '2026-12-19',
      lastDate: '2027-01-18',
      firstCutoffAt: '2026-12-18T18:30:00+00:00',
    });
    expect(milkCatalogDataSchema.parse(catalog)).toEqual(catalog);
  });

  it('lists the sizes the server offers, smallest first, with their days', () => {
    const [milk] = catalog.products;
    expect(milk?.sizes.map((s) => [s.label, s.volumeMl, s.maxBottles, s.netGrams])).toEqual([
      ['500 ml', 500, null, null],
      ['1 L', 1000, 3, '1030'],
    ]);
    expect(milk?.sizes[0]?.days).toEqual(availability.sizes[0]?.days);
    expect(milk?.images.map((i) => i.url)).toEqual([
      'https://images.example/dev/raw/milk-bottle.jpg',
      'https://images.example/dev/raw/side.jpg',
    ]);
  });

  it('leaves out hidden products and products without an offered size', () => {
    expect(
      buildMilkCatalog([{ ...product, is_listable: false }], availability, { imageUrl: (k) => k })
        .products,
    ).toEqual([]);
    expect(
      buildMilkCatalog([{ ...product, skus: [sku(SKU_2000, 2000)] }], availability, {
        imageUrl: (k) => k,
      }).products,
    ).toEqual([]);
  });
});

describe('Milk › Products & limits forms', () => {
  const base = {
    productId: PRODUCT,
    productName: null,
    volumeMl: 500,
    pricePaise: 3400,
    dailyLimit: 150,
    listed: true,
    reason: 'DEV new size',
  };

  it('adds a size of a product or a new product, not both or neither', () => {
    expect(milkSizeAddSchema.safeParse(base).success).toBe(true);
    expect(
      milkSizeAddSchema.safeParse({ ...base, productId: null, productName: 'Buffalo milk' })
        .success,
    ).toBe(true);
    expect(milkSizeAddSchema.safeParse({ ...base, productId: null }).success).toBe(false);
    expect(milkSizeAddSchema.safeParse({ ...base, productName: 'Buffalo milk' }).success).toBe(
      false,
    );
    expect(
      milkSizeAddSchema.safeParse({ ...base, productId: null, productName: '  ' }).success,
    ).toBe(false);
  });

  it('takes bottles from 500 ml to 2 L with a price, a limit and a reason', () => {
    expect(milkSizeAddSchema.safeParse({ ...base, volumeMl: 499 }).success).toBe(false);
    expect(milkSizeAddSchema.safeParse({ ...base, volumeMl: 2001 }).success).toBe(false);
    expect(milkSizeAddSchema.safeParse({ ...base, pricePaise: 0 }).success).toBe(false);
    expect(milkSizeAddSchema.safeParse({ ...base, dailyLimit: -1 }).success).toBe(false);
    expect(milkSizeAddSchema.safeParse({ ...base, reason: 'x' }).success).toBe(false);
  });

  it('edits the price, limit and listing of a size against its version', () => {
    const edit = {
      skuId: SKU_500,
      expectedVersion: 2,
      pricePaise: 3600,
      dailyLimit: 0,
      listed: false,
      reason: 'DEV dairy short this week',
    };
    expect(milkSizeUpdateSchema.safeParse(edit).success).toBe(true);
    expect(milkSizeUpdateSchema.safeParse({ ...edit, expectedVersion: 0 }).success).toBe(false);
    expect(milkSizeUpdateSchema.safeParse({ ...edit, pricePaise: 36.5 }).success).toBe(false);
  });
});

describe('changing and cancelling a paid day (ADR-0022 §5, decisions 107, 109)', () => {
  const line = { productId: PRODUCT, date: '2026-12-22', skuId: SKU_1000, bottles: 2 };

  it('changes one line to a number of bottles of the same size or another', () => {
    expect(milkDayChangeRequestSchema.safeParse(line).success).toBe(true);
    expect(
      milkDayChangeRequestSchema.safeParse({ ...line, newSkuId: SKU_500, useWallet: false })
        .success,
    ).toBe(true);
    // A skip is cancel-milk-day, not 0 bottles.
    expect(milkDayChangeRequestSchema.safeParse({ ...line, bottles: 0 }).success).toBe(false);
    expect(milkDayChangeRequestSchema.safeParse({ ...line, bottles: 1000 }).success).toBe(false);
    expect(milkDayChangeRequestSchema.safeParse({ ...line, bottles: 1.5 }).success).toBe(false);
    expect(milkDayChangeRequestSchema.safeParse({ ...line, date: '2026-02-30' }).success).toBe(
      false,
    );
  });

  it('sends back the difference the quote showed, with a key and a return link', () => {
    const change = {
      ...line,
      expectedDifferencePaise: -6400,
      idempotencyKey: 'milk-change-0001-abcd',
      returnUrl: 'samkrushi://checkout/return',
    };
    expect(changeMilkDayRequestSchema.safeParse(change).success).toBe(true);
    expect(
      changeMilkDayRequestSchema.safeParse({ ...change, expectedDifferencePaise: 6.4 }).success,
    ).toBe(false);
    const withoutDifference: Record<string, unknown> = { ...change };
    delete withoutDifference.expectedDifferencePaise;
    expect(changeMilkDayRequestSchema.safeParse(withoutDifference).success).toBe(false);
    expect(
      changeMilkDayRequestSchema.safeParse({ ...change, idempotencyKey: 'short' }).success,
    ).toBe(false);
  });

  const quote = {
    productId: PRODUCT,
    date: '2026-12-22',
    cutoffAt: '2026-12-21T18:30:00+00:00',
    from: { skuId: SKU_1000, sizeLabel: '1 L', bottles: 2, amountPaise: 12800 },
    to: {
      skuId: SKU_1000,
      sizeLabel: '1 L',
      volumeMl: 1000,
      bottles: 1,
      unitPricePaise: 7000,
      amountPaise: 6400,
    },
    payablePaise: 0,
    creditPaise: 6400,
    differencePaise: -6400,
    walletBalancePaise: 0,
    useWallet: true,
    walletPaise: 0,
    onlinePaise: 0,
    issues: [],
    canChange: true,
  };

  it('reads a credit as a negative difference', () => {
    expect(milkChangeQuoteSchema.parse(quote).differencePaise).toBe(-6400);
    const missing = {
      ...quote,
      from: null,
      to: null,
      creditPaise: 0,
      differencePaise: 0,
      issues: [{ type: 'day_not_found' }],
      canChange: false,
    };
    expect(
      milkChangeQuoteChangedPayloadSchema.parse({ reason: 'issues', quote: missing }).quote.issues,
    ).toEqual([{ type: 'day_not_found' }]);
    expect(
      milkChangeQuoteSchema.safeParse({ ...quote, issues: [{ type: 'expired' }] }).success,
    ).toBe(false);
  });

  it('has the words for every issue', () => {
    for (const type of MILK_CHANGE_ISSUE_TYPES)
      expect(MILK_CHANGE_ISSUE_MESSAGES[type]).toBeTruthy();
  });

  it('opens the hosted page only while a change waits for its online part', () => {
    const change = {
      id: '00000000-0000-4000-8000-00000000c001',
      status: 'pending_payment',
      productId: PRODUCT,
      date: '2026-12-22',
      from: { skuId: SKU_1000, bottles: 1, amountPaise: 6400 },
      to: { skuId: SKU_1000, bottles: 2, amountPaise: 13400 },
      payablePaise: 7000,
      creditPaise: 0,
      walletPaise: 2000,
      onlinePaise: 5000,
      bookingId: '00000000-0000-4000-8000-00000000b001',
      bookingNumber: 'SAM-MLK-000042',
      holdExpiresAt: '2026-12-21T11:15:00+00:00',
      createdAt: '2026-12-21T11:00:00+00:00',
      appliedAt: null,
      cancelledAt: null,
    };
    const pending = changeMilkDayDataSchema.parse({
      outcome: 'pending_payment',
      change,
      paymentAction: {
        type: 'hosted_checkout',
        url: 'https://pay.example/pay/abc',
        expiresAt: '2026-12-21T11:10:00+00:00',
      },
    });
    expect(pending.paymentAction?.type).toBe('hosted_checkout');
    const fewer = changeMilkDayDataSchema.parse({
      outcome: 'applied',
      change: {
        ...change,
        status: 'applied',
        payablePaise: 0,
        creditPaise: 6400,
        walletPaise: 0,
        onlinePaise: 0,
        bookingId: null,
        bookingNumber: null,
        holdExpiresAt: null,
        appliedAt: '2026-12-21T11:00:00+00:00',
      },
      paymentAction: null,
    });
    expect(fewer.change.bookingId).toBeNull();
  });

  it('cancels a day once and answers already_cancelled after', () => {
    expect(
      cancelMilkDayDataSchema.parse({
        outcome: 'cancelled',
        date: '2026-12-22',
        skuId: SKU_1000,
        bottles: 2,
        creditedPaise: 12800,
        balancePaise: 12800,
      }).outcome,
    ).toBe('cancelled');
    expect(
      cancelMilkDayDataSchema.safeParse({
        outcome: 'already_cancelled',
        date: '2026-12-22',
        skuId: SKU_1000,
        balancePaise: 12800,
      }).success,
    ).toBe(true);
    expect(
      cancelMilkDayDataSchema.safeParse({
        outcome: 'cancelled',
        date: '2026-12-22',
        skuId: SKU_1000,
        balancePaise: 0,
      }).success,
    ).toBe(false);
  });
});
