import { z } from 'zod';
import { orderPackChipSchema } from './day-pack-code.ts';
import { nonNegativePaiseSchema } from './money.ts';

/**
 * Fulfilment, dispatch, rider route and delivery code (ADR-0015). The
 * database decides every transition; these schemas describe inputs and the
 * customer-facing delivery info.
 */

export const DELIVERY_ASSIGNMENT_STATUSES = [
  'assigned',
  'out_for_delivery',
  'delivered',
  'failed',
  'reassigned',
  'cancelled',
] as const;
export const deliveryAssignmentStatusSchema = z.enum(DELIVERY_ASSIGNMENT_STATUSES);

/** `get-order-status` → `delivery` (customer view). */
export const orderDeliveryInfoSchema = z.object({
  riderName: z.string().nullable(),
  assignmentStatus: deliveryAssignmentStatusSchema.nullable(),
  codeAvailable: z.boolean(),
  adjustmentPaise: nonNegativePaiseSchema,
});
export type OrderDeliveryInfo = z.infer<typeof orderDeliveryInfoSchema>;

export const deliveryOtpQuerySchema = z.object({ orderId: z.uuid() });
/** `get-delivery-otp` → the plaintext code, for the order owner only (ADR-0010). */
export const deliveryOtpDataSchema = z.object({
  code: z.string().regex(/^\d{4,6}$/),
  expiresAt: z.string(),
  length: z.int().min(4).max(6),
});
export type DeliveryOtpData = z.infer<typeof deliveryOtpDataSchema>;

// ------------------------------------------------------------- staff input
export const startPickingSchema = z.object({
  orderId: z.uuid(),
  expectedVersion: z.coerce.number().int().min(1),
});

export const packOrderSchema = z.object({
  orderId: z.uuid(),
  expectedVersion: z.coerce.number().int().min(1),
  lines: z
    .array(
      z.object({ orderItemId: z.uuid(), packedQuantity: z.coerce.number().int().min(0).max(999) }),
    )
    .min(1)
    .refine((lines) => lines.some((l) => l.packedQuantity > 0), {
      message: 'Nothing was packed. Cancel the order instead.',
    }),
});
export type PackOrderInput = z.output<typeof packOrderSchema>;

export const assignDeliverySchema = z.object({
  orderId: z.uuid(),
  riderUserId: z.uuid('Choose a rider'),
});

export const returnOrderSchema = z.object({
  orderId: z.uuid(),
  reason: z.string().trim().min(3, 'Give a reason (at least 3 characters)').max(500),
});

// ---------------------------------------------------------------- rider
export const riderDeliverySchema = z.object({
  assignmentId: z.uuid(),
  status: deliveryAssignmentStatusSchema,
  orderId: z.uuid(),
  orderNumber: z.string(),
  customerName: z.string(),
  phone: z.string(),
  address: z.object({
    line1: z.string(),
    line2: z.string().nullable(),
    landmark: z.string().nullable(),
    locality: z.string(),
    city: z.string(),
    pinCode: z.string(),
  }),
  itemCount: z.int().min(0),
  /** The order's packs in label order (design m2-admin 10); empty before M2-5. */
  packs: z.array(orderPackChipSchema).default([]),
  deliveryDate: z.string(),
  slot: z.string(),
  codDuePaise: nonNegativePaiseSchema,
  codCollectedPaise: nonNegativePaiseSchema.nullable(),
  failedReason: z.string().nullable(),
  deliveredAt: z.string().nullable(),
});
export type RiderDelivery = z.infer<typeof riderDeliverySchema>;

export const riderConfirmSchema = z.object({
  assignmentId: z.uuid(),
  code: z
    .string()
    .trim()
    .regex(/^\d{4,6}$/, 'Enter the code from the customer app'),
  codCollectedPaise: z.int().min(0).nullable(),
});

/** Presets for "Couldn't deliver" (free text is also allowed). */
export const DELIVERY_FAILURE_REASONS = [
  'Customer not reachable',
  'Address not found',
  'Customer refused the order',
  'Customer asked to come later',
] as const;

export const riderFailSchema = z.object({
  assignmentId: z.uuid(),
  reason: z.string().trim().min(3, 'Choose or type a reason').max(300),
});

export const RIDER_CONFIRM_MESSAGES: Record<string, string> = {
  wrong_code: "That code doesn't match. Ask the customer to check the code in their app.",
  locked:
    'Too many wrong codes. Ask the customer to open the code again in their app for a new one.',
  no_code: 'Ask the customer to open “Show delivery code” in their app first.',
  cod_mismatch: 'Collect the full cash amount before marking delivered.',
};
