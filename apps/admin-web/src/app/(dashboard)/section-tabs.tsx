import { capabilities, ORDER_STATUS_LABELS, type OrderStatus } from '@samkrushi/shared';
import { type TabItem, Tabs } from '@/components/ui/primitives';
import { requireStaff } from '@/lib/auth/session';
import { createSupabaseServerClient } from '@/lib/supabase/server';

/**
 * Tabs for pages that the designs group under one sidebar item (ADR-0018 §3). Routes don't
 * change; each tab only appears for roles that may open it.
 */

/** Order statuses shown as tabs on the Orders page, in the design's order. */
export const ORDER_TAB_STATUSES: readonly OrderStatus[] = [
  'pending_payment',
  'confirmed',
  'packed',
  'out_for_delivery',
  'delivered',
  'cancelled',
];

/**
 * Orders card tabs (m2 design): All, the status filters with counts, and Cancellation
 * requests with the number waiting. `active` is a status, 'all' or 'cancellations'.
 */
export async function OrdersCardTabs({
  active,
}: {
  active: OrderStatus | 'all' | 'cancellations';
}) {
  const supabase = await createSupabaseServerClient();
  const head = { count: 'exact' as const, head: true };
  const [all, waiting, ...byStatus] = await Promise.all([
    supabase.from('orders').select('id', head),
    supabase.rpc('admin_list_cancellation_requests', { p_status: 'requested' }),
    ...ORDER_TAB_STATUSES.map((status) =>
      supabase.from('orders').select('id', head).eq('status', status),
    ),
  ]);
  const waitingCount = Array.isArray(waiting.data) ? waiting.data.length : undefined;
  const items: TabItem[] = [
    { href: '/orders', label: 'All', count: all.count ?? undefined, active: active === 'all' },
    ...ORDER_TAB_STATUSES.map((status, index) => ({
      href: `/orders?status=${status}`,
      label: ORDER_STATUS_LABELS[status],
      count: byStatus[index]?.count ?? undefined,
      active: active === status,
    })),
    {
      href: '/orders/cancellations',
      label: 'Cancellation requests',
      count: waitingCount,
      active: active === 'cancellations',
    },
  ];
  return <Tabs inCard label="Order status" items={items} />;
}

/**
 * Payments & refunds tabs in their own card (m2 design `PAY_TABS`): Payments, Refunds (open
 * refunds), Payment exceptions (open) and COD cash. Wallets joins in M2-6.
 */
export async function PaymentsTabs({
  active,
}: {
  active: 'payments' | 'refunds' | 'exceptions' | 'cod';
}) {
  const { roles } = await requireStaff();
  const items: TabItem[] = [];
  if (capabilities.managePayments(roles)) {
    const supabase = await createSupabaseServerClient();
    const [open, refunds] = await Promise.all([
      supabase
        .from('payment_exceptions')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
      supabase
        .from('refunds')
        .select('id', { count: 'exact', head: true })
        .in('status', ['requested', 'pending', 'manual_review']),
    ]);
    items.push(
      {
        href: '/payments',
        label: 'Payments',
        active: active === 'payments',
        testId: 'tab-payments',
      },
      {
        href: '/payments/refunds',
        label: 'Refunds',
        count: refunds.count ?? undefined,
        active: active === 'refunds',
        testId: 'tab-refunds',
      },
    );
    items.push({
      href: '/payment-exceptions',
      label: 'Payment exceptions',
      count: open.count ?? undefined,
      active: active === 'exceptions',
    });
  }
  if (capabilities.viewCod(roles)) {
    items.push({ href: '/cod', label: 'COD cash', active: active === 'cod' });
  }
  return (
    <div className="mb-[18px] overflow-hidden rounded-2xl border border-line bg-white">
      <Tabs inCard label="Payments and refunds sections" items={items} className="border-b-0" />
    </div>
  );
}

/**
 * Customers card tabs (m2 design): All customers and Account deletions with the open requests.
 * Milk bookings and Wallet balance join in M2-6. Pass counts the page already has.
 */
export async function CustomersTabs({
  active,
  customers,
  deletions,
}: {
  active: 'customers' | 'deletions';
  customers?: number | undefined;
  deletions?: number | undefined;
}) {
  const { roles } = await requireStaff();
  const supabase = await createSupabaseServerClient();
  const items: TabItem[] = [];
  if (capabilities.viewCustomers(roles)) {
    let count = customers;
    if (count === undefined) {
      const { data } = await supabase.rpc('admin_list_customers', { p_page: 1, p_page_size: 1 });
      const total = (data as { summary?: { total?: unknown } } | null)?.summary?.total;
      count = typeof total === 'number' ? total : undefined;
    }
    items.push({
      href: '/customers',
      label: 'All customers',
      count,
      active: active === 'customers',
      testId: 'tab-customers',
    });
  }
  if (capabilities.workSupport(roles)) {
    let count = deletions;
    if (count === undefined) {
      const { data } = await supabase.rpc('admin_list_deletion_requests', { p_status: 'open' });
      count = Array.isArray(data) ? data.length : undefined;
    }
    items.push({
      href: '/account-deletions',
      label: 'Account deletions',
      count,
      active: active === 'deletions',
      testId: 'tab-account-deletions',
    });
  }
  return <Tabs inCard label="Customers sections" items={items} />;
}

/** Page header shared by the Payments & refunds tabs. */
export const PAYMENTS_TITLE = 'Payments & refunds';
export const PAYMENTS_DESCRIPTION =
  'Online payments through Razorpay, refunds and cash on delivery. Nothing shows as refunded until the provider confirms; every action is audited.';
