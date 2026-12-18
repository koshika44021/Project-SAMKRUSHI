import { describe, expect, it } from 'vitest';
import {
  buildMilkCatalog,
  isMilkBaseUnit,
  type MilkAvailability,
  milkBookedPercent,
  milkCatalogDataSchema,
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
