import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { requireCapability } from '@/lib/auth/session';

export const metadata: Metadata = { title: 'Rider' };

/**
 * Restricted rider route (WEB_ADMIN §14, ARCH §5.3): mobile-first, `rider`
 * role only. The database returns the rider's own assignments only.
 */
export default async function RiderLayout({ children }: { children: ReactNode }) {
  await requireCapability('rider');
  return <div className="mx-auto min-h-screen max-w-md bg-slate-50">{children}</div>;
}
