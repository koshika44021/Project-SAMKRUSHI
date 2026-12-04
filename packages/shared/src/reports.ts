import { z } from 'zod';
import { businessDateSchema } from './time.ts';

/**
 * Finance reports, expenses, System health and policy publishing
 * (ADR-0017, decisions 53–56). Definitions live in the database; these
 * schemas describe the responses the admin website renders and exports.
 */

const paise = z.int();
const count = z.int().min(0);

// --------------------------------------------------------------- reports
export const REPORTS = [
  'daily-sales',
  'product-sales',
  'refunds',
  'payments',
  'wastage',
  'supplier-purchases',
  'repeat-customers',
] as const;
export const reportKeySchema = z.enum(REPORTS);
export type ReportKey = z.infer<typeof reportKeySchema>;

export const REPORT_LABELS: Record<ReportKey, string> = {
  'daily-sales': 'Daily sales',
  'product-sales': 'Product sales and margin',
  refunds: 'Refunds and cancellations',
  payments: 'Payments reconciliation',
  wastage: 'Wastage and damage',
  'supplier-purchases': 'Supplier purchases',
  'repeat-customers': 'Repeat customers',
};

/** Report range: IST dates, at most a year (the database checks too). */
export const reportRangeSchema = z
  .object({ from: businessDateSchema, to: businessDateSchema })
  .refine((v) => v.from <= v.to, {
    message: 'The start date must be on or before the end date',
    path: ['from'],
  })
  .refine((v) => Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000, {
    message: 'Choose a range of one year or less',
    path: ['to'],
  });
export type ReportRange = z.infer<typeof reportRangeSchema>;

export const dailySalesRowSchema = z.object({
  date: businessDateSchema,
  deliveredOrders: count,
  itemsPaise: paise,
  discountsPaise: paise,
  deliveryFeesPaise: paise,
  taxPaise: paise,
  refundsPaise: paise,
  netSalesPaise: paise,
  productCostPaise: paise,
  costMissingLines: count,
  expensesPaise: paise,
  contributionPaise: paise,
  averageOrderPaise: paise.nullable(),
});
export const dailySalesReportSchema = z.object({
  rows: z.array(dailySalesRowSchema),
  totals: dailySalesRowSchema.omit({ date: true }),
});
export type DailySalesReport = z.infer<typeof dailySalesReportSchema>;

export const productSalesReportSchema = z.object({
  rows: z.array(
    z.object({
      productId: z.uuid(),
      productName: z.string(),
      baseUnit: z.string(),
      quantity: z.string(),
      salesPaise: paise,
      productCostPaise: paise,
      costMissingLines: count,
      grossMarginPaise: paise,
      grossMarginPercent: z.number().nullable(),
      skus: z.array(
        z.object({ skuCode: z.string(), label: z.string(), packs: count, salesPaise: paise }),
      ),
    }),
  ),
});
export type ProductSalesReport = z.infer<typeof productSalesReportSchema>;

export const refundsReportSchema = z.object({
  rows: z.array(
    z.object({
      date: businessDateSchema,
      cancelledOrders: count,
      cancelledByCustomer: count,
      cancelledByStaff: count,
      expiredUnpaid: count,
      cancelledValuePaise: paise,
      returnedOrders: count,
      refundsProcessed: count,
      refundsProcessedPaise: paise,
      refundsFailed: count,
    }),
  ),
  bySource: z.record(z.string(), z.object({ count, amountPaise: paise })),
  openRefunds: z.object({ count, amountPaise: paise }),
});
export type RefundsReport = z.infer<typeof refundsReportSchema>;

export const paymentsReportSchema = z.object({
  rows: z.array(
    z.object({
      date: businessDateSchema,
      capturedPayments: count,
      capturedPaise: paise,
      refundedPaise: paise,
      netOnlinePaise: paise,
      codCollectedPaise: paise,
      gatewayFeesPaise: paise,
    }),
  ),
  openPaymentExceptions: count,
  pendingPayments: count,
});
export type PaymentsReport = z.infer<typeof paymentsReportSchema>;

