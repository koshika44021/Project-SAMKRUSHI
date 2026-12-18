import { z } from 'zod';
import { catalogImageSchema, skuNetGrams, toDecimalString } from './catalog.ts';
import { reasonSchema } from './farmer.ts';
import { nonNegativePaiseSchema } from './money.ts';
import {
  type NutritionSourceRow,
  productNutritionFromRow,
  productNutritionSchema,
} from './nutrition.ts';
import { decimalQuantitySchema } from './quantity.ts';
import { businessDateSchema } from './time.ts';

/**
 * The milk catalog (ADR-0022 §2–§3; M2 spec §6). Milk products are catalog
 * products of kind "milk", measured in ml and sold by the bottle. The server
 * decides the booking window (decisions 73, 74, 83) and how many bottles each
 * date still takes against the size's daily limit; the app reads them from
 * `get-milk-catalog`. Products, prices and limits are DEV placeholders until
 * the founders decide (M2 spec §6.1).
 */

/** Bottles are 500 ml to 2 L (decision 72). */
export const MILK_BOTTLE_ML = { min: 500, max: 2000 } as const;
/** Technical bounds the database also checks (not business values). */
export const MILK_PRICE_MAX_PAISE = 10_000_000;
export const MILK_DAILY_LIMIT_MAX = 100_000;

