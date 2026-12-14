import { describe, expect, it } from 'vitest';
import {
  addToCart,
  allowedQuantities,
  type CartLine,
  cartIsCheckoutReady,
  emptyCart,
  estimateSubtotalPaise,
  parseStoredCart,
  removeFromCart,
  revalidateCart,
  setLineQuantity,
} from './cart.ts';
import type { CatalogSku } from './catalog.ts';

const PRODUCT = '00000000-0000-4000-8000-0000000000a1';
const sku = (over: Partial<CatalogSku> = {}): CatalogSku => ({
  skuId: '00000000-0000-4000-8000-0000000000b1',
  skuCode: 'DEV-1KG',
  label: '1 kg (DEV)',
  packQuantity: '1',
  baseUnit: 'kg',
  saleUnit: 'pack',
  pricePaise: 2000,
  minOrderPacks: 1,
  orderStepPacks: 1,
  maxOrderable: 5,
  availabilityStatus: 'available',
  netGrams: '1000',
  netGramsApprox: false,
  ...over,
});
const lineFor = (s: CatalogSku, quantity: number): CartLine => {
  const line = addToCart(
    emptyCart(),
    { ...s, maxOrderable: 999 },
    PRODUCT,
    'DEV Product',
    null,
    quantity,
    new Date(0),
  ).lines[0];
  if (!line) throw new Error('line not added');
  return line;
};

describe('addToCart', () => {
  it('merges the same SKU and caps at maxOrderable', () => {
    let cart = addToCart(emptyCart(), sku(), PRODUCT, 'DEV Product', null, 2);
    cart = addToCart(cart, sku(), PRODUCT, 'DEV Product', null, 10);
    expect(cart.lines).toHaveLength(1);
    expect(cart.lines[0]?.quantity).toBe(5);
  });

  it('never adds an unavailable SKU', () => {
    expect(
      addToCart(emptyCart(), sku({ maxOrderable: 0 }), PRODUCT, 'P', null, 1).lines,
    ).toHaveLength(0);
    expect(
      addToCart(emptyCart(), sku({ availabilityStatus: 'unavailable' }), PRODUCT, 'P', null, 1)
        .lines,
    ).toHaveLength(0);
  });

  it('updates and removes lines', () => {
    const cart = addToCart(emptyCart(), sku(), PRODUCT, 'P', null, 2);
    expect(setLineQuantity(cart, sku().skuId, 3).lines[0]?.quantity).toBe(3);
    expect(setLineQuantity(cart, sku().skuId, 0).lines).toHaveLength(0);
    expect(removeFromCart(cart, sku().skuId).lines).toHaveLength(0);
  });
});

describe('revalidateCart', () => {
  it('passes an unchanged line', () => {
    const result = revalidateCart([lineFor(sku(), 2)], new Map([[sku().skuId, sku()]]));
    expect(result[0]?.issues).toEqual([]);
    expect(cartIsCheckoutReady(result)).toBe(true);
  });

  it('flags every problem without changing the line', () => {
    const line = lineFor(sku(), 4);
    const cases: [CatalogSku | undefined, string][] = [
      [undefined, 'sku_inactive'],
      [sku({ maxOrderable: 0, availabilityStatus: 'unavailable' }), 'unavailable'],
      [sku({ maxOrderable: 3 }), 'quantity_above_max'],
      [sku({ pricePaise: 2500 }), 'price_changed'],
      [sku({ minOrderPacks: 1, orderStepPacks: 2 }), 'quantity_invalid_step'],
    ];
    for (const [current, type] of cases) {
      const map = new Map(current ? [[current.skuId, current]] : []);
      const [result] = revalidateCart([line], map);
      expect(result?.issues.map((i) => i.type)).toContain(type);
      expect(result?.line).toBe(line);
    }
  });

  it('reports the previous and current price', () => {
    const results = revalidateCart(
      [lineFor(sku(), 1)],
      new Map([[sku().skuId, sku({ pricePaise: 2500 })]]),
    );
    expect(results[0]?.issues).toContainEqual({
      type: 'price_changed',
      previousPricePaise: 2000,
      currentPricePaise: 2500,
    });
    expect(cartIsCheckoutReady(results)).toBe(false);
  });

  it('estimates in integer paise with current prices', () => {
    const result = revalidateCart(
      [lineFor(sku(), 3)],
      new Map([[sku().skuId, sku({ pricePaise: 2333 })]]),
    );
    expect(estimateSubtotalPaise(result)).toBe(6999);
  });
});

describe('helpers', () => {
  it('lists allowed quantities by min/step up to maxOrderable', () => {
    expect(
      allowedQuantities(sku({ minOrderPacks: 2, orderStepPacks: 2, maxOrderable: 7 })),
    ).toEqual([2, 4, 6]);
    expect(allowedQuantities(sku({ maxOrderable: 0 }))).toEqual([]);
  });

  it('restores a stored cart and tolerates corruption', () => {
    const cart = addToCart(emptyCart(), sku(), PRODUCT, 'P', null, 1);
    expect(parseStoredCart(JSON.stringify(cart))).toEqual(cart);
    expect(parseStoredCart('{not json')).toEqual(emptyCart());
    expect(parseStoredCart(JSON.stringify({ version: 9, lines: [] }))).toEqual(emptyCart());
    expect(parseStoredCart(null)).toEqual(emptyCart());
  });
});
