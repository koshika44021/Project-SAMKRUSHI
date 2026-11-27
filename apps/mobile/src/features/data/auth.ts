import { otpVerifySchema, phoneSignInSchema } from '@samkrushi/shared';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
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
  await supabase().auth.signOut();
}

/** Current session (null for guests), kept in sync with Auth events. */
export function useSession(): { session: Session | null; loading: boolean } {
  const queryClient = useQueryClient();
  const [state, setState] = useState<{ session: Session | null; loading: boolean }>({
    session: null,
    loading: true,
  });
  useEffect(() => {
    let active = true;
    void supabase()
      .auth.getSession()
      .then(({ data }) => active && setState({ session: data.session, loading: false }));
    const { data: subscription } = supabase().auth.onAuthStateChange((event, session) => {
      setState({ session, loading: false });
      // Customer-owned data must never leak across accounts.
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
        queryClient.removeQueries({ queryKey: ['profile'] });
        queryClient.removeQueries({ queryKey: ['addresses'] });
      }
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [queryClient]);
  return state;
}