/** "500 ml", "1 L", "1.5 L" (as the database's `private.milk_size_label`). */
export function milkSizeLabel(ml: number): string {
  if (ml < 1000) return `${ml} ml`;
  const litres = (ml / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
  return `${litres} L`;
}

/** Milk is the only product measured by volume; the database ties the kind to the ml base unit. */
export function isMilkBaseUnit(baseUnit: string): boolean {
  return baseUnit === 'ml';
}

export const milkDaySchema = z.object({
  date: businessDateSchema,
  /** The most bottles one booking can take on this date; 0 when none are left. */
  maxBottles: z.int().min(0),
});
export type MilkDay = z.infer<typeof milkDaySchema>;

export const milkSizeSchema = z.object({
  skuId: z.uuid(),
  skuCode: z.string(),
  label: z.string(),
  volumeMl: z.int().min(1),
  pricePaise: nonNegativePaiseSchema,
  minBottles: z.int().min(1),
  stepBottles: z.int().min(1),
  /** The most bottles a customer books on one date; null when only the daily limit applies. */
  maxBottles: z.int().min(1).nullable(),
  /** Weight of the milk in grams, which scales the nutrient values; null until staff enter it. */
  netGrams: decimalQuantitySchema.nullable(),
  /** Every date of the window, first to last. */
  days: z.array(milkDaySchema),
});
export type MilkSize = z.infer<typeof milkSizeSchema>;

export const milkProductSchema = z.object({
  productId: z.uuid(),
  productCode: z.string(),
  slug: z.string(),
  name: z.string(),
  localName: z.string().nullable(),
  description: z.string().nullable(),
  images: z.array(catalogImageSchema),
  /** Approved nutrient values per 100 g, or null. */
  nutrition: productNutritionSchema.nullable(),
  sizes: z.array(milkSizeSchema).min(1),
});
export type MilkProduct = z.infer<typeof milkProductSchema>;

const cutoffSchema = z.iso.datetime({ offset: true });

export const milkCatalogDataSchema = z.object({
  businessDate: businessDateSchema,
  /** The first bookable date (tomorrow) and the last one (today's date next month). */
  firstDate: businessDateSchema,
  lastDate: businessDateSchema,
  /** When the first date closes: 00:00 IST at its start, 11:59 PM the night before (decision 74). */
  firstCutoffAt: cutoffSchema,
  products: z.array(milkProductSchema),
});
export type MilkCatalogData = z.infer<typeof milkCatalogDataSchema>;

/** `public.service_milk_availability()`: the window and the days of each listed size. */
export const milkAvailabilitySchema = z.object({
  businessDate: businessDateSchema,
  firstDate: businessDateSchema,
  lastDate: businessDateSchema,
  firstCutoffAt: cutoffSchema,
  sizes: z.array(z.object({ skuId: z.uuid(), days: z.array(milkDaySchema) })),
});
export type MilkAvailability = z.infer<typeof milkAvailabilitySchema>;

/** A milk product as get-milk-catalog selects it (service role). */
export interface MilkSourceProduct {
  id: string;
  product_code: string;
  slug: string;
  name: string;
  local_name: string | null;
  description: string | null;
  is_active: boolean;
  is_listable: boolean;
  display_order: number;
  images: { storage_key: string; alt_text: string; is_primary: boolean; display_order: number }[];
  skus: {
    id: string;
    sku_code: string;
    label: string;
    pack_quantity: number | string;
    price_paise: number;
    min_order_packs: number;
    max_order_packs: number | null;
    order_step_packs: number;
    is_active: boolean;
    display_order: number;
    approx_net_grams?: number | string | null;
  }[];
  nutrition?: NutritionSourceRow | NutritionSourceRow[] | null;
}

/** The columns get-milk-catalog selects with each product. */
export const MILK_SKU_SELECT =
  'id, sku_code, label, pack_quantity, price_paise, min_order_packs, max_order_packs, ' +
  'order_step_packs, is_active, display_order, approx_net_grams';

/**
 * The app's milk catalog from the listed milk products and the server's
 * availability. Only sizes the server lists (active sizes of active, listed
 * milk products) appear; a product without one is left out.
 */
export function buildMilkCatalog(
  products: readonly MilkSourceProduct[],
  availability: MilkAvailability,
  options: { imageUrl: (key: string) => string },
): MilkCatalogData {
  const daysBySku = new Map(availability.sizes.map((size) => [size.skuId, size.days]));
  const result: MilkProduct[] = [];
  for (const product of [...products].sort(
    (a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name),
  )) {
    if (!product.is_active || !product.is_listable) continue;
    const sizes: MilkSize[] = [];
    for (const sku of [...product.skus].sort(
      (a, b) => Number(a.pack_quantity) - Number(b.pack_quantity),
    )) {
      const days = daysBySku.get(sku.id);
      if (!sku.is_active || !days) continue;
      const volume = toDecimalString(sku.pack_quantity);
      sizes.push({
        skuId: sku.id,
        skuCode: sku.sku_code,
        label: sku.label,
        volumeMl: Number(volume),
        pricePaise: sku.price_paise,
        minBottles: sku.min_order_packs,
        stepBottles: sku.order_step_packs,
        maxBottles: sku.max_order_packs,
        netGrams: skuNetGrams('ml', volume, sku.approx_net_grams).netGrams,
        days,
      });
    }
    if (sizes.length === 0) continue;
    result.push({
      productId: product.id,
      productCode: product.product_code,
      slug: product.slug,
      name: product.name,
      localName: product.local_name,
      description: product.description,
      images: [...product.images]
        .sort(
          (a, b) =>
            Number(b.is_primary) - Number(a.is_primary) || a.display_order - b.display_order,
        )
        .map((image) => ({
          url: options.imageUrl(image.storage_key),
          altText: image.alt_text,
          isPrimary: image.is_primary,
        })),
      nutrition: productNutritionFromRow(product.nutrition),
      sizes,
    });
  }
  return {
    businessDate: availability.businessDate,
    firstDate: availability.firstDate,
    lastDate: availability.lastDate,
    firstCutoffAt: availability.firstCutoffAt,
    products: result,
  };
}

// ------------------------------------------------------------ dashboard
/** Milk › Products & limits (design m2-admin 12): one size's edit drawer. */
export const milkSizeUpdateSchema = z.object({
  skuId: z.uuid(),
  expectedVersion: z.int().min(1),
  pricePaise: z
    .int({ error: 'Enter the price in ₹' })
    .min(1, 'Enter a price above ₹0')
    .max(MILK_PRICE_MAX_PAISE, 'Enter a price up to ₹1,00,000'),
  dailyLimit: z
    .int({ error: 'Enter the daily limit in bottles' })
    .min(0, 'The daily limit cannot be below 0')
    .max(MILK_DAILY_LIMIT_MAX, 'Enter a daily limit up to 1,00,000 bottles'),
  listed: z.boolean(),
  reason: reasonSchema,
});
export type MilkSizeUpdate = z.infer<typeof milkSizeUpdateSchema>;

/** "Add milk product": a new size of a milk product, or a new milk product with its first size. */
export const milkSizeAddSchema = z
  .object({
    productId: z.uuid().nullable(),
    productName: z
      .string()
      .trim()
      .max(120, 'Use at most 120 characters')
      .transform((value) => (value === '' ? null : value))
      .nullable(),
    volumeMl: z
      .int({ error: 'Enter the bottle size in ml' })
      .min(MILK_BOTTLE_ML.min, 'Bottles are 500 ml to 2 L (decision 72)')
      .max(MILK_BOTTLE_ML.max, 'Bottles are 500 ml to 2 L (decision 72)'),
    pricePaise: z
      .int({ error: 'Enter the price in ₹' })
      .min(1, 'Enter a price above ₹0')
      .max(MILK_PRICE_MAX_PAISE, 'Enter a price up to ₹1,00,000'),
    dailyLimit: z
      .int({ error: 'Enter the daily limit in bottles' })
      .min(0, 'The daily limit cannot be below 0')
      .max(MILK_DAILY_LIMIT_MAX, 'Enter a daily limit up to 1,00,000 bottles'),
    listed: z.boolean(),
    reason: reasonSchema,
  })
  .superRefine((value, ctx) => {
    if (value.productId === null && value.productName === null) {
      ctx.addIssue({ code: 'custom', path: ['productName'], message: 'Name the new milk product' });
    }
    if (value.productId !== null && value.productName !== null) {
      ctx.addIssue({
        code: 'custom',
        path: ['productId'],
        message: 'Choose a milk product or name a new one',
      });
    }
    if (value.productName !== null && value.productName.length < 2) {
      ctx.addIssue({ code: 'custom', path: ['productName'], message: 'Use at least 2 characters' });
    }
  });
export type MilkSizeAdd = z.infer<typeof milkSizeAddSchema>;

/** Share of the daily limit already booked, 0–100 (the meter of design 12). */
export function milkBookedPercent(booked: number, dailyLimit: number | null): number {
  if (!dailyLimit || dailyLimit <= 0) return booked > 0 ? 100 : 0;
  return Math.min(100, Math.round((booked / dailyLimit) * 100));
}
