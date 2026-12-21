import { z } from 'zod';
import { catalogImageSchema, skuNetGrams, toDecimalString } from './catalog.ts';
import {
  idempotencyKeySchema,
  paymentActionSchema,
  paymentStatusSchema,
  returnUrlSchema,
} from './checkout.ts';
import { reasonSchema } from './farmer.ts';
import { nonNegativePaiseSchema, paiseSchema } from './money.ts';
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

// ------------------------------------------------------------- bookings
/** A booking covers at most 62 dates (two months of calendar; the window is about a month). */
export const MILK_BOOKING_MAX_DAYS = 62;

export const milkBookingDaySchema = z.object({
  date: businessDateSchema,
  skuId: z.uuid(),
  bottles: z.int().min(1).max(999),
});
export type MilkBookingDay = z.infer<typeof milkBookingDaySchema>;

/** `get-milk-quote` and `create-milk-booking` (ADR-0022 §3): one product, one address, the days. */
export const milkBookingRequestSchema = z.object({
  productId: z.uuid(),
  addressId: z.uuid(),
  /** "Use wallet balance", ticked when the wallet has money (decision 106). */
  useWallet: z.boolean(),
  days: z
    .array(milkBookingDaySchema)
    .min(1, 'Choose at least one day')
    .max(MILK_BOOKING_MAX_DAYS)
    .refine((days) => new Set(days.map((day) => day.date)).size === days.length, {
      message: 'Each date may appear once',
    }),
});
export type MilkBookingRequest = z.infer<typeof milkBookingRequestSchema>;

export const MILK_DAY_ISSUE_TYPES = [
  'date_closed',
  'size_unavailable',
  'quantity_invalid_step',
  'quantity_above_max',
  'sold_out',
] as const;
export const milkDayIssueSchema = z.object({
  type: z.enum(MILK_DAY_ISSUE_TYPES),
  firstDate: businessDateSchema.optional(),
  lastDate: businessDateSchema.optional(),
  minBottles: z.int().optional(),
  stepBottles: z.int().optional(),
  maxBottles: z.int().optional(),
  bottlesLeft: z.int().optional(),
});
export type MilkDayIssue = z.infer<typeof milkDayIssueSchema>;

export const MILK_BOOKING_ISSUE_TYPES = [
  'product_unavailable',
  'address_not_found',
  'address_not_serviceable',
] as const;
export const milkBookingIssueSchema = z.object({
  type: z.enum(MILK_BOOKING_ISSUE_TYPES),
  result: z.string().optional(),
  message: z.string().nullable().optional(),
});

/** What the app says for each issue (the server decides; these are the words). */
export const MILK_ISSUE_MESSAGES: Record<
  (typeof MILK_DAY_ISSUE_TYPES)[number] | (typeof MILK_BOOKING_ISSUE_TYPES)[number],
  string
> = {
  date_closed: 'This day can no longer be booked.',
  size_unavailable: 'This bottle size is not available.',
  quantity_invalid_step: 'Choose a number of bottles this size allows.',
  quantity_above_max: 'That is more bottles than one customer can book for this day.',
  sold_out: 'This day has no more bottles of this size.',
  product_unavailable: 'This milk is not available right now.',
  address_not_found: 'Choose one of your saved addresses.',
  address_not_serviceable: 'We do not deliver to this address yet.',
};

export const milkQuoteDaySchema = z.object({
  date: businessDateSchema,
  skuId: z.uuid(),
  sizeLabel: z.string().nullable(),
  volumeMl: z.int().nullable(),
  bottles: z.int().min(1),
  unitPricePaise: nonNegativePaiseSchema.nullable(),
  amountPaise: nonNegativePaiseSchema.nullable(),
  /** When this day closes: 00:00 IST at its start (decision 74). */
  cutoffAt: z.string(),
  issues: z.array(milkDayIssueSchema),
});

