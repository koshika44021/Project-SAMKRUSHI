import 'server-only';
import { createSupabaseAdminClient } from '@/lib/supabase/admin';

/**
 * Hosted payment page configuration (ADR-0008, ADR-0014). The page needs the
 * Razorpay KEY ID only (public identifier); the key secret and webhook secret
 * live in Edge Function secrets and never reach this app.
 *
 * RAZORPAY_CHECKOUT_SIMULATOR=true replaces Razorpay Standard Checkout with a
 * DEV simulator that drives tools/razorpay-mock. It is refused when
 * APP_ENV=production.
 */
export interface PaymentPageConfig {
  keyId: string | null;
  simulator: boolean;
  mockApiBaseUrl: string;
}

export function paymentPageConfig(): PaymentPageConfig {
  const production = process.env.APP_ENV === 'production';
  return {
    keyId: process.env.RAZORPAY_KEY_ID?.trim() || null,
    simulator: !production && process.env.RAZORPAY_CHECKOUT_SIMULATOR === 'true',
    mockApiBaseUrl: (process.env.RAZORPAY_API_BASE_URL ?? 'http://127.0.0.1:54399').replace(
      /\/$/,
      '',
    ),
  };
}

export type CheckoutSessionView =
  | {
      state: 'ready';
      orderId: string;
      orderNumber: string;
      amountPaise: number;
      currency: string;
      providerOrderId: string;
      expiresAt: string;
      returnUrl: string;
      storeName: string | null;
      /** Customer's sign-in phone (E.164) for Razorpay `prefill.contact` only. */
      prefillContact?: string | null;
      // Added by migration 20261213170000. Optional so the page still opens the payment if a
      // database without them answers; it then counts from `expiresAt` and shows the amount only.
      /** Seconds left on the stock and slot hold, by the database clock. */
      holdSeconds?: number;
      /** The summary card. */
      itemCount?: number;
      deliveryDate?: string;
      /** "HH:MM" (IST wall clock). */
      slotStartsAt?: string;
      slotEndsAt?: string;
      subtotalPaise?: number;
      discountPaise?: number;
      deliveryFeePaise?: number;
      /** Exclusive tax only; inclusive tax is inside the prices. */
      taxPaise?: number;
    }
  | {
      state: 'invalid' | 'used' | 'expired' | 'paid_or_closed' | 'unavailable';
      returnUrl?: string;
      orderId?: string;
    };

/** Exchanges the single-use session token (server only, service role). */
export async function openCheckoutSession(token: string): Promise<CheckoutSessionView> {
  if (!/^[0-9a-f]{64}$/.test(token)) return { state: 'invalid' };
  const { data, error } = await createSupabaseAdminClient().rpc('service_open_checkout_session', {
    p_token: token,
  });
  if (error || !data) return { state: 'unavailable' };
  return data as CheckoutSessionView;
}

/** App return link with the outcome HINT only; the app always asks the server. */
export function returnLink(returnUrl: string, orderId: string | undefined, result: string): string {
  const params = new URLSearchParams({ ...(orderId ? { orderId } : {}), result });
  return `${returnUrl}${returnUrl.includes('?') ? '&' : '?'}${params.toString()}`;
}
