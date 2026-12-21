import { z } from 'zod';
import { availabilityStatusSchema } from './catalog.ts';
import {
  DAY_PACK_CODES,
  type DayPackCode,
  dayPackCodeSchema,
  DEFAULT_DAY_PACK,
  orderPackChipSchema,
} from './day-pack-code.ts';
import { nonNegativePaiseSchema } from './money.ts';
import { orderDeliveryInfoSchema } from './fulfilment.ts';

export { DAY_PACK_CODES, type DayPackCode, dayPackCodeSchema, DEFAULT_DAY_PACK };
import { notificationPolicySchema, smsTemplatesSchema } from './notifications.ts';
import { decimalQuantitySchema } from './quantity.ts';
import { businessDateSchema } from './time.ts';

/**
 * Checkout, orders, payments and refunds (ADR-0014). The server computes
 * every amount; these schemas only describe the wire format. Client prices
 * are never sent: request schemas strip unknown fields.
 */

// --------------------------------------------------------------- requests
export const PAYMENT_METHODS = ['online', 'cod'] as const;
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

/** Open founder decision: only "no substitution" is enabled (business decisions, Phase 6/7). */
export const SUBSTITUTION_PREFERENCES = ['no_substitution'] as const;

export const CHECKOUT_MAX_LINES = 50;

// ------------------------------------------- customer cancellation (Phase 8)
/** Reasons from design 29 (decision 42). "other" needs text. */
export const CANCELLATION_REASON_CODES = [
  'ordered_by_mistake',
  'slot_not_suitable',
  'change_items',
  'other',
] as const;
export const cancellationReasonCodeSchema = z.enum(CANCELLATION_REASON_CODES);
export type CancellationReasonCode = z.infer<typeof cancellationReasonCodeSchema>;
export const CANCELLATION_REASON_LABELS: Record<CancellationReasonCode, string> = {
  ordered_by_mistake: 'Ordered by mistake',
  slot_not_suitable: "Delivery slot doesn't work for me",
  change_items: 'Want to change items',
  other: 'Other reason',
};

export const CANCELLATION_REQUEST_STATUSES = [
  'requested',
  'approved',
  'rejected',
  'withdrawn',
] as const;
export const cancellationRequestStatusSchema = z.enum(CANCELLATION_REQUEST_STATUSES);
export type CancellationRequestStatus = z.infer<typeof cancellationRequestStatusSchema>;

/** `cancel-order` body (customer). */
export const customerCancelOrderSchema = z
  .object({
    orderId: z.uuid(),
    reasonCode: cancellationReasonCodeSchema,
    reasonText: z
      .string()
      .trim()
      .max(300, 'Keep it under 300 characters')
      .transform((v) => (v === '' ? null : v))
      .nullable()
      .optional(),
  })
  .refine((v) => v.reasonCode !== 'other' || (v.reasonText ?? '').length >= 3, {
    message: 'Tell us why (at least 3 characters)',
    path: ['reasonText'],
  });
export type CustomerCancelOrderInput = z.output<typeof customerCancelOrderSchema>;

/** `cancel-order` → instant cancellation or a request waiting for operations. */
export const customerCancelOrderDataSchema = z.discriminatedUnion('outcome', [
  z.object({
    outcome: z.literal('cancelled'),
    orderId: z.uuid(),
    paymentStatus: z.string(),
    refundId: z.uuid().nullable(),
    refundStatus: z.string().nullable(),
    /** Back to the wallet at once: the wallet part of the order (decision 106). */
    walletPaise: nonNegativePaiseSchema,
  }),
  z.object({ outcome: z.literal('requested'), orderId: z.uuid(), requestId: z.uuid() }),
]);
export type CustomerCancelOrderData = z.infer<typeof customerCancelOrderDataSchema>;

