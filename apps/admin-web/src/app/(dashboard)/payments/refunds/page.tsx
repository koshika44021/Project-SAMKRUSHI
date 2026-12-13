import { formatInr } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import {
  Alert,
  Card,
  EmptyState,
  formatDateTimeIst,
  Kpi,
  PageHeader,
  Pagination,
  Table,
  Tabs,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { refundListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { RefundStatusBadge } from '../../_payments/status';
import { PAYMENTS_DESCRIPTION, PAYMENTS_TITLE, PaymentsTabs } from '../../section-tabs';

export const metadata: Metadata = { title: 'Refunds' };

const FILTERS = [
  { key: 'open', label: 'In progress' },
  { key: 'processed', label: 'Completed' },
  { key: 'failed', label: 'Failed' },
  { key: 'cancelled', label: 'Cancelled' },
] as const;
type Filter = (typeof FILTERS)[number]['key'];
const querySchema = z.object({
  status: z.enum(['open', 'processed', 'failed', 'cancelled']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

const SOURCE_LABELS: Record<string, string> = {
  admin: 'Staff',
  cancellation: 'Cancellation',
  payment_exception: 'Payment exception',
  shortfall: 'Items not packed',
  return: 'Return',
};

/**
 * Refunds (ADR-0018 §9): every refund with its order, reason and provider state, for finance
 * and super_admin. Read-only; staff refund from the order page. A refund shows as completed
 * only after Razorpay confirms it.
 */
export default async function RefundsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  await requireCapability('managePayments');
  const query = querySchema.parse(await searchParams);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_refunds', {
    p_status: query.status as string,
    p_page: query.page,
    p_page_size: 25,
  });
  const parsed = refundListSchema.safeParse(data);
  const list = !error && parsed.success ? parsed.data : null;
  const count = (key: Filter | 'all') => {
    if (!list) return undefined;
    const c = list.counts;
    if (key === 'all') return Object.values(c).reduce((sum, n) => sum + n, 0);
    if (key === 'open') return (c.requested ?? 0) + (c.pending ?? 0) + (c.manual_review ?? 0);
    return c[key] ?? 0;
  };
  const hrefFor = (changes: { status?: Filter | undefined; page?: number }) => {
    const params = new URLSearchParams();
    const status = 'status' in changes ? changes.status : query.status;
    if (status) params.set('status', status);
    if (changes.page && changes.page > 1) params.set('page', String(changes.page));
    const qs = params.toString();
    return qs ? `/payments/refunds?${qs}` : '/payments/refunds';
  };

  return (
    <>
      <PageHeader
        title={PAYMENTS_TITLE}
        breadcrumb={[{ label: 'Finance' }, { label: 'Payments & refunds' }, { label: 'Refunds' }]}
        description={PAYMENTS_DESCRIPTION}
      />
      <PaymentsTabs active="refunds" />
      {list ? (
        <div className="mb-[18px] grid gap-4 sm:grid-cols-2">
          <Kpi
            label="Refunds in progress"
            icon="refresh"
            value={list.summary.open}
            testId="kpi-refunds-open"
            note={`${formatInr(list.summary.openPaise)} total`}
          />
          <Kpi
            label="Failed"
            icon="alert"
            value={list.counts.failed ?? 0}
            note="Retry from the order page, or refund in the Razorpay dashboard."
          />
        </div>
      ) : null}
      <Card flush>
        <Tabs
          inCard
          label="Refund status"
          items={[
            {
              href: hrefFor({ status: undefined }),
              label: 'All',
              count: count('all'),
              active: !query.status,
            },
            ...FILTERS.map((f) => ({
              href: hrefFor({ status: f.key }),
              label: f.label,
              count: count(f.key),
              active: query.status === f.key,
            })),
          ]}
        />
        {!list ? (
          <div className="p-4">
            <Alert tone="danger">Refunds could not be loaded. Reload the page.</Alert>
          </div>
        ) : list.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No refunds" />
          </div>
        ) : (
          <>
            <Table caption="Refunds" bare>
              <thead>
                <tr>
                  <Th>Order</Th>
                  <Th>Reason</Th>
                  <Th className="text-right">Amount</Th>
                  <Th>Requested by</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody data-testid="refunds">
                {list.items.map((r) => (
                  <tr key={r.id}>
                    <Td>
                      <Link
                        className="font-semibold text-brand-deep hover:underline"
                        href={`/orders/${r.orderId}` as Route}
                      >
                        {r.orderNumber}
                      </Link>
                      <span className="block text-[11.5px] text-ink-3">
                        {formatDateTimeIst(r.createdAt)}
                      </span>
                    </Td>
                    <Td className="max-w-[320px]">
                      <span className="block">{r.reason}</span>
                      <span className="block text-[11.5px] text-ink-3">
                        {SOURCE_LABELS[r.source] ?? r.source}
                      </span>
                    </Td>
                    <Td className="text-right font-semibold tabular-nums">
                      {formatInr(r.amountPaise)}
                    </Td>
                    <Td className="text-ink-2">
                      {r.requestedBy ?? (r.source === 'cancellation' ? 'Customer' : 'System')}
                    </Td>
                    <Td>
                      <RefundStatusBadge status={r.status} />
                      {r.failureReason ? (
                        <span className="mt-1 block text-[11.5px] text-brand-deep">
                          {r.failureReason}
                        </span>
                      ) : r.processedAt ? (
                        <span className="mt-1 block text-[11.5px] text-ink-3">
                          {formatDateTimeIst(r.processedAt)}
                        </span>
                      ) : null}
                    </Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={list.pagination.page}
              totalPages={list.pagination.totalPages}
              totalItems={list.pagination.totalItems}
              hrefFor={(page) => hrefFor({ page })}
            />
          </>
        )}
      </Card>
    </>
  );
}
