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
      /** What is paid for: an order, or a milk booking's online part (ADR-0022 §4). */
      kind?: 'order' | 'milk';
      /** Set for an order. */
      orderId?: string;
      /** Set for a milk booking. */
      bookingId?: string;
      /** The order number, or the milk booking number (SAM-MLK-…). */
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
      // A milk booking's summary (migration 20261218120000).
      productName?: string;
      firstDate?: string;
      lastDate?: string;
      daysCount?: number;
      bottlesCount?: number;
      /**
       * Paid from the SAMKRUSHI wallet first (decision 106), for a booking and, from migration
       * 20261221120000, for an order; `amountPaise` is the online rest.
       */
      walletPaise?: number;
      /**
       * A milk change to another size (migration 20261221170000): the part the day's booked milk
       * pays (decision 109), so milk − credit − wallet = `amountPaise`.
       */
      creditPaise?: number;
    }
  | {
      state: 'invalid' | 'used' | 'expired' | 'paid_or_closed' | 'unavailable';
      kind?: 'order' | 'milk';
      returnUrl?: string;
      orderId?: string | null;
      bookingId?: string | null;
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

/**
 * App return link with the outcome HINT only; the app always asks the server. It names the
 * order (`orderId`) or the milk booking (`bookingId`) the payment was for.
 */
export function returnLink(
  returnUrl: string,
  ref: { orderId?: string | null | undefined; bookingId?: string | null | undefined },
  result: string,
): string {
  const params = new URLSearchParams({
    ...(ref.orderId ? { orderId: ref.orderId } : {}),
    ...(ref.bookingId ? { bookingId: ref.bookingId } : {}),
    result,
  });
  return `${returnUrl}${returnUrl.includes('?') ? '&' : '?'}${params.toString()}`;
}
