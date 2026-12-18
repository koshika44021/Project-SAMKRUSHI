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
 * refunds), Payment exceptions (open), COD cash and Wallets (customers with a balance).
 */
export async function PaymentsTabs({
  active,
}: {
  active: 'payments' | 'refunds' | 'exceptions' | 'cod' | 'wallets';
}) {
  const { roles } = await requireStaff();
  const items: TabItem[] = [];
  let wallets: number | undefined;
  if (capabilities.managePayments(roles)) {
    const supabase = await createSupabaseServerClient();
    const [open, refunds, withBalance] = await Promise.all([
      supabase
        .from('payment_exceptions')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'open'),
      supabase
        .from('refunds')
        .select('id', { count: 'exact', head: true })
        .in('status', ['requested', 'pending', 'manual_review']),
      supabase
        .from('wallets')
        .select('user_id', { count: 'exact', head: true })
        .gt('balance_paise', 0),
    ]);
    wallets = withBalance.count ?? undefined;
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
  if (capabilities.managePayments(roles)) {
    items.push({
      href: '/payments/wallets',
      label: 'Wallets',
      count: wallets,
      active: active === 'wallets',
      testId: 'tab-wallets',
    });
  }
  return (
    <div className="mb-[18px] overflow-hidden rounded-2xl border border-line bg-white">
      <Tabs inCard label="Payments and refunds sections" items={items} className="border-b-0" />
    </div>
  );
}

/**
 * Customers card tabs (m2 design): All customers, Wallet balance (customers with money in the
 * wallet) and Account deletions with the open requests. Milk bookings join with milk (M2-6).
 * Pass counts the page already has.
 */
export async function CustomersTabs({
  active,
  customers,
  wallets,
  deletions,
}: {
  active: 'customers' | 'wallet' | 'deletions';
  customers?: number | undefined;
  wallets?: number | undefined;
  deletions?: number | undefined;
}) {
  const { roles } = await requireStaff();
  const supabase = await createSupabaseServerClient();
  const items: TabItem[] = [];
  if (capabilities.viewCustomers(roles)) {
    let count = customers;
    let withBalance = wallets;
    if (count === undefined || withBalance === undefined) {
      const { data } = await supabase.rpc('admin_list_customers', { p_page: 1, p_page_size: 1 });
      const summary = (data as { summary?: { total?: unknown; walletCustomers?: unknown } } | null)
        ?.summary;
      count ??= typeof summary?.total === 'number' ? summary.total : undefined;
      withBalance ??=
        typeof summary?.walletCustomers === 'number' ? summary.walletCustomers : undefined;
    }
    items.push(
      {
        href: '/customers',
        label: 'All customers',
        count,
        active: active === 'customers',
        testId: 'tab-customers',
      },
      {
        href: '/customers?tab=wallet',
        label: 'Wallet balance',
        count: withBalance,
        active: active === 'wallet',
        testId: 'tab-customers-wallet',
      },
    );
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

/**
 * Milk card tabs (designs m2-admin 11, 12): Products & limits with the number of bottle
 * sizes. Bookings by date and the date's deliveries join with M2-6 steps 6.5 and 6.6.
 */
export function MilkTabs({ active, sizes }: { active: 'products'; sizes?: number | undefined }) {
  const items: TabItem[] = [
    {
      href: '/milk/products',
      label: 'Products & limits',
      count: sizes,
      active: active === 'products',
      testId: 'tab-milk-products',
    },
  ];
  return <Tabs inCard label="Milk sections" items={items} />;
}

/** Page header of the Milk tabs (design m2-admin 11). */
export const MILK_DESCRIPTION =
  'Customers book days up to the same date next month and can change or cancel until 11:59 PM the night before. Cancelled days go to the wallet.';

/** Page header shared by the Payments & refunds tabs. */
export const PAYMENTS_TITLE = 'Payments & refunds';
export const PAYMENTS_DESCRIPTION =
  'Online payments through Razorpay, refunds and cash on delivery. Nothing shows as refunded until the provider confirms; every action is audited.';
