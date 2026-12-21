import 'server-only';
import {
  dayPackCodeSchema,
  decimalQuantitySchema,
  paginationMetaSchema,
  toDecimalString,
  walletEntryKindSchema,
} from '@samkrushi/shared';
import { z } from 'zod';

/**
 * Runtime validation of jsonb RPC results (generated DB types describe them
 * only as Json). Quantities arrive as decimal strings (ADR-0003).
 */
/** Canonical display form ("4.0" → "4", "0.500" → "0.5"); values stay exact strings. */
const qty = decimalQuantitySchema.transform(toDecimalString);
const nullableQty = qty.nullable();

export const overviewSchema = z.object({
  businessDate: z.string(),
  serverBusinessDate: z.string(),
  supplyWidgets: z.boolean(),
  activeFarmers: z.int().optional(),
  activeProductsWithAvailability: z.int().optional(),
  activeSupplyRecords: z.int().optional(),
  zeroSupplyProducts: z
    .array(
      z.object({
        productId: z.string(),
        productCode: z.string(),
        name: z.string(),
        unit: z.string(),
      }),
    )
    .optional(),
  lowSupplyProducts: z
    .array(
      z.object({
        productId: z.string(),
        productCode: z.string(),
        name: z.string(),
        unit: z.string(),
        sellableQuantity: qty,
        threshold: qty,
      }),
    )
    .optional(),
  recentSupplyUpdates: z
    .array(
      z.object({
        id: z.string(),
        supplierName: z.string(),
        supplierCode: z.string(),
        productName: z.string(),
        businessDate: z.string(),
        quantity: qty,
        unit: z.string(),
        status: z.string(),
        updatedAt: z.string(),
      }),
    )
    .optional(),
  expiredActiveRecords: z.int().optional(),
  inactiveRecordsForDate: z.int().optional(),
  inactiveFarmersWithFutureSupply: z.int().optional(),
});
export type Overview = z.infer<typeof overviewSchema>;

export const farmerListItemSchema = z.object({
  id: z.string(),
  supplierCode: z.string(),
  name: z.string(),
  supplierType: z.string(),
  status: z.enum(['pending_verification', 'active', 'suspended', 'inactive']),
  villageLocality: z.string().nullable(),
  mandal: z.string().nullable(),
  district: z.string().nullable(),
  primaryPhone: z.string().nullable(),
  phoneMasked: z.boolean(),
  productsSupplied: z.array(z.string()),
  verifiedAt: z.string().nullable(),
  lastSupplyUpdateAt: z.string().nullable(),
  updatedAt: z.string(),
  version: z.int(),
});
export const farmerListSchema = z.object({
  items: z.array(farmerListItemSchema),
  pagination: paginationMetaSchema,
});

export const farmerDetailSchema = z.object({
  id: z.string(),
  supplierCode: z.string(),
  name: z.string(),
  supplierType: z.string(),
  status: z.enum(['pending_verification', 'active', 'suspended', 'inactive']),
  addressLine: z.string().nullable(),
  villageLocality: z.string().nullable(),
  mandal: z.string().nullable(),
  district: z.string().nullable(),
  state: z.string().nullable(),
  pinCode: z.string().nullable(),
  notes: z.string().nullable(),
  landAreaValue: z.string().nullable(),
  landAreaUnit: z.enum(['acre', 'hectare']).nullable(),
  hasPhoto: z.boolean(),
  canViewPhoto: z.boolean(),
  verifiedAt: z.string().nullable(),
  verifiedBy: z.string().nullable(),
  deactivatedAt: z.string().nullable(),
  deactivationReason: z.string().nullable(),
  primaryPhone: z.string().nullable(),
  secondaryPhone: z.string().nullable(),
  phoneMasked: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  version: z.int(),
});
export type FarmerDetail = z.infer<typeof farmerDetailSchema>;

export const supplyListItemSchema = z.object({
  id: z.string(),
  supplierId: z.string(),
  supplierCode: z.string(),
  supplierName: z.string(),
  supplierStatus: z.string(),
  productId: z.string(),
  productCode: z.string(),
  productName: z.string(),
  businessDate: z.string(),
  quantity: qty,
  unit: z.string(),
  confirmationSource: z.string(),
  confirmedBy: z.string(),
  confirmedByName: z.string().nullable(),
  confirmedAt: z.string(),
  note: z.string().nullable(),
  hasEvidence: z.boolean(),
  status: z.enum(['active', 'inactive']),
  isExpired: z.boolean(),
  changeReason: z.string().nullable(),
  updatedAt: z.string(),
  version: z.int(),
});
export type SupplyListItem = z.infer<typeof supplyListItemSchema>;
export const supplyListSchema = z.object({
  items: z.array(supplyListItemSchema),
  pagination: paginationMetaSchema,
});

