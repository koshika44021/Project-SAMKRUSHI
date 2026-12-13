import { ACCOUNT_DELETION_EXPLANATION } from '@samkrushi/shared';
import type { Metadata } from 'next';
import { PublicFooter, PublicHeader } from '@/components/brand';
import { Icon } from '@/components/ui/icons';
import { publicEnv } from '@/lib/env';
import { DeletionForm } from './deletion-form';

// Rendered per request so the proxy's CSP nonce reaches the scripts (a static page would not hydrate).
export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Delete your account',
  robots: { index: false, follow: false },
};

const LINKS = [
  { href: '/privacy-policy', label: 'Privacy policy' },
  { href: '/contact', label: 'Contact' },
];

/**
 * PUBLIC page (master §13.8; m2 design M2-H): the store-required web fallback
 * for account deletion. Same workflow as the app: phone OTP, then a request
 * that staff review (decision 46). Never grants staff access.
 */
export default function DeleteAccountPage() {
  const env = publicEnv();
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <PublicHeader links={LINKS} />
      <main className="flex flex-1 justify-center px-4 py-12">
        <div className="flex w-full max-w-[560px] flex-col gap-4 self-start rounded-2xl border border-line bg-white px-6 py-8 sm:px-9">
          <span className="flex size-[52px] items-center justify-center rounded-xl bg-tint text-brand-deep">
            <Icon name="userX" size={26} />
          </span>
          <div>
            <h1 className="text-2xl font-bold tracking-[-0.3px]">Delete your SAMKRUSHI account</h1>
            <p className="mt-1.5 text-[13.5px] leading-5 text-ink-2">
              You can also do this in the app: Account › Delete account. We&apos;ll confirm
              it&apos;s you with a code sent to your phone.
            </p>
          </div>
          <ul className="list-disc space-y-1 pl-5 text-[13px] leading-5 text-ink-2 marker:text-ink-3">
            {ACCOUNT_DELETION_EXPLANATION.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <DeletionForm
            supabaseUrl={env.NEXT_PUBLIC_SUPABASE_URL}
            publishableKey={env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}
          />
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}
