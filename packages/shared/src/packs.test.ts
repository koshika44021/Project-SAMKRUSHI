import { describe, expect, it } from 'vitest';
import { addToCart, emptyCart } from './cart.ts';
import type { CatalogProduct, CatalogSku } from './catalog.ts';
import type { DayPackCode } from './checkout.ts';
import {
  addToPack,
  cartSkuTotals,
  checkoutPacks,
  emptyPackCart,
  meterAvailable,
  migrateCart,
  nutritionTargetUpdateSchema,
  type PackCart,
  type PackConfig,
  packCoverage,
  packLines,
  packReminderText,
  packReminderUpdateSchema,
  type PackSuggestionsSetting,
  packSuggestionsUpdateSchema,
  packTarget,
  packTypeUpdateSchema,
  parseStoredPackCart,
  productPackGroup,
  readPackConfig,
  removeFromPack,
  revalidatePackCart,
  selectPack,
  setPackLineQuantity,
  setPackTicked,
  suggestPackFill,
} from './packs.ts';

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function sku(n: number, over: Partial<CatalogSku> = {}): CatalogSku {
  return {
    skuId: uuid(n),
    skuCode: `DEV-S${n}`,
    label: '500 g',
    packQuantity: '0.5',
    baseUnit: 'kg',
    saleUnit: 'pack',
    pricePaise: 2400,
    minOrderPacks: 1,
    orderStepPacks: 1,
    maxOrderable: 10,
    availabilityStatus: 'available',
    netGrams: '500',
    netGramsApprox: false,
    ...over,
  };
}

function product(
  n: number,
  group: string | null,
  skus: CatalogSku[],
  category = `dev-cat-${n}`,
): CatalogProduct {
  return {
    productId: uuid(1000 + n),
    productCode: `DEV-P${n}`,
    slug: `dev-p-${n}`,
    name: `Product ${n}`,
    localName: null,
    description: null,
    category: { code: category, name: 'DEV category', groupCode: group },
    baseUnit: 'kg',
    availabilityStatus: 'available',
    images: [],
    skus,
    nutrition: null,
  };
}

const setting: PackSuggestionsSetting = {
  meterEnabled: true,
  fillEnabled: true,
  vegetableCategoryCodes: ['vegetables'],
  fruitCategoryCodes: ['fruits'],
};

describe('pack config from get-app-config', () => {
  it('reads the pack types, the default, the daily amounts and the suggestion setting', () => {
    const config = readPackConfig({
      packTypes: [
        {
          code: 'three_day',
          name: '3-day pack',
          days: 3,
          isDefault: false,
          suggestionsEnabled: true,
        },
        {
          code: 'five_day',
          name: '5-day pack',
          days: 5,
          isDefault: true,
          suggestionsEnabled: false,
        },
      ],
      nutritionTargets: [{ ageGroup: 'adult', vegetablesG: 400, fruitG: 100, milkMl: 300 }],
      settings: { 'packs.suggestions': setting },
    });
    expect(config.defaultPack).toBe('five_day');
    expect(config.targets.adult?.vegetablesG).toBe(400);
    expect(meterAvailable(config, 'three_day')).toBe(true);
    // Suggestions are off for the 5-day pack, and empty lists hide the meter.
    expect(meterAvailable(config, 'five_day')).toBe(false);
    expect(
      meterAvailable(
        { ...config, suggestions: { ...setting, fruitCategoryCodes: [] } },
        'three_day',
      ),
    ).toBe(false);
    expect(readPackConfig({ packTypes: [], nutritionTargets: [], settings: {} })).toMatchObject({
      defaultPack: 'three_day',
      suggestions: null,
    });
  });
});

describe('amounts for a pack (decision 71)', () => {
  const targets: PackConfig['targets'] = {
    child: { ageGroup: 'child', vegetablesG: 250, fruitG: 100, milkMl: 500 },
    teen: { ageGroup: 'teen', vegetablesG: 400, fruitG: 100, milkMl: 500 },
    adult: { ageGroup: 'adult', vegetablesG: 400, fruitG: 100, milkMl: 300 },
  };

  it('2 adults, 1 teen and 1 child need 4.35 kg of vegetables and 1.2 kg of fruit for 3 days', () => {
    expect(
      packTarget(
        [
          { ageGroup: 'adult' },
          { ageGroup: 'adult' },
          { ageGroup: 'teen' },
          { ageGroup: 'child' },
          { ageGroup: null },
        ],
        targets,
        3,
      ),
    ).toEqual({ vegetablesG: 4350, fruitG: 1200, members: 4 });
    expect(packTarget([{ ageGroup: null }], targets, 3)).toBeNull();
  });

  it("counts each size's net weight per group; sizes without a weight don't count", () => {
    const tomato = product(1, 'vegetables', [sku(1, { netGrams: '500' })]);
    const banana = product(2, 'fruits', [sku(2, { netGrams: '600', netGramsApprox: true })]);
    const coriander = product(3, 'vegetables', [sku(3, { netGrams: null })]);
    const leafy = product(4, null, [sku(4, { netGrams: '250' })], 'vegetables');
    const other = product(5, 'dev-other', [sku(5)]);
    const byId = new Map([tomato, banana, coriander, leafy, other].map((p) => [p.productId, p]));
    const lines = [
      { productId: tomato.productId, skuId: uuid(1), quantity: 2 },
      { productId: banana.productId, skuId: uuid(2), quantity: 1 },
      { productId: coriander.productId, skuId: uuid(3), quantity: 1 },
      { productId: leafy.productId, skuId: uuid(4), quantity: 2 },
      { productId: other.productId, skuId: uuid(5), quantity: 1 },
    ];
    expect(packCoverage(lines, byId, setting)).toEqual({ vegetablesG: 1500, fruitG: 600 });
    expect(productPackGroup(other, setting)).toBeNull();
  });
});