/** Operations decide a request (admin-web). */
export const decideCancellationSchema = z
  .object({
    cancellationId: z.uuid(),
    decision: z.enum(['approve', 'reject']),
    note: z.string().trim().max(300).optional().default(''),
    expectedVersion: z.coerce.number().int().min(1),
  })
  .refine((v) => v.decision === 'approve' || v.note.length >= 3, {
    message: 'Tell the customer why (at least 3 characters)',
    path: ['note'],
  });

export const checkoutLineSchema = z.object({
  skuId: z.uuid(),
  quantity: z.int().min(1).max(999),
});

// ------------------------------------------------------------------ packs
/** Lines in a whole order (`order_items`); a pack holds CHECKOUT_MAX_LINES. */
export const CHECKOUT_MAX_ORDER_LINES = 100;

/** One pack of the cart: a size appears once per pack, and may be in several packs. */
export const checkoutPackSchema = z.object({
  packType: dayPackCodeSchema,
  lines: z
    .array(checkoutLineSchema)
    .min(1, 'This pack is empty')
    .max(CHECKOUT_MAX_LINES)
    .refine((lines) => new Set(lines.map((l) => l.skuId)).size === lines.length, {
      message: 'Each item may appear once in a pack',
    }),
});

export const checkoutRequestSchema = z.object({
  packs: z
    .array(checkoutPackSchema)
    .min(1, 'Your cart is empty')
    .max(DAY_PACK_CODES.length)
    .refine((packs) => new Set(packs.map((p) => p.packType)).size === packs.length, {
      message: 'Each pack may appear once',
    })
    .refine(
      (packs) => packs.reduce((sum, p) => sum + p.lines.length, 0) <= CHECKOUT_MAX_ORDER_LINES,
      { message: `An order may contain at most ${CHECKOUT_MAX_ORDER_LINES} items` },
    ),
  addressId: z.uuid(),
  slotId: z.uuid(),
  paymentMethod: paymentMethodSchema.default('online'),
  substitutionPreference: z.enum(SUBSTITUTION_PREFERENCES).default('no_substitution'),
  /**
   * "Use wallet balance" (decision 106): the app ticks it when the wallet has money. The wallet
   * pays first for an online order and Razorpay takes the rest; cash on delivery never uses it.
   * Off unless sent, so a request from an app without the wallet row is priced as before.
   */
  useWallet: z.boolean().default(false),
});
export type CheckoutRequest = z.output<typeof checkoutRequestSchema>;

/** Idempotency key persisted on the device before create-order (master §13.3). */
export const idempotencyKeySchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

/** App return link for the hosted payment page (allow-listed on the server). */
export const returnUrlSchema = z
  .string()
  .max(300)
  .regex(/^[a-z][a-z0-9+.-]*:\/\/[A-Za-z0-9/._~:?&=%-]*$/);

export const createOrderRequestSchema = checkoutRequestSchema.extend({
  quoteId: z.uuid(),
  idempotencyKey: idempotencyKeySchema,
  returnUrl: returnUrlSchema,
});
export type CreateOrderRequest = z.output<typeof createOrderRequestSchema>;

export const resumePaymentRequestSchema = z.object({
  orderId: z.uuid(),
  returnUrl: returnUrlSchema,
});

export const orderStatusQuerySchema = z.object({ orderId: z.uuid() });

// ------------------------------------------------------------------ quote
export const QUOTE_LINE_ISSUE_TYPES = [
  'sku_inactive',
  'unavailable',
  'quantity_invalid_step',
  'quantity_above_max',
] as const;

export const quoteLineIssueSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sku_inactive') }),
  z.object({ type: z.literal('unavailable') }),
  z.object({
    type: z.literal('quantity_invalid_step'),
    minOrderPacks: z.int(),
    orderStepPacks: z.int(),
  }),
  z.object({ type: z.literal('quantity_above_max'), maxOrderable: z.int().min(0) }),
]);
export type QuoteLineIssue = z.infer<typeof quoteLineIssueSchema>;

