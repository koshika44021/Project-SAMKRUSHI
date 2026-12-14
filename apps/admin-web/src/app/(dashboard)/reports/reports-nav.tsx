import { REPORT_LABELS, type ReportKey, REPORTS } from '@samkrushi/shared';
import type { Route } from 'next';
import Link from 'next/link';
import { Icon, type IconName } from '@/components/ui/icons';
import { cx } from '@/components/ui/primitives';

const REPORT_ICONS: Record<ReportKey, IconName> = {
  'daily-sales': 'chart',
  'product-sales': 'leaf',
  refunds: 'refresh',
  payments: 'wallet',
  wastage: 'alert',
  'supplier-purchases': 'clipboard',
  'repeat-customers': 'users',
};

/**
 * The reports list down the left (m2 designs 24 and 25), with Expenses last for the roles that
 * record them. `query` keeps the chosen date range when switching reports.
 */
export function ReportsNav({
  active,
  query = '',
  expenses,
}: {
  active: ReportKey | 'expenses';
  query?: string;
  expenses: boolean;
}) {
  const items: { href: string; label: string; icon: IconName; on: boolean }[] = REPORTS.map(
    (report) => ({
      href: `/reports?report=${report}${query}`,
      label: REPORT_LABELS[report],
      icon: REPORT_ICONS[report],
      on: report === active,
    }),
  );
  if (expenses)
    items.push({
      href: '/reports/expenses',
      label: 'Expenses',
      icon: 'banknote',
      on: active === 'expenses',
    });
  return (
    <nav
      aria-label="Reports"
      className="flex flex-col gap-0.5 self-start rounded-2xl border border-line bg-white p-3"
    >
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href as Route}
          aria-current={item.on ? 'page' : undefined}
          className={cx(
            'relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px]',
            item.on
              ? 'bg-tint font-semibold text-brand-deep before:absolute before:top-2 before:bottom-2 before:-left-3 before:w-[3px] before:rounded-r before:bg-brand'
              : 'font-medium text-ink-2 hover:bg-surface hover:text-ink',
          )}
        >
          <Icon name={item.icon} size={18} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