/** The server quote for a milk booking (non-binding; stored for create-milk-booking). */
export const milkQuoteSchema = z.object({
  quoteId: z.uuid(),
  expiresAt: z.string(),
  productId: z.uuid().nullable(),
  productName: z.string().nullable(),
  addressId: z.uuid().nullable(),
  zoneId: z.uuid().nullable(),
  days: z.array(milkQuoteDaySchema),
  daysCount: z.int().min(0),
  bottlesCount: z.int().min(0),
  firstDate: businessDateSchema.nullable(),
  lastDate: businessDateSchema.nullable(),
  subtotalPaise: nonNegativePaiseSchema,
  /** Milk has no delivery fee (decision 105). */
  deliveryFeePaise: z.literal(0),
  totalPaise: nonNegativePaiseSchema,
  walletBalancePaise: nonNegativePaiseSchema,
  useWallet: z.boolean(),
  /** Paid from the wallet first (decision 106). */
  walletPaise: nonNegativePaiseSchema,
  /** The rest, paid online through the hosted Razorpay page. */
  onlinePaise: nonNegativePaiseSchema,
  windowFirstDate: businessDateSchema,
  windowLastDate: businessDateSchema,
  issues: z.array(milkBookingIssueSchema),
  canBook: z.boolean(),
});
export type MilkQuote = z.infer<typeof milkQuoteSchema>;

export const MILK_BOOKING_STATUSES = ['pending_payment', 'confirmed', 'cancelled'] as const;
/** A change booking pays for more milk on one paid day (ADR-0022 §5). */
export const MILK_BOOKING_KINDS = ['booking', 'change'] as const;
export const MILK_DAY_STATUSES = [
  'booked',
  'cancelled',
  'out_for_delivery',
  'delivered',
  'failed',
  'credited',
] as const;
export type MilkDayStatus = (typeof MILK_DAY_STATUSES)[number];

export const milkBookingSummarySchema = z.object({
  id: z.uuid(),
  bookingNumber: z.string(),
  status: z.enum(MILK_BOOKING_STATUSES),
  kind: z.enum(MILK_BOOKING_KINDS),
  productId: z.uuid(),
  productName: z.string(),
  imageKey: z.string().nullable(),
  address: z.object({
    label: z.string().nullable(),
    locality: z.string().nullable(),
    line1: z.string().nullable(),
    city: z.string().nullable(),
  }),
  firstDate: businessDateSchema,
  lastDate: businessDateSchema,
  daysCount: z.int().min(1),
  bottlesCount: z.int().min(1),
  subtotalPaise: nonNegativePaiseSchema,
  deliveryFeePaise: z.literal(0),
  totalPaise: nonNegativePaiseSchema,
  walletPaise: nonNegativePaiseSchema,
  onlinePaise: nonNegativePaiseSchema,
  /**
   * A change booking to another size: the part the milk it replaces pays (decision 109), so
   * wallet + online + credit = total. 0 for other bookings.
   */
  creditPaise: nonNegativePaiseSchema,
  /** The online payment's status, or not_required when the wallet paid it all. */
  paymentStatus: z.union([paymentStatusSchema, z.literal('not_required')]),
  holdExpiresAt: z.string().nullable(),
  createdAt: z.string(),
  confirmedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  days: z.array(
    z.object({
      id: z.uuid(),
      date: businessDateSchema,
      skuId: z.uuid(),
      sizeLabel: z.string(),
      volumeMl: z.int().min(1),
      bottles: z.int().min(1),
      unitPricePaise: nonNegativePaiseSchema,
      amountPaise: nonNegativePaiseSchema,
      status: z.enum(MILK_DAY_STATUSES),
      cutoffAt: z.string(),
    }),
  ),
});
export type MilkBookingSummary = z.infer<typeof milkBookingSummarySchema>;

export const createMilkBookingRequestSchema = milkBookingRequestSchema.extend({
  quoteId: z.uuid(),
  idempotencyKey: idempotencyKeySchema,
  returnUrl: returnUrlSchema,
});
export type CreateMilkBookingRequest = z.infer<typeof createMilkBookingRequestSchema>;

export const createMilkBookingDataSchema = z.object({
  outcome: z.enum(['created', 'existing']),
  booking: milkBookingSummarySchema,
  /** `none` with `wallet_paid` when the wallet covered the booking (decision 106). */
  paymentAction: paymentActionSchema,
});
export type CreateMilkBookingData = z.infer<typeof createMilkBookingDataSchema>;

/** QUOTE_CHANGED payload of create-milk-booking. */
export const milkQuoteChangedPayloadSchema = z.object({
  reason: z.enum(['changed', 'expired', 'issues']),
  quote: milkQuoteSchema,
});

export const milkBookingQuerySchema = z.object({ bookingId: z.uuid() });

export const resumeMilkPaymentRequestSchema = z.object({
  bookingId: z.uuid(),
  returnUrl: returnUrlSchema,
});
export const resumeMilkPaymentDataSchema = z.object({
  bookingId: z.uuid(),
  paymentAction: paymentActionSchema,
});

