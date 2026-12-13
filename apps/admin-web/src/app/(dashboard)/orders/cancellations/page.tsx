import {
  CANCELLATION_REASON_LABELS,
  type CancellationReasonCode,
  formatBusinessDate,
  formatInr,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import {
  Alert,
  Badge,
  buttonClass,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { OrderStatusBadge } from '../../_payments/status';
import { OrdersTabs } from '../../section-tabs';

export const metadata: Metadata = { title: 'Cancellation requests' };

interface CancellationRow {
  id: string;
  status: string;
  reasonCode: CancellationReasonCode;
  reasonText: string | null;
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  totalPaise: number;
  deliveryDate: string;
  customerName: string | null;
}

/**
 * Customer cancellation requests made after picking started (decision 42).
 * Operations decide them on the order page, where stock, rider and refund
 * effects are shown before confirming.
 */
export default async function CancellationRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireCapability('viewOrders');
  const raw = await searchParams;
  const status = raw.status === 'all' ? 'all' : 'requested';
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_list_cancellation_requests', {
    p_status: status,
  });
  const rows = (data ?? []) as unknown as CancellationRow[];

  return (
    <>
      <PageHeader
        title="Cancellation requests"
        breadcrumb={[{ label: 'Orders', href: '/orders' }, { label: 'Cancellation requests' }]}
        description="Customers ask to cancel once picking has started. Open the order to approve or reject."
        actions={
          <>
            <Link
              href={'/orders/cancellations' as Route}
              className={buttonClass(status === 'requested' ? 'primary' : 'secondary')}
            >
              Waiting
            </Link>
            <Link
              href={'/orders/cancellations?status=all' as Route}
              className={buttonClass(status === 'all' ? 'primary' : 'secondary')}
            >
              All
            </Link>
          </>
        }
      />
      <OrdersTabs active="cancellations" />
      {error ? (
        <Alert tone="danger">Requests could not be loaded. Reload the page.</Alert>
      ) : !rows.length ? (
        <EmptyState title={status === 'requested' ? 'No requests waiting' : 'No requests yet'} />
      ) : (
        <Table caption="Cancellation requests">
          <thead>
            <tr>
              <Th>Order</Th>
              <Th>Customer</Th>
              <Th>Reason</Th>
              <Th>Delivery</Th>
              <Th>Requested</Th>
              <Th>Request</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100" data-testid="cancellation-requests">
            {rows.map((r) => (
              <tr key={r.id}>
                <Td>
                  <Link
                    className="text-brand-700 hover:underline"
                    href={`/orders/${r.orderId}` as Route}
                  >
                    {r.orderNumber}
                  </Link>
                  <span className="mt-1 block">
                    <OrderStatusBadge status={r.orderStatus} /> {formatInr(r.totalPaise)}
                  </span>
                </Td>
                <Td>{r.customerName ?? '—'}</Td>
                <Td className="max-w-xs text-sm">
                  {CANCELLATION_REASON_LABELS[r.reasonCode]}
                  {r.reasonText ? (
                    <span className="block text-xs text-slate-600">{r.reasonText}</span>
                  ) : null}
                </Td>
                <Td className="text-xs">{formatBusinessDate(r.deliveryDate)}</Td>
                <Td className="text-xs text-slate-500">{formatDateTimeIst(r.createdAt)}</Td>
                <Td>
                  <Badge
                    tone={
                      r.status === 'requested'
                        ? 'warning'
                        : r.status === 'approved'
                          ? 'success'
                          : 'neutral'
                    }
                  >
                    {r.status}
                  </Badge>
                  {r.decisionNote ? (
                    <span className="block text-xs text-slate-500">{r.decisionNote}</span>
                  ) : null}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  );
}