export const wastageReportSchema = z.object({
  rows: z.array(
    z.object({
      date: businessDateSchema,
      productId: z.uuid(),
      productName: z.string(),
      baseUnit: z.string(),
      kind: z.enum(['wastage', 'damage', 'sample', 'adjustment_decrease']),
      quantity: z.string(),
      costPaise: paise,
      costMissingLines: count,
    }),
  ),
  totals: z.object({ costPaise: paise, costMissingLines: count }),
});
export type WastageReport = z.infer<typeof wastageReportSchema>;

export const supplierPurchasesReportSchema = z.object({
  rows: z.array(
    z.object({
      supplierId: z.uuid(),
      supplierCode: z.string(),
      supplierName: z.string(),
      purchaseOrders: count,
      orderedValuePaise: paise,
      receipts: count,
      acceptedValuePaise: paise,
      linesWithRejects: count,
      costMissingLines: count,
    }),
  ),
});
export type SupplierPurchasesReport = z.infer<typeof supplierPurchasesReportSchema>;

export const repeatCustomersReportSchema = z.object({
  customers: count,
  repeatCustomers: count,
  repeatRatePercent: z.number().nullable(),
  newCustomers: count,
  returningCustomers: count,
  distribution: z.object({ oneOrder: count, twoOrders: count, threePlusOrders: count }),
});
export type RepeatCustomersReport = z.infer<typeof repeatCustomersReportSchema>;

export const WASTAGE_KIND_LABELS: Record<WastageReport['rows'][number]['kind'], string> = {
  wastage: 'Wastage',
  damage: 'Damage',
  sample: 'Sample',
  adjustment_decrease: 'Stock count decrease',
};

// --------------------------------------------------------------- expenses
export const EXPENSE_CATEGORIES = [
  'packaging',
  'labour',
  'delivery',
  'gateway_fees',
  'other',
] as const;
export const expenseCategorySchema = z.enum(EXPENSE_CATEGORIES);
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  packaging: 'Packaging',
  labour: 'Labour',
  delivery: 'Delivery',
  gateway_fees: 'Payment gateway fees',
  other: 'Other',
};

export const recordExpenseSchema = z
  .object({
    date: businessDateSchema,
    category: expenseCategorySchema,
    amountPaise: z
      .int('Enter the amount in rupees and paise')
      .refine((v) => v !== 0, 'Enter the amount')
      .refine((v) => Math.abs(v) <= 100_000_000_000, 'Amount is too large'),
    note: z.string().trim().max(500).optional().default(''),
  })
  .refine((v) => v.amountPaise > 0 || v.note.length >= 3, {
    message: 'A correction needs a note',
    path: ['note'],
  });
export type RecordExpenseInput = z.output<typeof recordExpenseSchema>;

// ---------------------------------------------------------- System health
export const HEALTH_CHECKS = [
  'jobs_not_running',
  'job_failures',
  'payments_stuck',
  'negative_stock',
  'payment_exceptions_open',
  'refunds_attention',
  'notifications_failed',
  'notifications_backlog',
  'reservations_overdue',
  'operations_exceptions_open',
  'cod_days_unclosed',
  'deletions_stuck',
] as const;
export const healthCheckKeySchema = z.enum(HEALTH_CHECKS);
export type HealthCheckKey = z.infer<typeof healthCheckKeySchema>;

/** What each check means and where to act (runbook links in the page). */
export const HEALTH_CHECK_LABELS: Record<HealthCheckKey, { title: string; action: string }> = {
  jobs_not_running: {
    title: 'Scheduled jobs not running',
    action: 'Expiry, payment reconciliation or notification jobs have not succeeded recently.',
  },
  job_failures: { title: 'Failed job runs (24 h)', action: 'Check the error and the job runbook.' },
  payments_stuck: {
    title: 'Orders awaiting payment past their hold',
    action: 'The expiry job should have resolved these: check jobs and the provider.',
  },
  negative_stock: {
    title: 'Batches with negative stock',
    action: 'Stock ledger inconsistency: stop packing from these batches and investigate.',
  },
  payment_exceptions_open: {
    title: 'Open payment exceptions',
    action: 'Triage in Payment exceptions.',
  },
  refunds_attention: {
    title: 'Refunds needing attention',
    action: 'Manual review, or not submitted for over an hour.',
  },
  notifications_failed: {
    title: 'Failed notifications (24 h)',
    action: 'Customers missed an update. Check the push/SMS provider settings.',
  },
  notifications_backlog: {
    title: 'Notifications waiting too long',
    action: 'The dispatcher is behind or not running.',
  },
  reservations_overdue: {
    title: 'Stock holds past expiry',
    action: 'The expiry job should have released these.',
  },
  operations_exceptions_open: {
    title: 'Open operations exceptions',
    action: 'Resolve in Exceptions.',
  },
  cod_days_unclosed: {
    title: 'COD days not closed (30 days)',
    action: 'Record deposits and close the day in COD cash.',
  },
  deletions_stuck: {
    title: 'Account deletions not finished',
    action: 'Use "Finish" in Account deletions.',
  },
};

