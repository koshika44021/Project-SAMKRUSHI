import { z } from 'zod';
import {
  addToCart,
  CART_MAX_LINES,
  type Cart,
  type CartLine,
  cartLineSchema,
  cartSchema,
  type RevalidatedLine,
  revalidateCart,
} from './cart.ts';
import type { CatalogProduct, CatalogSku } from './catalog.ts';
import {
  DAY_PACK_CODES,
  type DayPackCode,
  dayPackCodeSchema,
  DEFAULT_DAY_PACK,
} from './checkout.ts';
import { type AgeGroup, ageGroupSchema } from './family.ts';

/**
 * Packs in the app (ADR-0021 §3, §7): the pack types and daily amounts that
 * get-app-config returns, the local cart with one list per pack type,
 * revalidation across packs, the coverage meter and "Fill my pack"
 * (decision 100). Pure and runtime-neutral; checkout re-checks everything.
 */

// ------------------------------------------------------------------ config
/** The names the database fixes for the three types (decisions 65, 103). */
export const DAY_PACK_NAMES: Record<DayPackCode, string> = {
  three_day: '3-day pack',
  five_day: '5-day pack',
  one_week: '1-week pack',
};

/** A pack type customers can choose (only the shown ones are sent). */
export const appPackTypeSchema = z.object({
  code: dayPackCodeSchema,
  name: z.string(),
  days: z.int().min(1).max(31),
  isDefault: z.boolean(),
  suggestionsEnabled: z.boolean(),
});
export type AppPackType = z.infer<typeof appPackTypeSchema>;

/** Per person per day (decisions 87, 89, 91). */
export const nutritionTargetSchema = z.object({
  ageGroup: ageGroupSchema,
  vegetablesG: z.int().min(0).max(5000),
  fruitG: z.int().min(0).max(5000),
  milkMl: z.int().min(0).max(5000),
});
export type NutritionTarget = z.infer<typeof nutritionTargetSchema>;

/** Setting `packs.suggestions`: the meter, "Fill my pack" and the groups they count. */
export const packSuggestionsSettingSchema = z.object({
  meterEnabled: z.boolean(),
  fillEnabled: z.boolean(),
  vegetableCategoryCodes: z.array(z.string()).max(50),
  fruitCategoryCodes: z.array(z.string()).max(50),
});
export type PackSuggestionsSetting = z.infer<typeof packSuggestionsSettingSchema>;

export interface PackConfig {
  /** The shown pack types, in display order. */
  types: AppPackType[];
  /** The default type, else the first shown one. */
  defaultPack: DayPackCode;
  targets: Partial<Record<AgeGroup, NutritionTarget>>;
  /** Null when the setting is missing or invalid: no meter, no "Fill my pack". */
  suggestions: PackSuggestionsSetting | null;
}

export function readPackConfig(data: {
  packTypes: readonly AppPackType[];
  nutritionTargets: readonly NutritionTarget[];
  settings: Readonly<Record<string, unknown>>;
}): PackConfig {
  const suggestions = packSuggestionsSettingSchema.safeParse(data.settings['packs.suggestions']);
  return {
    types: [...data.packTypes],
    defaultPack:
      data.packTypes.find((t) => t.isDefault)?.code ?? data.packTypes[0]?.code ?? DEFAULT_DAY_PACK,
    targets: Object.fromEntries(data.nutritionTargets.map((t) => [t.ageGroup, t])),
    suggestions: suggestions.success ? suggestions.data : null,
  };
}

/** The meter shows only when it is on and both lists name at least one category. */
export function meterAvailable(config: PackConfig, packType: DayPackCode): boolean {
  const s = config.suggestions;
  return Boolean(
    s?.meterEnabled &&
    s.vegetableCategoryCodes.length > 0 &&
    s.fruitCategoryCodes.length > 0 &&
    config.types.find((t) => t.code === packType)?.suggestionsEnabled,
  );
}

// ----------------------------------------------------------------- amounts
export interface GramsByGroup {
  vegetablesG: number;
  fruitG: number;
}
export type PackGroup = 'vegetables' | 'fruit';

/**
 * The family's grams for a pack: each member's daily amount × the pack's days
 * (decision 71). Members without an age group don't count; null when none has
 * one, so the pack shows the prompt to add the family instead.
 */
