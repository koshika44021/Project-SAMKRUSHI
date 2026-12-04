import { LEGAL_PAGES } from '@samkrushi/shared';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';

export const metadata: Metadata = {
  title: { default: 'SAMKRUSHI', template: '%s · SAMKRUSHI' },
  robots: { index: true, follow: true },
};

/**
 * PUBLIC legal pages (master §13.8, ARCH §14.5): no sign-in, no staff access.
 * Text is founder/legal-approved and published from Settings › Policies.
 */
export default function LegalLayout({ children }: { children: ReactNode }) {
  const links = [
    ...Object.entries(LEGAL_PAGES).map(([href, page]) => ({ href, label: page.title })),
    { href: '/contact', label: 'Contact' },
    { href: '/delete-account', label: 'Delete your account' },
  ];
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-3xl px-4 py-4">
          <p className="text-sm font-bold tracking-wide text-brand-700 uppercase">SAMKRUSHI</p>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
      <footer className="border-t border-slate-200 bg-white">
        <nav
          className="mx-auto flex max-w-3xl flex-wrap gap-x-4 gap-y-2 px-4 py-4 text-sm"
          aria-label="Legal"
        >
          {links.map((l) => (
            <Link key={l.href} href={l.href as Route} className="text-slate-600 hover:underline">
              {l.label}
            </Link>
          ))}
        </nav>
      </footer>
    </div>
  );
}
