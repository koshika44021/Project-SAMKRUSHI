import { formatInr, PAYMENT_STATUS_LABELS, type PaymentStatus } from '@samkrushi/shared';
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
import { paymentListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { PaymentStatusBadge } from '../_payments/status';
import { PAYMENTS_DESCRIPTION, PAYMENTS_TITLE, PaymentsTabs } from '../section-tabs';

export const metadata: Metadata = { title: 'Payments' };

const STATUSES: PaymentStatus[] = [
  'captured',
  'pending',
  'partially_refunded',
  'refunded',
  'voided',
];
const querySchema = z.object({
  status: z
    .enum(STATUSES as [PaymentStatus, ...PaymentStatus[]])
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

/**
 * Payments (ADR-0018 §9): online payments through Razorpay, newest first, for finance and
 * super_admin. Read-only; refunds start from the order and exceptions have their own tab.
 */
export default async function PaymentsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  await requireCapability('managePayments');
  const query = querySchema.parse(await searchParams);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_payments', {
    p_status: query.status as string,
    p_page: query.page,
    p_page_size: 25,
  });
  const parsed = paymentListSchema.safeParse(data);
  const list = !error && parsed.success ? parsed.data : null;
  const all = list ? Object.values(list.counts).reduce((sum, n) => sum + n, 0) : undefined;
  const hrefFor = (changes: { status?: PaymentStatus | undefined; page?: number }) => {
    const params = new URLSearchParams();
    const status = 'status' in changes ? changes.status : query.status;
    if (status) params.set('status', status);
    if (changes.page && changes.page > 1) params.set('page', String(changes.page));
    const qs = params.toString();
    return qs ? `/payments?${qs}` : '/payments';
  };

  return (
    <>
      <PageHeader
        title={PAYMENTS_TITLE}
        breadcrumb={[{ label: 'Finance' }, { label: 'Payments & refunds' }, { label: 'Payments' }]}
        description={PAYMENTS_DESCRIPTION}
      />
      <PaymentsTabs active="payments" />
      {list ? (
        <div className="mb-[18px] grid gap-4 sm:grid-cols-2">
          <Kpi
            label="Captured (7 days)"
            icon="wallet"
            value={formatInr(list.summary.capturedPaise7d)}
            testId="kpi-captured"
            note={`${list.summary.captured7d} ${list.summary.captured7d === 1 ? 'payment' : 'payments'}`}
          />
          <Kpi
            label="Waiting for payment"
            icon="clock"
            value={list.counts.pending ?? 0}
            note="Checkouts not paid yet; the hold releases stock if they expire."
          />
        </div>
      ) : null}
      <Card flush>
        <Tabs
          inCard
          label="Payment status"
          items={[
            {
              href: hrefFor({ status: undefined }),
              label: 'All',
              count: all,
              active: !query.status,
            },
            ...STATUSES.map((status) => ({
              href: hrefFor({ status }),
              label: PAYMENT_STATUS_LABELS[status],
              count: list?.counts[status] ?? 0,
              active: query.status === status,
            })),
          ]}
        />
        {!list ? (
          <div className="p-4">
            <Alert tone="danger">Payments could not be loaded. Reload the page.</Alert>
          </div>
        ) : list.items.length === 0 ? (
          <div className="p-4">
            <EmptyState title="No payments" />
          </div>
        ) : (
          <>
            <Table caption="Payments" bare>
              <thead>
                <tr>
                  <Th>Order</Th>
                  <Th>Provider payment</Th>
                  <Th className="text-right">Amount</Th>
                  <Th className="text-right">Captured</Th>
                  <Th className="text-right">Refunded</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody data-testid="payments">
                {list.items.map((p) => (
                  <tr key={p.id}>
                    <Td>
                      <Link
                        className="font-semibold text-brand-deep hover:underline"
                        href={`/orders/${p.orderId}` as Route}
                      >
                        {p.orderNumber}
                      </Link>
                      <span className="block text-[11.5px] text-ink-3">
                        {formatDateTimeIst(p.createdAt)}
                      </span>
                    </Td>
                    <Td className="font-mono text-xs text-ink-2">{p.providerPaymentId ?? '—'}</Td>
                    <Td className="text-right tabular-nums">{formatInr(p.amountPaise)}</Td>
                    <Td className="text-right tabular-nums">
                      {p.capturedPaise ? formatInr(p.capturedPaise) : '—'}
                      {p.capturedAt ? (
                        <span className="block text-[11.5px] text-ink-3">
                          {formatDateTimeIst(p.capturedAt)}
                        </span>
                      ) : null}
                    </Td>
                    <Td className="text-right tabular-nums">
                      {p.refundedPaise ? formatInr(p.refundedPaise) : '—'}
                    </Td>
                    <Td>
                      <PaymentStatusBadge status={p.status} />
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