export function packTarget(
  members: readonly { ageGroup: AgeGroup | null }[],
  targets: PackConfig['targets'],
  days: number,
): (GramsByGroup & { members: number }) | null {
  let vegetablesG = 0;
  let fruitG = 0;
  let counted = 0;
  for (const member of members) {
    const target = member.ageGroup ? targets[member.ageGroup] : undefined;
    if (!target) continue;
    vegetablesG += target.vegetablesG;
    fruitG += target.fruitG;
    counted += 1;
  }
  if (counted === 0) return null;
  return { vegetablesG: vegetablesG * days, fruitG: fruitG * days, members: counted };
}

/** Whether a product counts as vegetables or fruit, by its category or its group. */
export function productPackGroup(
  product: Pick<CatalogProduct, 'category'>,
  setting: PackSuggestionsSetting,
): PackGroup | null {
  const codes = [product.category.code, product.category.groupCode].filter(
    (c): c is string => typeof c === 'string',
  );
  if (codes.some((c) => setting.vegetableCategoryCodes.includes(c))) return 'vegetables';
  if (codes.some((c) => setting.fruitCategoryCodes.includes(c))) return 'fruit';
  return null;
}

/**
 * Grams of vegetables and fruit in a pack: each line's quantity × its size's
 * net grams (ADR-0020 §3). Lines whose size has no weight, or whose product
 * the catalog no longer lists, don't count.
 */
export function packCoverage(
  lines: readonly Pick<CartLine, 'skuId' | 'productId' | 'quantity'>[],
  products: ReadonlyMap<string, CatalogProduct>,
  setting: PackSuggestionsSetting,
): GramsByGroup {
  const coverage: GramsByGroup = { vegetablesG: 0, fruitG: 0 };
  for (const line of lines) {
    const product = products.get(line.productId);
    if (!product) continue;
    const group = productPackGroup(product, setting);
    const grams = Number(product.skus.find((s) => s.skuId === line.skuId)?.netGrams ?? 0);
    if (!group || !(grams > 0)) continue;
    if (group === 'vegetables') coverage.vegetablesG += grams * line.quantity;
    else coverage.fruitG += grams * line.quantity;
  }
  return coverage;
}

// ------------------------------------------------------------ Fill my pack
export interface FillSuggestion {
  productId: string;
  productName: string;
  sku: CatalogSku;
  group: PackGroup;
  quantity: number;
  grams: number;
  /** Display estimate; checkout prices on the server. */
  pricePaise: number;
  ticked: boolean;
}

/** Quantities of a size the customer may still add, given what other packs hold. */
function addableQuantities(sku: CatalogSku, inOtherPacks: number, limit = 200): number[] {
  const max = sku.maxOrderable - inOtherPacks;
  const values: number[] = [];
  for (let q = sku.minOrderPacks; q <= max && values.length < limit; q += sku.orderStepPacks) {
    values.push(q);
  }
  return values;
}

/** The smallest size with a weight that can still be ordered (ties: the cheaper one). */
function smallestSize(
  product: CatalogProduct,
  otherPacks: ReadonlyMap<string, number>,
): CatalogSku | null {
  let best: CatalogSku | null = null;
  for (const sku of product.skus) {
    const grams = Number(sku.netGrams ?? 0);
    if (!(grams > 0) || sku.availabilityStatus === 'unavailable') continue;
    if (addableQuantities(sku, otherPacks.get(sku.skuId) ?? 0, 1).length === 0) continue;
    const bestGrams = Number(best?.netGrams ?? Infinity);
    if (!best || grams < bestGrams || (grams === bestGrams && sku.pricePaise < best.pricePaise)) {
      best = sku;
    }
  }
  return best;
}

/**
 * "Fill my pack" (decision 100): products from the vegetable and fruit groups
 * that are available for the delivery date and not yet in the pack, in
 * catalog order, each at its smallest size in the quantity that brings its
 * group closest to the target. They are ticked until the gap is closed; up to
 * two more follow, unticked. A product is ticked only if it brings its group
 * closer to the target. A size's maximum per order counts the cart's other
 * packs (decision 101).
 */