export const systemHealthSchema = z.object({
  generatedAt: z.string(),
  checks: z.array(
    z.object({
      key: healthCheckKeySchema,
      count: count,
      severity: z.enum(['ok', 'warning', 'critical']),
    }),
  ),
  recentJobFailures: z.array(
    z.object({ job: z.string(), at: z.string(), error: z.string().nullable() }),
  ),
  recentNotificationFailures: z.array(
    z.object({
      event: z.string(),
      channel: z.string(),
      attempts: count,
      orderNumber: z.string().nullable(),
      error: z.string().nullable(),
      at: z.string(),
    }),
  ),
  notificationsToday: z.object({ sent: count, pending: count, failed: count, skipped: count }),
});
export type SystemHealth = z.infer<typeof systemHealthSchema>;

/** Checks that need attention, worst first (Overview badge, page order). */
export function healthAlerts(health: SystemHealth) {
  const rank = { critical: 0, warning: 1, ok: 2 } as const;
  return health.checks
    .filter((c) => c.severity !== 'ok')
    .sort(
      (a, b) =>
        rank[a.severity] - rank[b.severity] ||
        HEALTH_CHECKS.indexOf(a.key) - HEALTH_CHECKS.indexOf(b.key),
    );
}

// ---------------------------------------------------- legal pages / policies
/** Public pages (master §13.8) and the policy versions they show. */
export const LEGAL_PAGES = {
  '/privacy-policy': { title: 'Privacy policy', policies: ['privacy'] },
  '/terms': { title: 'Terms of service', policies: ['terms'] },
  '/refunds-and-cancellations': {
    title: 'Refunds and cancellations',
    policies: ['refund', 'cancellation'],
  },
  '/delivery-policy': { title: 'Delivery policy', policies: ['delivery'] },
} as const;
export type LegalPath = keyof typeof LEGAL_PAGES;

export const PUBLISHABLE_POLICIES = [
  'privacy',
  'terms',
  'refund',
  'cancellation',
  'delivery',
] as const;
export const publishablePolicySchema = z.enum(PUBLISHABLE_POLICIES);
export type PublishablePolicy = (typeof PUBLISHABLE_POLICIES)[number];
export const POLICY_LABELS: Record<PublishablePolicy, string> = {
  privacy: 'Privacy policy',
  terms: 'Terms of service',
  refund: 'Refund policy',
  cancellation: 'Cancellation policy',
  delivery: 'Delivery policy',
};
export const PENDING_LEGAL_TEXT = 'Content pending founder/legal approval';

export const publishPolicySchema = z.object({
  type: publishablePolicySchema,
  title: z.string().trim().min(3, 'Give the policy a title').max(200),
  bodyMarkdown: z
    .string()
    .trim()
    .min(20, 'Paste the approved text (at least 20 characters)')
    .max(100_000, 'The text is too long'),
  reason: z.string().trim().min(3, 'Say who approved it (at least 3 characters)').max(500),
});
export type PublishPolicyInput = z.infer<typeof publishPolicySchema>;

export const publishedPolicySchema = z.object({
  type: z.string(),
  version: z.int().min(1),
  title: z.string(),
  bodyMarkdown: z.string(),
  effectiveFrom: z.string(),
});
export type PublishedPolicy = z.infer<typeof publishedPolicySchema>;