export const QUOTE_ISSUE_TYPES = [
  'address_not_found',
  'address_not_serviceable',
  'slot_closed',
  'slot_full',
  'slot_zone_mismatch',
  'below_minimum_order',
  'payment_method_unavailable',
] as const;
export const quoteIssueSchema = z.object({
  type: z.enum(QUOTE_ISSUE_TYPES),
  minimumOrderPaise: z.int().optional(),
  result: z.string().optional(),
  message: z.string().nullable().optional(),
});
export type QuoteIssue = z.infer<typeof quoteIssueSchema>;

export const QUOTE_PACK_ISSUE_TYPES = ['pack_type_unavailable'] as const;

/** A pack in the quote: the sum of its lines (decision 67) and its label position. */
export const quotePackSchema = z.object({
  packType: dayPackCodeSchema,
  name: z.string(),
  days: z.int().min(1),
  position: z.int().min(1),
  itemCount: z.int().min(1),
  subtotalPaise: nonNegativePaiseSchema,
  issues: z.array(z.object({ type: z.enum(QUOTE_PACK_ISSUE_TYPES) })),
});
export type QuotePack = z.infer<typeof quotePackSchema>;

export const quoteLineSchema = z.object({
  /** The pack this line is in; quote lines are flat, in pack order. */
  packType: dayPackCodeSchema,
  skuId: z.uuid(),
  productId: z.uuid().nullable(),
  productName: z.string().nullable(),
  skuCode: z.string().nullable(),
  skuLabel: z.string().nullable(),
  packQuantity: decimalQuantitySchema.nullable(),
  baseUnit: z.string().nullable(),
  unitPricePaise: nonNegativePaiseSchema.nullable(),
  quantity: z.int().min(1),
  lineTotalPaise: nonNegativePaiseSchema,
  maxOrderable: z.int().min(0),
  availabilityStatus: availabilityStatusSchema,
  issues: z.array(quoteLineIssueSchema),
});
export type QuoteLine = z.infer<typeof quoteLineSchema>;

export const taxSummarySchema = z.object({
  mode: z.enum(['inclusive', 'exclusive']),
  amountPaise: nonNegativePaiseSchema,
  configured: z.boolean(),
});

const hhmm = z.string().regex(/^\d{2}:\d{2}$/);

export const policyRefSchema = z.object({
  type: z.enum(['cancellation', 'refund', 'delivery']),
  version: z.int().min(1),
  title: z.string(),
});

export const checkoutQuoteSchema = z.object({
  quoteId: z.uuid(),
  expiresAt: z.string(),
  packs: z.array(quotePackSchema),
  lines: z.array(quoteLineSchema),
  subtotalPaise: nonNegativePaiseSchema,
  discountPaise: nonNegativePaiseSchema,
  deliveryFeePaise: nonNegativePaiseSchema,
  tax: taxSummarySchema,
  totalPaise: nonNegativePaiseSchema,
  /** The customer's wallet balance now, shown next to "Use wallet balance". */
  walletBalancePaise: nonNegativePaiseSchema,
  useWallet: z.boolean(),
  /** Paid from the wallet first: the smaller of the balance and the total (decision 106). */
  walletPaise: nonNegativePaiseSchema,
  /** What the online payment takes ("To pay now"); 0 for cash on delivery. */
  onlinePaise: nonNegativePaiseSchema,
  currency: z.literal('INR'),
  minimumOrderPaise: nonNegativePaiseSchema,
  delivery: z
    .object({
      slotId: z.uuid(),
      date: businessDateSchema,
      startsAt: hhmm,
      endsAt: hhmm,
      cutoffAt: z.string(),
      state: z.enum(['available', 'full', 'closed']),
    })
    .nullable(),
  address: z
    .object({ id: z.uuid(), label: z.string(), pinCode: z.string(), serviceable: z.boolean() })
    .nullable(),
  paymentMethod: paymentMethodSchema,
  paymentMethods: z.array(
    z.object({
      method: paymentMethodSchema,
      available: z.boolean(),
      reason: z.enum(['cod_disabled', 'cod_limit_exceeded']).nullable(),
    }),
  ),
  substitutionPreference: z.enum(SUBSTITUTION_PREFERENCES),
  policies: z.array(policyRefSchema),
  issues: z.array(quoteIssueSchema),
  canPlaceOrder: z.boolean(),
});
export type CheckoutQuote = z.infer<typeof checkoutQuoteSchema>;