export const productAvailabilitySchema = z.array(
  z.object({
    productId: z.string(),
    productCode: z.string(),
    name: z.string(),
    categoryName: z.string(),
    baseUnit: z.string(),
    farmerConfirmedSupply: qty,
    sellableQuantity: qty,
    contributingFarmers: z.int(),
    lowSupplyThreshold: nullableQty,
    isListable: z.boolean(),
    skus: z.array(
      z.object({
        skuId: z.string(),
        skuCode: z.string(),
        packQuantity: qty,
        pricePaise: z.int(),
        maxOrderable: z.int(),
        availabilityStatus: z.enum(['available', 'limited', 'unavailable']),
      }),
    ),
  }),
);

export const staffListSchema = z.array(
  z.object({
    userId: z.string(),
    fullName: z.string(),
    email: z.string().nullable(),
    isActive: z.boolean(),
    lastLoginAt: z.string().nullable(),
    deactivatedAt: z.string().nullable(),
    deactivationReason: z.string().nullable(),
    roles: z.array(z.string()),
    createdAt: z.string(),
  }),
);
export type StaffListItem = z.infer<typeof staffListSchema>[number];

/** admin_search (ADR-0018 §4): a group is null when the caller's roles may not see it. */
export const adminSearchSchema = z.object({
  query: z.string(),
  farmers: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        code: z.string(),
        status: z.string(),
        location: z.string(),
        phone: z.string().nullable(),
      }),
    )
    .nullable(),
  products: z
    .array(
      z.object({
        id: z.uuid(),
        name: z.string(),
        code: z.string(),
        localName: z.string().nullable(),
        baseUnit: z.string(),
        isActive: z.boolean(),
      }),
    )
    .nullable(),
  orders: z
    .array(
      z.object({
        id: z.uuid(),
        orderNumber: z.string(),
        status: z.string(),
        totalPaise: z.number().int(),
        deliveryDate: z.string(),
        customerName: z.string().nullable(),
      }),
    )
    .nullable(),
  customers: z
    .array(z.object({ id: z.uuid(), name: z.string().nullable(), phone: z.string().nullable() }))
    .nullable(),
});
export type AdminSearchResult = z.infer<typeof adminSearchSchema>;

/** dashboard_supply_series (ADR-0018 §7): kg per business date; count units apart. */
export const supplySeriesSchema = z.object({
  endDate: z.string(),
  days: z.number().int(),
  points: z.array(
    z.object({
      date: z.string(),
      kg: qty,
      other: z.array(z.object({ unit: z.string(), quantity: qty })),
    }),
  ),
});
export type SupplySeries = z.infer<typeof supplySeriesSchema>;

/** dashboard_recent_updates (ADR-0018 §7): who, what and when; never before or after values. */
export const recentUpdatesSchema = z.array(
  z.object({
    id: z.uuid(),
    at: z.string(),
    actorName: z.string(),
    entityType: z.string(),
    entityId: z.string(),
    action: z.enum(['insert', 'update', 'delete']),
    label: z.string().nullable(),
  }),
);
export type RecentUpdate = z.infer<typeof recentUpdatesSchema>[number];

/** admin_list_delivery_slots (ADR-0018 §8): zones for the picker and one zone's slots. */
export const deliverySlotListSchema = z.object({
  zones: z.array(
    z.object({
      id: z.uuid(),
      code: z.string(),
      name: z.string(),
      status: z.enum(['active', 'suspended']),
      isTest: z.boolean(),
    }),
  ),
  zoneId: z.uuid().nullable(),
  from: z.string(),
  to: z.string(),
  slots: z.array(
    z.object({
      id: z.uuid(),
      slotDate: z.string(),
      startsAt: z.string(),
      endsAt: z.string(),
      cutoffAt: z.string(),
      capacity: z.number().int(),
      bookedCount: z.number().int(),
      status: z.enum(['open', 'closed']),
      state: z.enum(['available', 'full', 'closed']),
      hasOrders: z.boolean(),
      version: z.number().int(),
    }),
  ),
});
export type DeliverySlotList = z.infer<typeof deliverySlotListSchema>;
export type DeliverySlotRow = DeliverySlotList['slots'][number];

