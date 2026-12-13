import { capabilities, ROLE_LABELS } from '@samkrushi/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminBrandBar } from '@/components/brand';
import { Icon } from '@/components/ui/icons';
import { buttonClass } from '@/components/ui/primitives';
import { getStaffSession } from '@/lib/auth/session';
import { signOut } from '../(auth)/login/actions';

export const metadata: Metadata = { title: 'No access' };

/** "A and B", "A, B and C". */
function joinNames(names: string[]): string {
  return names.length > 1
    ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`
    : (names[0] ?? '');
}

/** No access (m2 design M2-H): the staff member's roles, a way back and sign-out. */
export default async function ForbiddenPage() {
  const session = await getStaffSession();
  const roles = session?.roles ?? [];
  // Riders have no dashboard; their way back is the rider route.
  const home = session && !capabilities.useDashboard(roles) ? 'rider' : 'overview';

  return (
    <div className="flex min-h-screen flex-col">
      <AdminBrandBar />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="flex w-full max-w-[500px] flex-col items-center gap-3 rounded-2xl border border-line bg-white px-6 py-9 text-center sm:px-9">
          <span className="flex size-[72px] items-center justify-center rounded-full bg-tint-2 text-brand-deep">
            <Icon name="ban" size={34} />
          </span>
          <h1 className="text-[21px] font-bold">You don&apos;t have access to this page</h1>
          <p className="text-[13.5px] leading-5 text-ink-2">
            {roles.length ? (
              <>
                {roles.length > 1 ? 'Your roles are ' : 'Your role is '}
                <b className="font-semibold text-ink">
                  {joinNames(roles.map((role) => ROLE_LABELS[role]))}
                </b>
                . If you need this page, ask a super admin to change your roles.
              </>
            ) : (
              'This page is for SAMKRUSHI staff with the right role. Ask a super admin if you need it.'
            )}
          </p>
          <div className="mt-2 flex flex-wrap justify-center gap-2.5">
            {session ? (
              home === 'rider' ? (
                <Link href="/rider" className={buttonClass('primary')}>
                  <Icon name="truck" size={16} />
                  Go to my deliveries
                </Link>
              ) : (
                <Link href="/overview" className={buttonClass('primary')}>
                  <Icon name="dash" size={16} />
                  Go to Overview
                </Link>
              )
            ) : null}
            <form action={signOut}>
              <button type="submit" className={buttonClass('secondary')}>
                <Icon name="logout" size={16} />
                Sign out
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
