import 'server-only';
import {
  dailySalesReportSchema,
  formatBusinessDate,
  paiseToDecimal,
  paymentsReportSchema,
  productSalesReportSchema,
  refundsReportSchema,
  repeatCustomersReportSchema,
  type ReportKey,
  type ReportRange,
  supplierPurchasesReportSchema,
  WASTAGE_KIND_LABELS,
  wastageReportSchema,
} from '@samkrushi/shared';
import type { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Finance reports (ADR-0017, decision 53). One column list per report drives
 * both the HTML table and the CSV export, so they never disagree. Numbers come
 * from the database; nothing here recalculates them.
 */
export type CellKind = 'text' | 'date' | 'count' | 'money' | 'percent';
export interface Column<Row> {
  header: string;
  kind: CellKind;
  get: (row: Row) => string | number | null;
}
export interface ReportTable<Row> {
  columns: Column<Row>[];
  rows: Row[];
  totals?: Row;
  summary?: { label: string; value: string | number; kind: CellKind }[];
  notes?: string[];
}

type ReportRpc =
  | 'admin_report_daily_sales'
  | 'admin_report_product_sales'
  | 'admin_report_refunds_cancellations'
  | 'admin_report_payments'
  | 'admin_report_wastage'
  | 'admin_report_supplier_purchases'
  | 'admin_report_repeat_customers';

const RPC: Record<ReportKey, ReportRpc> = {
  'daily-sales': 'admin_report_daily_sales',
  'product-sales': 'admin_report_product_sales',
  refunds: 'admin_report_refunds_cancellations',
  payments: 'admin_report_payments',
  wastage: 'admin_report_wastage',
  'supplier-purchases': 'admin_report_supplier_purchases',
  'repeat-customers': 'admin_report_repeat_customers',
};

const COST_NOTE =
  'Product cost uses the purchase-order cost of the batches the stock came from. "Cost missing" counts stock lines from batches without a recorded cost; their cost is not guessed.';

type DailyRow = z.infer<typeof dailySalesReportSchema>['rows'][number];
type ProductRow = z.infer<typeof productSalesReportSchema>['rows'][number];
type RefundRow = z.infer<typeof refundsReportSchema>['rows'][number];
type PaymentRow = z.infer<typeof paymentsReportSchema>['rows'][number];
type WastageRow = z.infer<typeof wastageReportSchema>['rows'][number];
type SupplierRow = z.infer<typeof supplierPurchasesReportSchema>['rows'][number];
type MetricRow = { metric: string; value: number | null; kind: CellKind };

const dailyColumns: Column<DailyRow>[] = [
  { header: 'Date', kind: 'date', get: (r) => r.date },
  { header: 'Delivered orders', kind: 'count', get: (r) => r.deliveredOrders },
  { header: 'Items sold', kind: 'money', get: (r) => r.itemsPaise },
  { header: 'Discounts', kind: 'money', get: (r) => r.discountsPaise },
  { header: 'Delivery fees', kind: 'money', get: (r) => r.deliveryFeesPaise },
  { header: 'Tax (if excluded from prices)', kind: 'money', get: (r) => r.taxPaise },
  { header: 'Refunds after delivery', kind: 'money', get: (r) => r.refundsPaise },
  { header: 'Net sales', kind: 'money', get: (r) => r.netSalesPaise },
  { header: 'Product cost', kind: 'money', get: (r) => r.productCostPaise },
  { header: 'Cost missing (lines)', kind: 'count', get: (r) => r.costMissingLines },
  { header: 'Expenses', kind: 'money', get: (r) => r.expensesPaise },
  { header: 'Contribution (estimated)', kind: 'money', get: (r) => r.contributionPaise },
  { header: 'Average order', kind: 'money', get: (r) => r.averageOrderPaise },
];

export async function loadReport(
  key: ReportKey,
  range: ReportRange,
): Promise<ReportTable<unknown> | { error: string }> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(RPC[key], { p_from: range.from, p_to: range.to });
  if (error) {
    return {
      error:
        error.code === 'PT403'
          ? 'You cannot view finance reports.'
          : 'The report could not be loaded.',
    };
  }
  try {
    return buildTable(key, data);
  } catch {
    return { error: 'The report could not be read. Reload the page.' };
  }
}