export const QUOTE_ISSUE_MESSAGES: Record<(typeof QUOTE_ISSUE_TYPES)[number], string> = {
  address_not_found: 'Choose a delivery address.',
  address_not_serviceable: 'We do not deliver to this address yet. Choose another address.',
  slot_closed: 'This delivery slot is no longer available. Choose another slot.',
  slot_full: 'This delivery slot is full. Choose another slot.',
  slot_zone_mismatch: 'This slot is not available for the selected address. Choose another slot.',
  below_minimum_order: 'Add more items to reach the minimum order value.',
  payment_method_unavailable: 'This payment method is not available for this order.',
};

export const QUOTE_PACK_ISSUE_MESSAGES: Record<(typeof QUOTE_PACK_ISSUE_TYPES)[number], string> = {
  pack_type_unavailable: 'This pack is not available right now. Move its items to another pack.',
};

export const QUOTE_LINE_ISSUE_MESSAGES: Record<(typeof QUOTE_LINE_ISSUE_TYPES)[number], string> = {
  sku_inactive: 'No longer available. Remove to continue.',
  unavailable: 'Out of stock for this delivery date. Remove to continue.',
  quantity_invalid_step: 'This quantity is not allowed for this pack. Adjust the quantity.',
  quantity_above_max: 'Only a limited quantity is available. Reduce the quantity.',
};

/** Quote line issue text with the server's numbers filled in. */
export function quoteLineIssueMessage(issue: QuoteLineIssue): string {
  if (issue.type === 'quantity_above_max') {
    return issue.maxOrderable > 0
      ? `Only ${issue.maxOrderable} left for this date. Reduce quantity.`
      : QUOTE_LINE_ISSUE_MESSAGES.unavailable;
  }
  return QUOTE_LINE_ISSUE_MESSAGES[issue.type];
}

// ------------------------------------------------------------------ orders
export const ORDER_STATUSES = [
  'pending_payment',
  'confirmed',
  'processing',
  'packed',
  'out_for_delivery',
  'delivered',
  'delivery_failed',
  'returned',
  'cancelled',
] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const PAYMENT_STATUSES = [
  'pending',
  'captured',
  'voided',
  'partially_refunded',
  'refunded',
  'cash_due',
  'cash_collected',
] as const;
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const REFUND_STATUSES = [
  'requested',
  'pending',
  'processed',
  'failed',
  'cancelled',
  'manual_review',
] as const;
export const refundStatusSchema = z.enum(REFUND_STATUSES);
export type RefundStatus = z.infer<typeof refundStatusSchema>;

/** Wallet entries that give an order's money back to the wallet (`wallet_entry_kind`). */
export const WALLET_CREDIT_KINDS = ['order_refund', 'payment_returned'] as const;

export const orderAddressSnapshotSchema = z.object({
  label: z.string(),
  recipientName: z.string(),
  contactPhone: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  landmark: z.string().nullable(),
  locality: z.string(),
  city: z.string(),
  state: z.string(),
  pinCode: z.string(),
});

/** A pack of a placed order, with its label position on the packing floor. */
export const orderPackSchema = z.object({
  packType: dayPackCodeSchema,
  name: z.string(),
  days: z.int().min(1),
  position: z.int().min(1),
  itemCount: z.int().min(1),
  subtotalPaise: nonNegativePaiseSchema,
  /** Set when the order is delivered: the delivery date + days − 1 (decision 102). */
  lastDay: businessDateSchema.nullable(),
});
export type OrderPack = z.infer<typeof orderPackSchema>;