describe('Fill my pack (decision 100)', () => {
  const big = product(10, 'vegetables', [
    sku(10, { netGrams: '1000', pricePaise: 4000, label: '1 kg' }),
    sku(11, { netGrams: '500', pricePaise: 2200 }),
  ]);
  const inPack = product(12, 'vegetables', [sku(12)]);
  const gone = product(13, 'vegetables', [
    sku(13, { availabilityStatus: 'unavailable', maxOrderable: 0 }),
  ]);
  const unweighed = product(14, 'vegetables', [sku(14, { netGrams: null })]);
  const greens = product(15, 'vegetables', [sku(15, { netGrams: '250', label: '1 bunch' })]);
  const apple = product(16, 'fruits', [sku(16, { netGrams: '600', pricePaise: 12000 })]);
  const papaya = product(17, 'fruits', [sku(17, { netGrams: '1000', pricePaise: 4800 })]);
  const products = [big, inPack, gone, unweighed, greens, apple, papaya];

  it('ticks products in catalog order at their smallest size until each gap is closed, then up to two more unticked', () => {
    const fill = suggestPackFill({
      products,
      setting,
      target: { vegetablesG: 2500, fruitG: 600 },
      coverage: { vegetablesG: 500, fruitG: 0 },
      inPack: new Set([inPack.productId]),
    });
    expect(
      fill.filter((f) => f.ticked).map((f) => [f.productName, f.sku.skuId, f.quantity]),
    ).toEqual([
      ['Product 10', uuid(11), 4],
      ['Product 16', uuid(16), 1],
    ]);
    expect(fill.filter((f) => !f.ticked).map((f) => f.productName)).toEqual([
      'Product 15',
      'Product 17',
    ]);
    expect(fill[0]).toMatchObject({ grams: 2000, pricePaise: 8800, group: 'vegetables' });
  });

  it('ticks a product only if it brings its group closer to the target', () => {
    const fill = suggestPackFill({
      products: [papaya],
      setting,
      target: { vegetablesG: 0, fruitG: 200 },
      coverage: { vegetablesG: 0, fruitG: 0 },
      inPack: new Set(),
    });
    expect(fill).toEqual([
      expect.objectContaining({ productName: 'Product 17', ticked: false, quantity: 1 }),
    ]);
  });

  it('suggests nothing when the pack already covers the family', () => {
    expect(
      suggestPackFill({
        products,
        setting,
        target: { vegetablesG: 500, fruitG: 0 },
        coverage: { vegetablesG: 800, fruitG: 0 },
        inPack: new Set(),
      }),
    ).toEqual([]);
  });

  it("a size's maximum per order counts the cart's other packs (decision 101)", () => {
    const limited = product(18, 'vegetables', [sku(18, { maxOrderable: 3 })]);
    const fill = suggestPackFill({
      products: [limited],
      setting,
      target: { vegetablesG: 2500, fruitG: 0 },
      coverage: { vegetablesG: 0, fruitG: 0 },
      inPack: new Set(),
      otherPacks: new Map([[uuid(18), 2]]),
    });
    expect(fill.map((f) => f.quantity)).toEqual([1]);
  });
});

