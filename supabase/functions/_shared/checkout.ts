import type { SupabaseClient } from '@supabase/supabase-js';
import { type PaymentAction, providerPaymentToEvent } from '@samkrushi/shared';
import { jsonError, log } from './http.ts';
import {
  createProviderOrder,
  listOrderPayments,
  ProviderError,
  type RazorpayConfig,
} from './razorpay.ts';

/** Checkout helpers shared by the customer payment functions and jobs (ADR-0014). */

export type RateBucket = 'quote' | 'createOrder' | 'resumePayment' | 'orderStatus';

/**
 * Per-user rate limit from a `rate_limit.*` setting (master §13.7):
 * `{ <bucket>: { limit, windowSeconds } }`. Fails closed with 503 when the
 * setting or the bucket is missing.
 */
export async function rateLimitBy(
  req: Request,
  requestId: string,
  service: SupabaseClient,
  settingKey:
    'rate_limit.checkout' | 'rate_limit.delivery' | 'rate_limit.support' | 'rate_limit.push',
  bucket: string,
  userId: string,
): Promise<Response | null> {
  const { data: row } = await service
    .from('app_settings')
    .select('value')
    .eq('key', settingKey)
    .maybeSingle();
  const value = (row?.value ?? {}) as Record<string, { limit?: unknown; windowSeconds?: unknown }>;
  const entry = value[bucket];
  const limit = Number(entry?.limit);
  const windowSeconds = Number(entry?.windowSeconds);
  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    !Number.isInteger(windowSeconds) ||
    windowSeconds < 1
  ) {
    log('error', 'rate_limit_not_configured', { requestId, settingKey, bucket });
    return jsonError(req, requestId, 'SERVICE_UNAVAILABLE', 'This is not available right now.');
  }
  const prefix = settingKey.replace('rate_limit.', '');
  const { data, error } = await service.rpc('consume_rate_limit', {
    // Bucket names are lowercase snake_case (rate_limit_counters check).
    p_bucket: `${prefix}.${bucket.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`)}`,
    p_key: userId,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    log('error', 'rate_limit_failed', { requestId, bucket });
    return jsonError(req, requestId, 'SERVICE_UNAVAILABLE', 'Please try again in a moment.');
  }
  const result = (Array.isArray(data) ? data[0] : data) as
    { allowed: boolean; retry_after_seconds: number } | undefined;
  if (result && !result.allowed) {
    return jsonError(req, requestId, 'RATE_LIMITED', 'Too many requests. Please wait a moment.', [
      { field: 'retryAfter', message: String(result.retry_after_seconds) },
    ]);
  }
  return null;
}

/** Checkout buckets (`rate_limit.checkout`). */
export function rateLimit(
  req: Request,
  requestId: string,
  service: SupabaseClient,
  bucket: RateBucket,
  userId: string,
): Promise<Response | null> {
  return rateLimitBy(req, requestId, service, 'rate_limit.checkout', bucket, userId);
}

/** Return links the hosted page may redirect to (no open redirect). */
export function returnUrlAllowed(url: string): boolean {
  const allowed = (Deno.env.get('APP_RETURN_URLS') ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  return allowed.includes(url);
}

export function paymentPageUrl(token: string): string | null {
  const base = (Deno.env.get('PAYMENT_PAGE_BASE_URL') ?? '').replace(/\/$/, '');
  if (!/^https?:\/\//.test(base)) return null;
  if (Deno.env.get('APP_ENV') === 'production' && !base.startsWith('https://')) return null;
  return `${base}/pay/${token}`;
}

/** Creates the provider order on the server for the server amount, once. */
export async function ensureProviderOrder(
  service: SupabaseClient,
  config: RazorpayConfig,
  payable: {
    orderId: string;
    orderNumber: string;
    amountPaise: number;
    currency: string;
    providerOrderId: string | null;
  },
): Promise<string> {
  if (payable.providerOrderId) return payable.providerOrderId;
  const order = await createProviderOrder(config, {
    amountPaise: payable.amountPaise,
    currency: payable.currency,
    receipt: payable.orderNumber,
    orderId: payable.orderId,
  });
  const { error } = await service.rpc('service_attach_provider_order', {
    p_order_id: payable.orderId,
    p_provider_order_id: order.id,
    p_amount_paise: payable.amountPaise,
    p_currency: payable.currency,
  });
  if (error) throw new Error(`attach provider order failed: ${error.code}`);
  return order.id;
}

/** The provider order for a milk booking's online part (ADR-0022 §4), created once. */
export async function ensureMilkProviderOrder(
  service: SupabaseClient,
  config: RazorpayConfig,
  payable: {
    bookingId: string;
    bookingNumber: string;
    amountPaise: number;
    currency: string;
    providerOrderId: string | null;
  },
): Promise<string> {
  if (payable.providerOrderId) return payable.providerOrderId;
  const order = await createProviderOrder(config, {
    amountPaise: payable.amountPaise,
    currency: payable.currency,
    receipt: payable.bookingNumber,
    bookingId: payable.bookingId,
  });
  const { error } = await service.rpc('service_attach_milk_provider_order', {
    p_booking_id: payable.bookingId,
    p_provider_order_id: order.id,
    p_amount_paise: payable.amountPaise,
    p_currency: payable.currency,
  });
  if (error) throw new Error(`attach provider order failed: ${error.code}`);
  return order.id;
}

/** A hosted-checkout session for a milk booking (customer JWT) as a payment action. */
export async function milkCheckoutAction(
  caller: SupabaseClient,
  bookingId: string,
  returnUrl: string,
): Promise<PaymentAction | null> {
  const { data, error } = await caller.rpc('customer_issue_milk_checkout_session', {
    p_booking_id: bookingId,
    p_return_url: returnUrl,
  });
  if (error || !data) return null;
  const session = data as { token: string; expiresAt: string };
  const url = paymentPageUrl(session.token);
  if (!url) return null;
  return { type: 'hosted_checkout', url, expiresAt: session.expiresAt };
}

/** Issues a hosted-checkout session (customer JWT) and builds the payment action. */
export async function hostedCheckoutAction(
  caller: SupabaseClient,
  orderId: string,
  returnUrl: string,
): Promise<PaymentAction | null> {
  const { data, error } = await caller.rpc('customer_issue_checkout_session', {
    p_order_id: orderId,
    p_return_url: returnUrl,
  });
  if (error || !data) return null;
  const session = data as { token: string; expiresAt: string };
  const url = paymentPageUrl(session.token);
  if (!url) return null;
  return { type: 'hosted_checkout', url, expiresAt: session.expiresAt };
}

/**
 * Server-side provider lookup: records every terminal payment state of a
 * provider order through the same idempotent event path as the webhook.
 * `captured` counts capture facts recorded now (confirmed or quarantined);
 * `authorized` counts payments the provider has not captured yet.
 */
export async function syncProviderPayments(
  service: SupabaseClient,
  config: RazorpayConfig,
  providerOrderId: string,
  source: 'status_check' | 'reconciliation',
  requestId: string,
): Promise<{ recorded: number; captured: number; authorized: number }> {
  const payments = await listOrderPayments(config, providerOrderId);
  let recorded = 0;
  let captured = 0;
  let authorized = 0;
  for (const payment of payments) {
    const event = providerPaymentToEvent(payment, source);
    if (!event) continue;
    if (event.eventType === 'payment.authorized') authorized += 1;
    const { data, error } = await service.rpc('service_record_payment_event', { p_event: event });
    if (error) {
      log('error', 'provider_sync_record_failed', { requestId, sqlstate: error.code });
      continue;
    }
    const result = (data as { result?: string } | null)?.result;
    if (result === 'processed') recorded += 1;
    if (
      event.eventType === 'payment.captured' &&
      (result === 'processed' || result === 'quarantined')
    )
      captured += 1;
  }
  return { recorded, captured, authorized };
}

export const isProviderError = (error: unknown): error is ProviderError =>
  error instanceof ProviderError;
