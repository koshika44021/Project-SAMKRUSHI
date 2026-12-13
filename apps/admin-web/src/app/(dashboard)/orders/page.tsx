import {
  formatBusinessDate,
  formatInr,
  ORDER_STATUSES,
  ORDER_STATUS_LABELS,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import {
  Alert,
  buttonClass,
  EmptyState,
  formatDateTimeIst,
  PageHeader,
  Pagination,
  Table,
  Td,
  Th,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { OrderStatusBadge, PaymentStatusBadge } from '../_payments/status';
import { OrdersTabs } from '../section-tabs';

export const metadata: Metadata = { title: 'Orders' };

const PAGE_SIZE = 50;

/** Order list (WEB_ADMIN §12, Phase 6 scope): status, payment, slot, totals. */
export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; page?: string }>;
}) {
  await requireCapability('viewOrders');
  const raw = await searchParams;
  const status = (ORDER_STATUSES as readonly string[]).includes(raw.status ?? '')
    ? raw.status
    : undefined;
  const page = Math.max(1, Number.parseInt(raw.page ?? '1', 10) || 1);
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from('orders')
    .select(
      'id, order_number, status, payment_status, payment_method, total_paise, delivery_date, slot_starts_at, slot_ends_at, placed_at, shipping_address_snapshot',
      { count: 'exact' },
    )
    .order('placed_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (status) query = query.eq('status', status as never);
  const { data, error, count } = await query;

  const filters: { label: string; value?: string }[] = [
    { label: 'All' },
    { label: ORDER_STATUS_LABELS.pending_payment, value: 'pending_payment' },
    { label: ORDER_STATUS_LABELS.confirmed, value: 'confirmed' },
    { label: ORDER_STATUS_LABELS.cancelled, value: 'cancelled' },
  ];

  return (
    <>
      <PageHeader
        title="Orders"
        description="Server-confirmed state only. Payments are confirmed by the verified Razorpay webhook or a provider lookup."
        actions={filters.map((f) => (
          <Link
            key={f.label}
            href={(f.value ? `/orders?status=${f.value}` : '/orders') as Route}
            className={buttonClass(status === f.value ? 'primary' : 'secondary')}
          >
            {f.label}
          </Link>
        ))}
      />
      <OrdersTabs active="orders" />
      {error ? (
        <Alert tone="danger">Orders could not be loaded. Reload the page.</Alert>
      ) : !data?.length ? (
        <EmptyState title="No orders" />
      ) : (
        <>
          <Table caption="Orders">
            <thead>
              <tr>
                <Th>Order</Th>
                <Th>Customer</Th>
                <Th>Delivery</Th>
                <Th>Status</Th>
                <Th>Payment</Th>
                <Th className="text-right">Total</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100" data-testid="orders">
              {data.map((o) => {
                const address = o.shipping_address_snapshot as {
                  recipientName?: string;
                  locality?: string;
                };
                return (
                  <tr key={o.id}>
                    <Td>
                      <Link
                        className="font-medium text-brand-700 hover:underline"
                        href={`/orders/${o.id}` as Route}
                      >
                        {o.order_number}
                      </Link>
                      <span className="block text-xs text-slate-500">
                        {formatDateTimeIst(o.placed_at)}
                      </span>
                    </Td>
                    <Td>
                      {address.recipientName ?? '—'}
                      <span className="block text-xs text-slate-500">{address.locality ?? ''}</span>
                    </Td>
                    <Td>
                      {formatBusinessDate(o.delivery_date)}
                      <span className="block text-xs text-slate-500">
                        {o.slot_starts_at.slice(0, 5)}–{o.slot_ends_at.slice(0, 5)}
                      </span>
                    </Td>
                    <Td>
                      <OrderStatusBadge status={o.status} />
                    </Td>
                    <Td>
                      <PaymentStatusBadge status={o.payment_status} />
                      <span className="block text-xs text-slate-500">
                        {o.payment_method === 'cod' ? 'Cash on delivery' : 'Online'}
                      </span>
                    </Td>
                    <Td className="text-right tabular-nums">{formatInr(o.total_paise)}</Td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination
            page={page}
            totalPages={Math.ceil((count ?? 0) / PAGE_SIZE)}
            totalItems={count ?? 0}
            hrefFor={(p) => `/orders?${status ? `status=${status}&` : ''}page=${p}`}
          />
        </>
      )}
    </>
  );
}
