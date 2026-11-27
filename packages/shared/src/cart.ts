import { z } from 'zod';
import type { CatalogSku } from './catalog.ts';
import { nonNegativePaiseSchema } from './money.ts';
import { decimalQuantitySchema } from './quantity.ts';

/**
 * Local cart (master §13.4, ADR-0013). The cart lives on the device only, is
 * never a reservation, and is never authoritative: prices and availability
 * are re-read from the catalog and confirmed by `get-checkout-quote`
 * (Phase 6). Revalidation FLAGS problems; it never drops or changes a line.
 */
export const CART_MAX_LINES = 50;

export const cartLineSchema = z.object({
  skuId: z.uuid(),
  productId: z.uuid(),
  quantity: z.int().min(1).max(999),
  /** What the customer saw when adding (display + change detection only). */
  snapshot: z.object({
    productName: z.string(),
    skuLabel: z.string(),
    packQuantity: decimalQuantitySchema,
    baseUnit: z.string(),
    pricePaise: nonNegativePaiseSchema,
    imageUrl: z.string().nullable(),
  }),
  addedAt: z.string(),
});
export type CartLine = z.infer<typeof cartLineSchema>;

export const cartSchema = z.object({
  version: z.literal(1),
  lines: z.array(cartLineSchema).max(CART_MAX_LINES),
});
export type Cart = z.infer<typeof cartSchema>;
export const emptyCart = (): Cart => ({ version: 1, lines: [] });

export const CART_ISSUE_TYPES = [
  'sku_inactive',
  'unavailable',
  'price_changed',
  'quantity_above_max',
  'quantity_invalid_step',
] as const;
export type CartIssueType = (typeof CART_ISSUE_TYPES)[number];

export type CartIssue =
  | { type: 'sku_inactive' }
  | { type: 'unavailable' }
  | { type: 'price_changed'; previousPricePaise: number; currentPricePaise: number }
  | { type: 'quantity_above_max'; maxOrderable: number }
  | { type: 'quantity_invalid_step'; minOrderPacks: number; orderStepPacks: number };

export interface RevalidatedLine {
  line: CartLine;
  /** Current catalog SKU, or null when it is no longer offered. */
  current: CatalogSku | null;
  issues: CartIssue[];
}

export const CART_ISSUE_MESSAGES: Record<CartIssueType, string> = {
  sku_inactive: 'This item is no longer available. Remove it to continue.',
  unavailable: 'This item is out of stock for the selected delivery date.',
  price_changed: 'The price has changed since you added this item.',
  quantity_above_max: 'Only a limited quantity is available. Reduce the quantity to continue.',
  quantity_invalid_step: 'This quantity is not allowed for this pack. Adjust the quantity.',
};

/**
 * Compares local lines with the current catalog SKUs (from `get-catalog` /
 * `get-product-detail` for the delivery date). Pure: the caller decides how
 * to show issues; lines are returned unchanged.
 */
export function revalidateCart(
  lines: readonly CartLine[],
  currentSkus: ReadonlyMap<string, CatalogSku>,
): RevalidatedLine[] {
  return lines.map((line) => {
    const current = currentSkus.get(line.skuId) ?? null;
    const issues: CartIssue[] = [];
    if (!current) {
      issues.push({ type: 'sku_inactive' });
      return { line, current, issues };
    }
    if (current.availabilityStatus === 'unavailable' || current.maxOrderable === 0) {
      issues.push({ type: 'unavailable' });
    } else if (line.quantity > current.maxOrderable) {
      issues.push({ type: 'quantity_above_max', maxOrderable: current.maxOrderable });
    }
    if (current.pricePaise !== line.snapshot.pricePaise) {
      issues.push({
        type: 'price_changed',
        previousPricePaise: line.snapshot.pricePaise,
        currentPricePaise: current.pricePaise,
      });
    }
    if (
      line.quantity < current.minOrderPacks ||
      (line.quantity - current.minOrderPacks) % current.orderStepPacks !== 0
    ) {
      issues.push({
        type: 'quantity_invalid_step',
        minOrderPacks: current.minOrderPacks,
        orderStepPacks: current.orderStepPacks,
      });
    }
    return { line, current, issues };
  });
}

/** True when no line has an issue that blocks checkout (price changes need acknowledgement). */
export function cartIsCheckoutReady(revalidated: readonly RevalidatedLine[]): boolean {
  return revalidated.length > 0 && revalidated.every((r) => r.issues.length === 0);
}

/**
 * Display-only ESTIMATE in integer paise using current prices where known
 * (else the snapshot). Never authoritative: the server quote decides totals.
 */
export function estimateSubtotalPaise(revalidated: readonly RevalidatedLine[]): number {
  return revalidated.reduce(
    (sum, r) => sum + (r.current?.pricePaise ?? r.line.snapshot.pricePaise) * r.line.quantity,
    0,
  );
}

/** Allowed pack quantities for a SKU: min, min+step, … up to maxOrderable. */
export function allowedQuantities(sku: CatalogSku, limit = 50): number[] {
  const values: number[] = [];
  for (
    let q = sku.minOrderPacks;
    q <= sku.maxOrderable && values.length < limit;
    q += sku.orderStepPacks
  )
    values.push(q);
  return values;
}

/** Adds or increases a line (merging the same SKU) within the SKU's limits. Pure. */
export function addToCart(
  cart: Cart,
  sku: CatalogSku,
  productId: string,
  productName: string,
  imageUrl: string | null,
  quantity: number,
  now: Date = new Date(),
): Cart {
  // Nothing can be added when the server says none is orderable.
  if (sku.maxOrderable === 0 || sku.availabilityStatus === 'unavailable' || quantity <= 0)
    return cart;
  const existing = cart.lines.find((l) => l.skuId === sku.skuId);
  const nextQuantity = Math.min((existing?.quantity ?? 0) + quantity, sku.maxOrderable, 999);
  const snapshot = {
    productName,
    skuLabel: sku.label,
    packQuantity: sku.packQuantity,
    baseUnit: sku.baseUnit,
    pricePaise: sku.pricePaise,
    imageUrl,
  };
  if (existing) {
    return {
      ...cart,
      lines: cart.lines.map((l) =>
        l.skuId === sku.skuId ? { ...l, quantity: nextQuantity, snapshot } : l,
      ),
    };
  }
  if (cart.lines.length >= CART_MAX_LINES) return cart;
  return {
    ...cart,
    lines: [
      ...cart.lines,
      { skuId: sku.skuId, productId, quantity: nextQuantity, snapshot, addedAt: now.toISOString() },
    ],
  };
}

export function setLineQuantity(cart: Cart, skuId: string, quantity: number): Cart {
  if (quantity <= 0) return removeFromCart(cart, skuId);
  return {
    ...cart,
    lines: cart.lines.map((l) =>
      l.skuId === skuId ? { ...l, quantity: Math.min(quantity, 999) } : l,
    ),
  };
}

export function removeFromCart(cart: Cart, skuId: string): Cart {
  return { ...cart, lines: cart.lines.filter((l) => l.skuId !== skuId) };
}

/** Restores a persisted cart; anything invalid becomes an empty cart (never crashes). */
export function parseStoredCart(raw: string | null): Cart {
  if (!raw) return emptyCart();
  try {
    const parsed = cartSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : emptyCart();
  } catch {
    return emptyCart();
  }
}
