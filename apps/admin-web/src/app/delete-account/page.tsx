import { ACCOUNT_DELETION_EXPLANATION } from '@samkrushi/shared';
import type { Metadata } from 'next';
import { publicEnv } from '@/lib/env';
import { DeletionForm } from './deletion-form';

// Rendered per request so the proxy's CSP nonce reaches the scripts (a static page would not hydrate).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Delete your account',
  robots: { index: false, follow: false },
};

/**
 * PUBLIC page (master §13.8): the store-required web fallback for account
 * deletion. Same workflow as the app: phone OTP, then a request that staff
 * review (decision 46). Never grants staff access.
 */
export default function DeleteAccountPage() {
  const env = publicEnv();
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-bold tracking-wide text-brand-700 uppercase">SAMKRUSHI</p>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">Delete your account</h1>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-600">
          {ACCOUNT_DELETION_EXPLANATION.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <div className="mt-5">
          <DeletionForm
            supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL}
            publishableKey={env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
          />
        </div>
      </div>
    </main>
  );
}