export function suggestPackFill(input: {
  /** For the delivery date, in catalog order (get-catalog for the groups). */
  products: readonly CatalogProduct[];
  setting: PackSuggestionsSetting;
  target: GramsByGroup;
  coverage: GramsByGroup;
  /** Product ids already in this pack. */
  inPack: ReadonlySet<string>;
  /** Quantity of each size in the cart's other packs. */
  otherPacks?: ReadonlyMap<string, number>;
  maxExtras?: number;
}): FillSuggestion[] {
  const otherPacks = input.otherPacks ?? new Map<string, number>();
  const maxExtras = input.maxExtras ?? 2;
  const remaining: Record<PackGroup, number> = {
    vegetables: input.target.vegetablesG - input.coverage.vegetablesG,
    fruit: input.target.fruitG - input.coverage.fruitG,
  };
  const hadGap: Record<PackGroup, boolean> = {
    vegetables: remaining.vegetables > 0,
    fruit: remaining.fruit > 0,
  };
  const ticked: FillSuggestion[] = [];
  const extras: FillSuggestion[] = [];
  for (const product of input.products) {
    if (input.inPack.has(product.productId)) continue;
    const group = productPackGroup(product, input.setting);
    if (!group || !hadGap[group]) continue;
    const sku = smallestSize(product, otherPacks);
    if (!sku) continue;
    const grams = Number(sku.netGrams);
    const quantities = addableQuantities(sku, otherPacks.get(sku.skuId) ?? 0);
    const suggestion = (quantity: number, isTicked: boolean): FillSuggestion => ({
      productId: product.productId,
      productName: product.name,
      sku,
      group,
      quantity,
      grams: grams * quantity,
      pricePaise: sku.pricePaise * quantity,
      ticked: isTicked,
    });
    if (remaining[group] > 0) {
      // The quantity that brings the group closest to its target (ties: the smaller one).
      let best = quantities[0] ?? sku.minOrderPacks;
      for (const q of quantities) {
        if (Math.abs(remaining[group] - q * grams) < Math.abs(remaining[group] - best * grams)) {
          best = q;
        }
      }
      if (Math.abs(remaining[group] - best * grams) < remaining[group]) {
        ticked.push(suggestion(best, true));
        remaining[group] -= best * grams;
        continue;
      }
    }
    if (extras.length < maxExtras) extras.push(suggestion(sku.minOrderPacks, false));
  }
  return [...ticked, ...extras];
}

// -------------------------------------------------------------------- cart
/** One pack of the local cart. A new pack starts ticked: "order now" (decision 66). */
export const packCartPackSchema = z.object({
  packType: dayPackCodeSchema,
  ticked: z.boolean(),
  lines: z.array(cartLineSchema).max(CART_MAX_LINES),
});
export type PackCartPack = z.infer<typeof packCartPackSchema>;

/**
 * The local cart since M2-5: one list per pack type, and the pack Home adds
 * to. A size may be in several packs; empty packs are dropped.
 */
export const packCartSchema = z.object({
  version: z.literal(2),
  selected: dayPackCodeSchema,
  packs: z.array(packCartPackSchema).max(DAY_PACK_CODES.length),
});
export type PackCart = z.infer<typeof packCartSchema>;

export const emptyPackCart = (selected: DayPackCode = DEFAULT_DAY_PACK): PackCart => ({
  version: 2,
  selected,
  packs: [],
});

/** Packs in pack order, each type once, empty ones dropped. */
function normalize(cart: PackCart): PackCart {
  const seen = new Set<DayPackCode>();
  const packs = cart.packs
    .filter((p) => p.lines.length > 0 && !seen.has(p.packType) && seen.add(p.packType))
    .sort((a, b) => DAY_PACK_CODES.indexOf(a.packType) - DAY_PACK_CODES.indexOf(b.packType));
  return { ...cart, packs };
}

/** An m1 cart (one flat list) moves into the default pack, once. */
export function migrateCart(cart: Cart, defaultPack: DayPackCode = DEFAULT_DAY_PACK): PackCart {
  return normalize({
    version: 2,
    selected: defaultPack,
    packs: [{ packType: defaultPack, ticked: true, lines: cart.lines }],
  });
}

/** Restores a persisted cart: a v2 cart as is, a v1 cart moved into the default pack, else empty. */
export function parseStoredPackCart(
  raw: string | null,
  defaultPack: DayPackCode = DEFAULT_DAY_PACK,
): PackCart {
  if (!raw) return emptyPackCart(defaultPack);
  try {
    const json: unknown = JSON.parse(raw);
    const v2 = packCartSchema.safeParse(json);
    if (v2.success) return normalize(v2.data);
    const v1 = cartSchema.safeParse(json);
    if (v1.success) return migrateCart(v1.data, defaultPack);
  } catch {
    // Invalid JSON: start over.
  }
  return emptyPackCart(defaultPack);
}

export function packLines(cart: PackCart, packType: DayPackCode): CartLine[] {
  return cart.packs.find((p) => p.packType === packType)?.lines ?? [];
}

export function selectPack(cart: PackCart, packType: DayPackCode): PackCart {
  return { ...cart, selected: packType };
}

