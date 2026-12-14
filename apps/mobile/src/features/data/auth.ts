import { otpVerifySchema, phoneSignInSchema } from '@samkrushi/shared';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { revokePushToken } from '@/features/notifications/push-token';
import { supabase } from '@/lib/supabase';

/**
 * Customer phone OTP (founder decision 22, ADR-0013). Supabase Auth applies
 * the resend cooldown and attempt limits; the app additionally shows a resend
 * countdown. OTPs and tokens are never logged. The local cart is untouched by
 * sign-in/out (it survives authentication, master §13.4).
 */
export const OTP_RESEND_SECONDS = 30; // UI countdown only; the server enforces its own limit.

export async function requestOtp(input: unknown): Promise<{ phone: string }> {
  const { phone } = phoneSignInSchema.parse(input);
  const { error } = await supabase().auth.signInWithOtp({
    phone,
    options: { shouldCreateUser: true },
  });
  if (error) throw error;
  return { phone };
}

export async function verifyOtp(input: unknown): Promise<Session> {
  const { phone, code } = otpVerifySchema.parse(input);
  const { data, error } = await supabase().auth.verifyOtp({ phone, token: code, type: 'sms' });
  if (error || !data.session) throw error ?? new Error('Verification failed');
  return data.session;
}

export async function signOut(): Promise<void> {
  // Stop order updates to this device before the session goes away (ADR-0017).
  const { data } = await supabase().auth.getSession();
  if (data.session) await revokePushToken(data.session.access_token, 'logout');
  await supabase().auth.signOut();
}

/** Current session (null for guests), kept in sync with Auth events. */
export function useSession(): { session: Session | null; loading: boolean } {
  const [state, setState] = useState<{ session: Session | null; loading: boolean }>({
    session: null,
    loading: true,
  });
  useEffect(() => {
    let active = true;
    void supabase()
      .auth.getSession()
      .then(({ data }) => active && setState({ session: data.session, loading: false }));
    const { data: subscription } = supabase().auth.onAuthStateChange((_event, session) =>
      setState({ session, loading: false }),
    );
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);
  return state;
}

/**
 * Mounted once (root layout): when the signed-in USER changes (sign-in,
 * sign-out, another account), customer-owned cached data is reset so it can
 * never leak across accounts. Repeated SIGNED_IN events for the same user
 * (Supabase re-emits them) do not touch the cache.
 */
export function useCustomerCacheGuard(): void {
  const queryClient = useQueryClient();
  const lastUser = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const { data: subscription } = supabase().auth.onAuthStateChange((_event, session) => {
      const userId = session?.user.id ?? null;
      if (lastUser.current !== undefined && lastUser.current !== userId) {
        void queryClient.resetQueries({ queryKey: ['profile'] });
        void queryClient.resetQueries({ queryKey: ['addresses'] });
        void queryClient.resetQueries({ queryKey: ['support-tickets'] });
        void queryClient.resetQueries({ queryKey: ['support-ticket'] });
        void queryClient.resetQueries({ queryKey: ['account-deletion'] });
        void queryClient.resetQueries({ queryKey: ['family'] });
      }
      lastUser.current = userId;
    });
    return () => subscription.subscription.unsubscribe();
  }, [queryClient]);
}