export const orderSummarySchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  paymentStatus: paymentStatusSchema,
  paymentMethod: paymentMethodSchema,
  currency: z.literal('INR'),
  subtotalPaise: nonNegativePaiseSchema,
  discountPaise: nonNegativePaiseSchema,
  deliveryFeePaise: nonNegativePaiseSchema,
  tax: taxSummarySchema,
  totalPaise: nonNegativePaiseSchema,
  /** Paid from the wallet when the order was placed (decision 106). */
  walletPaise: nonNegativePaiseSchema,
  /** The online payment's amount: the total less the wallet part; 0 for COD or a wallet-paid order. */
  onlinePaise: nonNegativePaiseSchema,
  delivery: z.object({ date: businessDateSchema, startsAt: hhmm, endsAt: hhmm }),
  address: orderAddressSnapshotSchema,
  /** The order's packs (ADR-0021); empty for orders from before M2-5. */
  packs: z.array(orderPackSchema),
  items: z.array(
    z.object({
      /** The line's pack; null for orders from before M2-5. */
      packType: dayPackCodeSchema.nullable(),
      productId: z.uuid(),
      skuId: z.uuid(),
      productName: z.string(),
      skuLabel: z.string(),
      quantity: z.int().min(1),
      unitPricePaise: nonNegativePaiseSchema,
      lineTotalPaise: nonNegativePaiseSchema,
      /** Public product-images storage key of the product's primary image. */
      imageKey: z.string().nullable(),
    }),
  ),
  placedAt: z.string(),
  confirmedAt: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancellationReason: z.string().nullable(),
  reservationExpiresAt: z.string().nullable(),
});
export type OrderSummary = z.infer<typeof orderSummarySchema>;

export const TIMELINE_KEYS = [
  'placed',
  'payment',
  'processing',
  'packed',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'delivery_failed',
  'returned',
] as const;

export const orderStatusDataSchema = orderSummarySchema.extend({
  payment: z.object({
    status: paymentStatusSchema,
    method: paymentMethodSchema,
    /** "failed" when the latest attempt failed and none was opened since. */
    attempt: z.enum(['none', 'failed']),
    underReview: z.boolean(),
    canResume: z.boolean(),
    reservationExpiresAt: z.string().nullable(),
  }),
  timeline: z.array(
    z.object({
      key: z.enum(TIMELINE_KEYS),
      state: z.enum(['done', 'current', 'upcoming']),
      at: z.string().nullable(),
    }),
  ),
  refunds: z.array(
    z.object({
      id: z.uuid(),
      amountPaise: nonNegativePaiseSchema,
      status: refundStatusSchema,
      createdAt: z.string(),
      processedAt: z.string().nullable(),
    }),
  ),
  /**
   * What came back to the wallet for this order, oldest first: a refund's wallet part
   * (order_refund), or the wallet part of an order that wasn't paid in time or was cancelled
   * before payment (payment_returned). Both reach the wallet at once (decision 106).
   */
  walletCredits: z.array(
    z.object({
      kind: z.enum(WALLET_CREDIT_KINDS),
      amountPaise: nonNegativePaiseSchema,
      createdAt: z.string(),
    }),
  ),
  /** Rider and delivery-code availability (Phase 7). */
  fulfilment: orderDeliveryInfoSchema,
  cancellationEligibility: z.object({
    allowed: z.boolean(),
    requiresApproval: z.boolean(),
    reason: z
      .enum([
        'already_cancelled',
        'payment_under_review',
        'status_not_cancellable',
        'request_pending',
      ])
      .nullable(),
  }),
  /** Latest customer cancellation request (Phase 8, decision 42). */
  cancellationRequest: z
    .object({
      status: cancellationRequestStatusSchema,
      reasonCode: cancellationReasonCodeSchema,
      createdAt: z.string(),
      decidedAt: z.string().nullable(),
      decisionNote: z.string().nullable(),
    })
    .nullable()
    .optional(),
});
export type OrderStatusData = z.infer<typeof orderStatusDataSchema>;

