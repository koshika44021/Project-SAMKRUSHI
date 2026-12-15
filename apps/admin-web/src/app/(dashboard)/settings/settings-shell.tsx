'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/ui/icons';
import { cx, PageHeader } from '@/components/ui/primitives';

export interface SettingsItem {
  href: string;
  label: string;
  icon: IconName;
  /** The design's "New" pill for sections release m2 adds. */
  isNew?: boolean;
}

/**
 * Settings pages (m2 design `settingsPage`; ADR-0018 §3): the "Settings" header with the
 * page in the breadcrumb, and the section list on the left. The layout passes only the
 * sections the caller's roles may open.
 */
export function SettingsShell({ items, children }: { items: SettingsItem[]; children: ReactNode }) {
  const pathname = usePathname();
  const active = items.find(
    (item) => pathname === item.href || pathname.startsWith(`${item.href}/`),
  );
  return (
    <>
      <PageHeader
        title="Settings"
        breadcrumb={[
          { label: 'Admin' },
          { label: 'Settings' },
          ...(active ? [{ label: active.label }] : []),
        ]}
        description="Changes apply immediately and are audited. Production values need founder approval."
      />
      <div className="grid items-start gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Settings" className="rounded-2xl border border-line bg-white p-2.5">
          <ul>
            {items.map((item) => {
              const on = item === active;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href as Route}
                    aria-current={on ? 'page' : undefined}
                    className={cx(
                      'flex h-10 items-center gap-3 rounded-[10px] px-3 text-[13.5px]',
                      on
                        ? 'bg-tint font-semibold text-brand-deep'
                        : 'font-medium text-ink-2 hover:bg-surface hover:text-ink',
                    )}
                  >
                    <Icon name={item.icon} size={17} />
                    {item.label}
                    {item.isNew ? (
                      <span className="ml-auto inline-flex h-5 items-center rounded-full bg-tint-2 px-[7px] text-[10px] font-semibold text-brand-deep">
                        New
                      </span>
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="flex min-w-0 flex-col gap-4">{children}</div>
      </div>
    </>
  );
}
