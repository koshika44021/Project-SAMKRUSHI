'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon, type IconName } from '@/components/ui/icons';
import { cx } from '@/components/ui/primitives';
import { useAttention } from './_notifications/attention-provider';
import { type CountKey, countFor } from './_notifications/rows';

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Route prefixes that belong to this item (pages shown as its tabs). Defaults to `href`. */
  match?: string[] | undefined;
  /** Open items counted on the item's badge (design `.cnt`; ADR-0018 §6). */
  countKey?: CountKey | undefined;
}

export interface NavGroup {
  label: string | null;
  items: NavItem[];
}

/** Length of the longest prefix of the item that matches the path; 0 when none matches. */
function matchLength(pathname: string, item: NavItem): number {
  return Math.max(
    0,
    ...(item.match ?? [item.href]).map((prefix) =>
      pathname === prefix || pathname.startsWith(`${prefix}/`) ? prefix.length : 0,
    ),
  );
}

/** Grouped sidebar navigation (design `.side`); only the most specific match is active. */
export function NavLinks({ groups }: { groups: NavGroup[] }) {
  const pathname = usePathname();
  const attention = useAttention();
  let activeHref: string | undefined;
  let best = 0;
  for (const item of groups.flatMap((group) => group.items)) {
    const length = matchLength(pathname, item);
    if (length > best) {
      best = length;
      activeHref = item.href;
    }
  }

  return (
    <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 py-3.5">
      {groups.map((group) => (
        <div key={group.label ?? 'top'}>
          {group.label ? (
            <p className="px-3 pt-3.5 pb-1.5 text-[10.5px] font-semibold tracking-[1px] text-ink-3 uppercase">
              {group.label}
            </p>
          ) : null}
          <ul>
            {group.items.map((item) => {
              const active = item.href === activeHref;
              const count = item.countKey ? countFor(attention?.data ?? null, item.countKey) : 0;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href as Route}
                    aria-current={active ? 'page' : undefined}
                    className={cx(
                      'relative flex h-[38px] items-center gap-3 rounded-[10px] px-3 text-[13.5px] whitespace-nowrap',
                      active
                        ? 'bg-tint font-semibold text-brand-deep before:absolute before:top-2 before:bottom-2 before:-left-3 before:w-[3px] before:rounded-r-[3px] before:bg-brand'
                        : 'font-medium text-ink-2 hover:bg-surface hover:text-ink',
                    )}
                  >
                    <Icon name={item.icon} size={18} />
                    {item.label}
                    {count > 0 ? (
                      <>
                        <span
                          aria-hidden="true"
                          data-testid={`nav-count-${item.countKey}`}
                          className="ml-auto rounded-[10px] bg-brand-deep px-[7px] py-px text-[11px] font-semibold text-white"
                        >
                          {count > 99 ? '99+' : count}
                        </span>
                        <span className="sr-only">, {count} open</span>
                      </>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
