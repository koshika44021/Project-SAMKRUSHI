'use client';

import { usePathname } from 'next/navigation';
import { type ReactNode, useState } from 'react';
import { Icon } from '@/components/ui/icons';
import { cx } from '@/components/ui/primitives';

/**
 * Dashboard frame (ADR-0018 §3): fixed-width sidebar and a 68 px header. Below 1024 px the
 * sidebar opens from a menu button; it closes again on navigation because it is only open
 * for the path it was opened on.
 */
export function ShellFrame({
  sidebar,
  header,
  children,
}: {
  sidebar: ReactNode;
  header: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;

  return (
    <div className="flex min-h-screen">
      <aside
        id="dashboard-sidebar"
        className={cx(
          'w-[248px] shrink-0 flex-col border-r border-line bg-white',
          open ? 'fixed inset-y-0 left-0 z-40 flex shadow-xl' : 'hidden',
          'lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-screen lg:shadow-none',
          // Printing (pick list, pack labels) shows the page content only.
          'print:hidden',
        )}
      >
        {sidebar}
      </aside>
      {open ? (
        <button
          type="button"
          aria-label="Close menu"
          onClick={() => setOpenOn(null)}
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
        />
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[68px] shrink-0 items-center gap-3.5 border-b border-line bg-white px-4 lg:px-7 print:hidden">
          <button
            type="button"
            aria-label="Open menu"
            aria-controls="dashboard-sidebar"
            aria-expanded={open}
            onClick={() => setOpenOn(pathname)}
            className="flex size-10 items-center justify-center rounded-xl border border-line bg-white text-ink lg:hidden"
          >
            <Icon name="menu" size={18} />
          </button>
          {header}
        </header>
        <main className="flex-1 px-4 py-6 lg:px-7 print:p-0">{children}</main>
      </div>
    </div>
  );
}