export const paymentActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('hosted_checkout'), url: z.url(), expiresAt: z.string() }),
  z.object({
    type: z.literal('none'),
    // wallet_paid: the SAMKRUSHI wallet covered it all, nothing to pay online (decision 106).
    reason: z.enum(['cod_confirmed', 'already_paid', 'order_closed', 'wallet_paid']),
  }),
]);
export type PaymentAction = z.infer<typeof paymentActionSchema>;

export const createOrderDataSchema = z.object({
  outcome: z.enum(['created', 'existing']),
  order: orderSummarySchema,
  paymentAction: paymentActionSchema,
});
export type CreateOrderData = z.infer<typeof createOrderDataSchema>;

/** QUOTE_CHANGED error payload. */
export const quoteChangedPayloadSchema = z.object({
  reason: z.enum(['changed', 'expired', 'issues']),
  quote: checkoutQuoteSchema,
});

export const resumePaymentDataSchema = z.object({
  orderId: z.uuid(),
  paymentAction: paymentActionSchema,
});

/** Orders tab row (`customer_order_list`, the caller's own orders only). */
export const ORDER_LIST_GROUPS = ['all', 'active', 'delivered', 'cancelled'] as const;
export const orderListItemSchema = z.object({
  id: z.uuid(),
  orderNumber: z.string(),
  status: orderStatusSchema,
  paymentStatus: paymentStatusSchema,
  paymentMethod: paymentMethodSchema,
  totalPaise: nonNegativePaiseSchema,
  delivery: z.object({ date: businessDateSchema, startsAt: hhmm, endsAt: hhmm }),
  placedAt: z.string(),
  cancelledAt: z.string().nullable(),
  deliveredAt: z.string().nullable(),
  itemCount: z.int().min(0),
  imageKeys: z.array(z.string()),
  /** The order's packs in label order (design m2-app 13); empty before M2-5. */
  packs: z.array(orderPackChipSchema),
  refundStatus: refundStatusSchema.nullable(),
});
export type OrderListItem = z.infer<typeof orderListItemSchema>;

// ---------------------------------------------------------------- labels
/** Customer-facing labels (display mapping lives here, ANDROID §4.17–§4.18). */
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  processing: 'Being prepared',
  packed: 'Packed',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  delivery_failed: 'Delivery attempt failed',
  returned: 'Returned',
  cancelled: 'Cancelled',
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  pending: 'Payment pending',
  captured: 'Paid',
  voided: 'Not charged',
  partially_refunded: 'Partly refunded',
  refunded: 'Refunded',
  cash_due: 'Cash on delivery',
  cash_collected: 'Paid in cash',
};

export const TIMELINE_LABELS: Record<(typeof TIMELINE_KEYS)[number], string> = {
  placed: 'Order placed',
  payment: 'Payment confirmed',
  processing: 'Order processing',
  packed: 'Packed',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Order cancelled',
  delivery_failed: 'Delivery attempt failed',
  returned: 'Returned',
};

/**
 * Approved refund labels (business decisions 15 and 48).
 */
export const REFUND_STATUS_LABELS: Record<RefundStatus, string> = {
  requested: 'Refund request received',
  pending: 'Refund is being processed',
  manual_review: 'Refund is being processed',
  processed: 'Refund completed',
  failed: 'Refund could not be processed',
  cancelled: 'Refund cancelled',
};

// ------------------------------------------------------------ admin input
export const cancelOrderSchema = z.object({
  orderId: z.uuid(),
  reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500),
  expectedVersion: z.coerce.number().int().min(1),
});

export const refundRequestSchema = z.object({
  orderId: z.uuid(),
  /** Empty = the full refundable balance. */
  amountPaise: z.int().positive().nullable().optional(),
  reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500),
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_:-]{16,100}$/),
});

/** create-refund body: submit an existing refund, or request + submit a new one. */
export const createRefundRequestSchema = z.union([
  z.object({ refundId: z.uuid() }),
  refundRequestSchema,
]);