/** admin_list_zones (ADR-0018 §8): zones with active PINs, pause state and open slots. */
export const zoneListSchema = z.array(
  z.object({
    id: z.uuid(),
    code: z.string(),
    name: z.string(),
    status: z.enum(['active', 'suspended']),
    suspensionMessage: z.string().nullable(),
    isTest: z.boolean(),
    version: z.number().int(),
    pins: z.array(z.string()),
    openSlots: z.number().int(),
  }),
);
export type ZoneRow = z.infer<typeof zoneListSchema>[number];

/**
 * admin_list_payments (ADR-0018 §9): newest first, counts per status, 7-day summary. A row
 * belongs to an order or to a milk booking (ADR-0022 §4).
 */
export const paymentListSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      orderId: z.uuid().nullable(),
      orderNumber: z.string().nullable(),
      bookingId: z.uuid().nullable(),
      bookingNumber: z.string().nullable(),
      status: z.string(),
      amountPaise: z.number().int(),
      capturedPaise: z.number().int(),
      refundedPaise: z.number().int(),
      providerPaymentId: z.string().nullable(),
      capturedAt: z.string().nullable(),
      createdAt: z.string(),
    }),
  ),
  pagination: paginationMetaSchema,
  counts: z.record(z.string(), z.number().int()),
  summary: z.object({ capturedPaise7d: z.number().int(), captured7d: z.number().int() }),
});
export type PaymentList = z.infer<typeof paymentListSchema>;

/**
 * admin_list_refunds (ADR-0018 §9): newest first, counts per status, open total. A milk
 * booking's refunds come only from payment problems (ADR-0022 §4).
 */
export const refundListSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      orderId: z.uuid().nullable(),
      orderNumber: z.string().nullable(),
      bookingId: z.uuid().nullable(),
      bookingNumber: z.string().nullable(),
      amountPaise: z.number().int(),
      reason: z.string(),
      status: z.string(),
      source: z.string(),
      requestedBy: z.string().nullable(),
      failureReason: z.string().nullable(),
      createdAt: z.string(),
      processedAt: z.string().nullable(),
    }),
  ),
  pagination: paginationMetaSchema,
  counts: z.record(z.string(), z.number().int()),
  summary: z.object({ open: z.number().int(), openPaise: z.number().int() }),
});
export type RefundList = z.infer<typeof refundListSchema>;

/** Customer state for staff (ADR-0018 §5). */
export const CUSTOMER_STATUSES = ['active', 'deletion_requested', 'deleted'] as const;
const customerStatusSchema = z.enum(CUSTOMER_STATUSES);
export type CustomerStatus = z.infer<typeof customerStatusSchema>;

/** admin_list_customers (ADR-0018 §5): last order first; the summary covers all customers. */
export const customerListSchema = z.object({
  items: z.array(
    z.object({
      id: z.uuid(),
      name: z.string().nullable(),
      phone: z.string().nullable(),
      since: z.string(),
      area: z.string().nullable(),
      orderCount: z.number().int(),
      lastOrder: z
        .object({
          id: z.uuid(),
          orderNumber: z.string(),
          placedAt: z.string(),
          status: z.string(),
        })
        .nullable(),
      walletPaise: z.number().int(),
      status: customerStatusSchema,
    }),
  ),
  pagination: paginationMetaSchema,
  summary: z.object({
    total: z.number().int(),
    newThisWeek: z.number().int(),
    orderedLast30Days: z.number().int(),
    walletPaise: z.number().int(),
    walletCustomers: z.number().int(),
  }),
});
export type CustomerList = z.infer<typeof customerListSchema>;