describe('the cart with packs (ADR-0021 §3)', () => {
  const tomato = sku(1, { maxOrderable: 3 });
  const add = (cart: PackCart, pack: DayPackCode, quantity: number) =>
    addToPack(
      cart,
      pack,
      tomato,
      uuid(1001),
      'Tomato (DEV)',
      null,
      quantity,
      new Date('2026-12-15T10:00:00Z'),
    );

  it('moves an m1 cart into the default pack, once', () => {
    const v1 = addToCart(emptyCart(), tomato, uuid(1001), 'Tomato (DEV)', null, 2);
    const migrated = parseStoredPackCart(JSON.stringify(v1), 'three_day');
    expect(migrated).toMatchObject({
      version: 2,
      selected: 'three_day',
      packs: [{ packType: 'three_day', ticked: true }],
    });
    expect(packLines(migrated, 'three_day')[0]?.quantity).toBe(2);
    expect(parseStoredPackCart(JSON.stringify(migrated))).toEqual(migrated);
    expect(migrateCart(emptyCart()).packs).toEqual([]);
    expect(parseStoredPackCart('not json')).toEqual(emptyPackCart());
  });

  it('keeps one list per pack; a size may be in several within its maximum per order (decision 101)', () => {
    let cart = selectPack(emptyPackCart(), 'five_day');
    cart = add(cart, 'three_day', 2);
    // Only one more fits: the maximum of 3 counts both packs.
    cart = add(cart, 'five_day', 5);
    expect(packLines(cart, 'five_day')[0]?.quantity).toBe(1);
    expect(cartSkuTotals(cart).get(tomato.skuId)).toBe(3);
    expect(cart.packs.map((p) => p.packType)).toEqual(['three_day', 'five_day']);
    expect(cart.selected).toBe('five_day');

    cart = setPackTicked(cart, 'five_day', false);
    expect(checkoutPacks(cart)).toEqual([
      { packType: 'three_day', lines: [{ skuId: tomato.skuId, quantity: 2 }] },
    ]);
    // An empty pack is dropped.
    cart = removeFromPack(cart, 'three_day', tomato.skuId);
    expect(cart.packs.map((p) => p.packType)).toEqual(['five_day']);
    cart = setPackLineQuantity(cart, 'five_day', tomato.skuId, 3);
    expect(packLines(cart, 'five_day')[0]?.quantity).toBe(3);
  });

  it('revalidates a size across the ticked packs and flags a pack type that is no longer shown', () => {
    let cart = add(emptyPackCart(), 'three_day', 2);
    cart = add(cart, 'one_week', 1);
    const current = new Map([[tomato.skuId, { ...tomato, maxOrderable: 2 }]]);
    const checked = revalidatePackCart(cart, current, ['three_day', 'five_day']);
    expect(checked.map((p) => p.lines[0]?.issues.map((i) => i.type))).toEqual([
      ['quantity_above_max'],
      ['quantity_above_max'],
    ]);
    expect(checked.map((p) => p.issues)).toEqual([[], [{ type: 'pack_type_unavailable' }]]);
    // An unticked pack doesn't count towards the order's total.
    const unticked = revalidatePackCart(setPackTicked(cart, 'one_week', false), current);
    expect(unticked.map((p) => p.lines[0]?.issues.length)).toEqual([0, 0]);
  });
});

describe('staff pack settings (Settings › Packs and Nutrition targets)', () => {
  const reason = 'DEV founder asked';

  it('keeps the default pack shown in the app', () => {
    const base = { code: 'five_day', expectedVersion: '2', suggestionsEnabled: true, reason };
    expect(
      packTypeUpdateSchema.safeParse({ ...base, isDefault: true, isVisible: true }).success,
    ).toBe(true);
    const hidden = packTypeUpdateSchema.safeParse({ ...base, isDefault: true, isVisible: false });
    expect(hidden.success).toBe(false);
    expect(hidden.error?.issues[0]?.path).toEqual(['isVisible']);
    expect(
      packTypeUpdateSchema.safeParse({
        ...base,
        code: 'two_week',
        isDefault: false,
        isVisible: true,
      }).success,
    ).toBe(false);
  });

  it('checks the daily amounts', () => {
    const base = { ageGroup: 'teen', expectedVersion: 1, fruitG: '100', milkMl: '500', reason };
    expect(nutritionTargetUpdateSchema.parse({ ...base, vegetablesG: '400' }).vegetablesG).toBe(
      400,
    );
    expect(nutritionTargetUpdateSchema.safeParse({ ...base, vegetablesG: '5001' }).success).toBe(
      false,
    );
    expect(nutritionTargetUpdateSchema.safeParse({ ...base, vegetablesG: '2.5' }).success).toBe(
      false,
    );
    expect(
      nutritionTargetUpdateSchema.safeParse({ ...base, vegetablesG: '400', reason: '' }).success,
    ).toBe(false);
  });

  it('counts a category as vegetables or as fruit, not both', () => {
    const base = { meterEnabled: true, fillEnabled: true, expectedVersion: 3, reason };
    expect(
      packSuggestionsUpdateSchema.safeParse({
        ...base,
        vegetableCategoryCodes: ['vegetables'],
        fruitCategoryCodes: ['fruits'],
      }).success,
    ).toBe(true);
    expect(
      packSuggestionsUpdateSchema.safeParse({
        ...base,
        vegetableCategoryCodes: ['vegetables', 'mixed'],
        fruitCategoryCodes: ['mixed'],
      }).success,
    ).toBe(false);
  });

  it('checks the reminder and fills in the pack name', () => {
    const base = {
      title: 'Your {pack} ends today',
      body: 'Running low on fresh produce?',
      expectedVersion: 1,
      reason,
    };
    expect(packReminderUpdateSchema.safeParse({ ...base, sendAt: '08:30' }).success).toBe(true);
    expect(packReminderUpdateSchema.safeParse({ ...base, sendAt: '8:30' }).success).toBe(false);
    expect(packReminderUpdateSchema.safeParse({ ...base, sendAt: '24:00' }).success).toBe(false);
    expect(packReminderText(base.title, '3-day pack')).toBe('Your 3-day pack ends today');
  });
});
