import {
  CANCELLATION_REASON_LABELS,
  EXCEPTION_TYPE_LABELS,
  HEALTH_CHECK_LABELS,
  HEALTH_CHECKS,
  PAYMENT_EXCEPTION_LABELS,
  SUPPORT_TOPIC_LABELS,
} from '@samkrushi/shared';
import type { IconName } from '@/components/ui/icons';
import type { Attention, AttentionItem } from '@/lib/server/rpc-schemas';

/** One line of the notifications panel (m2 design `nrow`). */
export interface NotificationRow {
  key: string;
  href: string;
  icon: IconName;
  title: string;
  detail: string;
  /** Item age at the time the list was read ("4 min"); null for System health. */
  when: string | null;
  severity: 'warning' | 'critical' | null;
  unread: boolean;
}

/** Key of the single System health row. */
export const HEALTH_ROW_KEY = 'system_health';

/** Age of `at` when the list was read (`asOf`, server time): "now", "4 min", "2 h", "3 d". */
export function timeAgo(at: string, asOf: string): string {
  const ms = Date.parse(asOf) - Date.parse(at);
  if (!Number.isFinite(ms)) return '';
  const minutes = Math.floor(Math.max(ms, 0) / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

function label(map: Record<string, string>, key: string | null): string {
  if (!key) return '';
  return map[key] ?? key.replaceAll('_', ' ');
}

function itemRow(item: AttentionItem, asOf: string): NotificationRow {
  const base = {
    key: `${item.kind}:${item.id}`,
    when: timeAgo(item.at, asOf),
    severity: null,
    unread: item.unread,
  };
  switch (item.kind) {
    case 'support_ticket':
      return {
        ...base,
        href: `/support?ticket=${item.id}`,
        icon: 'inbox',
        title: `Support chat · ${item.title ?? 'ticket'}`,
        detail: `${label(SUPPORT_TOPIC_LABELS, item.detail)}. Waiting for a reply in Support.`,
      };
    case 'cancellation_request':
      return {
        ...base,
        href: item.orderId ? `/orders/${item.orderId}` : '/orders/cancellations',
        icon: 'x',
        title: `Cancellation request · ${item.title ?? 'order'}`,
        detail: `${label(CANCELLATION_REASON_LABELS, item.detail)}. Picking had started. Approve or reject on the order.`,
      };
    case 'deletion_request':
      return {
        ...base,
        href: '/account-deletions',
        icon: 'userX',
        title: 'Account deletion request',
        detail:
          item.detail === 'processing'
            ? 'Started but not finished. Finish it in Account deletions.'
            : 'Waiting for a decision in Account deletions.',
      };
    case 'payment_exception':
      return {
        ...base,
        href: '/payment-exceptions',
        icon: 'alert',
        title: item.title ? `Payment exception · ${item.title}` : 'Payment exception',
        detail: label(PAYMENT_EXCEPTION_LABELS, item.detail),
      };
    case 'operations_exception':
      return {
        ...base,
        href: '/exceptions',
        icon: 'alert',
        title: item.title ? `Operations exception · ${item.title}` : 'Operations exception',
        detail: label(EXCEPTION_TYPE_LABELS, item.detail),
      };
  }
}

const RANK = { critical: 0, warning: 1 } as const;
function checkOrder(key: string): number {
  const index = (HEALTH_CHECKS as readonly string[]).indexOf(key);
  return index === -1 ? HEALTH_CHECKS.length : index;
}

/** All failing System health checks as one row, worst first (m2 design). */
function healthRow(health: NonNullable<Attention['health']>): NotificationRow | null {
  const problems = [...health].sort(
    (a, b) => RANK[a.severity] - RANK[b.severity] || checkOrder(a.key) - checkOrder(b.key),
  );
  const worst = problems[0];
  if (!worst) return null;
  const titles: Record<string, string> = Object.fromEntries(
    Object.entries(HEALTH_CHECK_LABELS).map(([key, value]) => [key, value.title]),
  );
  const more = problems.length > 1 ? ` · ${problems.length - 1} more` : '';
  return {
    key: HEALTH_ROW_KEY,
    href: '/system-health',
    icon: 'activity',
    title: problems.length > 1 ? `System health · ${problems.length} checks` : 'System health',
    detail: `${label(titles, worst.key)}: ${worst.count}${more}`,
    when: null,
    severity: worst.severity,
    unread: problems.some((p) => p.unread),
  };
}

/** Panel rows: System health first (a current condition), then the items, newest first. */
export function toRows(data: Attention): NotificationRow[] {
  const health = data.health ? healthRow(data.health) : null;
  return [...(health ? [health] : []), ...data.items.map((item) => itemRow(item, data.asOf))];
}

/** Sidebar count badges (design `.cnt`) per destination. */
export type CountKey = AttentionItem['kind'] | typeof HEALTH_ROW_KEY;

export function countFor(data: Attention | null, key: CountKey): number {
  if (!data) return 0;
  if (key === HEALTH_ROW_KEY) return data.health?.length ?? 0;
  return data.counts[key] ?? 0;
}