/**
 * create-refund result. A refund goes to the card or UPI first and the rest to the wallet
 * (decision 106): `refundId` and `status` are the provider part (null when the whole amount went
 * to the wallet), `walletPaise` the part credited to the wallet at once.
 */
export const createRefundDataSchema = z.object({
  refundId: z.uuid().nullable(),
  status: refundStatusSchema.nullable(),
  walletPaise: nonNegativePaiseSchema,
});

export const PAYMENT_EXCEPTION_ACTIONS = ['resolve', 'refund', 're_reserve'] as const;
export const resolvePaymentExceptionSchema = z.object({
  exceptionId: z.uuid(),
  action: z.enum(PAYMENT_EXCEPTION_ACTIONS),
  note: z.string().trim().min(3, 'Add a note (at least 3 characters)').max(1000),
});

export const PAYMENT_EXCEPTION_LABELS: Record<string, string> = {
  amount_mismatch: 'Amount mismatch',
  currency_mismatch: 'Currency mismatch',
  unknown_provider_order: 'Unknown provider order',
  capture_after_release: 'Captured after the hold was released',
  duplicate_capture: 'Duplicate capture',
  refund_mismatch: 'Refund mismatch',
  invalid_event: 'Invalid event',
};

// ------------------------------------------------------- checkout settings
const intPaise = (max: number) => z.int().min(0).max(max);
const statusList = z.array(z.enum(['pending_payment', 'confirmed', 'processing', 'packed']));
const rateLimit = z.object({
  limit: z.int().min(1).max(10000),
  windowSeconds: z.int().min(1).max(86400),
});

/**
 * Every checkout rule is an `app_settings` row (business decision 36). These
 * mirror `private.valid_checkout_setting` in the database, which re-validates.
 */