function buildTable(key: ReportKey, data: unknown): ReportTable<unknown> {
  switch (key) {
    case 'daily-sales': {
      const report = dailySalesReportSchema.parse(data);
      return {
        columns: dailyColumns as Column<unknown>[],
        rows: report.rows,
        totals: { date: 'Total', ...report.totals } as unknown,
        notes: [
          'A sale counts on the date the order was delivered (Asia/Kolkata), delivered orders only.',
          'Net sales = items sold − discounts + delivery fees − refunds after delivery. Items removed at packing are already excluded from items sold.',
          'Contribution (estimated) = net sales − product cost − expenses recorded for the day. It is not profit.',
          COST_NOTE,
        ],
      };
    }
    case 'product-sales': {
      const report = productSalesReportSchema.parse(data);
      const columns: Column<ProductRow>[] = [
        { header: 'Product', kind: 'text', get: (r) => r.productName },
        {
          header: 'SKUs (packs)',
          kind: 'text',
          get: (r) => r.skus.map((s) => `${s.label} ${s.skuCode} (${s.packs})`).join('; '),
        },
        { header: 'Quantity', kind: 'text', get: (r) => `${r.quantity} ${r.baseUnit}` },
        { header: 'Sales', kind: 'money', get: (r) => r.salesPaise },
        { header: 'Product cost', kind: 'money', get: (r) => r.productCostPaise },
        { header: 'Cost missing (lines)', kind: 'count', get: (r) => r.costMissingLines },
        { header: 'Gross margin', kind: 'money', get: (r) => r.grossMarginPaise },
        { header: 'Gross margin %', kind: 'percent', get: (r) => r.grossMarginPercent },
      ];
      return {
        columns: columns as Column<unknown>[],
        rows: report.rows,
        notes: [
          'Delivered orders in the range, by product. Sales are packed packs × the price on the order.',
          'Gross margin % is shown only when every stock line has a cost.',
          COST_NOTE,
        ],
      };
    }
    case 'refunds': {
      const report = refundsReportSchema.parse(data);
      const columns: Column<RefundRow>[] = [
        { header: 'Date', kind: 'date', get: (r) => r.date },
        { header: 'Cancelled orders', kind: 'count', get: (r) => r.cancelledOrders },
        { header: 'By customer', kind: 'count', get: (r) => r.cancelledByCustomer },
        { header: 'By staff', kind: 'count', get: (r) => r.cancelledByStaff },
        { header: 'Expired unpaid', kind: 'count', get: (r) => r.expiredUnpaid },
        { header: 'Cancelled value', kind: 'money', get: (r) => r.cancelledValuePaise },
        { header: 'Returned orders', kind: 'count', get: (r) => r.returnedOrders },
        { header: 'Refunds processed', kind: 'count', get: (r) => r.refundsProcessed },
        { header: 'Refunded amount', kind: 'money', get: (r) => r.refundsProcessedPaise },
        { header: 'Refunds failed', kind: 'count', get: (r) => r.refundsFailed },
      ];
      return {
        columns: columns as Column<unknown>[],
        rows: report.rows,
        summary: [
          { label: 'Open refunds now', value: report.openRefunds.count, kind: 'count' },
          { label: 'Open refund amount', value: report.openRefunds.amountPaise, kind: 'money' },
          ...Object.entries(report.bySource).map(([source, v]) => ({
            label: `Refunded in range: ${source.replace('_', ' ')}`,
            value: v.amountPaise,
            kind: 'money' as const,
          })),
        ],
        notes: ['Events count on the date they happened (Asia/Kolkata).'],
      };
    }
    case 'payments': {
      const report = paymentsReportSchema.parse(data);
      const columns: Column<PaymentRow>[] = [
        { header: 'Date', kind: 'date', get: (r) => r.date },
        { header: 'Payments captured', kind: 'count', get: (r) => r.capturedPayments },
        { header: 'Captured', kind: 'money', get: (r) => r.capturedPaise },
        { header: 'Refunded', kind: 'money', get: (r) => r.refundedPaise },
        { header: 'Net online', kind: 'money', get: (r) => r.netOnlinePaise },
        { header: 'COD collected', kind: 'money', get: (r) => r.codCollectedPaise },
        { header: 'Gateway fees (recorded)', kind: 'money', get: (r) => r.gatewayFeesPaise },
      ];
      return {
        columns: columns as Column<unknown>[],
        rows: report.rows,
        summary: [
          { label: 'Open payment exceptions', value: report.openPaymentExceptions, kind: 'count' },
          { label: 'Payments awaiting confirmation', value: report.pendingPayments, kind: 'count' },
        ],
        notes: [
          'Captures and refunds as recorded from Razorpay. Settlement files are not imported yet: compare with the Razorpay dashboard.',
          'Gateway fees come from expenses recorded under "Payment gateway fees".',
        ],
      };
    }
    case 'wastage': {
      const report = wastageReportSchema.parse(data);
      const columns: Column<WastageRow>[] = [
        { header: 'Date', kind: 'date', get: (r) => r.date },
        { header: 'Product', kind: 'text', get: (r) => r.productName },
        { header: 'Type', kind: 'text', get: (r) => WASTAGE_KIND_LABELS[r.kind] },
        { header: 'Quantity', kind: 'text', get: (r) => `${r.quantity} ${r.baseUnit}` },
        { header: 'Cost', kind: 'money', get: (r) => r.costPaise },
        { header: 'Cost missing (lines)', kind: 'count', get: (r) => r.costMissingLines },
      ];
      return {
        columns: columns as Column<unknown>[],
        rows: report.rows,
        summary: [
          { label: 'Total cost', value: report.totals.costPaise, kind: 'money' },
          { label: 'Lines without cost', value: report.totals.costMissingLines, kind: 'count' },
        ],
        notes: [
          'Stock written off in Inventory & Batches (wastage, damage, samples, count decreases).',
          COST_NOTE,
        ],
      };
    }
    case 'supplier-purchases': {
      const report = supplierPurchasesReportSchema.parse(data);
      const columns: Column<SupplierRow>[] = [
        { header: 'Supplier', kind: 'text', get: (r) => `${r.supplierName} (${r.supplierCode})` },
        { header: 'Purchase orders', kind: 'count', get: (r) => r.purchaseOrders },
        { header: 'Ordered value', kind: 'money', get: (r) => r.orderedValuePaise },
        { header: 'Receipts posted', kind: 'count', get: (r) => r.receipts },
        { header: 'Accepted value', kind: 'money', get: (r) => r.acceptedValuePaise },
        { header: 'Lines with rejects', kind: 'count', get: (r) => r.linesWithRejects },
        { header: 'Cost missing (lines)', kind: 'count', get: (r) => r.costMissingLines },
      ];
      return {
        columns: columns as Column<unknown>[],
        rows: report.rows,
        notes: [
          'Purchase orders count by expected date; receipts by the date they were posted.',
          'Supplier payments are not recorded in the system yet.',
        ],
      };
    }
    case 'repeat-customers': {
      const report = repeatCustomersReportSchema.parse(data);
      const rows: MetricRow[] = [
        { metric: 'Customers with a delivered order', value: report.customers, kind: 'count' },
        { metric: 'Repeat customers (2+ orders)', value: report.repeatCustomers, kind: 'count' },
        { metric: 'Repeat rate %', value: report.repeatRatePercent, kind: 'percent' },
        {
          metric: 'New customers (first delivery in range)',
          value: report.newCustomers,
          kind: 'count',
        },
        { metric: 'Returning customers', value: report.returningCustomers, kind: 'count' },
        { metric: 'Customers with 1 order', value: report.distribution.oneOrder, kind: 'count' },
        { metric: 'Customers with 2 orders', value: report.distribution.twoOrders, kind: 'count' },
        {
          metric: 'Customers with 3+ orders',
          value: report.distribution.threePlusOrders,
          kind: 'count',
        },
      ];
      const columns: Column<MetricRow>[] = [
        { header: 'Measure', kind: 'text', get: (r) => r.metric },
        {
          header: 'Value',
          kind: 'text',
          get: (r) => (r.value === null ? '' : r.kind === 'percent' ? `${r.value}%` : r.value),
        },
      ];
      return {
        columns: columns as Column<unknown>[],
        rows,
        notes: [
          'Counts only; no customer details. Repeat rate = customers with 2+ delivered orders ÷ customers with 1+.',
        ],
      };
    }
  }
}

/** CSV cell value (rupees with two decimals, ISO dates, plain numbers). */
export function csvValue(kind: CellKind, value: string | number | null): string | number | null {
  if (value === null) return null;
  if (kind === 'money' && typeof value === 'number') return paiseToDecimal(value);
  return value;
}

export function displayDate(value: string | number | null): string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? formatBusinessDate(value)
    : String(value ?? '');
}
