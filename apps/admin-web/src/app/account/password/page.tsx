import type { Metadata } from 'next';
import { AdminBrandBar } from '@/components/brand';
import { requireStaff } from '@/lib/auth/session';
import { PasswordForm } from './password-form';

export const metadata: Metadata = { title: 'Change password' };

/** Change your own password (m2 design M2-H "Change password"); required after an admin reset. */
export default async function ChangePasswordPage() {
  const session = await requireStaff({ allowPasswordChange: true });
  return (
    <div className="flex min-h-screen flex-col">
      <AdminBrandBar />
      <main className="flex flex-1 items-center justify-center px-4 py-12">
        <div className="flex w-full max-w-[460px] flex-col gap-3.5 rounded-2xl border border-line bg-white px-6 py-8 sm:px-[34px]">
          <div>
            <h1 className="text-[21px] font-bold">Choose a new password</h1>
            <p className="mt-1 text-[13px] leading-[19px] text-ink-2">
              {session.passwordChangeRequired
                ? 'A super admin set a temporary password for you. Choose your own before you continue.'
                : 'Choose a new password for your staff account. You sign in again afterwards.'}
            </p>
          </div>
          <PasswordForm />
        </div>
      </main>
    </div>
  );
}
