/**
 * Server-side Razorpay REST client (ADR-0008, ADR-0014). Secrets come from
 * function secrets only and are never logged or returned.
 *
 * RAZORPAY_API_BASE_URL defaults to https://api.razorpay.com. Locally it
 * points at tools/razorpay-mock; APP_ENV=production refuses any other host.
 */
export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  apiBaseUrl: string;
}

const LIVE_API = 'https://api.razorpay.com';

export function razorpayConfig(): RazorpayConfig | null {
  const keyId = Deno.env.get('RAZORPAY_KEY_ID') ?? '';
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET') ?? '';
  const webhookSecret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET') ?? '';
  const apiBaseUrl = (Deno.env.get('RAZORPAY_API_BASE_URL') ?? LIVE_API).replace(/\/$/, '');
  if (!keyId || !keySecret || !webhookSecret) return null;
  if (Deno.env.get('APP_ENV') === 'production' && apiBaseUrl !== LIVE_API) return null;
  return { keyId, keySecret, webhookSecret, apiBaseUrl };
}

/**
 * rejected    the provider answered with a definitive 4xx (do not retry blindly)
 * unavailable network error, timeout or 5xx (outcome unknown → reconcile)
 */
export class ProviderError extends Error {
  constructor(
    readonly kind: 'rejected' | 'unavailable',
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

type Json = Record<string, unknown>;

async function call(
  config: RazorpayConfig,
  method: 'GET' | 'POST',
  path: string,
  body?: Json,
): Promise<Json> {
  let response: Response;
  try {
    response = await fetch(`${config.apiBaseUrl}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${btoa(`${config.keyId}:${config.keySecret}`)}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ProviderError('unavailable', 0, 'payment provider unreachable');
  }
  let json: Json = {};
  try {
    json = (await response.json()) as Json;
  } catch {
    // Non-JSON body: handled by the status checks below.
  }
  if (response.status >= 500)
    throw new ProviderError('unavailable', response.status, 'payment provider error');
  if (!response.ok) {
    const description = (json.error as Json | undefined)?.description;
    throw new ProviderError(
      'rejected',
      response.status,
      typeof description === 'string'
        ? description.slice(0, 200)
        : 'payment provider rejected the request',
    );
  }
  return json;
}

const items = (json: Json): Json[] => (Array.isArray(json.items) ? (json.items as Json[]) : []);

export async function createProviderOrder(
  config: RazorpayConfig,
  input: { amountPaise: number; currency: string; receipt: string } & (
    { orderId: string } | { bookingId: string }
  ),
): Promise<{ id: string; amount: number; currency: string }> {
  const json = await call(config, 'POST', '/v1/orders', {
    amount: input.amountPaise,
    currency: input.currency,
    receipt: input.receipt.slice(0, 40),
    // Our id in the provider's notes, for support lookups (a milk booking, ADR-0022 §4, or an order).
    notes:
      'bookingId' in input
        ? { samkrushi_milk_booking_id: input.bookingId }
        : { samkrushi_order_id: input.orderId },
  });
  if (
    typeof json.id !== 'string' ||
    json.amount !== input.amountPaise ||
    json.currency !== input.currency
  ) {
    throw new ProviderError('unavailable', 200, 'unexpected provider order response');
  }
  return { id: json.id, amount: json.amount as number, currency: json.currency as string };
}

export const listOrderPayments = async (config: RazorpayConfig, providerOrderId: string) =>
  items(await call(config, 'GET', `/v1/orders/${encodeURIComponent(providerOrderId)}/payments`));

export const listPaymentRefunds = async (config: RazorpayConfig, providerPaymentId: string) =>
  items(await call(config, 'GET', `/v1/payments/${encodeURIComponent(providerPaymentId)}/refunds`));

export const fetchRefund = (config: RazorpayConfig, providerRefundId: string) =>
  call(config, 'GET', `/v1/refunds/${encodeURIComponent(providerRefundId)}`);

export async function createProviderRefund(
  config: RazorpayConfig,
  input: { providerPaymentId: string; amountPaise: number; refundId: string },
): Promise<Json> {
  return call(
    config,
    'POST',
    `/v1/payments/${encodeURIComponent(input.providerPaymentId)}/refund`,
    {
      amount: input.amountPaise,
      // Our id lets webhooks and crash recovery find the refund (no duplicate refunds).
      notes: { samkrushi_refund_id: input.refundId },
    },
  );
}
