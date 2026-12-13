import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { LOGO_COLOR, LOGO_WHITE, logoWidth } from '@/components/brand';
import { Icon, type IconName } from '@/components/ui/icons';
import { Alert, Note } from '@/components/ui/primitives';
import { getStaffSession } from '@/lib/auth/session';
import { LoginForm } from './login-form';
// Wikimedia Commons, CC BY-SA 4.0: credited on the page (see CREDITS.md in this folder).
import market from './market.jpg';

export const metadata: Metadata = { title: 'Sign in' };

const REASONS: Record<string, string> = {
  signed_out: 'You have been signed out.',
  password_changed: 'Password changed. Please sign in with your new password.',
};

const FEATURES: [IconName, string][] = [
  ['shield', 'Role-based access'],
  ['history', 'Every action audited'],
  ['calendar', 'IST business dates'],
];

/** Staff sign-in (m1 admin design 01): the market photo panel and the sign-in form. */
export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { next, reason } = await searchParams;
  if (await getStaffSession()) redirect('/overview');

  return (
    <div className="flex min-h-screen bg-white">
      <div className="relative hidden w-[56%] shrink-0 overflow-hidden lg:block">
        {/* fill's inline position styles are blocked by the CSP, so the classes place the photo. */}
        <Image
          src={market}
          alt=""
          fill
          sizes="56vw"
          loading="eager"
          className="absolute inset-0 size-full object-cover"
        />
        <div className="absolute inset-0 bg-[linear-gradient(160deg,rgba(249,128,41,0.92)_0%,rgba(207,73,12,0.88)_55%,rgba(0,0,0,0.75)_100%)]" />
        <div className="absolute inset-0 flex flex-col px-16 py-14 text-white">
          <Image
            src={LOGO_WHITE}
            alt="SAMKRUSHI"
            width={200}
            height={Math.round((200 * 430) / 1585)}
            loading="eager"
            className="h-auto w-[200px]"
          />
          <div className="flex-1" />
          <p className="max-w-[560px] text-[42px] leading-[52px] font-bold tracking-[-1px]">
            Run the farm-to-home operation in one place.
          </p>
          <p className="mt-3.5 max-w-[520px] text-base leading-[25px] opacity-90">
            Farmers, daily supply, procurement, inventory, orders and dispatch, for the SAMKRUSHI
            team.
          </p>
          <ul className="mt-10 flex flex-wrap gap-x-7 gap-y-2 text-[13px] opacity-90">
            {FEATURES.map(([icon, text]) => (
              <li key={text} className="flex items-center gap-2">
                <Icon name={icon} size={18} />
                {text}
              </li>
            ))}
          </ul>
        </div>
        <p className="absolute right-4 bottom-3 text-[10.5px] text-white/70">
          Photo:{' '}
          <a
            className="underline-offset-2 hover:underline"
            href="https://commons.wikimedia.org/wiki/File:Vegetable_vendor_at_the_Mapusa_market_in_Goa,_India.jpg"
          >
            Fredericknoronha
          </a>
          ,{' '}
          <a
            className="underline-offset-2 hover:underline"
            href="https://creativecommons.org/licenses/by-sa/4.0/"
          >
            CC BY-SA 4.0
          </a>
        </p>
      </div>

      <main className="flex flex-1 items-center justify-center px-6 py-12">
        <div className="w-full max-w-[400px]">
          <Image
            src={LOGO_COLOR}
            alt="SAMKRUSHI"
            width={logoWidth(30)}
            height={30}
            loading="eager"
            className="mb-10 h-[30px] w-auto lg:hidden"
          />
          <p className="text-xs font-semibold tracking-[1.2px] text-brand-deep">STAFF PORTAL</p>
          <h1 className="mt-1.5 text-[30px] leading-9 font-bold tracking-[-0.6px]">Sign in</h1>
          <p className="mt-1 text-sm text-ink-2">
            Use the work email your administrator set up for you.
          </p>
          {reason && REASONS[reason] ? (
            <div className="mt-6">
              <Alert tone="info">{REASONS[reason]}</Alert>
            </div>
          ) : null}
          <LoginForm {...(next ? { next } : {})} />
          <div className="mt-6">
            <Note>
              Accounts are created by a super admin. Repeated failed attempts are temporarily
              blocked.
            </Note>
          </div>
        </div>
      </main>
    </div>
  );
}
