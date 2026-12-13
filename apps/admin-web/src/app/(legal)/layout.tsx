import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { PublicFooter, PublicHeader } from '@/components/brand';

export const metadata: Metadata = {
  title: { default: 'SAMKRUSHI', template: '%s · SAMKRUSHI' },
  robots: { index: true, follow: true },
};

/** Top bar links (m2 design M2-H; the "Milk & wallet" terms join in M2-6). */
const LINKS = [
  { href: '/privacy-policy', label: 'Privacy policy' },
  { href: '/terms', label: 'Terms' },
  { href: '/refunds-and-cancellations', label: 'Refunds & cancellations' },
  { href: '/delivery-policy', label: 'Delivery policy' },
  { href: '/contact', label: 'Contact' },
];

/**
 * PUBLIC legal pages (master §13.8, ARCH §14.5): no sign-in, no staff access.
 * Text is founder/legal-approved and published from Settings › Policies.
 */
export default function LegalLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <PublicHeader links={LINKS} />
      <main className="flex flex-1 justify-center px-4 py-9 sm:px-6">{children}</main>
      <PublicFooter />
    </div>
  );
}
