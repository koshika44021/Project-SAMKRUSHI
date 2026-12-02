'use server';

import { paymentPageConfig } from '@/lib/server/payments';

/**
 * DEV ONLY (RAZORPAY_CHECKOUT_SIMULATOR=true, never with APP_ENV=production):
 * asks tools/razorpay-mock to "pay" a provider order. The mock then sends
 * real signed webhooks to razorpay-webhook, exactly like Razorpay would.
 */
export async function simulateDevPayment(
  providerOrderId: string,
  outcome: 'success' | 'success_no_webhook' | 'failure',
): Promise<{ ok: true } | { ok: false; message: string }> {
  const config = paymentPageConfig();
  if (!config.simulator) return { ok: false, message: 'The payment simulator is disabled.' };
  if (!/^order_[A-Za-z0-9]{6,40}$/.test(providerOrderId))
    return { ok: false, message: 'Invalid order.' };
  if (!['success', 'success_no_webhook', 'failure'].includes(outcome)) {
    return { ok: false, message: 'Invalid outcome.' };
  }
  try {
    const response = await fetch(
      `${config.mockApiBaseUrl}/_dev/orders/${encodeURIComponent(providerOrderId)}/pay`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outcome }),
        signal: AbortSignal.timeout(15_000),
      },
    );
    return response.ok
      ? { ok: true }
      : { ok: false, message: 'The DEV payment mock rejected the request.' };
  } catch {
    return { ok: false, message: 'The DEV payment mock is not running (pnpm dev:payments).' };
  }
}
