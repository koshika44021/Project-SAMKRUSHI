import { BUSINESS_TIME_ZONE } from '@samkrushi/shared';
import type { RecentUpdate } from '@/lib/server/rpc-schemas';

const HOUR = new Intl.DateTimeFormat('en-GB', {
  timeZone: BUSINESS_TIME_ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});

/** "Good morning, Anil" from the staff name and the IST time of day (ADR-0018 §7). */
export function greeting(fullName: string, now: Date): string {
  const hour = Number(HOUR.format(now));
  const part =
    hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 17 ? 'afternoon' : 'evening';
  const first = fullName.trim().split(/\s+/)[0];
  return first ? `Good ${part}, ${first}` : `Good ${part}`;
}

/** "3.4 t" from 1,000 kg (ADR-0018 §7), otherwise "640 kg". */
export function formatWeight(kg: number): string {
  if (kg >= 1000) {
    const t = kg / 1000;
    return `${t >= 10 ? Math.round(t) : Math.round(t * 10) / 10} t`;
  }
  return `${kg >= 10 ? Math.round(kg) : Math.round(kg * 10) / 10} kg`;
}

/** A round axis step, so that 3 steps cover the largest bar. */
export function axisStep(max: number): number {
  if (!(max > 0)) return 1;
  const raw = max / 3;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * power).find((s) => s >= raw);
  return step ?? 10 * power;
}

/** What each audited entity type is called in the feed. */
const NOUNS: Record<string, string> = {
  supply_confirmations: 'supply',
  suppliers: 'farmer',
  products: 'product',
  purchase_orders: 'purchase order',
  goods_receipts: 'goods receipt',
  operations_exceptions: 'operations exception',
  orders: 'order',
  payment_exceptions: 'payment exception',
  refunds: 'refund',
  support_tickets: 'support chat',
  account_deletion_requests: 'account deletion request',
  staff_profiles: 'staff member',
  app_settings: 'setting',
  policy_versions: 'policy',
};

const VERBS: Record<RecentUpdate['action'], string> = {
  insert: 'added',
  update: 'changed',
  delete: 'removed',
};

/** "added supply", "changed farmer". */
export function updateText(u: RecentUpdate): string {
  return `${VERBS[u.action]} ${NOUNS[u.entityType] ?? u.entityType.replaceAll('_', ' ')}`;
}

/** Where to see the changed record; the feed only holds types the caller's pages show. */
export function updateHref(u: RecentUpdate): string | null {
  if (u.action === 'delete') return null;
  switch (u.entityType) {
    case 'supply_confirmations':
      return '/availability';
    case 'suppliers':
      return `/farmers/${u.entityId}`;
    case 'products':
      return `/availability?product=${u.entityId}`;
    case 'purchase_orders':
      return `/procurement/${u.entityId}`;
    case 'goods_receipts':
      return `/receiving/${u.entityId}`;
    case 'operations_exceptions':
      return '/exceptions';
    case 'orders':
      return `/orders/${u.entityId}`;
    case 'payment_exceptions':
      return '/payment-exceptions';
    case 'support_tickets':
      return `/support?ticket=${u.entityId}`;
    case 'account_deletion_requests':
      return '/account-deletions';
    case 'staff_profiles':
      return '/staff';
    case 'app_settings':
      return '/settings/checkout';
    case 'policy_versions':
      return '/settings/policies';
    default:
      return null;
  }
}
