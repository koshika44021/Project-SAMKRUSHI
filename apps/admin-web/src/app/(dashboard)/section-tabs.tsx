import { capabilities } from '@samkrushi/shared';
import { type TabItem, Tabs } from '@/components/ui/primitives';
import { requireStaff } from '@/lib/auth/session';

/**
 * Tabs for pages that the designs group under one sidebar item (ADR-0018 §3). Routes don't
 * change; each tab only appears for roles that may open it.
 */

export async function OrdersTabs({ active }: { active: 'orders' | 'cancellations' }) {
  const { roles } = await requireStaff();
  if (!capabilities.viewOrders(roles)) return null;
  return (
    <Tabs
      label="Orders sections"
      items={[
        { href: '/orders', label: 'Orders', active: active === 'orders' },
        {
          href: '/orders/cancellations',
          label: 'Cancellation requests',
          active: active === 'cancellations',
        },
      ]}
    />
  );
}

export async function PaymentsTabs({ active }: { active: 'exceptions' | 'cod' }) {
  const { roles } = await requireStaff();
  const items: TabItem[] = [];
  if (capabilities.managePayments(roles)) {
    items.push({
      href: '/payment-exceptions',
      label: 'Payment exceptions',
      active: active === 'exceptions',
    });
  }
  if (capabilities.viewCod(roles)) {
    items.push({ href: '/cod', label: 'COD cash', active: active === 'cod' });
  }
  return items.length > 1 ? <Tabs label="Payments and refunds sections" items={items} /> : null;
}
