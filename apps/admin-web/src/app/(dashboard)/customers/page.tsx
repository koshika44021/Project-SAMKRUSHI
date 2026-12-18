import { formatInr, ORDER_STATUS_LABELS, type OrderStatus } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { z } from 'zod';
import { Icon } from '@/components/ui/icons';
import {
  Alert,
  Avatar,
  Badge,
  buttonClass,
  Card,
  EmptyState,
  Kpi,
  PageHeader,
  Pagination,
  Table,
  Td,
  Th,
  Toolbar,
  toolbarInputClass,
} from '@/components/ui/primitives';
import { can, requireCapability } from '@/lib/auth/session';
import { formatDateIst, formatDayIst, formatPhone } from '@/lib/format';
import { customerListSchema } from '@/lib/server/rpc-schemas';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CustomersTabs } from '../section-tabs';
import { CUSTOMER_STATUS_LABELS, CUSTOMER_STATUS_TONES, customerName } from './status';

export const metadata: Metadata = { title: 'Customers' };

const PAGE_SIZE = 25;
const querySchema = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  tab: z.enum(['wallet']).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(100_000).catch(1),
});

/**
 * Customers (m2 designs "Customers"; ADR-0018 §5, ADR-0022 §9): super_admin, operations,
 * finance and support. Last order first; the Wallet balance tab lists customers with money in
 * the wallet, highest first. Family members are private to the customer and never shown.
 */
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; tab?: string; page?: string }>;
}) {
  const session = await requireCapability('viewCustomers');
  const query = querySchema.parse(await searchParams);
  const search = query.q || undefined;
  const walletTab = query.tab === 'wallet';

  const supabase = await createSupabaseServerClient();
  const [{ data, error }, deletions] = await Promise.all([
    supabase.rpc('admin_list_customers', {
      p_search: search,
      p_page: query.page,
      p_page_size: PAGE_SIZE,
      p_filter: walletTab ? 'wallet' : 'all',
    }),
    can(session, 'workSupport')
      ? supabase.rpc('admin_list_deletion_requests', { p_status: 'open' })
      : Promise.resolve(null),
  ]);
  const parsed = customerListSchema.safeParse(data);
  const list = !error && parsed.success ? parsed.data : null;
  const now = new Date();

  const hrefFor = (page: number) => {
    const params = new URLSearchParams();
    if (search) params.set('q', search);
    if (walletTab) params.set('tab', 'wallet');
    if (page > 1) params.set('page', String(page));
    const qs = params.toString();
    return qs ? `/customers?${qs}` : '/customers';
  };
  const share =
    list && list.summary.total > 0
      ? Math.round((list.summary.orderedLast30Days / list.summary.total) * 100)
      : null;

  return (
    <>
      <PageHeader
        title="Customers"
        breadcrumb={[
          { label: 'Customers' },
          { label: walletTab ? 'Wallet balance' : 'All customers' },
        ]}
        description="Customers sign in with their phone number. Family members are private to the customer and never shown here."
      />
      {list ? (
        <div className="mb-[18px] grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Kpi
            label="Customers"
            icon="user"
            value={list.summary.total.toLocaleString('en-IN')}
            testId="kpi-customers"
            note={
              <>
                <b className="font-semibold text-up">+{list.summary.newThisWeek}</b> signed up this
                week
              </>
            }
          />
          <Kpi
            label="Ordered in the last 30 days"
            icon="cart"
            value={list.summary.orderedLast30Days.toLocaleString('en-IN')}
            note={share === null ? 'No customers yet' : `${share}% of all customers`}
          />
          <Kpi
            label="Wallet balances"
            icon="wallet"
            value={formatInr(list.summary.walletPaise)}
            testId="kpi-wallets"
            note={`Held for ${list.summary.walletCustomers.toLocaleString('en-IN')} ${
              list.summary.walletCustomers === 1 ? 'customer' : 'customers'
            }`}
          />
        </div>
      ) : null}

      <Card flush>
        <CustomersTabs
          active={walletTab ? 'wallet' : 'customers'}
          customers={list?.summary.total}
          wallets={list?.summary.walletCustomers}
          deletions={Array.isArray(deletions?.data) ? deletions.data.length : undefined}
        />
        <form method="get">
          {walletTab ? <input type="hidden" name="tab" value="wallet" /> : null}
          <Toolbar>
            <label className="relative">
              <span className="sr-only">Search customers</span>
              <Icon
                name="search"
                size={16}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-3"
              />
              <input
                name="q"
                defaultValue={search}
                maxLength={80}
                placeholder="Name or phone number"
                aria-label="Search customers"
                className={`${toolbarInputClass} w-[300px] max-w-full pl-9`}
              />
            </label>
            <button type="submit" className={buttonClass('secondary')}>
              Search
            </button>
            {search ? (
              <Link
                href={(walletTab ? '/customers?tab=wallet' : '/customers') as Route}
                className={buttonClass('ghost')}
              >
                Clear
              </Link>
            ) : null}
          </Toolbar>
        </form>

        {!list ? (
          <div className="p-4">
            <Alert tone="danger" title="Customers could not be loaded.">
              Reload the page to try again.
            </Alert>
          </div>
        ) : list.items.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={
                search
                  ? 'No customers found'
                  : walletTab
                    ? 'No customer has money in the wallet'
                    : 'No customers yet'
              }
            >
              {search ? 'Try a different name or the last digits of the phone number.' : null}
            </EmptyState>
          </div>
        ) : (
          <>
            <Table caption="Customers" bare>
              <thead>
                <tr>
                  <Th>Customer</Th>
                  <Th>Phone</Th>
                  <Th>Area</Th>
                  <Th className="text-right">Orders</Th>
                  <Th>Last order</Th>
                  <Th className="text-right">Wallet</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody data-testid="customers">
                {list.items.map((c) => {
                  const name = customerName(c);
                  return (
                    <tr key={c.id}>
                      <Td>
                        <span className="flex items-center gap-2.5">
                          <Avatar
                            name={c.name ?? '#'}
                            tone={c.status === 'deleted' ? 'dark' : 'light'}
                            size="sm"
                          />
                          <span className="min-w-0">
                            <Link
                              className="block font-semibold hover:underline"
                              href={`/customers/${c.id}` as Route}
                            >
                              {name}
                            </Link>
                            <small className="block text-[11.5px] text-ink-3">
                              {c.status === 'deleted'
                                ? 'Anonymised'
                                : `Since ${formatDateIst(c.since)}`}
                            </small>
                          </span>
                        </span>
                      </Td>
                      <Td className="font-medium whitespace-nowrap tabular-nums">
                        {c.phone ? formatPhone(c.phone) : '—'}
                      </Td>
                      <Td className="text-ink-2">{c.area ?? '—'}</Td>
                      <Td className="text-right tabular-nums">{c.orderCount}</Td>
                      <Td>
                        {c.lastOrder ? (
                          <>
                            <span className="block">{formatDayIst(c.lastOrder.placedAt, now)}</span>
                            <span className="block text-[11.5px] text-ink-3">
                              {c.lastOrder.orderNumber} ·{' '}
                              {ORDER_STATUS_LABELS[c.lastOrder.status as OrderStatus] ??
                                c.lastOrder.status}
                            </span>
                          </>
                        ) : (
                          <span className="text-ink-3">No orders yet</span>
                        )}
                      </Td>
                      <Td
                        className={`text-right font-medium whitespace-nowrap tabular-nums ${c.walletPaise ? '' : 'text-ink-3'}`}
                      >
                        {formatInr(c.walletPaise)}
                      </Td>
                      <Td>
                        <Badge tone={CUSTOMER_STATUS_TONES[c.status]}>
                          {CUSTOMER_STATUS_LABELS[c.status]}
                        </Badge>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <Pagination
              inCard
              page={list.pagination.page}
              totalPages={list.pagination.totalPages}
              totalItems={list.pagination.totalItems}
              hrefFor={hrefFor}
            />
          </>
        )}
      </Card>
    </>
  );
}