/**
 * My milk (design m2-app 23): the customer's days from every booking (`customer_milk_days`). A
 * change waiting for its payment lists its added row with `bookingStatus` `pending_payment`, as a
 * booking waiting for payment does; once a change to another size is paid, the old rows are
 * `cancelled`.
 */
export const myMilkDataSchema = z.object({
  businessDate: businessDateSchema,
  days: z.array(
    z.object({
      id: z.uuid(),
      date: businessDateSchema,
      bookingId: z.uuid(),
      bookingNumber: z.string(),
      bookingStatus: z.enum(MILK_BOOKING_STATUSES),
      productName: z.string(),
      skuId: z.uuid(),
      sizeLabel: z.string(),
      volumeMl: z.int().min(1),
      bottles: z.int().min(1),
      amountPaise: nonNegativePaiseSchema,
      status: z.enum(MILK_DAY_STATUSES),
      cutoffAt: z.string(),
    }),
  ),
});
export type MyMilkData = z.infer<typeof myMilkDataSchema>;

// ------------------------------------------- changing and cancelling a paid day
/**
 * `get-milk-change-quote` and `change-milk-day` (ADR-0022 §5; decisions 107, 109): a paid day's
 * milk of one size (the line) becomes a number of bottles of the same or another size before the
 * day's cutoff. Cancelling the day is `cancel-milk-day`.
 */
export const milkDayChangeRequestSchema = z.object({
  productId: z.uuid(),
  date: businessDateSchema,
  /** The size booked on the day. */
  skuId: z.uuid(),
  /** The size wanted; the same size when left out. */
  newSkuId: z.uuid().optional(),
  bottles: z.int().min(1).max(999),
  /** Pay for more milk from the wallet first (decision 106); true when left out. */
  useWallet: z.boolean().optional(),
});
export type MilkDayChangeRequest = z.infer<typeof milkDayChangeRequestSchema>;

export const MILK_CHANGE_ISSUE_TYPES = [
  'date_closed',
  'day_not_found',
  'change_pending',
  'unchanged',
  'size_unavailable',
  'quantity_invalid_step',
  'quantity_above_max',
  'sold_out',
] as const;
export const milkChangeIssueSchema = z.object({
  type: z.enum(MILK_CHANGE_ISSUE_TYPES),
  /** date_closed: when the day closed. */
  cutoffAt: z.string().optional(),
  minBottles: z.int().optional(),
  stepBottles: z.int().optional(),
  /** quantity_above_max: the most bottles of the size this day can still have. */
  maxBottles: z.int().optional(),
  bottlesLeft: z.int().optional(),
});
export type MilkChangeIssue = z.infer<typeof milkChangeIssueSchema>;

/** What the app says for each change issue (the server decides; these are the words). */
export const MILK_CHANGE_ISSUE_MESSAGES: Record<(typeof MILK_CHANGE_ISSUE_TYPES)[number], string> =
  {
    date_closed: 'This day can no longer be changed.',
    day_not_found: 'This day has no paid milk of this size.',
    change_pending: 'The last change to this day is waiting for its payment.',
    unchanged: 'Choose another size or number of bottles.',
    size_unavailable: MILK_ISSUE_MESSAGES.size_unavailable,
    quantity_invalid_step: MILK_ISSUE_MESSAGES.quantity_invalid_step,
    quantity_above_max: MILK_ISSUE_MESSAGES.quantity_above_max,
    sold_out: MILK_ISSUE_MESSAGES.sold_out,
  };

/** What a change costs. Stateless: nothing is held until change-milk-day. */
export const milkChangeQuoteSchema = z.object({
  productId: z.uuid(),
  date: businessDateSchema,
  /** When the day closes: 00:00 IST at its start (decision 74). */
  cutoffAt: z.string(),
  /** The day's paid milk of the size now; null when it has none. */
  from: z
    .object({
      skuId: z.uuid(),
      sizeLabel: z.string(),
      bottles: z.int().min(1),
      amountPaise: nonNegativePaiseSchema,
    })
    .nullable(),
  /** The milk after the change; null when the new size isn't one of the product's. */
  to: z
    .object({
      skuId: z.uuid(),
      sizeLabel: z.string(),
      volumeMl: z.int().min(1),
      bottles: z.int().min(1),
      /** The size's price today, which added bottles and a new size cost (decision 109). */
      unitPricePaise: nonNegativePaiseSchema,
      amountPaise: nonNegativePaiseSchema,
    })
    .nullable(),
  /** More milk: paid at once, from the wallet first and online for the rest (decision 107). */
  payablePaise: nonNegativePaiseSchema,
  /** Less milk: credited to the wallet at once. */
  creditPaise: nonNegativePaiseSchema,
  /** payablePaise − creditPaise; change-milk-day takes it back as `expectedDifferencePaise`. */
  differencePaise: paiseSchema,
  walletBalancePaise: nonNegativePaiseSchema,
  useWallet: z.boolean(),
  walletPaise: nonNegativePaiseSchema,
  onlinePaise: nonNegativePaiseSchema,
  issues: z.array(milkChangeIssueSchema),
  canChange: z.boolean(),
});
export type MilkChangeQuote = z.infer<typeof milkChangeQuoteSchema>;

