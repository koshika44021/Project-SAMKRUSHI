'use client';

import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type PublicLink = { href: string; label: string };

/** Links in the public pages' top bar; the current page is orange (m2 design `.pubbar .on`). */
export function PublicNav({ links }: { links: PublicLink[] }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Policies"
      className="-mx-4 flex w-full gap-x-[22px] overflow-x-auto px-4 text-[13.5px] font-medium whitespace-nowrap text-ink-2 sm:mx-0 sm:w-auto sm:px-0"
    >
      {links.map((link) => {
        const active = pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href as Route}
            aria-current={active ? 'page' : undefined}
            className={active ? 'font-semibold text-brand-deep' : 'hover:text-ink'}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
