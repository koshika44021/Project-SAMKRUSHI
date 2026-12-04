import type { Metadata } from 'next';
import { LegalPage } from '../legal-page';

// Rendered per request: published text changes take effect at once, and the CSP nonce reaches the page.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Refunds and cancellations' };

export default function Page() {
  return <LegalPage path="/refunds-and-cancellations" />;
}