export const CHECKOUT_SETTINGS = {
  'checkout.delivery_fee': {
    label: 'Delivery fee',
    help: 'Flat fee per order, in paise (₹50 = 5000).',
    schema: z.object({ mode: z.literal('flat'), amountPaise: intPaise(10_000_000) }).strict(),
  },
  'checkout.minimum_order_paise': {
    label: 'Minimum order value',
    help: 'Items total required to order, in paise (0 = no minimum).',
    schema: intPaise(100_000_000),
  },
  'tax.configuration': {
    label: 'Tax display',
    help: 'Prices include tax. GST rates can be configured only after CA review.',
    schema: z.object({ pricesIncludeTax: z.boolean(), taxConfigured: z.literal(false) }).strict(),
  },
  'checkout.reservation_hold_seconds': {
    label: 'Unpaid order hold',
    help: 'Seconds stock and slot are held for an unpaid online order (900 = 15 minutes).',
    schema: z.int().min(60).max(86400),
  },
  'checkout.quote_ttl_seconds': {
    label: 'Quote validity',
    help: 'Seconds a checkout quote stays valid.',
    schema: z.int().min(30).max(3600),
  },
  'payment.status_check_min_interval_seconds': {
    label: 'Provider status check interval',
    help: 'Minimum seconds between provider lookups for one order.',
    schema: z.int().min(5).max(3600),
  },
  'feature.cod_enabled': {
    label: 'Cash on delivery',
    help: 'Offer cash on delivery (founder COD policy required before enabling).',
    schema: z.boolean(),
  },
  'cod.policy': {
    label: 'COD limit',
    help: 'Maximum order total for COD, in paise (null = no limit).',
    schema: z.object({ maxOrderPaise: z.int().min(1).max(100_000_000).nullable() }).strict(),
  },
  'order.cancellation_policy': {
    label: 'Cancellation rules',
    help: 'Order statuses in which customers and staff may cancel.',
    schema: z
      .object({
        customerCancellableStatuses: statusList,
        approvalRequiredStatuses: statusList,
        staffCancellableStatuses: statusList,
      })
      .strict(),
  },
  'refund.policy': {
    label: 'Refund on cancellation',
    help: 'Refund cancelled paid orders automatically (full amount).',
    schema: z.object({ autoRefundOnCancellation: z.boolean(), amount: z.literal('full') }).strict(),
  },
  'payment.checkout_mode': {
    label: 'Payment checkout mode',
    help: 'Razorpay Hosted/Standard Checkout (ADR-0008).',
    schema: z.literal('hosted'),
  },
  'delivery.otp_policy': {
    label: 'Delivery code',
    help: 'Code length (4 or 6 digits) and wrong tries before it locks (ADR-0015).',
    schema: z
      .object({
        length: z.union([z.literal(4), z.literal(6)]),
        maxAttempts: z.int().min(1).max(10),
      })
      .strict(),
  },
  'rate_limit.delivery': {
    label: 'Delivery code rate limits',
    help: 'Per-user limits for viewing (customer) and confirming (rider) delivery codes.',
    schema: z
      .object({
        otpView: z.object({
          limit: z.int().min(1).max(10000),
          windowSeconds: z.int().min(1).max(86400),
        }),
        otpConfirm: z.object({
          limit: z.int().min(1).max(10000),
          windowSeconds: z.int().min(1).max(86400),
        }),
      })
      .strict(),
  },
  'rate_limit.checkout': {
    label: 'Checkout rate limits',
    help: 'Per-customer limits for quote, create order, resume payment and order status.',
    schema: z
      .object({
        quote: rateLimit,
        createOrder: rateLimit,
        resumePayment: rateLimit,
        orderStatus: rateLimit,
      })
      .strict(),
  },
  'rate_limit.support': {
    label: 'Support and account rate limits',
    help: 'Per-customer limits for cancel-order, new tickets, messages, photo uploads and account deletion requests.',
    schema: z
      .object({
        cancelOrder: rateLimit,
        createTicket: rateLimit,
        addMessage: rateLimit,
        uploadUrl: rateLimit,
        accountDeletion: rateLimit,
      })
      .strict(),
  },
  'support.attachment_policy': {
    label: 'Support photos',
    help: 'Photos per message (0–5), maximum bytes per photo, allowed types (decision 44).',
    schema: z
      .object({
        maxPerMessage: z.int().min(0).max(5),
        maxBytes: z.int().min(1024).max(10_485_760),
        contentTypes: z.array(z.enum(['image/jpeg', 'image/png', 'image/webp'])).min(1),
      })
      .strict(),
  },
  'rate_limit.push': {
    label: 'Push token rate limits',
    help: 'Per-customer limits for registering and revoking push tokens (decision 58).',
    schema: z.object({ register: rateLimit, revoke: rateLimit }).strict(),
  },
  'notification.policy': {
    label: 'Notification channels',
    help: 'Push and SMS per customer event (decision 50).',
    schema: notificationPolicySchema,
  },
  'notification.sms_templates': {
    label: 'SMS templates',
    help: 'DLT template ID and exact registered text per event; only {orderNumber} may be used (decision 51).',
    schema: smsTemplatesSchema,
  },
} as const;
export type CheckoutSettingKey = keyof typeof CHECKOUT_SETTINGS;
export const CHECKOUT_SETTING_KEYS = Object.keys(CHECKOUT_SETTINGS) as CheckoutSettingKey[];

export const checkoutSettingUpdateSchema = z.object({
  key: z.enum(CHECKOUT_SETTING_KEYS as [CheckoutSettingKey, ...CheckoutSettingKey[]]),
  value: z.string().max(8000),
  expectedVersion: z.coerce.number().int().min(1).nullable(),
  reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500),
});

/** Parses and validates a JSON setting value typed in the admin editor. */
export function parseCheckoutSetting(
  key: CheckoutSettingKey,
  raw: string,
): { ok: true; value: unknown } | { ok: false; message: string } {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, message: 'Enter valid JSON.' };
  }
  const parsed = CHECKOUT_SETTINGS[key].schema.safeParse(json);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, message: parsed.error.issues[0]?.message ?? 'Invalid value.' };
}

export const rateLimitSettingsSchema = CHECKOUT_SETTINGS['rate_limit.checkout'].schema;