/** admin_list_wallets (ADR-0022 §6): highest balance first; the summary covers all wallets. */
export const walletListSchema = z.object({
  items: z.array(
    z.object({
      userId: z.uuid(),
      name: z.string().nullable(),
      phone: z.string().nullable(),
      status: customerStatusSchema,
      balancePaise: z.number().int(),
      credited30Paise: z.number().int(),
      used30Paise: z.number().int(),
      lastEntryAt: z.string().nullable(),
    }),
  ),
  pagination: paginationMetaSchema,
  summary: z.object({
    totalBalancePaise: z.number().int(),
    customersWithBalance: z.number().int(),
    creditedWeekPaise: z.number().int(),
    cancelledDaysWeek: z.number().int(),
    usedWeekPaise: z.number().int(),
    paymentsWeek: z.number().int(),
    adjustmentsMonth: z.number().int(),
  }),
});
export type WalletList = z.infer<typeof walletListSchema>;

/** admin_get_wallet (ADR-0022 §6): one ledger, newest first, with staff reasons and actors. */
export const walletDetailSchema = z.object({
  userId: z.uuid(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  status: customerStatusSchema,
  balancePaise: z.number().int(),
  version: z.number().int(),
  entries: z.array(
    z.object({
      id: z.uuid(),
      kind: walletEntryKindSchema,
      amountPaise: z.number().int(),
      balanceAfterPaise: z.number().int(),
      createdAt: z.string(),
      orderId: z.uuid().nullable(),
      orderNumber: z.string().nullable(),
      reason: z.string().nullable(),
      actorName: z.string().nullable(),
    }),
  ),
});
export type WalletDetail = z.infer<typeof walletDetailSchema>;

/** admin_get_customer (ADR-0018 §5). No family data; support chats null without support roles. */
export const customerDetailSchema = z.object({
  id: z.uuid(),
  name: z.string().nullable(),
  phone: z.string().nullable(),
  since: z.string(),
  anonymisedAt: z.string().nullable(),
  lastSignInAt: z.string().nullable(),
  status: customerStatusSchema,
  deletion: z
    .object({ status: z.string(), createdAt: z.string(), completedAt: z.string().nullable() })
    .nullable(),
  pushPlatforms: z.array(z.string()),
  orderStats: z.object({
    total: z.number().int(),
    delivered: z.number().int(),
    cancelled: z.number().int(),
    lastPlacedAt: z.string().nullable(),
    deliveredPaise: z.number().int(),
  }),
  recentOrders: z.array(
    z.object({
      id: z.uuid(),
      orderNumber: z.string(),
      status: z.string(),
      paymentStatus: z.string(),
      totalPaise: z.number().int(),
      deliveryDate: z.string(),
      slotStartsAt: z.string(),
      slotEndsAt: z.string(),
      placedAt: z.string(),
    }),
  ),
  addresses: z.array(
    z.object({
      id: z.uuid(),
      label: z.string(),
      line: z.string(),
      locality: z.string(),
      city: z.string(),
      pinCode: z.string(),
      isDefault: z.boolean(),
    }),
  ),
  supportTickets: z
    .array(
      z.object({
        id: z.uuid(),
        ticketNumber: z.string(),
        topic: z.string(),
        status: z.string(),
        orderNumber: z.string().nullable(),
        lastMessageAt: z.string(),
      }),
    )
    .nullable(),
  /** The wallet card (design m2-admin 04): balance, the version for adjusting, newest entries. */
  wallet: z.object({
    balancePaise: z.number().int(),
    version: z.number().int(),
    entries: z.array(
      z.object({
        id: z.uuid(),
        kind: walletEntryKindSchema,
        amountPaise: z.number().int(),
        createdAt: z.string(),
        orderNumber: z.string().nullable(),
      }),
    ),
  }),
});
export type CustomerDetail = z.infer<typeof customerDetailSchema>;

export const ATTENTION_KINDS = [
  'support_ticket',
  'cancellation_request',
  'deletion_request',
  'payment_exception',
  'operations_exception',
] as const;
export type AttentionKind = (typeof ATTENTION_KINDS)[number];

/**
 * admin_attention_items (ADR-0018 §6): open items for the caller's roles (newest first, up to
 * 30), counts per kind, and the failing System health checks (null without System health).
 */
export const attentionSchema = z.object({
  asOf: z.string(),
  seenAt: z.string().nullable(),
  counts: z.partialRecord(z.enum(ATTENTION_KINDS), z.number().int()),
  unread: z.number().int(),
  items: z.array(
    z.object({
      kind: z.enum(ATTENTION_KINDS),
      id: z.uuid(),
      title: z.string().nullable(),
      detail: z.string().nullable(),
      orderId: z.uuid().nullable(),
      at: z.string(),
      unread: z.boolean(),
    }),
  ),
  health: z
    .array(
      z.object({
        // A string, not the shared enum: a check added later must not break the bell.
        key: z.string(),
        severity: z.enum(['warning', 'critical']),
        count: z.number().int(),
        unread: z.boolean(),
      }),
    )
    .nullable(),
});
export type Attention = z.infer<typeof attentionSchema>;
export type AttentionItem = Attention['items'][number];

// ------------------------------------------------ packing floor (ADR-0021 §6)
const packOfOrder = z.object({
  packType: dayPackCodeSchema,
  name: z.string(),
  position: z.int().min(1),
  itemCount: z.int().min(1),
});

/** `admin_picking_queue`: orders to pick and pack for a date, with their packs. */
export const pickingQueueSchema = z.array(
  z.object({
    id: z.uuid(),
    orderNumber: z.string(),
    status: z.enum(['confirmed', 'processing']),
    version: z.int(),
    slot: z.string(),
    zone: z.string(),
    paymentMethod: z.string(),
    paymentStatus: z.string(),
    /** Null for the read-only viewer. */
    customerName: z.string().nullable(),
    locality: z.string().nullable(),
    packs: z.array(packOfOrder),
    lines: z.array(
      z.object({
        orderItemId: z.uuid(),
        productId: z.uuid(),
        productName: z.string(),
        skuCode: z.string(),
        skuLabel: z.string(),
        quantity: z.int().min(1),
        unitPricePaise: z.int().min(0),
        packType: dayPackCodeSchema.nullable(),
        imageKey: z.string().nullable(),
        batches: z.array(z.string()),
        awaitingReceipt: z.boolean(),
      }),
    ),
  }),
);
export type PickingQueueOrder = z.infer<typeof pickingQueueSchema>[number];

/** `admin_packing_progress`: per slot, packs to pack, packed and short, and the pick list. */
export const packingProgressSchema = z.array(
  z.object({
    slot: z.string(),
    orders: z.int(),
    toPackOrders: z.int(),
    startedAt: z.string().nullable(),
    packs: z.int(),
    packedPacks: z.int(),
    shortPacks: z.int(),
    products: z.array(
      z.object({
        productId: z.uuid(),
        productName: z.string(),
        imageKey: z.string().nullable(),
        baseUnit: z.string(),
        packs: z.int(),
        neededBase: qty,
        packedBase: qty,
        sizes: z.array(z.object({ packQuantity: qty, quantity: z.int() })),
        batches: z.array(z.string()),
      }),
    ),
  }),
);
export type PackingSlot = z.infer<typeof packingProgressSchema>[number];

/** `admin_pack_labels`: one label per pack (orders from before packs get one). */
export const packLabelsSchema = z.array(
  z.object({
    orderId: z.uuid(),
    orderNumber: z.string(),
    customerName: z.string().nullable(),
    locality: z.string().nullable(),
    deliveryDate: z.string(),
    slot: z.string(),
    packType: dayPackCodeSchema.nullable(),
    packName: z.string().nullable(),
    position: z.int(),
    packCount: z.int(),
    itemCount: z.int(),
  }),
);
export type PackLabel = z.infer<typeof packLabelsSchema>[number];
/** admin_list_milk_sizes (ADR-0022 §2, design m2-admin 12): milk products and their bottle sizes. */
export const milkSizesSchema = z.object({
  date: z.string(),
  firstDate: z.string(),
  lastDate: z.string(),
  products: z.array(
    z.object({
      productId: z.uuid(),
      productCode: z.string(),
      name: z.string(),
      description: z.string().nullable(),
      listed: z.boolean(),
      imageKey: z.string().nullable(),
      nutrition: z
        .object({
          status: z.string(),
          source: z.string(),
          ifctName: z.string().nullable(),
        })
        .nullable(),
      sizes: z.array(
        z.object({
          skuId: z.uuid(),
          skuCode: z.string(),
          label: z.string(),
          volumeMl: z.number().int(),
          pricePaise: z.number().int(),
          listed: z.boolean(),
          version: z.number().int(),
          dailyLimit: z.number().int().nullable(),
          booked: z.number().int(),
          approxNetGrams: z.string().nullable(),
        }),
      ),
    }),
  ),
});
export type MilkSizes = z.infer<typeof milkSizesSchema>;
