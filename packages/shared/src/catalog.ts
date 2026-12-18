import { z } from 'zod';
import { nonNegativePaiseSchema } from './money.ts';
import {
  type NutritionSourceRow,
  productNutritionFromRow,
  productNutritionSchema,
} from './nutrition.ts';
import { decimalQuantitySchema, quantityToThousandths } from './quantity.ts';
import { businessDateSchema } from './time.ts';

/**
 * Customer catalog API contract (`get-catalog`, `get-product-detail`;
 * master §7, ADR-0003). Customers see availability STATUS and server-computed
 * `maxOrderable` packs — never raw farmer-confirmed quantities (dev default,
 * founder may revise). Prices are integer paise; quantities decimal strings.
 */
export const AVAILABILITY_STATUSES = ['available', 'limited', 'unavailable'] as const;
export const availabilityStatusSchema = z.enum(AVAILABILITY_STATUSES);
export type AvailabilityStatus = z.infer<typeof availabilityStatusSchema>;

export const catalogQuerySchema = z.object({
  businessDate: businessDateSchema,
  zoneId: z.uuid().optional(),
  categoryCode: z
    .string()
    .regex(/^[a-z0-9][a-z0-9_-]{1,49}$/)
    .optional(),
  includeUnavailable: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  /** Server-side search on product, local and category names (Phase 5). */
  q: z.string().trim().min(1).max(60).optional(),
  /** Comma-separated product ids (cart revalidation), at most 50. */
  productIds: z
    .string()
    .transform((value) =>
      value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.uuid()).min(1).max(50))
    .optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(50),
});
export type CatalogQuery = z.output<typeof catalogQuerySchema>;