/** Quantity of each size across the packs (only the ticked ones, by default). */
export function cartSkuTotals(cart: PackCart, onlyTicked = true): Map<string, number> {
  const totals = new Map<string, number>();
  for (const pack of cart.packs) {
    if (onlyTicked && !pack.ticked) continue;
    for (const line of pack.lines) {
      totals.set(line.skuId, (totals.get(line.skuId) ?? 0) + line.quantity);
    }
  }
  return totals;
}

function withPack(cart: PackCart, packType: DayPackCode, lines: CartLine[]): PackCart {
  const existing = cart.packs.find((p) => p.packType === packType);
  const packs = existing
    ? cart.packs.map((p) => (p.packType === packType ? { ...p, lines } : p))
    : [...cart.packs, { packType, ticked: true, lines }];
  return normalize({ ...cart, packs });
}

/**
 * Adds or increases a line in one pack. The size's maximum per order counts
 * what the other packs already hold (decision 101). Pure.
 */
export function addToPack(
  cart: PackCart,
  packType: DayPackCode,
  sku: CatalogSku,
  productId: string,
  productName: string,
  imageUrl: string | null,
  quantity: number,
  now: Date = new Date(),
): PackCart {
  const inOtherPacks = cart.packs
    .filter((p) => p.packType !== packType)
    .reduce((sum, p) => sum + (p.lines.find((l) => l.skuId === sku.skuId)?.quantity ?? 0), 0);
  const limited = { ...sku, maxOrderable: Math.max(0, sku.maxOrderable - inOtherPacks) };
  const next = addToCart(
    { version: 1, lines: packLines(cart, packType) },
    limited,
    productId,
    productName,
    imageUrl,
    quantity,
    now,
  );
  return withPack(cart, packType, next.lines);
}

export function setPackLineQuantity(
  cart: PackCart,
  packType: DayPackCode,
  skuId: string,
  quantity: number,
): PackCart {
  const lines =
    quantity <= 0
      ? packLines(cart, packType).filter((l) => l.skuId !== skuId)
      : packLines(cart, packType).map((l) =>
          l.skuId === skuId ? { ...l, quantity: Math.min(quantity, 999) } : l,
        );
  return withPack(cart, packType, lines);
}

export function removeFromPack(cart: PackCart, packType: DayPackCode, skuId: string): PackCart {
  return setPackLineQuantity(cart, packType, skuId, 0);
}

export function setPackTicked(cart: PackCart, packType: DayPackCode, ticked: boolean): PackCart {
  return {
    ...cart,
    packs: cart.packs.map((p) => (p.packType === packType ? { ...p, ticked } : p)),
  };
}

/** The ticked packs as a checkout request's `packs` (ADR-0021 §4). */
export function checkoutPacks(
  cart: PackCart,
): { packType: DayPackCode; lines: { skuId: string; quantity: number }[] }[] {
  return cart.packs
    .filter((p) => p.ticked && p.lines.length > 0)
    .map((p) => ({
      packType: p.packType,
      lines: p.lines.map((l) => ({ skuId: l.skuId, quantity: l.quantity })),
    }));
}

export interface RevalidatedPack {
  packType: DayPackCode;
  ticked: boolean;
  lines: RevalidatedLine[];
  /** The type is no longer shown: its items must move to another pack. */
  issues: { type: 'pack_type_unavailable' }[];
}

/**
 * Revalidates each pack (ADR-0013 rules, which only flag). For the ticked
 * packs a size's total across them counts against its maximum (decision 101).
 */
export function revalidatePackCart(
  cart: PackCart,
  currentSkus: ReadonlyMap<string, CatalogSku>,
  shownTypes: readonly DayPackCode[] = DAY_PACK_CODES,
): RevalidatedPack[] {
  const totals = cartSkuTotals(cart);
  return cart.packs.map((pack) => {
    const lines = revalidateCart(pack.lines, currentSkus).map((checked) => {
      const max = checked.current?.maxOrderable ?? 0;
      const total = totals.get(checked.line.skuId) ?? 0;
      const flagged = checked.issues.some(
        (i) =>
          i.type === 'quantity_above_max' || i.type === 'unavailable' || i.type === 'sku_inactive',
      );
      if (pack.ticked && checked.current && !flagged && total > max) {
        return {
          ...checked,
          issues: [...checked.issues, { type: 'quantity_above_max' as const, maxOrderable: max }],
        };
      }
      return checked;
    });
    return {
      packType: pack.packType,
      ticked: pack.ticked,
      lines,
      issues: shownTypes.includes(pack.packType) ? [] : [{ type: 'pack_type_unavailable' }],
    };
  });
}
