import { addBusinessDays, formatBusinessDate, formatInr, toBusinessDate } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { BusinessDatePicker } from '@/components/business-date-picker';
import { Alert, Badge, formatDateTimeIst, PageHeader } from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { AssignRiderButton, ReturnOrderButton } from '../_fulfilment/buttons';

export const metadata: Metadata = { title: 'Dispatch' };

interface BoardOrder {
  id: string;
  orderNumber: string;
  status: string;
  slot: string;
  zone: string;
  locality: string;
  line1: string;
  itemCount: number;
  totalPaise: number;
  paymentMethod: string;
  assignment: {
    id: string;
    status: string;
    riderName: string | null;
    failedReason: string | null;
    deliveredAt: string | null;
    failedAt: string | null;
  } | null;
}

const initials = (name: string | null) =>
  (name ?? '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

/**
 * Dispatch board (WEB_ADMIN §14, design 13): packed orders by date and slot.
 * Assignment and sequence are manual; GPS/route optimisation are deferred.
 */
export default async function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const session = await requireCapability('viewDispatch');
  const manage = can(session, 'manageDispatch');
  const today = toBusinessDate(new Date());
  const raw = await searchParams;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? '')
    ? (raw.date as string)
    : addBusinessDays(today, 1);
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc('admin_dispatch_board', { p_date: date });
  const board = (data ?? { riders: [], orders: [] }) as unknown as {
    riders: { userId: string; name: string }[];
    orders: BoardOrder[];
  };
  const active = (o: BoardOrder) =>
    o.assignment && ['assigned', 'out_for_delivery'].includes(o.assignment.status);
  const columns: { title: string; tone?: string; items: BoardOrder[] }[] = [
    {
      title: 'Ready to assign',
      items: board.orders.filter(
        (o) => (o.status === 'packed' || o.status === 'delivery_failed') && !active(o),
      ),
    },
    { title: 'Assigned', items: board.orders.filter((o) => o.assignment?.status === 'assigned') },
    {
      title: 'Out for delivery',
      items: board.orders.filter((o) => o.status === 'out_for_delivery'),
    },
    {
      title: 'Delivered',
      items: board.orders.filter((o) => o.status === 'delivered' || o.status === 'returned'),
    },
  ];

  const card = (o: BoardOrder, actions: ReactNode) => (
    <div
      key={o.id}
      className="flex flex-col gap-2 rounded-[13px] border border-line bg-white px-3.5 py-3"
      data-testid={`dispatch-${o.orderNumber}`}
    >
      <div className="flex items-start justify-between gap-2">
        <Link href={`/orders/${o.id}` as Route} className="font-semibold text-ink hover:underline">
          {o.orderNumber}
        </Link>
        <div className="flex gap-1">
          {o.paymentMethod === 'cod' ? <Badge>COD</Badge> : null}
          {o.status === 'delivery_failed' ? <Badge tone="danger">Failed</Badge> : null}
          {o.status === 'returned' ? <Badge tone="danger">Returned</Badge> : null}
          {o.status === 'delivered' ? <Badge tone="success">Code ✓</Badge> : null}
        </div>
      </div>
      <p className="text-xs text-ink-2">
        {o.locality} · {o.line1}
      </p>
      {o.status === 'delivery_failed' && o.assignment?.failedReason ? (
        <p className="text-xs text-brand-deep">
          {o.assignment.failedReason} · {formatDateTimeIst(o.assignment.failedAt)}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-2 text-xs text-ink-2">
        <span>
          {o.slot.replace('-', '–')} · {o.itemCount} items ·{' '}
          <strong>{formatInr(o.totalPaise)}</strong>
        </span>
        {o.assignment && o.assignment.status !== 'failed' ? (
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-tint-2 text-[11px] font-semibold text-brand-deep"
            title={o.assignment.riderName ?? ''}
          >
            {initials(o.assignment.riderName)}
          </span>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap justify-end gap-2">{actions}</div> : null}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Dispatch board"
        breadcrumb={[{ label: 'Orders' }, { label: 'Dispatch' }]}
        description={`${formatBusinessDate(date)} · assign packed orders to riders. Sequence is manual for now.`}
      />
      <BusinessDatePicker selected={date} today={today} />
      {error ? (
        <Alert tone="danger">The dispatch board could not be loaded. Reload the page.</Alert>
      ) : null}
      <div className="grid gap-4 xl:grid-cols-4" data-testid="dispatch-board">
        {columns.map((column) => (
          <section key={column.title} className="rounded-2xl bg-[#efebe7] p-3">
            <h2 className="mb-2.5 flex items-center justify-between px-1 pt-0.5 text-[13px] font-semibold text-ink">
              {column.title}
              <Badge tone={column.title === 'Out for delivery' ? 'active' : 'info'} dot={false}>
                {column.items.length}
              </Badge>
            </h2>
            <div className="flex flex-col gap-2.5">
              {column.items.map((o) =>
                card(
                  o,
                  manage ? (
                    column.title === 'Ready to assign' ? (
                      <>
                        <AssignRiderButton
                          orderId={o.id}
                          orderNumber={o.orderNumber}
                          riders={board.riders}
                        />
                        {o.status === 'delivery_failed' ? (
                          <ReturnOrderButton orderId={o.id} orderNumber={o.orderNumber} />
                        ) : null}
                      </>
                    ) : column.title === 'Assigned' ? (
                      <AssignRiderButton
                        orderId={o.id}
                        orderNumber={o.orderNumber}
                        riders={board.riders}
                        label="Reassign"
                      />
                    ) : null
                  ) : null,
                ),
              )}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