/** Case- and accent-insensitive search key. */
export function searchKey(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export const productDetailQuerySchema = z
  .object({
    businessDate: businessDateSchema,
    zoneId: z.uuid().optional(),
    productId: z.uuid().optional(),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(120)
      .optional(),
  })
  .refine((v) => Boolean(v.productId) !== Boolean(v.slug), {
    message: 'Provide exactly one of productId or slug',
    path: ['productId'],
  });

export const catalogSkuSchema = z.object({
  skuId: z.uuid(),
  skuCode: z.string(),
  label: z.string(),
  packQuantity: decimalQuantitySchema,
  baseUnit: z.string(),
  saleUnit: z.string(),
  pricePaise: nonNegativePaiseSchema,
  minOrderPacks: z.int().min(1),
  orderStepPacks: z.int().min(1),
  maxOrderable: z.int().min(0),
  availabilityStatus: availabilityStatusSchema,
  /** Net weight in grams for scaling nutrient values (ADR-0020 §3); null when unknown. */
  netGrams: decimalQuantitySchema.nullable(),
  /** True for piece, bunch and bottle sizes, whose weight staff enter (decision 97). */
  netGramsApprox: z.boolean(),
});
export type CatalogSku = z.infer<typeof catalogSkuSchema>;

export const catalogImageSchema = z.object({
  url: z.url(),
  altText: z.string(),
  isPrimary: z.boolean(),
});

export const catalogProductSchema = z.object({
  productId: z.uuid(),
  productCode: z.string(),
  slug: z.string(),
  name: z.string(),
  localName: z.string().nullable(),
  description: z.string().nullable(),
  category: z.object({
    code: z.string(),
    name: z.string(),
    /** Parent group code (one level, e.g. "vegetables"), if any. */
    groupCode: z.string().nullable().optional(),
  }),
  baseUnit: z.string(),
  availabilityStatus: availabilityStatusSchema,
  images: z.array(catalogImageSchema),
  skus: z.array(catalogSkuSchema),
  /** Approved nutrient values per 100 g (ADR-0020 §4), or null. */
  nutrition: productNutritionSchema.nullable(),
});
export type CatalogProduct = z.infer<typeof catalogProductSchema>;

export const catalogResponseDataSchema = z.object({
  businessDate: businessDateSchema,
  products: z.array(catalogProductSchema),
  pagination: z
    .object({
      page: z.int().min(1),
      pageSize: z.int().min(1),
      totalItems: z.int().min(0),
      totalPages: z.int().min(0),
    })
    .optional(),
});
export type CatalogResponseData = z.infer<typeof catalogResponseDataSchema>;

/** Row shape returned by `public.sku_availability()` (numeric fields arrive as numbers or strings). */
export interface SkuAvailabilityRow {
  sku_id: string;
  product_id: string;
  sku_code: string;
  pack_quantity: number | string;
  price_paise: number;
  is_listable: boolean;
  product_atp: number | string;
  max_orderable: number;
  availability_status: string;
}

const STATUS_RANK: Record<AvailabilityStatus, number> = {
  available: 2,
  limited: 1,
  unavailable: 0,
};

/** A product's status is the best status among its active SKUs. */
export function productAvailabilityStatus(
  skus: readonly { availabilityStatus: AvailabilityStatus }[],
): AvailabilityStatus {
  let best: AvailabilityStatus = 'unavailable';
  for (const sku of skus) {
    if (STATUS_RANK[sku.availabilityStatus] > STATUS_RANK[best]) best = sku.availabilityStatus;
  }
  return best;
}

/** Canonical decimal string for a NUMERIC value delivered as number or string. */
export function toDecimalString(value: number | string): string {
  const text = typeof value === 'number' ? value.toString() : value;
  if (!/^-?\d+(\.\d+)?$/.test(text)) {
    throw new RangeError(`Not a plain decimal: ${text}`);
  }
  if (!text.includes('.')) return text;
  const trimmed = text.replace(/0+$/, '').replace(/\.$/, '');
  return trimmed === '-0' ? '0' : trimmed;
}

/** Static catalog row as selected by the Edge Function (service role). */
export interface CatalogSourceProduct {
  id: string;
  product_code: string;
  slug: string;
  name: string;
  local_name: string | null;
  description: string | null;
  base_unit: string;
  is_active: boolean;
  is_listable: boolean;
  display_order: number;
  category: {
    code: string;
    name: string;
    is_active: boolean;
    parent?: { code: string; name: string; is_active: boolean } | null;
  } | null;
  images: { storage_key: string; alt_text: string; is_primary: boolean; display_order: number }[];
  skus: {
    id: string;
    sku_code: string;
    label: string;
    sale_unit: string;
    min_order_packs: number;
    order_step_packs: number;
    is_active: boolean;
    display_order: number;
    /** Staff-entered weight of a piece or bunch size (decision 97). */
    approx_net_grams?: number | string | null;
  }[];
  /** `product_nutrition` with its IFCT food name; only approved rows reach customers. */
  nutrition?: NutritionSourceRow | NutritionSourceRow[] | null;
}

/**
 * Net grams of one size: exact for mass products (pack quantity in kg or g),
 * the staff-entered weight for piece, bunch and bottle (ml) sizes, else unknown.
 */
export function skuNetGrams(
  baseUnit: string,
  packQuantity: string,
  approxNetGrams: number | string | null | undefined,
): { netGrams: string | null; netGramsApprox: boolean } {
  if (baseUnit === 'kg') {
    return { netGrams: quantityToThousandths(packQuantity).toString(), netGramsApprox: false };
  }
  if (baseUnit === 'g') return { netGrams: packQuantity, netGramsApprox: false };
  // A bottle's milk is weighed like a piece or bunch (decision 97, ADR-0022 §2).
  if (baseUnit === 'piece' || baseUnit === 'bunch' || baseUnit === 'ml') {
    return {
      netGrams:
        approxNetGrams === null || approxNetGrams === undefined
          ? null
          : toDecimalString(approxNetGrams),
      netGramsApprox: true,
    };
  }
  return { netGrams: null, netGramsApprox: false };
}

const isAvailabilityStatus = (value: string): value is AvailabilityStatus =>
  (AVAILABILITY_STATUSES as readonly string[]).includes(value);

/**
 * Assembles the customer catalog from the static catalog and the shared
 * availability function's per-SKU rows. Pure and runtime-neutral (used by the
 * Deno Edge Functions, unit-tested with Vitest). Customers only see listable,
 * active products in active categories, with status + maxOrderable.
 */
export function buildCatalogProducts(
  products: readonly CatalogSourceProduct[],
  availability: readonly SkuAvailabilityRow[],
  options: {
    includeUnavailable?: boolean;
    categoryCode?: string;
    query?: string;
    imageUrl: (key: string) => string;
  },
): CatalogProduct[] {
  const bySku = new Map(availability.map((row) => [row.sku_id, row]));
  const needle = options.query ? searchKey(options.query) : '';
  const result: CatalogProduct[] = [];

  for (const product of [...products].sort(
    (a, b) => a.display_order - b.display_order || a.name.localeCompare(b.name),
  )) {
    if (!product.is_active || !product.is_listable || !product.category?.is_active) continue;
    // Defensive: an embed returning a list (not a single parent) counts as no group.
    const parent: unknown = product.category.parent;
    const group =
      parent && !Array.isArray(parent)
        ? (parent as { code: string; name: string; is_active: boolean })
        : null;
    if (group && !group.is_active) continue;
    // A group code matches every product in its child categories.
    if (
      options.categoryCode &&
      product.category.code !== options.categoryCode &&
      group?.code !== options.categoryCode
    )
      continue;
    if (
      needle &&
      ![product.name, product.local_name ?? '', product.category.name].some((text) =>
        searchKey(text).includes(needle),
      )
    )
      continue;

    const skus: CatalogSku[] = [];
    for (const sku of [...product.skus].sort((a, b) => a.display_order - b.display_order)) {
      const row = bySku.get(sku.id);
      if (!sku.is_active || !row || !row.is_listable) continue;
      const status = isAvailabilityStatus(row.availability_status)
        ? row.availability_status
        : 'unavailable';
      const packQuantity = toDecimalString(row.pack_quantity);
      skus.push({
        skuId: sku.id,
        skuCode: sku.sku_code,
        label: sku.label,
        packQuantity,
        baseUnit: product.base_unit,
        saleUnit: sku.sale_unit,
        pricePaise: row.price_paise,
        minOrderPacks: sku.min_order_packs,
        orderStepPacks: sku.order_step_packs,
        maxOrderable: status === 'unavailable' ? 0 : row.max_orderable,
        availabilityStatus: status,
        ...skuNetGrams(product.base_unit, packQuantity, sku.approx_net_grams),
      });
    }
    if (skus.length === 0) continue;
    const availabilityStatus = productAvailabilityStatus(skus);
    if (!options.includeUnavailable && availabilityStatus === 'unavailable') continue;

    result.push({
      productId: product.id,
      productCode: product.product_code,
      slug: product.slug,
      name: product.name,
      localName: product.local_name,
      description: product.description,
      category: {
        code: product.category.code,
        name: product.category.name,
        groupCode: group?.code ?? null,
      },
      baseUnit: product.base_unit,
      availabilityStatus,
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
      skus,
      nutrition: productNutritionFromRow(product.nutrition),
    });
  }
  return result;
}