export const changeMilkDayRequestSchema = milkDayChangeRequestSchema.extend({
  /** The quote's `differencePaise` the app showed: a different result answers QUOTE_CHANGED. */
  expectedDifferencePaise: paiseSchema.min(-100_000_000).max(100_000_000),
  idempotencyKey: idempotencyKeySchema,
  /** Where the hosted page returns when more milk is paid online. */
  returnUrl: returnUrlSchema,
});
export type ChangeMilkDayRequest = z.infer<typeof changeMilkDayRequestSchema>;

export const MILK_DAY_CHANGE_STATUSES = ['applied', 'pending_payment', 'cancelled'] as const;

/** A change of a paid day (`milk_day_changes`). */
export const milkDayChangeSchema = z.object({
  id: z.uuid(),
  /**
   * applied; pending_payment until the change booking's online part is paid (the day keeps its
   * old milk until then); cancelled when that payment wasn't made in time.
   */
  status: z.enum(MILK_DAY_CHANGE_STATUSES),
  productId: z.uuid(),
  date: businessDateSchema,
  from: z.object({ skuId: z.uuid(), bottles: z.int().min(1), amountPaise: nonNegativePaiseSchema }),
  to: z.object({ skuId: z.uuid(), bottles: z.int().min(1), amountPaise: nonNegativePaiseSchema }),
  payablePaise: nonNegativePaiseSchema,
  /** Credited to the wallet. */
  creditPaise: nonNegativePaiseSchema,
  /** The payable part paid from the wallet, and the part paid online. */
  walletPaise: nonNegativePaiseSchema,
  onlinePaise: nonNegativePaiseSchema,
  /** The change booking (SAM-MLK-…) of the new milk; null for fewer bottles of the same size. */
  bookingId: z.uuid().nullable(),
  bookingNumber: z.string().nullable(),
  holdExpiresAt: z.string().nullable(),
  createdAt: z.string(),
  appliedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
});
export type MilkDayChange = z.infer<typeof milkDayChangeSchema>;

export const changeMilkDayDataSchema = z.object({
  /**
   * applied: done (credited, or paid from the wallet); pending_payment: the rest is paid online;
   * existing: the same idempotency key again (see `change.status`).
   */
  outcome: z.enum(['applied', 'pending_payment', 'existing']),
  change: milkDayChangeSchema,
  /** The hosted page while the change waits for its online part; null when nothing is paid online. */
  paymentAction: paymentActionSchema.nullable(),
});
export type ChangeMilkDayData = z.infer<typeof changeMilkDayDataSchema>;

/** QUOTE_CHANGED payload of change-milk-day. */
export const milkChangeQuoteChangedPayloadSchema = z.object({
  reason: z.enum(['changed', 'issues']),
  quote: milkChangeQuoteSchema,
});

/** `cancel-milk-day` (design m2-app 24): the day's milk of one size, its amount to the wallet. */
export const cancelMilkDayRequestSchema = z.object({
  productId: z.uuid(),
  date: businessDateSchema,
  skuId: z.uuid(),
});
export type CancelMilkDayRequest = z.infer<typeof cancelMilkDayRequestSchema>;

export const cancelMilkDayDataSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('cancelled'),
    date: businessDateSchema,
    skuId: z.uuid(),
    bottles: z.int().min(1),
    /** Credited to the wallet at once (decision 75). */
    creditedPaise: nonNegativePaiseSchema,
    balancePaise: nonNegativePaiseSchema,
  }),
  z.object({
    outcome: z.literal('already_cancelled'),
    date: businessDateSchema,
    skuId: z.uuid(),
    balancePaise: nonNegativePaiseSchema,
  }),
]);
export type CancelMilkDayData = z.infer<typeof cancelMilkDayDataSchema>;
