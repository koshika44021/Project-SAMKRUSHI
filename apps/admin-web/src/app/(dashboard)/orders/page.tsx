import {
  DAY_PACK_CODES,
  DAY_PACK_NAMES,
  type DayPackCode,
  formatInr,
  ORDER_STATUSES,
  type OrderStatus,
} from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { Icon } from '@/components/ui/icons';
import { PackChip } from '@/components/ui/marks';
import {
  Alert,
  buttonClass,
  Card,
  EmptyState,
  PageHeader,
  Pagination,
  Table,
  Td,
  Th,
  Toolbar,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { requireCapability } from '@/lib/auth/session';
import { formatBusinessDay, formatDayIst, formatSlotWindow } from '@/lib/format';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { OrderStatusBadge, PaymentStatusBadge } from '../_payments/status';
import { OrdersCardTabs } from '../section-tabs';

export const metadata: Metadata = { title: 'Orders' };

const PAGE_SIZE = 50;
const ORDER_COLUMNS =
  'id, order_number, status, payment_status, payment_method, total_paise, delivery_date, slot_starts_at, slot_ends_at, placed_at, shipping_address_snapshot, ' +
  'packs:order_day_packs(day_pack_code, name_snapshot, item_count, position), items:order_items(count)';

interface OrderRow {
  id: string;
  order_number: string;
  status: OrderStatus;
  payment_status: string;
  payment_method: string;
  total_paise: number;
  delivery_date: string;
  slot_starts_at: string;
  slot_ends_at: string;
  placed_at: string;
  shipping_address_snapshot: { recipientName?: string; locality?: string } | null;
  packs: {
    day_pack_code: DayPackCode;
    name_snapshot: string;
    item_count: number;
    position: number;
  }[];
  items: { count: number }[];
}

type Search = {
  status?: string;
  page?: string;
  date?: string;
  q?: string;
  pack?: string;
  payment?: string;
};

/**
 * Orders (WEB_ADMIN §12; design m2-admin 05): status tabs, a delivery date,
 * search and filters, and each order's packs (ADR-0021 §6). Server-confirmed
 * state only.
 */
export default async function OrdersPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireCapability('viewOrders');
  const raw = await searchParams;
  const status = (ORDER_STATUSES as readonly string[]).includes(raw.status ?? '')
    ? (raw.status as OrderStatus)
    : undefined;
  const page = Math.max(1, Number.parseInt(raw.page ?? '1', 10) || 1);
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw.date ?? '') ? (raw.date as string) : null;
  const pack = (DAY_PACK_CODES as readonly string[]).includes(raw.pack ?? '')
    ? (raw.pack as DayPackCode)
    : null;
  const payment = raw.payment === 'online' || raw.payment === 'cod' ? raw.payment : null;
  // Letters, digits, spaces, + and - only: the term goes into a PostgREST filter.
  const q = (raw.q ?? '')
    .replace(/[^\p{L}\p{N} +-]/gu, '')
    .trim()
    .slice(0, 60);

  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from('orders')
    .select(pack ? `${ORDER_COLUMNS}, only:order_day_packs!inner(day_pack_code)` : ORDER_COLUMNS, {
      count: 'exact',
    })
    .order('placed_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (status) query = query.eq('status', status);
  if (date) query = query.eq('delivery_date', date);
  if (pack) query = query.eq('only.day_pack_code', pack);
  if (payment) query = query.eq('payment_method', payment);
  if (q) {
    query = query.or(
      [
        `order_number.ilike.*${q}*`,
        `shipping_address_snapshot->>recipientName.ilike.*${q}*`,
        `shipping_address_snapshot->>contactPhone.ilike.*${q.replace(/\s/g, '')}*`,
      ].join(','),
    );
  }
  const { data, error, count } = await query;
  const rows = (data ?? []) as unknown as OrderRow[];
  const now = new Date();

  // The design's summary for one delivery date: orders, packs and gross amount.
  let summary: string | null = null;
  if (date) {
    const { data: day } = await supabase
      .from('orders')
      .select('total_paise, status, packs:order_day_packs(count)')
      .eq('delivery_date', date)
      .limit(5000);
    const list = (day ?? []) as unknown as { total_paise: number; packs: { count: number }[] }[];
    const packs = list.reduce((sum, o) => sum + Math.max(o.packs[0]?.count ?? 0, 1), 0);
    const gross = list.reduce((sum, o) => sum + o.total_paise, 0);
    summary = `Delivery date ${formatBusinessDay(date)} · ${list.length} ${list.length === 1 ? 'order' : 'orders'} · ${packs} ${packs === 1 ? 'pack' : 'packs'} · ${formatInr(gross)} gross`;
  }

  const filters = { status, date, q: q || null, pack, payment };
  const hrefFor = (p: number) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    params.set('page', String(p));
    return `/orders?${params.toString()}`;
  };

  return (
    <>
      <PageHeader
        title="Orders"
        breadcrumb={[{ label: 'Orders' }, { label: 'All orders' }]}
        description={
          summary ??
          'Server-confirmed state only. Payments are confirmed by the verified Razorpay webhook or a provider lookup.'
        }
      />
      <Card flush>
        <OrdersCardTabs active={status ?? 'all'} />
        <form method="get" className="contents">
          <Toolbar>
            {status ? <input type="hidden" name="status" value={status} /> : null}
            <label className="relative min-w-[220px] flex-1">
              <span className="sr-only">Search orders</span>
              <Icon
                name="search"
                size={16}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3"
              />
              <input
                name="q"
                defaultValue={q}
                placeholder="Order ID, customer or phone"
                className={`${toolbarInputClass} w-full pl-9`}
              />
            </label>
            <label className="flex items-center gap-2 text-[12.5px] text-ink-2">
              <span className="sr-only">Delivery date</span>
              <input
                type="date"
                name="date"
                defaultValue={date ?? ''}
                aria-label="Delivery date"
                className={toolbarInputClass}
              />
            </label>
            <select
              name="pack"
              defaultValue={pack ?? ''}
              aria-label="Pack"
              className={toolbarInputClass}
            >
              <option value="">Pack: All</option>
              {DAY_PACK_CODES.map((code) => (
                <option key={code} value={code}>
                  {DAY_PACK_NAMES[code]}
                </option>
              ))}
            </select>
            <select
              name="payment"
              defaultValue={payment ?? ''}
              aria-label="Payment"
              className={toolbarInputClass}
            >
              <option value="">Payment: Any</option>
              <option value="online">Online</option>
              <option value="cod">Cash on delivery</option>
            </select>
            <button type="submit" className={buttonClass('secondary', undefined, 'sm')}>
              Show
            </button>
            {date || q || pack || payment ? (
              <Link
                href={(status ? `/orders?status=${status}` : '/orders') as Route}
                className="text-[12.5px] font-semibold text-brand-deep hover:underline"
              >
                Clear
              </Link>
            ) : null}
          </Toolbar>
        </form>
        {error ? (
          <div className="p-4">
            <Alert tone="danger">Orders could not be loaded. Reload the page.</Alert>
          </div>
        ) : !rows.length ? (
          <div className="p-4">
            <EmptyState title="No orders" />
          </div>
        ) : (
          <>
            <Table caption="Orders" bare>
              <thead>
                <tr>
                  <Th>Order</Th>
                  <Th>Customer</Th>
                  <Th>Slot</Th>
                  <Th>Area</Th>
                  <Th>Packs</Th>
                  <Th className="text-right">Items</Th>
                  <Th className="text-right">Amount</Th>
                  <Th>Payment</Th>
                  <Th>Status</Th>
                  <Th>Placed</Th>
                </tr>
              </thead>
              <tbody data-testid="orders">
                {rows.map((o) => {
                  const packs = [...o.packs].sort((a, b) => a.position - b.position);
                  return (
                    <tr key={o.id}>
                      <Td className="whitespace-nowrap">
                        <Link
                          className="font-semibold text-ink hover:text-brand-deep hover:underline"
                          href={`/orders/${o.id}` as Route}
                        >
                          {o.order_number}
                        </Link>
                      </Td>
                      <Td className="font-medium whitespace-nowrap">
                        {o.shipping_address_snapshot?.recipientName ?? '—'}
                      </Td>
                      <Td className="whitespace-nowrap">
                        {formatSlotWindow(o.slot_starts_at.slice(0, 5), o.slot_ends_at.slice(0, 5))}
                        {date ? null : (
                          <span className="block text-[11.5px] text-ink-3">
                            {formatBusinessDay(o.delivery_date)}
                          </span>
                        )}
                      </Td>
                      <Td className="whitespace-nowrap text-ink-2">
                        {o.shipping_address_snapshot?.locality ?? ''}
                      </Td>
                      <Td>
                        <span className="flex flex-wrap gap-1">
                          {packs.map((p) => (
                            <PackChip
                              key={p.day_pack_code}
                              name={p.name_snapshot.replace(/ pack$/, '')}
                              count={p.item_count}
                            />
                          ))}
                        </span>
                      </Td>
                      <Td className="text-right tabular-nums">{o.items[0]?.count ?? 0}</Td>
                      <Td className="text-right font-semibold tabular-nums">
                        {formatInr(o.total_paise)}
                      </Td>
                      <Td>
                        <PaymentStatusBadge status={o.payment_status} />
                        {o.payment_method === 'cod' ? (
                          <span className="block text-[11.5px] text-ink-3">Cash on delivery</span>
                        ) : null}
                      </Td>
                      <Td>
                        <OrderStatusBadge status={o.status} />
                      </Td>
                      <Td className="text-[12.5px] whitespace-nowrap text-ink-3">
                        {formatDayIst(o.placed_at, now)}
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={page}
              totalPages={Math.ceil((count ?? 0) / PAGE_SIZE)}
              totalItems={count ?? 0}
              hrefFor={hrefFor}
            />
          </>
        )}
      </Card>
    </>
  );
}
